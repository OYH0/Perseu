import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { getApp, getPrisma, resetDb, seedSimples, login, closeAll } from './helpers';

/**
 * Sprint 1 — Validação dos cenários reais do financeiro P0+P1.
 * Objetivo: garantir que pagamento (juros/multa/desconto), parcelamento e
 * centro de custo refletem CORRETAMENTE em lista, KPIs e filtros antes de
 * avançar. Onde falhar, é bug a corrigir.
 */
describe('Financeiro — validação P0+P1 (cenários reais)', () => {
  beforeAll(async () => { await getApp(); });
  afterAll(async () => { await closeAll(); });
  beforeEach(async () => { await resetDb(); });

  async function ctx() {
    const seed = await seedSimples();
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);
    const headers = { authorization: `Bearer ${token}` };
    return { seed, app, headers };
  }

  it('Despesa simples: Pendente / Pago / Pago com juros / Pago com desconto refletem certo', async () => {
    const { seed, app, headers } = await ctx();
    const base = { empresaId: seed.empresa.id, categoria: 'Fixas', dataVencimento: '2026-06-10' };

    await app.inject({ method: 'POST', url: '/despesas', headers, payload: { ...base, descricao: 'Aluguel', valor: 3000, status: 'Pendente' } });
    await app.inject({ method: 'POST', url: '/despesas', headers, payload: { ...base, descricao: 'Energia', valor: 800, status: 'Pago' } });
    await app.inject({ method: 'POST', url: '/despesas', headers, payload: { ...base, descricao: 'Água c/ juros', valor: 5000, status: 'Pago', juros: 150, multa: 50 } });
    await app.inject({ method: 'POST', url: '/despesas', headers, payload: { ...base, descricao: 'Internet c/ desconto', valor: 1000, status: 'Pago', desconto: 100 } });

    // Lista: valorPago refletido
    const lista = (await app.inject({ method: 'GET', url: `/despesas?empresaId=${seed.empresa.id}&pageSize=100`, headers })).json();
    const agua = lista.data.find((d: { descricao: string }) => d.descricao === 'Água c/ juros');
    expect(Number(agua.valorPago)).toBe(5200);
    const net = lista.data.find((d: { descricao: string }) => d.descricao === 'Internet c/ desconto');
    expect(Number(net.valorPago)).toBe(900);

    // KPIs: "pagas" precisa refletir o VALOR PAGO (com juros/multa/desconto), não o original
    const k = (await app.inject({ method: 'GET', url: `/despesas/kpis?empresaId=${seed.empresa.id}&periodo=ano`, headers })).json();
    // pagas = 800 + 5200 + 900 = 6900
    expect(k.pagas).toBe(6900);
  });

  it('Parcelamento 12000/6: gera 6, vencimentos mensais, pagamento individual de 1 parcela', async () => {
    const { seed, app, headers } = await ctx();
    const res = await app.inject({ method: 'POST', url: '/despesas', headers, payload: { empresaId: seed.empresa.id, categoria: 'Variáveis', descricao: 'Equipamento', dataVencimento: '2026-01-10', valor: 12000, status: 'Parcelado', parcelas: 6 } });
    expect(res.json().parcelas).toBe(6);

    const p = getPrisma();
    const parcelas = await p.despesa.findMany({ where: { empresaId: seed.empresa.id }, orderBy: { parcelaNumero: 'asc' } });
    expect(parcelas).toHaveLength(6);
    expect(parcelas.map((d) => d.dataVencimento.toISOString().slice(0, 7))).toEqual(['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06']);

    // Pagamento INDIVIDUAL da parcela 1 (sem afetar as outras)
    await app.inject({ method: 'PUT', url: `/despesas/${parcelas[0]!.id}`, headers, payload: { status: 'Pago' } });
    const p1 = await p.despesa.findUnique({ where: { id: parcelas[0]!.id } });
    expect(p1!.status).toBe('Pago');
    expect(Number(p1!.valorPago)).toBe(2000);
    const p2 = await p.despesa.findUnique({ where: { id: parcelas[1]!.id } });
    expect(p2!.status).toBe('Pendente'); // intacta
  });

  it('Relatório consolidado: totalPago reflete o valor pago (com encargos)', async () => {
    const { seed, app, headers } = await ctx();
    await app.inject({ method: 'POST', url: '/despesas', headers, payload: { empresaId: seed.empresa.id, categoria: 'Fixas', descricao: 'Água c/ juros', dataVencimento: '2026-06-10', valor: 5000, status: 'Pago', juros: 150, multa: 50 } });
    const r = (await app.inject({ method: 'GET', url: `/relatorios/consolidado?empresaId=${seed.empresa.id}&periodo=ano`, headers })).json();
    expect(r.indicadores.totalPago).toBe(5200);
  });

  it('Receita Recebida carimba a data de recebimento (fluxo realizado)', async () => {
    const { seed, app, headers } = await ctx();
    const res = await app.inject({ method: 'POST', url: '/receitas', headers, payload: { empresaId: seed.empresa.id, categoria: 'Vendas', descricao: 'Venda X', data: '2026-06-10', valor: 500, status: 'Recebida' } });
    expect(res.statusCode).toBe(201);
    expect(res.json().dataRecebimento).toBeTruthy();
  });

  it('Despesa: previsão de pagamento separada do vencimento; parcela usa o próprio vencimento', async () => {
    const { seed, app, headers } = await ctx();
    const u = await app.inject({ method: 'POST', url: '/despesas', headers, payload: { empresaId: seed.empresa.id, categoria: 'Fixas', descricao: 'X', dataVencimento: '2026-06-10', dataPrevistaPagamento: '2026-06-15', valor: 100 } });
    expect(u.json().dataPrevistaPagamento).toBeTruthy();

    await app.inject({ method: 'POST', url: '/despesas', headers, payload: { empresaId: seed.empresa.id, categoria: 'Variáveis', descricao: 'Parc', dataVencimento: '2026-01-10', valor: 600, status: 'Parcelado', parcelas: 3 } });
    const parc = await getPrisma().despesa.findFirst({ where: { empresaId: seed.empresa.id, parcelaNumero: 2 } });
    expect(parc!.dataPrevistaPagamento!.toISOString().slice(0, 7)).toBe('2026-02');
  });

  it('Centro de custo: filtro retorna SÓ as despesas daquele centro', async () => {
    const { seed, app, headers } = await ctx();
    const base = { empresaId: seed.empresa.id, categoria: 'Insumos', dataVencimento: '2026-06-10', valor: 100 };
    await app.inject({ method: 'POST', url: '/despesas', headers, payload: { ...base, descricao: 'Carne', centroCusto: 'Câmara Fria' } });
    await app.inject({ method: 'POST', url: '/despesas', headers, payload: { ...base, descricao: 'Anúncio', centroCusto: 'Marketing' } });
    await app.inject({ method: 'POST', url: '/despesas', headers, payload: { ...base, descricao: 'Buffet', centroCusto: 'Evento' } });

    const r = (await app.inject({ method: 'GET', url: `/despesas?empresaId=${seed.empresa.id}&centroCusto=${encodeURIComponent('Câmara Fria')}&pageSize=100`, headers })).json();
    expect(r.total).toBe(1);
    expect(r.data[0].descricao).toBe('Carne');
  });
});
