import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { getApp, getPrisma, resetDb, seedSimples, login, closeAll } from './helpers';

/**
 * Fase 5 — Isolamento multiempresa.
 * Um admin vinculado SÓ à empresa A não pode ver dados da empresa B,
 * mesmo listando SEM passar empresaId (bug de vazamento corrigido).
 */
describe('Isolamento multiempresa', () => {
  beforeAll(async () => { await getApp(); });
  afterAll(async () => { await closeAll(); });
  beforeEach(async () => { await resetDb(); });

  async function semearDuasEmpresas() {
    const seed = await seedSimples(); // admin/staff vinculados só à empresa A; master às duas
    const p = getPrisma();
    // Cliente, fornecedor, funcionário, receita em CADA empresa
    await p.cliente.createMany({ data: [
      { empresaId: seed.empresa.id, nome: 'Cliente A', segmento: 'PF' },
      { empresaId: seed.empresaB.id, nome: 'Cliente B', segmento: 'PF' },
    ] });
    await p.fornecedor.createMany({ data: [
      { empresaId: seed.empresa.id, nome: 'Fornec A', categoria: 'Carnes' },
      { empresaId: seed.empresaB.id, nome: 'Fornec B', categoria: 'Carnes' },
    ] });
    await p.receita.createMany({ data: [
      { empresaId: seed.empresa.id, descricao: 'Receita A', categoria: 'Vendas', data: new Date(), valor: 100, status: 'Pendente' },
      { empresaId: seed.empresaB.id, descricao: 'Receita B', categoria: 'Vendas', data: new Date(), valor: 200, status: 'Pendente' },
    ] });
    return seed;
  }

  it('admin de 1 empresa, SEM empresaId, NÃO vê dados da outra (clientes)', async () => {
    const seed = await semearDuasEmpresas();
    const app = await getApp();
    const token = await login(seed.admin.email, seed.admin.senha); // admin só da empresa A

    const res = await app.inject({ method: 'GET', url: '/clientes?pageSize=100', headers: { authorization: `Bearer ${token}` } });
    const empresas = new Set(res.json().data.map((c: { empresaId: string }) => c.empresaId));
    expect(empresas.size).toBe(1);
    expect([...empresas][0]).toBe(seed.empresa.id);
  });

  it('admin de 1 empresa, SEM empresaId, NÃO vê fornecedores/receitas da outra', async () => {
    const seed = await semearDuasEmpresas();
    const app = await getApp();
    const token = await login(seed.admin.email, seed.admin.senha);

    const forn = await app.inject({ method: 'GET', url: '/fornecedores?pageSize=100', headers: { authorization: `Bearer ${token}` } });
    expect(new Set(forn.json().data.map((f: { empresaId: string }) => f.empresaId)).size).toBe(1);

    const rec = await app.inject({ method: 'GET', url: '/receitas?pageSize=100', headers: { authorization: `Bearer ${token}` } });
    expect(rec.json().data.every((r: { empresaId: string }) => r.empresaId === seed.empresa.id)).toBe(true);
  });

  it('admin NÃO acessa dados de empresa específica que não é dele (empresaId da B)', async () => {
    const seed = await semearDuasEmpresas();
    const app = await getApp();
    const token = await login(seed.admin.email, seed.admin.senha);

    const res = await app.inject({ method: 'GET', url: `/clientes?empresaId=${seed.empresaB.id}&pageSize=100`, headers: { authorization: `Bearer ${token}` } });
    // pediu a empresa B (não é dele): 403 (rejeitado) OU lista vazia — nunca dados da B
    if (res.statusCode === 200) {
      expect(res.json().data.length).toBe(0);
    } else {
      expect(res.statusCode).toBe(403);
    }
  });

  it('MASTER (2 empresas), SEM empresaId, vê dados das DUAS', async () => {
    const seed = await semearDuasEmpresas();
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);

    const res = await app.inject({ method: 'GET', url: '/clientes?pageSize=100', headers: { authorization: `Bearer ${token}` } });
    const empresas = new Set(res.json().data.map((c: { empresaId: string }) => c.empresaId));
    expect(empresas.size).toBe(2);
  });

  /* ─── Regressão P0 (#auditoria Fase 1) ──────────────────────────────── */

  async function criarItens() {
    const p = getPrisma();
    const seed = await seedSimples();
    await p.itemEstoque.createMany({ data: [
      { empresaId: seed.empresa.id, tipoEstoque: 'camara-fria', nome: 'Item A', categoria: 'X', quantidadeAtual: 10, quantidadeMinima: 1, custoUnitario: 5 },
      { empresaId: seed.empresaB.id, tipoEstoque: 'camara-fria', nome: 'Item B', categoria: 'X', quantidadeAtual: 10, quantidadeMinima: 1, custoUnitario: 5 },
    ] });
    return seed;
  }

  it('ESTOQUE /itens: admin SEM empresaId NÃO vê itens da outra empresa', async () => {
    const seed = await criarItens();
    const app = await getApp();
    const token = await login(seed.admin.email, seed.admin.senha);

    const res = await app.inject({ method: 'GET', url: '/estoque/itens?pageSize=100', headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(200);
    const empresas = new Set(res.json().data.map((i: { empresaId: string }) => i.empresaId));
    expect(empresas.size).toBe(1);
    expect([...empresas][0]).toBe(seed.empresa.id);
  });

  it('ESTOQUE /itens: master (grupo) SEM empresaId vê as DUAS empresas', async () => {
    const seed = await criarItens();
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);

    const res = await app.inject({ method: 'GET', url: '/estoque/itens?pageSize=100', headers: { authorization: `Bearer ${token}` } });
    expect(new Set(res.json().data.map((i: { empresaId: string }) => i.empresaId)).size).toBe(2);
  });

  it('ESTOQUE /ajustes: admin SEM empresaId NÃO vê ajustes da outra empresa', async () => {
    const seed = await seedSimples();
    const p = getPrisma();
    const itemA = await p.itemEstoque.create({ data: { empresaId: seed.empresa.id, tipoEstoque: 'camara-fria', nome: 'Item A', categoria: 'X', quantidadeAtual: 50, quantidadeMinima: 1, custoUnitario: 5 } });
    const itemB = await p.itemEstoque.create({ data: { empresaId: seed.empresaB.id, tipoEstoque: 'camara-fria', nome: 'Item B', categoria: 'X', quantidadeAtual: 50, quantidadeMinima: 1, custoUnitario: 5 } });
    const app = await getApp();
    const adminTk = await login(seed.admin.email, seed.admin.senha);
    const masterTk = await login(seed.master.email, seed.master.senha); // pertence a A e B

    await app.inject({ method: 'POST', url: '/estoque/ajustes', headers: { authorization: `Bearer ${adminTk}` }, payload: { itemId: itemA.id, tipo: 'saida', motivo: 'perda', quantidade: 1, justificativa: 'teste A' } });
    await app.inject({ method: 'POST', url: '/estoque/ajustes', headers: { authorization: `Bearer ${masterTk}` }, payload: { itemId: itemB.id, tipo: 'saida', motivo: 'perda', quantidade: 1, justificativa: 'teste B' } });

    const fila = await app.inject({ method: 'GET', url: '/estoque/ajustes', headers: { authorization: `Bearer ${adminTk}` } });
    expect(fila.statusCode).toBe(200);
    const itemIds = new Set((fila.json() as { item: { id: string } }[]).map((m) => m.item.id));
    expect(itemIds.has(itemA.id)).toBe(true);
    expect(itemIds.has(itemB.id)).toBe(false);
  });

  it('RELATÓRIO consolidado do grupo: master NÃO soma empresa de OUTRO grupo', async () => {
    const seed = await semearDuasEmpresas(); // receitas A=100, B=200 no mês
    const p = getPrisma();
    const empresaC = await p.empresa.create({ data: { nome: 'Empresa C (outro grupo)' } });
    await p.receita.create({ data: { empresaId: empresaC.id, descricao: 'Receita C', categoria: 'Vendas', data: new Date(), valor: 999, status: 'Pendente' } });

    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);
    const res = await app.inject({ method: 'GET', url: '/relatorios/consolidado?grupo=true&periodo=mes', headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(200);
    // 100 + 200 do grupo do master; JAMAIS os 999 da empresa C de outro grupo.
    expect(res.json().kpis.totalReceitas).toBe(300);
  });

  it('DASHBOARD: admin NÃO acessa kpis da empresa B (403)', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const token = await login(seed.admin.email, seed.admin.senha);
    const res = await app.inject({ method: 'GET', url: `/dashboard/kpis?empresaId=${seed.empresaB.id}&periodo=mes`, headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(403);
  });

  it('DASHBOARD: master NÃO acessa kpis de empresa fora do seu grupo (403)', async () => {
    const seed = await seedSimples();
    const p = getPrisma();
    const empresaC = await p.empresa.create({ data: { nome: 'Empresa C (outro grupo)' } });
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);
    const res = await app.inject({ method: 'GET', url: `/dashboard/kpis?empresaId=${empresaC.id}&periodo=mes`, headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(403);
  });

  it('EXPORT receitas SEM empresaId responde PDF sem erro (escopo aplicado)', async () => {
    const seed = await semearDuasEmpresas();
    const app = await getApp();
    const token = await login(seed.admin.email, seed.admin.senha);
    const res = await app.inject({ method: 'GET', url: '/export/receitas.pdf', headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('application/pdf');
  });
});
