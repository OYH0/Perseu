/**
 * CRM aplica venda.cancelada (do PDV). Estorno SIMÉTRICO do que a venda criou:
 * - Pedido vira status 'Cancelado' (NUNCA é apagado) + histórico com motivo;
 * - estoque restaurado (entrada no ledger, motivo 'estorno');
 * - Receita marcada 'Cancelada' (sai do faturamento);
 * - fidelidade: estorno fica preparado (sem pontos por venda ainda → no-op);
 * - reconcilia a réplica do PDV (produto.upsert).
 * Idempotente por id do evento e por status do pedido.
 */
import { vendaCanceladaSchema, type Evento } from '@perseu/contracts';
import { prisma } from '../db/prisma.js';
import { publicarProdutoUpsert, produtoDeItem } from './publisher.js';
import { recalcularMetricasCliente } from './metricas-cliente.js';

export async function aplicarVendaCancelada(ev: Evento): Promise<void> {
  const ja = await prisma.eventoProcessado.findUnique({ where: { id: ev.id } });
  if (ja) return;

  const c = vendaCanceladaSchema.parse(ev.payload);
  const pedido = await prisma.pedido.findFirst({
    where: { origemVendaId: c.vendaId, empresaId: c.empresaId },
    include: { itens: true },
  });

  // Sem pedido (venda.realizada ainda não processada, ou produto removido): marca
  // processado para não reprocessar e segue (o estorno do estoque não se aplica).
  if (!pedido) {
    await prisma.eventoProcessado.create({ data: { id: ev.id, tipo: ev.tipo } });
    return;
  }
  if (pedido.status === 'Cancelado') {
    await prisma.eventoProcessado.create({ data: { id: ev.id, tipo: ev.tipo } });
    return; // idempotente
  }

  const ids = pedido.itens.map((i) => i.produtoId);
    // `empresaId` do evento também filtra os produtos: sem ele, um payload apontando
  // produto de OUTRA empresa decrementava o estoque dela e gravava MovimentacaoEstoque
  // (ledger imutável, ADR-007) cruzando tenant. O `porId.get()` adiante já ignora o que
  // não vier no mapa, então itens de fora passam a ser descartados sem código novo.
  const produtos = await prisma.itemEstoque.findMany({ where: { id: { in: ids }, empresaId: c.empresaId } });
  const porId = new Map(produtos.map((p) => [p.id, p]));
  const motivo = c.motivo?.trim() || 'Cancelada no PDV';

  await prisma.$transaction(async (trx) => {
    await trx.pedido.update({ where: { id: pedido.id }, data: { status: 'Cancelado' } });

    // Restaura estoque (entrada no ledger) p/ cada item que ainda existe.
    for (const i of pedido.itens) {
      const prod = porId.get(i.produtoId);
      if (!prod) continue;
      await trx.itemEstoque.update({ where: { id: i.produtoId }, data: { quantidadeAtual: { increment: i.quantidade } } });
      await trx.movimentacaoEstoque.create({
        data: {
          itemId: i.produtoId,
          tipo: 'entrada',
          motivo: 'estorno',
          quantidade: i.quantidade,
          custoUnitario: prod.custoUnitario,
          responsavel: 'PDV (cancelamento)',
          observacao: `Estorno cancelamento venda PDV #${c.vendaId.slice(0, 8)} — ${motivo}`,
          referenceType: 'pedido',
          referenceId: pedido.id,
          pedidoId: pedido.id,
        },
      });
    }

    // Estorno financeiro: a Receita da venda sai do faturamento.
    await trx.receita.updateMany({ where: { origemVendaId: c.vendaId, empresaId: c.empresaId }, data: { status: 'Cancelada' } });

    // Fidelidade: quando houver pontos por venda, estornar aqui (no-op por enquanto).

    await trx.pedidoHistorico.create({
      data: { pedidoId: pedido.id, evento: 'cancelado', descricao: `Cancelado via PDV: ${motivo}`, usuarioEmail: 'pdv' },
    });

    await trx.eventoProcessado.create({ data: { id: ev.id, tipo: ev.tipo } });
  });

  // Reconcilia a réplica do PDV com o estoque restaurado.
  const atualizados = await prisma.itemEstoque.findMany({ where: { id: { in: ids }, deletedAt: null } });
  for (const it of atualizados) await publicarProdutoUpsert(produtoDeItem(it));
  // Recalcula métricas do cliente (a venda saiu do total).
  await recalcularMetricasCliente(pedido.clienteId);
}
