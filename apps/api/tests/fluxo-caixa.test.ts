import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { getApp, resetDb, seedSimples, login, closeAll } from './helpers';

/**
 * Sprint 2 — Fluxo de Caixa: projeta entradas/saídas (previsto × realizado) com
 * saldo acumulado. Vencimento NÃO vira previsão: item sem dataPrevista fica fora.
 */
describe('Fluxo de Caixa', () => {
  beforeAll(async () => { await getApp(); });
  afterAll(async () => { await closeAll(); });
  beforeEach(async () => { await resetDb(); });

  it('projeta previsto x realizado, saldo acumulado e ignora item sem previsão', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);
    const headers = { authorization: `Bearer ${token}` };
    const emp = seed.empresa.id;

    // Entradas
    await app.inject({ method: 'POST', url: '/receitas', headers, payload: { empresaId: emp, categoria: 'Vendas', descricao: 'Recebida', data: '2026-06-10', valor: 20000, status: 'Recebida' } }); // realizada @06-10
    await app.inject({ method: 'POST', url: '/receitas', headers, payload: { empresaId: emp, categoria: 'Vendas', descricao: 'Prev', data: '2026-06-01', valor: 5000, status: 'Pendente', dataPrevistaRecebimento: '2026-06-15' } }); // prevista @06-15
    // Saídas
    await app.inject({ method: 'POST', url: '/despesas', headers, payload: { empresaId: emp, categoria: 'Fixas', descricao: 'Paga', dataVencimento: '2026-06-05', valor: 1000, status: 'Pago', juros: 100 } }); // realizada @06-05, valorPago 1100
    await app.inject({ method: 'POST', url: '/despesas', headers, payload: { empresaId: emp, categoria: 'Fixas', descricao: 'PrevD', dataVencimento: '2026-06-20', valor: 15000, status: 'Pendente', dataPrevistaPagamento: '2026-06-12' } }); // prevista @06-12
    await app.inject({ method: 'POST', url: '/despesas', headers, payload: { empresaId: emp, categoria: 'Fixas', descricao: 'SemPrev', dataVencimento: '2026-06-25', valor: 999, status: 'Pendente' } }); // SEM previsão → fora

    const res = await app.inject({ method: 'GET', url: `/financeiro/fluxo-caixa?empresaId=${emp}&periodo=ano&saldoInicial=1000`, headers });
    expect(res.statusCode).toBe(200);
    const f = res.json();

    expect(f.totais.entradasRealizadas).toBe(20000);
    expect(f.totais.entradasPrevistas).toBe(5000);
    expect(f.totais.saidasRealizadas).toBe(1100); // valorPago (com juros)
    expect(f.totais.saidasPrevistas).toBe(15000); // 'SemPrev' (999) NÃO entra
    expect(f.totais.saldoPrevisto).toBe(9900); // 1000 + 20000 + 5000 − 15000 − 1100

    // Timeline: 4 dias com movimento, saldo acumulado fecha no saldoPrevisto
    expect(f.dias).toHaveLength(4);
    expect(f.dias[f.dias.length - 1].saldoAcumulado).toBe(9900);
    expect(f.dias[0].data).toBe('2026-06-05'); // ordenado por data
  });

  it('exige empresaId e bloqueia empresa fora do escopo', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const token = await login(seed.admin.email, seed.admin.senha); // admin só da empresa A
    const headers = { authorization: `Bearer ${token}` };
    const semEmp = await app.inject({ method: 'GET', url: '/financeiro/fluxo-caixa?periodo=mes', headers });
    expect(semEmp.statusCode).toBe(400);
    const outra = await app.inject({ method: 'GET', url: `/financeiro/fluxo-caixa?empresaId=${seed.empresaB.id}&periodo=mes`, headers });
    expect(outra.statusCode).toBe(403);
  });
});
