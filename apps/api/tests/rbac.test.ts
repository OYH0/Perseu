import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { getApp, getPrisma, resetDb, seedSimples, login, closeAll } from './helpers';

describe('RBAC + isolamento multi-tenant (§1.1, §1.2, §19.1)', () => {
  beforeAll(async () => {
    await getApp();
  });
  afterAll(async () => {
    await closeAll();
  });
  beforeEach(async () => {
    await resetDb();
  });

  it('staff → /admin/usuarios retorna 403', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const token = await login(seed.staff.email, seed.staff.senha);
    const res = await app.inject({
      method: 'GET',
      url: '/admin/usuarios',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(403);
  });

  it('admin → /admin/usuarios retorna 200', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const token = await login(seed.admin.email, seed.admin.senha);
    const res = await app.inject({
      method: 'GET',
      url: '/admin/usuarios',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(200);
    expect(Array.isArray(res.json())).toBe(true);
  });

  it('usuário não vê dados de empresa que não pertence (despesas)', async () => {
    const seed = await seedSimples();
    const p = getPrisma();
    // Despesa só na empresaB onde admin NÃO tem acesso
    await p.despesa.create({
      data: {
        empresaId: seed.empresaB.id,
        descricao: 'Sigilosa B',
        categoria: 'Fixas',
        dataVencimento: new Date('2026-05-01'),
        valor: 999.99,
        status: 'Pago',
      },
    });

    const app = await getApp();
    const tokenAdmin = await login(seed.admin.email, seed.admin.senha);

    // tenta forçar empresaId da empresa B no querystring
    const res = await app.inject({
      method: 'GET',
      url: `/despesas?empresaId=${seed.empresaB.id}`,
      headers: { authorization: `Bearer ${tokenAdmin}` },
    });
    expect(res.statusCode).toBe(403);
  });

  it('master vê dados de ambas empresas', async () => {
    const seed = await seedSimples();
    const p = getPrisma();
    await p.despesa.create({
      data: {
        empresaId: seed.empresa.id,
        descricao: 'A',
        categoria: 'Fixas',
        dataVencimento: new Date(),
        valor: 100,
        status: 'Pendente',
      },
    });
    await p.despesa.create({
      data: {
        empresaId: seed.empresaB.id,
        descricao: 'B',
        categoria: 'Fixas',
        dataVencimento: new Date(),
        valor: 200,
        status: 'Pendente',
      },
    });
    const app = await getApp();
    const tokenMaster = await login(seed.master.email, seed.master.senha);

    const resA = await app.inject({
      method: 'GET',
      url: `/despesas?empresaId=${seed.empresa.id}`,
      headers: { authorization: `Bearer ${tokenMaster}` },
    });
    const resB = await app.inject({
      method: 'GET',
      url: `/despesas?empresaId=${seed.empresaB.id}`,
      headers: { authorization: `Bearer ${tokenMaster}` },
    });
    expect(resA.statusCode).toBe(200);
    expect(resB.statusCode).toBe(200);
    expect(resA.json().data).toHaveLength(1);
    expect(resB.json().data).toHaveLength(1);
  });

  it('staff NÃO recebe salario na listagem de RH (§17.2 / §21.3)', async () => {
    const seed = await seedSimples();
    const p = getPrisma();
    // RBAC por módulo: para LISTAR RH o staff precisa do módulo 'rh' (visualizar).
    // O mascaramento de salário continua sendo a regra fina por PAPEL (staff não vê).
    await p.usuarioEmpresa.updateMany({
      where: { usuarioId: seed.staff.id, empresaId: seed.empresa.id },
      data: { permissoes: [{ modulo: 'estoque', acoes: ['visualizar', 'criar'] }, { modulo: 'rh', acoes: ['visualizar'] }] },
    });
    await p.funcionario.create({
      data: {
        empresaId: seed.empresa.id,
        unidadeId: seed.unidade.id,
        nome: 'Joao',
        cargo: 'Cozinha',
        status: 'Ativo',
        salario: 5000,
        dataAdmissao: new Date('2025-01-01'),
      },
    });

    const app = await getApp();
    const tokenStaff = await login(seed.staff.email, seed.staff.senha);
    const res = await app.inject({
      method: 'GET',
      url: `/rh/funcionarios?empresaId=${seed.empresa.id}`,
      headers: { authorization: `Bearer ${tokenStaff}` },
    });
    expect(res.statusCode).toBe(200);
    const data = res.json().data;
    expect(data).toHaveLength(1);
    expect(data[0]).not.toHaveProperty('salario');
  });

  it('master RECEBE salario na listagem de RH', async () => {
    const seed = await seedSimples();
    const p = getPrisma();
    await p.funcionario.create({
      data: {
        empresaId: seed.empresa.id,
        unidadeId: seed.unidade.id,
        nome: 'Joao',
        cargo: 'Cozinha',
        status: 'Ativo',
        salario: 5000,
        dataAdmissao: new Date('2025-01-01'),
      },
    });

    const app = await getApp();
    const tokenMaster = await login(seed.master.email, seed.master.senha);
    const res = await app.inject({
      method: 'GET',
      url: `/rh/funcionarios?empresaId=${seed.empresa.id}`,
      headers: { authorization: `Bearer ${tokenMaster}` },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data[0].salario).toBeDefined();
  });

  it('staff não pode criar convite de usuário (§19.2)', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const token = await login(seed.staff.email, seed.staff.senha);
    const res = await app.inject({
      method: 'POST',
      url: '/convites',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        email: 'novo@test.com',
        papel: 'staff',
        empresaId: seed.empresa.id,
        permissoes: [],
      },
    });
    expect(res.statusCode).toBe(403);
  });
});
