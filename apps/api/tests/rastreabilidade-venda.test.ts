import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { randomUUID } from 'node:crypto';
import { criarEvento } from '@churrascaria/contracts';
import { getApp, getPrisma, resetDb, seedSimples, login, closeAll } from './helpers';
import { aplicarVendaRealizada } from '../src/eventos/aplicar-venda.js';

/**
 * Sprint 3C — Origem unificada da VENDA. Venda PDV (paga) deve gerar, ponta a
 * ponta: Pedido → baixa de Estoque → Receita (Recebida) → Recebimento (data
 * efetiva) → Fluxo de Caixa realizado. Rastreabilidade equivalente à de Compras.
 * Cenário MULTI-SEGMENTO (smartphones — não food).
 */
describe('Documento Único de Origem — Venda PDV', () => {
  beforeAll(async () => { await getApp(); });
  afterAll(async () => { await closeAll(); });
  beforeEach(async () => { await resetDb(); });

  it('venda paga gera Pedido+Estoque+Receita+Fluxo e a rastreabilidade comprova', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);
    const headers = { authorization: `Bearer ${token}` };
    const emp = seed.empresa.id;
    const p = getPrisma();

    const cliente = await p.cliente.create({ data: { empresaId: emp, nome: 'Cliente Loja', segmento: 'PF' } });
    const produto = await p.itemEstoque.create({
      data: { empresaId: emp, tipoEstoque: 'acessorios', nome: 'Capinha iPhone 15', categoria: 'Smartphones', quantidadeAtual: 20, quantidadeMinima: 2, custoUnitario: 10 },
    });

    const vendaId = randomUUID();
    await aplicarVendaRealizada(criarEvento('venda.realizada', {
      vendaId, empresaId: emp, operadorNome: 'Caixa 1', clienteId: cliente.id,
      itens: [{ produtoId: produto.id, produtoNome: 'Capinha iPhone 15', quantidade: 3, precoUnitario: 25 }],
      subtotal: 75, desconto: 0, total: 75, formaPagamento: 'pix', pago: true, ocorridaEm: new Date().toISOString(),
    }));

    // ── Estoque: baixa ──
    expect(Number((await p.itemEstoque.findUnique({ where: { id: produto.id } }))!.quantidadeAtual)).toBe(17); // 20 - 3

    // ── Financeiro: receita Recebida com data efetiva (entra no fluxo) ──
    const receita = await p.receita.findFirst({ where: { origemVendaId: vendaId } });
    expect(receita).toBeTruthy();
    expect(receita!.status).toBe('Recebida');
    expect(Number(receita!.valor)).toBe(75);
    expect(receita!.dataRecebimento).toBeTruthy(); // <- chega ao fluxo realizado

    // ── Rastreabilidade da venda ──
    const pedido = await p.pedido.findFirst({ where: { origemVendaId: vendaId } });
    const rastro = (await app.inject({ method: 'GET', url: `/pedidos/${pedido!.id}/rastreabilidade?empresaId=${emp}`, headers })).json();
    const ok = (e: string) => rastro.etapas.find((x: { etapa: string; ok: boolean }) => x.etapa === e)?.ok;
    expect(rastro.origem.tipo).toBe('VendaPDV');
    expect(ok('Venda (PDV)')).toBe(true);
    expect(ok('Pedido')).toBe(true);
    expect(ok('Estoque')).toBe(true);
    expect(ok('Financeiro')).toBe(true);
    expect(ok('Fluxo de Caixa')).toBe(true);
    expect(rastro.movimentacoes).toHaveLength(1);
    expect(rastro.movimentacoes[0].quantidade).toBe(3);

    // ── Fluxo de Caixa: a venda paga aparece como entrada REALIZADA ──
    const fluxo = (await app.inject({ method: 'GET', url: `/financeiro/fluxo-caixa?empresaId=${emp}&periodo=ano`, headers })).json();
    expect(fluxo.totais.entradasRealizadas).toBe(75);
  });
});
