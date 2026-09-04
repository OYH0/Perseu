/**
 * Ingestão de uma venda do PDV no CRM (evento venda.realizada).
 * Cria Pedido(Venda, Entregue) + Receita + baixa de estoque (ledger), idempotente
 * por id do evento. Depois RE-PUBLICA o produto (produto.upsert) para a réplica do
 * PDV reconciliar o estoque com o valor autoritativo do CRM.
 */
import { vendaRealizadaSchema, type Evento } from '@perseu/contracts';
import { prisma } from '../db/prisma.js';
import { proximoNumeroPedido } from '../modules/pedidos/pedidos.service.js';
import { publicarProdutoUpsert, produtoDeItem } from './publisher.js';
import { recalcularMetricasCliente } from './metricas-cliente.js';

export async function aplicarVendaRealizada(ev: Evento): Promise<void> {
  const ja = await prisma.eventoProcessado.findUnique({ where: { id: ev.id } });
  if (ja) return; // idempotência

  const v = vendaRealizadaSchema.parse(ev.payload);

  const ids = v.itens.map((i) => i.produtoId);
    // `empresaId` do evento também filtra os produtos: sem ele, um payload apontando
  // produto de OUTRA empresa decrementava o estoque dela e gravava MovimentacaoEstoque
  // (ledger imutável, ADR-007) cruzando tenant. O `porId.get()` adiante já ignora o que
  // não vier no mapa, então itens de fora passam a ser descartados sem código novo.
  const produtos = await prisma.itemEstoque.findMany({ where: { id: { in: ids }, empresaId: v.empresaId } });
  const porId = new Map(produtos.map((p) => [p.id, p]));

  // Cliente precisa existir e ser da empresa; senão venda fica sem cliente.
  let clienteId = v.clienteId ?? null;
  if (clienteId) {
    const c = await prisma.cliente.findUnique({ where: { id: clienteId } });
    if (!c || c.empresaId !== v.empresaId || c.deletedAt) clienteId = null;
  }

  const numero = await proximoNumeroPedido(new Date(v.ocorridaEm));

  await prisma.$transaction(async (trx) => {
    const pedido = await trx.pedido.create({
      data: {
        empresaId: v.empresaId,
        numero,
        tipo: 'Venda',
        status: 'Entregue',
        clienteId,
        data: new Date(v.ocorridaEm),
        valorTotal: v.total,
        origemVendaId: v.vendaId,
        pagamento: v.pago ? 'Pago' : 'Não pago',
        observacoes: `Venda PDV #${v.vendaId.slice(0, 8)}${v.operadorNome ? ` · operador ${v.operadorNome}` : ''}${v.operadorId ? ` (${v.operadorId.slice(0, 8)})` : ''}`,
        itens: {
          create: v.itens.map((i) => ({
            produtoId: i.produtoId,
            produtoNome: i.produtoNome,
            quantidade: i.quantidade,
            precoUnitario: i.precoUnitario,
            subtotal: i.quantidade * i.precoUnitario,
          })),
        },
      },
    });

    for (const i of v.itens) {
      const prod = porId.get(i.produtoId);
      if (!prod) continue; // produto não existe mais no CRM — ignora baixa
      await trx.itemEstoque.update({ where: { id: i.produtoId }, data: { quantidadeAtual: { decrement: i.quantidade } } });
      await trx.movimentacaoEstoque.create({
        data: {
          itemId: i.produtoId,
          tipo: 'saida',
          motivo: 'venda',
          quantidade: i.quantidade,
          custoUnitario: prod.custoUnitario,
          responsavel: v.operadorNome ?? 'PDV',
          observacao: `Venda PDV #${v.vendaId.slice(0, 8)}`,
          referenceType: 'pedido',
          referenceId: pedido.id,
          pedidoId: pedido.id,
        },
      });
    }

    await trx.receita.create({
      data: {
        empresaId: v.empresaId,
        data: new Date(v.ocorridaEm),
        descricao: `Venda PDV ${numero}`,
        categoria: 'Vendas',
        valor: v.total,
        status: v.pago ? 'Recebida' : 'Pendente',
        // Venda paga = recebimento efetivo na data da venda → entra no Fluxo de Caixa realizado.
        dataRecebimento: v.pago ? new Date(v.ocorridaEm) : null,
        origemVendaId: v.vendaId,
        clienteId,
        observacoes: `PDV · ${v.formaPagamento} · venda #${v.vendaId.slice(0, 8)}`,
      },
    });

    await trx.eventoProcessado.create({ data: { id: ev.id, tipo: ev.tipo } });
  });

  // Reconcilia a réplica do PDV com o estoque autoritativo do CRM.
  const atualizados = await prisma.itemEstoque.findMany({ where: { id: { in: ids }, deletedAt: null } });
  for (const it of atualizados) await publicarProdutoUpsert(produtoDeItem(it));
  // Atualiza métricas do cliente (total/ticket/última compra) e republica cliente.upsert.
  await recalcularMetricasCliente(clienteId);
}
