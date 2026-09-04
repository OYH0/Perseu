import { transicaoValida, gerarNumeroPedido } from '@perseu/shared';
import type { StatusPedido } from '@perseu/shared';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../db/prisma.js';

export class PedidoError extends Error {
  constructor(public statusCode: number, message: string) {
    super(message);
  }
}

/** Status em que ainda é permitido editar os itens do pedido. */
const STATUS_EDITAVEIS: StatusPedido[] = ['Rascunho', 'Pendente'];

type TrxClient = Prisma.TransactionClient;

interface QuemFez { id?: string | null; email?: string | null }

/** Registra um evento na linha do tempo do pedido. */
async function registrarHistorico(
  trx: TrxClient,
  pedidoId: string,
  evento: string,
  descricao: string,
  quem?: QuemFez,
  antes?: unknown,
  depois?: unknown,
): Promise<void> {
  await trx.pedidoHistorico.create({
    data: {
      pedidoId,
      evento,
      descricao,
      usuarioId: quem?.id ?? null,
      usuarioEmail: quem?.email ?? null,
      antes: antes !== undefined ? (antes as Prisma.InputJsonValue) : undefined,
      depois: depois !== undefined ? (depois as Prisma.InputJsonValue) : undefined,
    },
  });
}

interface ItemInput { produtoId: string; quantidade: number; precoUnitario: number }

/**
 * Substitui os itens de um pedido. Só permitido em Rascunho/Pendente
 * (depois disso o estoque/financeiro já dependem dos itens).
 */
export async function editarItensPedido(
  pedidoId: string,
  itens: ItemInput[],
  quem?: QuemFez,
): Promise<void> {
  const pedido = await prisma.pedido.findUnique({ where: { id: pedidoId }, include: { itens: true } });
  if (!pedido || pedido.deletedAt) throw new PedidoError(404, 'Pedido não encontrado');

  if (!STATUS_EDITAVEIS.includes(pedido.status as StatusPedido)) {
    throw new PedidoError(400, `Pedido ${pedido.status} não pode ter itens editados (apenas Rascunho ou Pendente)`);
  }

  // Resolve nomes dos produtos (snapshot no item).
  const ids = itens.map((i) => i.produtoId);
  const produtos = await prisma.itemEstoque.findMany({ where: { id: { in: ids } }, select: { id: true, nome: true } });
  const nomePorId = new Map(produtos.map((p) => [p.id, p.nome]));

  const valorTotal = itens.reduce((s, it) => s + it.quantidade * it.precoUnitario, 0);
  const antes = pedido.itens.map((i) => ({ produtoNome: i.produtoNome, quantidade: Number(i.quantidade), precoUnitario: Number(i.precoUnitario) }));

  await prisma.$transaction(async (trx) => {
    await trx.itemPedido.deleteMany({ where: { pedidoId } });
    await trx.itemPedido.createMany({
      data: itens.map((it) => ({
        pedidoId,
        produtoId: it.produtoId,
        produtoNome: nomePorId.get(it.produtoId) ?? '?',
        quantidade: it.quantidade,
        precoUnitario: it.precoUnitario,
        subtotal: it.quantidade * it.precoUnitario,
      })),
    });
    await trx.pedido.update({ where: { id: pedidoId }, data: { valorTotal, updatedById: quem?.id ?? null } });
    await registrarHistorico(trx, pedidoId, 'editado', `Itens atualizados (${itens.length} item(ns), total R$ ${valorTotal.toFixed(2)})`, quem, antes, itens);
  });
}

/**
 * Cancela um pedido. Se já estava ENTREGUE, ESTORNA o estoque
 * (Compra → devolve a entrada como saída; Venda → devolve a saída como entrada).
 */
