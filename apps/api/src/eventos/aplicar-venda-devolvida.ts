/**
 * CRM aplica venda.devolvida (do PDV). Devolução parcial/total:
 * - retorna ao estoque os itens devolvidos (entrada no ledger, motivo 'devolucao');
 * - estorno financeiro: cria uma RECEITA NEGATIVA (contra-receita, categoria
 *   'Devolução') pelo valor devolvido — nas reportagens reduz o faturamento líquido;
 * - vale-crédito: se o reembolso foi em crédito, soma ao saldoCredito do cliente;
 * - histórico no Pedido (e status 'Devolvido' quando a devolução é total);
 * - reconcilia a réplica do PDV (produto.upsert) e métricas do cliente.
 * Idempotente por id do evento (cada devolução gera um evento único).
 */
import { vendaDevolvidaSchema, type Evento } from '@perseu/contracts';
import { prisma } from '../db/prisma.js';
import { publicarProdutoUpsert, produtoDeItem } from './publisher.js';
import { recalcularMetricasCliente } from './metricas-cliente.js';

export async function aplicarVendaDevolvida(ev: Evento): Promise<void> {
  const ja = await prisma.eventoProcessado.findUnique({ where: { id: ev.id } });
  if (ja) return; // idempotência

  const d = vendaDevolvidaSchema.parse(ev.payload);

  const pedido = await prisma.pedido.findFirst({ where: { origemVendaId: d.vendaId, empresaId: d.empresaId } });

  const ids = d.itens.map((i) => i.produtoId);
    // `empresaId` do evento também filtra os produtos: sem ele, um payload apontando
  // produto de OUTRA empresa decrementava o estoque dela e gravava MovimentacaoEstoque
  // (ledger imutável, ADR-007) cruzando tenant. O `porId.get()` adiante já ignora o que
  // não vier no mapa, então itens de fora passam a ser descartados sem código novo.
  const itens = await prisma.itemEstoque.findMany({ where: { id: { in: ids }, empresaId: d.empresaId } });
  const porId = new Map(itens.map((i) => [i.id, i]));

  const valorTxt = `R$ ${d.total.toFixed(2)}`;

  await prisma.$transaction(async (trx) => {
    // 1. Retorno ao estoque (entrada no ledger) por item devolvido que ainda existe.
    for (const it of d.itens) {
      const prod = porId.get(it.produtoId);
      if (!prod) continue; // produto não existe mais no CRM — ignora o retorno
      await trx.itemEstoque.update({ where: { id: it.produtoId }, data: { quantidadeAtual: { increment: it.quantidade } } });
      await trx.movimentacaoEstoque.create({
        data: {
          itemId: it.produtoId,
          tipo: 'entrada',
          motivo: 'devolucao',
          quantidade: it.quantidade,
          custoUnitario: prod.custoUnitario,
          responsavel: d.operadorNome ?? 'PDV (devolução)',
          observacao: `Devolução ${d.tipo} venda PDV #${d.vendaId.slice(0, 8)}${d.motivo ? ` — ${d.motivo}` : ''}`,
          referenceType: pedido ? 'pedido' : null,
          referenceId: pedido?.id ?? null,
          pedidoId: pedido?.id ?? null,
        },
      });
    }

    // 2. Estorno financeiro: contra-receita (valor negativo) pelo total devolvido.
    await trx.receita.create({
      data: {
        empresaId: d.empresaId,
        data: new Date(d.ocorridaEm),
        descricao: `Devolução de venda PDV #${d.vendaId.slice(0, 8)}`,
        categoria: 'Devolução',
        valor: -d.total,
        status: 'Recebida',
        // Estorno efetivo na data da devolução → reduz o Fluxo de Caixa realizado.
        dataRecebimento: new Date(d.ocorridaEm),
        origemVendaId: d.vendaId,
        clienteId: d.clienteId ?? null,
        observacoes: `Devolução ${d.tipo} · reembolso ${d.formaReembolso}${d.motivo ? ` · ${d.motivo}` : ''}`,
      },
    });

    // 3. Vale-crédito: credita o saldo do cliente quando o reembolso for em crédito.
    if (d.formaReembolso === 'vale_credito' && d.clienteId) {
      await trx.cliente.updateMany({ where: { id: d.clienteId, empresaId: d.empresaId }, data: { saldoCredito: { increment: d.total } } });
    }

    // 4. Histórico/status do pedido (se existir).
    if (pedido) {
      await trx.pedidoHistorico.create({
        data: {
          pedidoId: pedido.id,
          evento: 'devolvido',
          descricao: `Devolução ${d.tipo} (${d.formaReembolso}) de ${valorTxt} via PDV${d.motivo ? `: ${d.motivo}` : ''}`,
          usuarioEmail: 'pdv',
        },
      });
      if (d.tipo === 'total' && pedido.status !== 'Cancelado') {
        await trx.pedido.update({ where: { id: pedido.id }, data: { status: 'Devolvido' } });
      }
    }

    await trx.eventoProcessado.create({ data: { id: ev.id, tipo: ev.tipo } });
  });

  // Reconcilia a réplica do PDV com o estoque restaurado.
  const atualizados = await prisma.itemEstoque.findMany({ where: { id: { in: ids }, deletedAt: null } });
  for (const it of atualizados) await publicarProdutoUpsert(produtoDeItem(it));
  // Recalcula métricas do cliente (a devolução afeta o total comprado).
  await recalcularMetricasCliente(d.clienteId ?? null);
}
