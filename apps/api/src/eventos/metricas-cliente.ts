/**
 * Recalcula as métricas pré-calculadas do cliente (total de compras, valor total,
 * ticket médio, última compra) a partir dos Pedidos de Venda NÃO cancelados.
 * Chamado após aplicar venda.realizada / venda.cancelada e republica cliente.upsert
 * para a réplica do PDV exibir o histórico sem recalcular em tempo real.
 */
import { prisma } from '../db/prisma.js';
import { publicarClienteUpsert, clienteUpsertDe } from './publisher.js';

export async function recalcularMetricasCliente(clienteId: string | null | undefined): Promise<void> {
  if (!clienteId) return;
  const pedidos = await prisma.pedido.findMany({
    where: { clienteId, tipo: 'Venda', status: { not: 'Cancelado' }, deletedAt: null },
    select: { valorTotal: true, data: true },
  });
  const total = pedidos.length;
  const valor = pedidos.reduce((s, p) => s + Number(p.valorTotal), 0);
  const ticket = total > 0 ? Math.round((valor / total) * 100) / 100 : 0;
  const ultima = pedidos.reduce<Date | null>((acc, p) => (!acc || p.data > acc ? p.data : acc), null);

  const cliente = await prisma.cliente.update({
    where: { id: clienteId },
    data: { totalCompras: total, valorTotalComprado: Math.round(valor * 100) / 100, ticketMedio: ticket, ultimaCompraEm: ultima },
  });
  await publicarClienteUpsert(clienteUpsertDe(cliente));
}
