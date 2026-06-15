import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { randomUUID } from 'node:crypto';
import { criarEvento } from '@churrascaria/contracts';
import { getApp, getPrisma, resetDb, seedSimples, closeAll } from './helpers';
import { aplicarVendaRealizada } from '../src/eventos/aplicar-venda.js';
import { aplicarVendaDevolvida } from '../src/eventos/aplicar-venda-devolvida.js';

/**
 * Fase 6 (Fatia B) — CRM ingere venda.devolvida do PDV: retorno ao estoque,
 * contra-receita (estorno), vale-crédito no cliente, histórico, idempotência.
 */
describe('CRM ingere venda.devolvida', () => {
  beforeAll(async () => { await getApp(); });
  afterAll(async () => { await closeAll(); });
  beforeEach(async () => { await resetDb(); });

  async function cenario() {
    const seed = await seedSimples();
    const p = getPrisma();
    const cliente = await p.cliente.create({ data: { empresaId: seed.empresa.id, nome: 'Cliente X', segmento: 'PF' } });
    const item = await p.itemEstoque.create({
      data: { empresaId: seed.empresa.id, tipoEstoque: 'estoque', nome: 'Produto X', categoria: 'Geral', quantidadeAtual: 10, quantidadeMinima: 1, custoUnitario: 30, precoVenda: 50 },
    });
    const vendaId = randomUUID();
    // venda.realizada: 3 un → estoque 7, pedido + receita +150
    await aplicarVendaRealizada(criarEvento('venda.realizada', {
      vendaId, empresaId: seed.empresa.id, operadorNome: 'Op', clienteId: cliente.id,
      itens: [{ produtoId: item.id, produtoNome: 'Produto X', quantidade: 3, precoUnitario: 50 }],
      subtotal: 150, desconto: 0, total: 150, formaPagamento: 'dinheiro', pago: true, ocorridaEm: new Date().toISOString(),
    }));
    return { seed, cliente, item, vendaId };
  }

  function eventoDevolucao(vendaId: string, empresaId: string, item: { id: string }, clienteId: string, opts: { quantidade: number; total: number; tipo: 'parcial' | 'total'; formaReembolso: 'dinheiro' | 'vale_credito' | 'estorno' }) {
    return criarEvento('venda.devolvida', {
      devolucaoId: randomUUID(), vendaId, empresaId, operadorNome: 'Op', clienteId,
      itens: [{ produtoId: item.id, produtoNome: 'Produto X', quantidade: opts.quantidade, precoUnitario: 50 }],
      total: opts.total, tipo: opts.tipo, formaReembolso: opts.formaReembolso, motivo: 'defeito', ocorridaEm: new Date().toISOString(),
    });
  }

  it('devolução PARCIAL com vale-crédito: estoque retorna, contra-receita, saldoCredito, histórico', async () => {
    const { seed, cliente, item, vendaId } = await cenario();
    const p = getPrisma();
    expect(Number((await p.itemEstoque.findUnique({ where: { id: item.id } }))!.quantidadeAtual)).toBe(7);

    await aplicarVendaDevolvida(eventoDevolucao(vendaId, seed.empresa.id, item, cliente.id, { quantidade: 1, total: 50, tipo: 'parcial', formaReembolso: 'vale_credito' }));

    // estoque retornou (7 + 1)
    expect(Number((await p.itemEstoque.findUnique({ where: { id: item.id } }))!.quantidadeAtual)).toBe(8);
    // movimentação de devolução no ledger
    expect(await p.movimentacaoEstoque.count({ where: { itemId: item.id, motivo: 'devolucao' } })).toBe(1);
    // contra-receita negativa
    const contra = await p.receita.findFirst({ where: { origemVendaId: vendaId, categoria: 'Devolução' } });
    expect(Number(contra!.valor)).toBe(-50);
    // vale-crédito no cliente
    expect(Number((await p.cliente.findUnique({ where: { id: cliente.id } }))!.saldoCredito)).toBe(50);
    // histórico no pedido
    const pedido = await p.pedido.findFirst({ where: { origemVendaId: vendaId } });
    expect(await p.pedidoHistorico.count({ where: { pedidoId: pedido!.id, evento: 'devolvido' } })).toBe(1);
    // pedido NÃO vira Devolvido (foi parcial)
    expect(pedido!.status).not.toBe('Devolvido');
  });

  it('devolução TOTAL marca o pedido como Devolvido', async () => {
    const { seed, cliente, item, vendaId } = await cenario();
    const p = getPrisma();
    await aplicarVendaDevolvida(eventoDevolucao(vendaId, seed.empresa.id, item, cliente.id, { quantidade: 3, total: 150, tipo: 'total', formaReembolso: 'estorno' }));
    expect(Number((await p.itemEstoque.findUnique({ where: { id: item.id } }))!.quantidadeAtual)).toBe(10); // 7 + 3
    const pedido = await p.pedido.findFirst({ where: { origemVendaId: vendaId } });
    expect(pedido!.status).toBe('Devolvido');
    // estorno não credita vale (foi 'estorno')
    expect(Number((await p.cliente.findUnique({ where: { id: cliente.id } }))!.saldoCredito)).toBe(0);
  });

  it('idempotente: aplicar o MESMO evento duas vezes não duplica efeitos', async () => {
    const { seed, cliente, item, vendaId } = await cenario();
    const p = getPrisma();
    const ev = eventoDevolucao(vendaId, seed.empresa.id, item, cliente.id, { quantidade: 1, total: 50, tipo: 'parcial', formaReembolso: 'vale_credito' });
    await aplicarVendaDevolvida(ev);
    await aplicarVendaDevolvida(ev); // repetido
    expect(Number((await p.itemEstoque.findUnique({ where: { id: item.id } }))!.quantidadeAtual)).toBe(8); // não 9
    expect(await p.receita.count({ where: { origemVendaId: vendaId, categoria: 'Devolução' } })).toBe(1);
    expect(Number((await p.cliente.findUnique({ where: { id: cliente.id } }))!.saldoCredito)).toBe(50); // não 100
  });
});
