/**
 * Venda no PDV — OFFLINE-FIRST. Grava a venda + baixa a réplica local + enfileira
 * o evento (outbox) numa única transação. Nunca depende do CRM no ato da venda.
 * O CRM é notificado de forma assíncrona (venda.realizada) e reconcilia o estoque.
 */
import { prisma } from '../../db/prisma.js';
import { enfileirar, drenarOutbox } from '../../eventos/outbox.js';
import type { VendaRealizada } from '@churrascaria/contracts';

export class VendaError extends Error {
  constructor(public statusCode: number, message: string, public code?: string) { super(message); }
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const num = (d: unknown) => Number(d as never);

// Limite de desconto sem supervisor (fração do subtotal). Acima disso, exige PIN supervisor.
const DESCONTO_LIMITE = Math.max(0, Math.min(1, Number(process.env['PDV_DESCONTO_LIMITE_PCT'] ?? '10') / 100));

export interface VendaInput {
  empresaId: string;
  operador: string;
  operadorId?: string | null;
  caixaId?: string | null;
  clienteId?: string | null;
  itens: { produtoId: string; quantidade: number; precoUnitario: number }[];
  formaPagamento: string;
  desconto?: number;
  valorPago?: number;
  // Autorização de supervisor (token) quando o desconto excede o limite — carimba auditoria.
  aprovadoPor?: { id: string; nome: string } | null;
  // O próprio operador tem permissão pdv.aplicar_desconto (RBAC) — dispensa supervisor.
  descontoAutorizado?: boolean;
}

export async function registrarVenda(input: VendaInput) {
  const paga = input.formaPagamento !== 'fiado';
  if (!paga && !input.clienteId) throw new VendaError(400, 'Venda fiado exige um cliente.');

  // Jornada do cliente: regras por loja (exigir cliente / exigir CPF).
  const loja = await prisma.empresaPdv.findUnique({ where: { id: input.empresaId } });
  if (loja?.exigirCliente && !input.clienteId) throw new VendaError(400, 'Esta loja exige identificar o cliente na venda.', 'cliente_requerido');
  if (loja?.exigirCpf) {
    if (!input.clienteId) throw new VendaError(400, 'Esta loja exige cliente com CPF na venda.', 'cpf_requerido');
    const cli = await prisma.clientePdv.findUnique({ where: { id: input.clienteId }, select: { documento: true } });
    if (!cli?.documento) throw new VendaError(400, 'Esta loja exige cliente com CPF na venda.', 'cpf_requerido');
  }

  const ids = input.itens.map((i) => i.produtoId);
  const produtos = await prisma.produtoPdv.findMany({ where: { id: { in: ids }, empresaId: input.empresaId } });
  const porId = new Map(produtos.map((p) => [p.id, p]));

  const linhas = input.itens.map((it) => {
    const p = porId.get(it.produtoId);
    if (!p) throw new VendaError(404, `Produto fora do catálogo local (${it.produtoId}).`);
    if (!p.ativo) throw new VendaError(400, `Produto "${p.nome}" inativo.`);
    if (num(p.estoqueDisponivel) < it.quantidade) throw new VendaError(400, `Estoque insuficiente para "${p.nome}" (disp.: ${num(p.estoqueDisponivel)}).`);
    return {
      produtoId: p.id,
      produtoNome: p.nome,
      quantidade: it.quantidade,
      precoUnitario: r2(it.precoUnitario),
      subtotal: r2(it.quantidade * it.precoUnitario),
    };
  });

  const subtotal = r2(linhas.reduce((s, l) => s + l.subtotal, 0));
  const desconto = r2(Math.min(input.desconto ?? 0, subtotal));
  const total = r2(subtotal - desconto);
  const troco = input.formaPagamento === 'dinheiro' && input.valorPago != null ? r2(Math.max(input.valorPago - total, 0)) : 0;

  // Desconto acima do limite exige autorização de supervisor (PIN supervisor).
  const descontoPct = subtotal > 0 ? desconto / subtotal : 0;
  if (descontoPct > DESCONTO_LIMITE && !input.descontoAutorizado && !input.aprovadoPor) {
    throw new VendaError(403, `Desconto de ${(descontoPct * 100).toFixed(1)}% excede o limite de ${(DESCONTO_LIMITE * 100).toFixed(0)}% — exige autorização de supervisor.`, 'supervisor_requerido');
  }

  const venda = await prisma.$transaction(async (trx) => {
    const v = await trx.venda.create({
      data: {
        empresaId: input.empresaId,
        caixaId: input.caixaId ?? null,
        clienteId: input.clienteId ?? null,
        operador: input.operador,
        operadorId: input.operadorId ?? null,
        supervisorId: input.aprovadoPor?.id ?? null,
        supervisorNome: input.aprovadoPor?.nome ?? null,
        subtotal, desconto, total,
        formaPagamento: input.formaPagamento,
        pago: paga,
        itens: { create: linhas.map((l) => ({ produtoId: l.produtoId, produtoNome: l.produtoNome, quantidade: l.quantidade, precoUnitario: l.precoUnitario, subtotal: l.subtotal })) },
      },
    });

    // Baixa OTIMISTA na réplica local (o CRM reconcilia depois via produto.upsert).
    for (const l of linhas) {
      await trx.produtoPdv.update({ where: { id: l.produtoId }, data: { estoqueDisponivel: { decrement: l.quantidade } } });
    }

    const payload: VendaRealizada = {
      vendaId: v.id,
      empresaId: input.empresaId,
      operadorId: input.operadorId ?? null,
      operadorNome: input.operador,
      clienteId: input.clienteId ?? null,
      itens: linhas.map((l) => ({ produtoId: l.produtoId, produtoNome: l.produtoNome, quantidade: l.quantidade, precoUnitario: l.precoUnitario })),
      subtotal, desconto, total,
      formaPagamento: input.formaPagamento,
      pago: paga,
      ocorridaEm: v.ocorridaEm.toISOString(),
    };
    await enfileirar(trx, 'venda.realizada', payload);
    return v;
  });

  // Tenta sincronizar agora (se online); se falhar, o worker drena depois.
  void drenarOutbox().catch(() => undefined);

  return { vendaId: venda.id, subtotal, desconto, total, troco, pago: paga, formaPagamento: input.formaPagamento };
}

export interface CancelarVendaInput {
  operador: string;
  operadorId?: string | null;
  motivo: string;
  // Supervisor que autorizou via token (null quando o próprio operador tem a permissão).
  aprovadoPor?: { id: string; nome: string } | null;
}

/**
 * Cancela uma venda concluída (offline-first): marca status cancelada + restaura
 * o estoque na réplica + enfileira venda.cancelada. O CRM estorna estoque/financeiro
 * e reconcilia. A venda nunca é apagada.
 */
export async function cancelarVenda(vendaId: string, input: CancelarVendaInput) {
  const venda = await prisma.venda.findUnique({ where: { id: vendaId }, include: { itens: true } });
  if (!venda) throw new VendaError(404, 'Venda não encontrada.');
  if (venda.status !== 'concluida') throw new VendaError(409, 'Venda já está cancelada.');

  await prisma.$transaction(async (trx) => {
    await trx.venda.update({
      where: { id: vendaId },
      data: {
        status: 'cancelada', canceladaEm: new Date(), motivoCancelamento: input.motivo,
        canceladaPorId: input.operadorId ?? null, canceladaPorNome: input.operador, cancelSupervisor: input.aprovadoPor?.nome ?? null,
      },
    });
    // Restaura o estoque na réplica (otimista; o CRM reconcilia via produto.upsert).
    for (const it of venda.itens) {
      await trx.produtoPdv.updateMany({ where: { id: it.produtoId }, data: { estoqueDisponivel: { increment: it.quantidade } } });
    }
    await enfileirar(trx, 'venda.cancelada', { vendaId: venda.id, empresaId: venda.empresaId, motivo: input.motivo });
  });

  void drenarOutbox().catch(() => undefined);
  return { vendaId, status: 'cancelada' as const };
}