export async function cancelarPedido(
  pedidoId: string,
  motivo: string | undefined,
  quem?: QuemFez,
): Promise<void> {
  const pedido = await prisma.pedido.findUnique({ where: { id: pedidoId }, include: { itens: true } });
  if (!pedido || pedido.deletedAt) throw new PedidoError(404, 'Pedido não encontrado');
  if (pedido.status === 'Cancelado') throw new PedidoError(400, 'Pedido já está cancelado');

  const eraEntregue = pedido.status === 'Entregue';

  await prisma.$transaction(async (trx) => {
    if (eraEntregue) {
      // Estorno: inverte o efeito que a entrega causou no estoque.
      for (const item of pedido.itens) {
        const estoque = await trx.itemEstoque.findUnique({ where: { id: item.produtoId } });
        if (!estoque) continue;
        if (pedido.tipo === 'Compra') {
          // Compra entregue somou ao estoque → estorno SUBTRAI.
          // O clamp em 0 mantinha o campo coerente na aparência, mas a MovimentacaoEstoque
          // era gravada com a quantidade CHEIA: comprou 10, vendeu 8, cancelou a compra →
          // campo em 0 e soma do ledger em −8. Recusar é o que o ramo de Venda logo abaixo
          // já faz; o operador precisa desfazer as saídas antes (ou ajustar explicitamente).
          const novaQtd = Number(estoque.quantidadeAtual) - Number(item.quantidade);
          if (novaQtd < 0) {
            throw new PedidoError(
              400,
              `Estoque insuficiente para estornar ${estoque.nome}: a compra trouxe ${Number(item.quantidade)} e restam ${Number(estoque.quantidadeAtual)}. Ajuste o estoque antes de cancelar.`,
            );
          }
          await trx.itemEstoque.update({ where: { id: item.produtoId }, data: { quantidadeAtual: novaQtd } });
          await trx.movimentacaoEstoque.create({
            data: { itemId: item.produtoId, tipo: 'saida', quantidade: item.quantidade, responsavel: `Estorno ${pedido.numero}`, observacao: 'Estorno de cancelamento (compra)', referenceType: 'pedido', referenceId: pedidoId },
          });
        } else if (pedido.tipo === 'Venda') {
          // Venda entregue subtraiu do estoque → estorno DEVOLVE.
          await trx.itemEstoque.update({ where: { id: item.produtoId }, data: { quantidadeAtual: { increment: item.quantidade } } });
          await trx.movimentacaoEstoque.create({
            // `custoUnitario` é obrigatório para o estorno abater o CMV: sem ele a
            // devolução entra no DRE valendo 0 e o cancelamento não desfaz o custo.
            data: { itemId: item.produtoId, tipo: 'entrada', motivo: 'devolucao', custoUnitario: estoque.custoUnitario, quantidade: item.quantidade, responsavel: `Estorno ${pedido.numero}`, observacao: 'Estorno de cancelamento (venda)', referenceType: 'pedido', referenceId: pedidoId, pedidoId },
          });
        }
      }
    }

    await trx.pedido.update({ where: { id: pedidoId }, data: { status: 'Cancelado', updatedById: quem?.id ?? null } });
    const desc = eraEntregue
      ? `Cancelado com estorno de estoque${motivo ? ` — ${motivo}` : ''}`
      : `Cancelado${motivo ? ` — ${motivo}` : ''}`;
    await registrarHistorico(trx, pedidoId, 'cancelado', desc, quem, { status: pedido.status }, { status: 'Cancelado' });
  });
}

export async function proximoNumeroPedido(data: Date): Promise<string> {
  const ano = data.getFullYear();
  const mes = data.getMonth();
  const inicio = new Date(ano, mes, 1);
  const fim = new Date(ano, mes + 1, 1);
  const count = await prisma.pedido.count({
    where: { createdAt: { gte: inicio, lt: fim } },
  });
  return gerarNumeroPedido(data, count + 1);
}

export async function mudarStatus(
  pedidoId: string,
  proximo: StatusPedido,
  quem?: QuemFez,
): Promise<void> {
  const pedido = await prisma.pedido.findUnique({
    where: { id: pedidoId },
    include: { itens: true },
  });

  if (!pedido || pedido.deletedAt) {
    throw new PedidoError(404, 'Pedido não encontrado');
  }

  const atual = pedido.status as StatusPedido;

  if (atual === 'Cancelado') {
    throw new PedidoError(400, 'Pedido cancelado não pode ser reativado');
  }

  if (!transicaoValida(atual, proximo)) {
    throw new PedidoError(400, `Transição inválida: ${atual} → ${proximo}`);
  }

  // Estoque é atualizado APENAS quando Entregue — erro #21.1 (não em Aprovado)
  await prisma.$transaction(async (trx) => {
    await trx.pedido.update({
      where: { id: pedidoId },
      data: { status: proximo },
    });

    await registrarHistorico(trx, pedidoId, 'status', `Status: ${atual} → ${proximo}`, quem, { status: atual }, { status: proximo });

    if (proximo === 'Entregue' && pedido.tipo === 'Compra') {
      for (const item of pedido.itens) {
        await trx.itemEstoque.update({
          where: { id: item.produtoId },
          data: { quantidadeAtual: { increment: item.quantidade } },
        });
        await trx.movimentacaoEstoque.create({
          data: {
            itemId: item.produtoId,
            tipo: 'entrada',
            quantidade: item.quantidade,
            responsavel: `Pedido ${pedido.numero}`,
            observacao: `Entrega de pedido de compra`,
          },
        });
      }
    }

    if (proximo === 'Entregue' && pedido.tipo === 'Venda') {
      for (const item of pedido.itens) {
        const estoque = await trx.itemEstoque.findUnique({ where: { id: item.produtoId } });
        if (!estoque) continue;
        const novaQtd = Number(estoque.quantidadeAtual) - Number(item.quantidade);
        if (novaQtd < 0) {
          throw new PedidoError(400, `Estoque insuficiente para ${estoque.nome}`);
        }
        await trx.itemEstoque.update({
          where: { id: item.produtoId },
          data: { quantidadeAtual: novaQtd },
        });
        await trx.movimentacaoEstoque.create({
          data: {
            itemId: item.produtoId,
            tipo: 'saida',
            // Sem `motivo: 'venda'` + `custoUnitario` esta baixa não entra no CMV do
            // DRE (relatorios.routes.ts filtra exatamente esse par) nem na
            // rastreabilidade do pedido: a venda nascida no CRM aparecia com margem
            // 100% e "0 baixas de estoque". O caminho do PDV (aplicar-venda.ts) já
            // gravava assim; este ficou para trás.
            motivo: 'venda',
            custoUnitario: estoque.custoUnitario,
            quantidade: item.quantidade,
            responsavel: `Pedido ${pedido.numero}`,
            observacao: `Saída por venda`,
            referenceType: 'pedido',
            referenceId: pedido.id,
            pedidoId: pedido.id,
          },
        });
      }
    }
  });
}
