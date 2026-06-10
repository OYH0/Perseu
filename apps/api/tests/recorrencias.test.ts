import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { getApp, getPrisma, resetDb, seedSimples, login, closeAll } from './helpers';
import { rodarRecorrencias } from '../src/jobs/recorrencias.worker';

/**
 * AUTO Fase B — Recorrências financeiras.
 * O worker gera despesa/receita quando a data chega e avança para o próximo mês.
 */
describe('Recorrências financeiras', () => {
  beforeAll(async () => { await getApp(); });
  afterAll(async () => { await closeAll(); });
  beforeEach(async () => { await resetDb(); });

  it('CRUD: cria recorrência com proximaGeracao calculada', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);
    const res = await app.inject({
      method: 'POST', url: '/recorrencias',
      headers: { authorization: `Bearer ${token}` },
      payload: { empresaId: seed.empresa.id, tipo: 'despesa', descricao: 'Aluguel', categoria: 'Fixas', valor: 2500, diaVencimento: 10 },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().proximaGeracao).toBeTruthy();
  });

  it('worker gera DESPESA quando proximaGeracao chegou e avança 1 mês', async () => {
    const seed = await seedSimples();
    const p = getPrisma();
    const ontem = new Date(); ontem.setDate(ontem.getDate() - 1);
    const rec = await p.recorrenciaFinanceira.create({
      data: { empresaId: seed.empresa.id, tipo: 'despesa', descricao: 'Energia', categoria: 'Fixas', valor: 800, diaVencimento: 5, ativa: true, proximaGeracao: ontem },
    });

    const r = await rodarRecorrencias(new Date());
    expect(r.gerados).toBeGreaterThanOrEqual(1);

    const despesas = await p.despesa.findMany({ where: { empresaId: seed.empresa.id, descricao: 'Energia' } });
    expect(despesas.length).toBe(1);
    expect(Number(despesas[0]!.valor)).toBe(800);

    // proximaGeracao avançou para o futuro
    const atualizada = await p.recorrenciaFinanceira.findUnique({ where: { id: rec.id } });
    expect(atualizada!.proximaGeracao.getTime()).toBeGreaterThan(new Date().getTime());
  });

  it('worker NÃO gera se a data ainda não chegou', async () => {
    const seed = await seedSimples();
    const p = getPrisma();
    const futuro = new Date(); futuro.setMonth(futuro.getMonth() + 1);
    await p.recorrenciaFinanceira.create({
      data: { empresaId: seed.empresa.id, tipo: 'receita', descricao: 'Mensalidade', categoria: 'Vendas', valor: 1000, diaVencimento: 15, ativa: true, proximaGeracao: futuro },
    });
    const r = await rodarRecorrencias(new Date());
    const receitas = await p.receita.findMany({ where: { descricao: 'Mensalidade' } });
    expect(receitas.length).toBe(0);
    void r;
  });

  it('worker ignora recorrência inativa', async () => {
    const seed = await seedSimples();
    const p = getPrisma();
    const ontem = new Date(); ontem.setDate(ontem.getDate() - 1);
    await p.recorrenciaFinanceira.create({
      data: { empresaId: seed.empresa.id, tipo: 'despesa', descricao: 'Inativa', categoria: 'Fixas', valor: 100, diaVencimento: 1, ativa: false, proximaGeracao: ontem },
    });
    await rodarRecorrencias(new Date());
    const d = await p.despesa.findMany({ where: { descricao: 'Inativa' } });
    expect(d.length).toBe(0);
  });

  it('rodar duas vezes não duplica (idempotente após avançar a data)', async () => {
    const seed = await seedSimples();
    const p = getPrisma();
    const ontem = new Date(); ontem.setDate(ontem.getDate() - 1);
    await p.recorrenciaFinanceira.create({
      data: { empresaId: seed.empresa.id, tipo: 'despesa', descricao: 'Internet', categoria: 'Fixas', valor: 200, diaVencimento: 8, ativa: true, proximaGeracao: ontem },
    });
    await rodarRecorrencias(new Date());
    await rodarRecorrencias(new Date()); // segunda passada não deve gerar de novo
    const d = await p.despesa.findMany({ where: { descricao: 'Internet' } });
    expect(d.length).toBe(1);
  });

  it('staff não pode criar recorrência (403)', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const token = await login(seed.staff.email, seed.staff.senha);
    const res = await app.inject({
      method: 'POST', url: '/recorrencias',
      headers: { authorization: `Bearer ${token}` },
      payload: { empresaId: seed.empresa.id, tipo: 'despesa', descricao: 'X', categoria: 'Fixas', valor: 10, diaVencimento: 1 },
    });
    expect(res.statusCode).toBe(403);
  });
});
