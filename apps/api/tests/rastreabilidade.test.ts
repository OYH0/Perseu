import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { getApp, getPrisma, resetDb, seedSimples, login, closeAll } from './helpers';

/**
 * Sprint 3 — Documento Único de Origem. Uma NF de compra deve gerar, sem
 * lançamento manual: Compra (pedido) → Estoque (entrada + custo médio) →
 * Financeiro (conta a pagar) → Fluxo de Caixa (previsão). E a rastreabilidade
 * mostra o que a origem gerou. Cenário MULTI-SEGMENTO (roupas — não food).
 */
describe('Documento Único de Origem (rastreabilidade NF → tudo)', () => {
  beforeAll(async () => { await getApp(); });
  afterAll(async () => { await closeAll(); });
  beforeEach(async () => { await resetDb(); });

  it('NF de compra gera Compra+Estoque+Financeiro+Fluxo e a rastreabilidade comprova', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);
    const headers = { authorization: `Bearer ${token}` };
    const emp = seed.empresa.id;
    const p = getPrisma();

    // Produto de VESTUÁRIO (multi-segmento), saldo 5 a custo 30.
    const produto = await p.itemEstoque.create({
      data: { empresaId: emp, tipoEstoque: 'vestuario', nome: 'Camiseta Polo', categoria: 'Roupas', quantidadeAtual: 5, quantidadeMinima: 1, custoUnitario: 30 },
    });

    // NF manual: 10 un a R$ 25 (total 250).
    const docRes = await app.inject({
      method: 'POST', url: '/compras/documentos/manual', headers,
      payload: { empresaId: emp, fornecedorNome: 'Confecções Sul', numeroNota: '12345', itens: [{ descricaoNota: 'Camiseta Polo', quantidade: 10, unidade: 'un', valorUnitario: 25 }] },
    });
    expect(docRes.statusCode).toBe(201);
    const doc = docRes.json();
    const itemId = doc.itens[0].id as string;

    // Vincula o item ao produto e aprova (dispara a cascata).
    await app.inject({ method: 'PATCH', url: `/compras/itens/${itemId}`, headers, payload: { empresaId: emp, produtoId: produto.id } });
    const aprov = await app.inject({ method: 'POST', url: `/compras/documentos/${doc.id}/aprovar`, headers, payload: { empresaId: emp } });
    expect(aprov.statusCode).toBe(200);

    // ── Estoque: entrada + custo médio ponderado ──
    const est = await p.itemEstoque.findUnique({ where: { id: produto.id } });
    expect(Number(est!.quantidadeAtual)).toBe(15); // 5 + 10
    expect(Number(est!.custoUnitario)).toBeCloseTo((5 * 30 + 10 * 25) / 15, 2); // 26.67

    // ── Financeiro: conta a pagar com previsão (entra no fluxo) ──
    const desp = await p.despesa.findFirst({ where: { documentoCompraId: doc.id } });
    expect(desp).toBeTruthy();
    expect(Number(desp!.valor)).toBe(250);
    expect(desp!.dataPrevistaPagamento).toBeTruthy(); // <- a cadeia chega ao fluxo

    // ── Rastreabilidade: origem → o que gerou ──
    const rastro = (await app.inject({ method: 'GET', url: `/compras/documentos/${doc.id}/rastreabilidade?empresaId=${emp}`, headers })).json();
    const ok = (e: string) => rastro.etapas.find((x: { etapa: string; ok: boolean }) => x.etapa === e)?.ok;
    expect(rastro.origem.lancado).toBe(true);
    expect(ok('Compra')).toBe(true);
    expect(ok('Estoque')).toBe(true);
    expect(ok('Financeiro')).toBe(true);
    expect(ok('Fluxo de Caixa')).toBe(true);
    expect(rastro.movimentacoes).toHaveLength(1);
    expect(rastro.movimentacoes[0].quantidade).toBe(10);
    expect(rastro.despesas).toHaveLength(1);

    // ── Fluxo de Caixa: a NF aparece como saída prevista ──
    const fluxo = (await app.inject({ method: 'GET', url: `/financeiro/fluxo-caixa?empresaId=${emp}&periodo=ano`, headers })).json();
    expect(fluxo.totais.saidasPrevistas).toBe(250);
  });

  it('rastreabilidade de documento inexistente → 404', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);
    const res = await app.inject({ method: 'GET', url: `/compras/documentos/00000000-0000-0000-0000-000000000000/rastreabilidade?empresaId=${seed.empresa.id}`, headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(404);
  });
});
