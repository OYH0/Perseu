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
});
