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

/**
 * Achados da auditoria de 2026-09-03, ambos verificados EXPLORANDO antes do fix.
 *
 * - A guarda `excede_saldo` lia o ledger FORA da transação: dois pagamentos
 *   simultâneos liam ambos `principalPago = 0`, os dois passavam, e uma despesa
 *   de R$10.000 terminava com R$20.000 no ledger (dois 201).
 * - `aPagar`/`aReceber` do consolidado filtravam só Pendente/Atrasado e
 *   Pendente/Inadimplente: o status `Parcial` ficava de fora e uma carteira
 *   inteira em pagamento parcial aparecia como "nada a pagar".
 */
describe('Parciais — concorrência e visibilidade no consolidado', () => {
  beforeAll(async () => { await getApp(); });
  afterAll(async () => { await closeAll(); });
  beforeEach(async () => { await resetDb(); });

  async function ctx() {
    const seed = await seedSimples();
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);
    return { seed, app, headers: { authorization: `Bearer ${token}` }, emp: seed.empresa.id };
  }

  it('dois pagamentos simultâneos do valor cheio: um passa, o outro é rejeitado', async () => {
    const { app, headers, emp } = await ctx();
    const d = (await app.inject({ method: 'POST', url: '/despesas', headers, payload: { empresaId: emp, categoria: 'Fixas', descricao: 'Fornecedor', dataVencimento: '2026-06-10', valor: 10000, status: 'Pendente' } })).json();

    const [a, b] = await Promise.all([
      app.inject({ method: 'POST', url: `/despesas/${d.id}/pagamentos`, headers, payload: { valor: 10000, data: '2026-06-12' } }),
      app.inject({ method: 'POST', url: `/despesas/${d.id}/pagamentos`, headers, payload: { valor: 10000, data: '2026-06-12' } }),
    ]);

    const status = [a.statusCode, b.statusCode].sort();
    expect(status).toEqual([201, 400]);
    const hist = (await app.inject({ method: 'GET', url: `/despesas/${d.id}/pagamentos`, headers })).json();
    expect(hist.pagamentos).toHaveLength(1);
    expect(hist.pagamentos.reduce((s: number, p: { valor: number }) => s + Number(p.valor), 0)).toBe(10000);
  });

  it('dois recebimentos simultâneos do valor cheio: um passa, o outro é rejeitado', async () => {
    const { app, headers, emp } = await ctx();
    const r = (await app.inject({ method: 'POST', url: '/receitas', headers, payload: { empresaId: emp, categoria: 'Vendas', descricao: 'Cliente', data: '2026-06-10', valor: 5000, status: 'Pendente' } })).json();

    const [a, b] = await Promise.all([
      app.inject({ method: 'POST', url: `/receitas/${r.id}/recebimentos`, headers, payload: { valor: 5000, data: '2026-06-12' } }),
      app.inject({ method: 'POST', url: `/receitas/${r.id}/recebimentos`, headers, payload: { valor: 5000, data: '2026-06-12' } }),
    ]);

    expect([a.statusCode, b.statusCode].sort()).toEqual([201, 400]);
  });

  it('despesa/receita parcial continua visível em aPagar/aReceber (só o saldo)', async () => {
    const { app, headers, emp } = await ctx();
    const d = (await app.inject({ method: 'POST', url: '/despesas', headers, payload: { empresaId: emp, categoria: 'Fixas', descricao: 'Fornecedor', dataVencimento: '2026-06-10', valor: 10000, status: 'Pendente' } })).json();
    await app.inject({ method: 'POST', url: `/despesas/${d.id}/pagamentos`, headers, payload: { valor: 4000, data: '2026-06-12' } });

    const r = (await app.inject({ method: 'POST', url: '/receitas', headers, payload: { empresaId: emp, categoria: 'Vendas', descricao: 'Cliente', data: '2026-06-10', valor: 5000, status: 'Pendente' } })).json();
    await app.inject({ method: 'POST', url: `/receitas/${r.id}/recebimentos`, headers, payload: { valor: 3000, data: '2026-06-12' } });

    const cons = (await app.inject({ method: 'GET', url: `/relatorios/consolidado?periodo=ano&empresaId=${emp}`, headers })).json();
    expect(cons.indicadores.aPagar).toBe(6000);   // 10.000 − 4.000 (antes: 0)
    expect(cons.indicadores.aReceber).toBe(2000); // 5.000 − 3.000 (antes: 0)
  });
});

