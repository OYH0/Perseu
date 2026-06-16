import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { getApp, resetDb, seedSimples, login, closeAll } from './helpers';

/**
 * P1 — Pagamentos/Recebimentos PARCIAIS (Pendente → Parcial → Pago/Recebida).
 * Ledger como fonte de verdade: mantém a conta aberta, recalcula saldo e reflete
 * no fluxo de caixa (pago = realizado; saldo = previsto).
 */
describe('Pagamentos e recebimentos parciais', () => {
  beforeAll(async () => { await getApp(); });
  afterAll(async () => { await closeAll(); });
  beforeEach(async () => { await resetDb(); });

  async function ctx() {
    const seed = await seedSimples();
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);
    return { seed, app, headers: { authorization: `Bearer ${token}` }, emp: seed.empresa.id };
  }

  it('Despesa: paga R$4.000 de R$10.000 → Parcial (saldo 6.000); quita → Pago (saldo 0)', async () => {
    const { app, headers, emp } = await ctx();
    const d = (await app.inject({ method: 'POST', url: '/despesas', headers, payload: { empresaId: emp, categoria: 'Fixas', descricao: 'Buffet evento', dataVencimento: '2026-06-10', valor: 10000, status: 'Pendente' } })).json();

    const p1 = await app.inject({ method: 'POST', url: `/despesas/${d.id}/pagamentos`, headers, payload: { valor: 4000, data: '2026-06-12', formaPagamento: 'PIX' } });
    expect(p1.statusCode).toBe(201);
    expect(p1.json().saldoPendente).toBe(6000);
    expect(p1.json().despesa.status).toBe('Parcial');

    const hist = (await app.inject({ method: 'GET', url: `/despesas/${d.id}/pagamentos`, headers })).json();
    expect(hist.pagamentos).toHaveLength(1);
    expect(hist.saldoPendente).toBe(6000);

    const p2 = await app.inject({ method: 'POST', url: `/despesas/${d.id}/pagamentos`, headers, payload: { valor: 6000, data: '2026-06-20' } });
    expect(p2.json().saldoPendente).toBe(0);
    expect(p2.json().despesa.status).toBe('Pago');
  });

  it('Despesa: pagamento acima do saldo é rejeitado (400)', async () => {
    const { app, headers, emp } = await ctx();
    const d = (await app.inject({ method: 'POST', url: '/despesas', headers, payload: { empresaId: emp, categoria: 'Fixas', descricao: 'X', dataVencimento: '2026-06-10', valor: 1000, status: 'Pendente' } })).json();
    const r = await app.inject({ method: 'POST', url: `/despesas/${d.id}/pagamentos`, headers, payload: { valor: 1500, data: '2026-06-12' } });
    expect(r.statusCode).toBe(400);
    expect(r.json().code).toBe('excede_saldo');
  });

  it('Lista de despesas expõe saldoPendente', async () => {
    const { app, headers, emp } = await ctx();
    const d = (await app.inject({ method: 'POST', url: '/despesas', headers, payload: { empresaId: emp, categoria: 'Fixas', descricao: 'Y', dataVencimento: '2026-06-10', valor: 800, status: 'Pendente' } })).json();
    await app.inject({ method: 'POST', url: `/despesas/${d.id}/pagamentos`, headers, payload: { valor: 300, data: '2026-06-12' } });
    const lista = (await app.inject({ method: 'GET', url: `/despesas?empresaId=${emp}&pageSize=100`, headers })).json();
    const item = lista.data.find((x: { id: string }) => x.id === d.id);
    expect(item.saldoPendente).toBe(500);
    expect(item.status).toBe('Parcial');
  });

  it('Receita: recebe R$3.000 de R$5.000 → Parcial; quita → Recebida', async () => {
    const { app, headers, emp } = await ctx();
    const r = (await app.inject({ method: 'POST', url: '/receitas', headers, payload: { empresaId: emp, categoria: 'Vendas', descricao: 'Contrato', data: '2026-06-01', valor: 5000, status: 'Pendente' } })).json();
    const rec1 = await app.inject({ method: 'POST', url: `/receitas/${r.id}/recebimentos`, headers, payload: { valor: 3000, data: '2026-06-05' } });
    expect(rec1.statusCode).toBe(201);
    expect(rec1.json().saldoPendente).toBe(2000);
    expect(rec1.json().receita.status).toBe('Parcial');
    const rec2 = await app.inject({ method: 'POST', url: `/receitas/${r.id}/recebimentos`, headers, payload: { valor: 2000, data: '2026-06-10' } });
    expect(rec2.json().saldoPendente).toBe(0);
    expect(rec2.json().receita.status).toBe('Recebida');
  });

  it('Fluxo de Caixa: parcial vira saída REALIZADA (pago) + PREVISTA (saldo)', async () => {
    const { app, headers, emp } = await ctx();
    const d = (await app.inject({ method: 'POST', url: '/despesas', headers, payload: { empresaId: emp, categoria: 'Fixas', descricao: 'Forn', dataVencimento: '2026-06-20', dataPrevistaPagamento: '2026-06-20', valor: 10000, status: 'Pendente' } })).json();
    await app.inject({ method: 'POST', url: `/despesas/${d.id}/pagamentos`, headers, payload: { valor: 4000, data: '2026-06-10' } });

    const f = (await app.inject({ method: 'GET', url: `/financeiro/fluxo-caixa?empresaId=${emp}&periodo=ano`, headers })).json();
    expect(f.totais.saidasRealizadas).toBe(4000); // pagamento já feito
    expect(f.totais.saidasPrevistas).toBe(6000); // saldo em aberto na data prevista
  });
});