/**
 * Achado da auditoria: o PUT recalculava `valorPago` e gravava o `status` recebido sem
 * consultar o ledger. Marcar "Pago" uma despesa com pagamento parcial gravava valorPago
 * cheio enquanto GET /pagamentos seguia respondendo saldoPendente > 0 — e o saldo
 * restante EVAPORAVA do fluxo de caixa: deixava de ser projetado (o filtro exclui
 * 'Pago') e nunca entrava como realizado (o realizado simples exige `pagamentos: none`).
 */
describe('Parciais — o ledger manda no status', () => {
  beforeAll(async () => { await getApp(); });
  afterAll(async () => { await closeAll(); });
  beforeEach(async () => { await resetDb(); });

  async function ctx() {
    const seed = await seedSimples();
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);
    return { app, headers: { authorization: `Bearer ${token}` }, emp: seed.empresa.id };
  }

  it('PUT não marca "Pago" despesa com pagamento parcial; fluxo de caixa não perde o saldo', async () => {
    const { app, headers, emp } = await ctx();
    const d = (await app.inject({ method: 'POST', url: '/despesas', headers, payload: { empresaId: emp, categoria: 'Fixas', descricao: 'Fornecedor', dataVencimento: '2026-06-10', dataPrevistaPagamento: '2026-06-10', valor: 10000, status: 'Pendente' } })).json();
    await app.inject({ method: 'POST', url: `/despesas/${d.id}/pagamentos`, headers, payload: { valor: 4000, data: '2026-06-12' } });

    const r = await app.inject({ method: 'PUT', url: `/despesas/${d.id}`, headers, payload: { status: 'Pago' } });
    expect(r.statusCode).toBe(409);
    expect(r.json().code).toBe('use_ledger_pagamentos');

    const hist = (await app.inject({ method: 'GET', url: `/despesas/${d.id}/pagamentos`, headers })).json();
    expect(hist.saldoPendente).toBe(6000);
    const f = (await app.inject({ method: 'GET', url: `/financeiro/fluxo-caixa?empresaId=${emp}&periodo=ano`, headers })).json();
    expect(f.totais.saidasRealizadas).toBe(4000);
    expect(f.totais.saidasPrevistas).toBe(6000); // antes: sumia
  });

  it('PUT não reduz o valor abaixo do que já foi pago', async () => {
    const { app, headers, emp } = await ctx();
    const d = (await app.inject({ method: 'POST', url: '/despesas', headers, payload: { empresaId: emp, categoria: 'Fixas', descricao: 'X', dataVencimento: '2026-06-10', valor: 10000, status: 'Pendente' } })).json();
    await app.inject({ method: 'POST', url: `/despesas/${d.id}/pagamentos`, headers, payload: { valor: 4000, data: '2026-06-12' } });

    const r = await app.inject({ method: 'PUT', url: `/despesas/${d.id}`, headers, payload: { valor: 1000 } });
    expect(r.statusCode).toBe(409);
    expect(r.json().code).toBe('valor_menor_que_pago');
  });

  it('receita com recebimento parcial: mesmo comportamento', async () => {
    const { app, headers, emp } = await ctx();
    const rec = (await app.inject({ method: 'POST', url: '/receitas', headers, payload: { empresaId: emp, categoria: 'Vendas', descricao: 'Cliente', data: '2026-06-10', valor: 5000, status: 'Pendente' } })).json();
    await app.inject({ method: 'POST', url: `/receitas/${rec.id}/recebimentos`, headers, payload: { valor: 3000, data: '2026-06-12' } });

    const r = await app.inject({ method: 'PUT', url: `/receitas/${rec.id}`, headers, payload: { status: 'Recebida' } });
    expect(r.statusCode).toBe(409);
    expect(r.json().code).toBe('use_ledger_recebimentos');
  });

  it('quitação direta por PUT continua valendo quando NÃO há ledger', async () => {
    const { app, headers, emp } = await ctx();
    const d = (await app.inject({ method: 'POST', url: '/despesas', headers, payload: { empresaId: emp, categoria: 'Fixas', descricao: 'Sem ledger', dataVencimento: '2026-06-10', valor: 800, status: 'Pendente' } })).json();
    const r = await app.inject({ method: 'PUT', url: `/despesas/${d.id}`, headers, payload: { status: 'Pago' } });
    expect(r.statusCode).toBe(200);
    expect(r.json().status).toBe('Pago');
    expect(Number(r.json().valorPago)).toBe(800);
  });
});
