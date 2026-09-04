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

/**
 * Isolamento entre GRUPOS (tenants) — ADR-009/013.
 *
 * O bloco acima cobre admin × empresa dentro do mesmo grupo. Estes casos cobrem o
 * buraco que passou despercebido: o MASTER de um tenant enxergando OUTRO tenant.
 * Era real — `/admin/usuarios` devolvia os usuários de todos os grupos e
 * `/despesas` as contas a pagar de todos — porque essas rotas faziam o escopo à
 * mão (`papel === 'master' ? undefined`) em vez de usar `escopoEmpresa`.
 * Master é dono do GRUPO; quem enxerga a plataforma inteira é só o DEV.
 */
describe('Isolamento entre grupos (master não enxerga outro tenant)', () => {
  beforeAll(async () => { await getApp(); });
  afterAll(async () => { await closeAll(); });
  beforeEach(async () => { await resetDb(); });

  /** Cria um tenant vizinho completo: empresa, loja, usuário e despesa. */
  async function semearTenantVizinho() {
    const p = getPrisma();
    const empresaC = await p.empresa.create({ data: { nome: 'Empresa C (outro tenant)' } });
    await p.unidade.create({ data: { empresaId: empresaC.id, nome: 'Loja C', codigo: 'C1', cidade: 'Recife' } });
    await p.usuario.create({
      data: {
        nome: 'Master do Tenant C',
        email: `master-c-${Date.now()}@outrotenant.test`,
        senhaHash: 'x',
        empresas: { create: [{ empresaId: empresaC.id, papel: 'master', permissoes: [] }] },
      },
    });
    await p.despesa.create({
      data: { empresaId: empresaC.id, descricao: 'Aluguel do concorrente', categoria: 'Fixas', dataVencimento: new Date(), valor: 9999, status: 'Pendente' },
    });
    return empresaC;
  }

  it('/admin/usuarios: master NÃO vê usuários de outro tenant', async () => {
    const seed = await seedSimples();
    const empresaC = await semearTenantVizinho();
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);

    const res = await app.inject({ method: 'GET', url: '/admin/usuarios', headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(200);
    const empresasVistas = new Set(
      (res.json() as { empresas: { id: string }[] }[]).flatMap((u) => u.empresas.map((e) => e.id)),
    );
    expect(empresasVistas.has(seed.empresa.id)).toBe(true);
    expect(empresasVistas.has(empresaC.id)).toBe(false);
  });

  it('/admin/usuarios: os VÍNCULOS mostrados são só os do escopo do ator', async () => {
    // O `where` já limitava QUAIS usuários aparecem, mas o include trazia todos os
    // vínculos de cada um: um consultor com acesso a dois tenants expunha, para o admin
    // de um, a empresa do outro, o papel dele lá e a matriz de permissões.
    const seed = await seedSimples();
    const p = getPrisma();
    const empresaC = await p.empresa.create({ data: { nome: 'Empresa C (outro tenant)' } });
    await p.usuario.create({
      data: {
        nome: 'Consultor Compartilhado', email: `consultor-${Date.now()}@test.com`, senhaHash: 'x',
        empresas: { create: [
          { empresaId: seed.empresa.id, papel: 'admin', permissoes: [] },
          { empresaId: empresaC.id, papel: 'master', permissoes: [] },
        ] },
      },
    });
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);

    const res = await app.inject({ method: 'GET', url: '/admin/usuarios', headers: { authorization: `Bearer ${token}` } });
    const consultor = (res.json() as { nome: string; empresas: { id: string }[] }[]).find((u) => u.nome === 'Consultor Compartilhado');
    expect(consultor).toBeDefined();
    expect(consultor!.empresas.map((e) => e.id)).toEqual([seed.empresa.id]);
  });

  it('/admin/estrutura: os KPIs contam só o próprio tenant', async () => {
    const seed = await seedSimples();
    await semearTenantVizinho(); // + 1 empresa, 1 usuário master e 1 despesa alheios
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);

    const res = await app.inject({ method: 'GET', url: '/admin/estrutura', headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(200);
    const { kpis } = res.json() as { kpis: { totalUsuarios: number; masters: number } };
    // seedSimples cria master/admin/staff; o tenant vizinho tem 1 master que NÃO conta.
    expect(kpis.totalUsuarios).toBe(3);
    expect(kpis.masters).toBe(2); // master de seedSimples está nas 2 empresas do grupo
  });

  it('/admin/estrutura: master NÃO vê a empresa de outro tenant', async () => {
    const seed = await seedSimples();
    const empresaC = await semearTenantVizinho();
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);

    const res = await app.inject({ method: 'GET', url: '/admin/estrutura', headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(200);
    const ids = new Set((res.json().empresas as { id: string }[]).map((e) => e.id));
    expect(ids.has(seed.empresa.id)).toBe(true);
    expect(ids.has(empresaC.id)).toBe(false);
  });

  it('/empresas: master NÃO lista empresa de outro tenant', async () => {
    const seed = await seedSimples();
    const empresaC = await semearTenantVizinho();
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);

    const res = await app.inject({ method: 'GET', url: '/empresas', headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(200);
    const ids = new Set((res.json() as { id: string }[]).map((e) => e.id));
    expect(ids.has(seed.empresa.id)).toBe(true);
    expect(ids.has(empresaC.id)).toBe(false);
  });

  it('/empresas/:id/unidades: master NÃO lê as lojas de outro tenant (403)', async () => {
    const seed = await seedSimples();
    const empresaC = await semearTenantVizinho();
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);

    const res = await app.inject({ method: 'GET', url: `/empresas/${empresaC.id}/unidades`, headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(403);
  });

  it('/despesas SEM filtro: master NÃO vê contas de outro tenant', async () => {
    const seed = await seedSimples();
    const empresaC = await semearTenantVizinho();
    const p = getPrisma();
    await p.despesa.create({
      data: { empresaId: seed.empresa.id, descricao: 'Aluguel próprio', categoria: 'Fixas', dataVencimento: new Date(), valor: 100, status: 'Pendente' },
    });
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);

    const res = await app.inject({ method: 'GET', url: '/despesas', headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(200);
    const empresas = new Set((res.json().data as { empresaId: string }[]).map((d) => d.empresaId));
    expect(empresas.has(seed.empresa.id)).toBe(true);
    expect(empresas.has(empresaC.id)).toBe(false);
  });

  it('/despesas?empresaId=<outro tenant>: 403', async () => {
    const seed = await seedSimples();
    const empresaC = await semearTenantVizinho();
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);

    const res = await app.inject({ method: 'GET', url: `/despesas?empresaId=${empresaC.id}`, headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(403);
  });

  it('/despesas/kpis?empresaId=<outro tenant>: 403 (não entrega os totais alheios)', async () => {
    const seed = await seedSimples();
    const empresaC = await semearTenantVizinho();
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);

    const res = await app.inject({ method: 'GET', url: `/despesas/kpis?empresaId=${empresaC.id}&periodo=mes`, headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(403);
  });
});

/**
 * Estoque × tenant vizinho — ADR-019 aplicado às rotas por :id.
 *
 * Estas rotas não escopavam nada: bastava ter um token válido de QUALQUER tenant
 * e o id do recurso. As de escrita eram as piores (mover estoque e apagar item de
 * outro grupo). Descoberto ao corrigir o 500 do /estoque/resumo.
 */
describe('Estoque: rotas por id não atravessam tenant', () => {
  beforeAll(async () => { await getApp(); });
  afterAll(async () => { await closeAll(); });
  beforeEach(async () => { await resetDb(); });

  /** Item de estoque num tenant vizinho, com uma movimentação no ledger. */
  async function itemDoVizinho() {
    const p = getPrisma();
    const empresaC = await p.empresa.create({ data: { nome: 'Empresa C (outro tenant)' } });
    const item = await p.itemEstoque.create({
      data: {
        empresaId: empresaC.id, nome: 'Picanha do vizinho', tipoEstoque: 'camara-fria',
        categoria: 'Carnes', quantidadeAtual: 10, quantidadeMinima: 2,
        custoUnitario: 50, codigoQr: `QR-VIZINHO-${Date.now()}`,
      },
    });
    await p.movimentacaoEstoque.create({
      data: { itemId: item.id, tipo: 'entrada', quantidade: 10, motivo: 'Compra', responsavel: 'Seed' },
    });
    return { empresaC, item };
  }

  it('GET /estoque/resumo SEM empresaId responde 400, não 500', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);
    const res = await app.inject({ method: 'GET', url: '/estoque/resumo', headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(400);
  });

  it('GET /estoque/itens/:id/historico de item alheio → 403', async () => {
    const seed = await seedSimples();
    const { item } = await itemDoVizinho();
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);
    const res = await app.inject({ method: 'GET', url: `/estoque/itens/${item.id}/historico`, headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(403);
  });

  it('GET /estoque/itens/:id/extrato de item alheio → 403', async () => {
    const seed = await seedSimples();
    const { item } = await itemDoVizinho();
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);
    const res = await app.inject({ method: 'GET', url: `/estoque/itens/${item.id}/extrato`, headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(403);
  });

  it('GET /estoque/itens/qr/:codigo de item alheio → 404 (não confirma o QR)', async () => {
    const seed = await seedSimples();
    const { item } = await itemDoVizinho();
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);
    const res = await app.inject({ method: 'GET', url: `/estoque/itens/qr/${item.codigoQr}`, headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(404);
  });

  it('DELETE /estoque/itens/:id de item alheio → 403 e o item continua vivo', async () => {
    const seed = await seedSimples();
    const { item } = await itemDoVizinho();
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);
    const res = await app.inject({ method: 'DELETE', url: `/estoque/itens/${item.id}`, headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(403);
    const depois = await getPrisma().itemEstoque.findUnique({ where: { id: item.id } });
    expect(depois?.deletedAt).toBeNull();
  });

  it('POST /estoque/movimentacoes em item alheio → 403 e a quantidade não muda', async () => {
    const seed = await seedSimples();
    const { item } = await itemDoVizinho();
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);
    const res = await app.inject({
      method: 'POST', url: '/estoque/movimentacoes', headers: { authorization: `Bearer ${token}` },
      payload: { itemId: item.id, tipo: 'saida', quantidade: 5, motivo: 'Sumiço', data: new Date().toISOString(), responsavel: 'Invasor' },
    });
    expect(res.statusCode).toBe(403);
    const depois = await getPrisma().itemEstoque.findUnique({ where: { id: item.id } });
    expect(Number(depois?.quantidadeAtual)).toBe(10);
  });

  it('GET /estoque/descongelamento SEM empresaId não traz o do vizinho', async () => {
    const seed = await seedSimples();
    const { item } = await itemDoVizinho();
    const p = getPrisma();
    await p.descongelamento.create({
      data: { itemId: item.id, quantidade: 2, unidadeCodigo: 'C1', status: 'Descongelando' },
    });
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);
    const res = await app.inject({ method: 'GET', url: '/estoque/descongelamento', headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toHaveLength(0);
  });
});

/**
 * Varredura dos demais módulos (ADR-019, terceira leva).
 *
 * Mesmo padrão do estoque: rota por :id que confia no id e nunca confere de quem
 * é o recurso. As de DELETE eram destrutivas cross-tenant — daí cada caso aqui
 * asserir o EFEITO no banco, não só o status.
 */
describe('Rotas por id em outros módulos não atravessam tenant', () => {
  beforeAll(async () => { await getApp(); });
  afterAll(async () => { await closeAll(); });
  beforeEach(async () => { await resetDb(); });

  async function tenantVizinho() {
    const p = getPrisma();
    const empresaC = await p.empresa.create({ data: { nome: 'Empresa C (outro tenant)' } });
    return { p, empresaC };
  }

  it('DELETE /clientes/:id alheio → 403 e o cliente continua vivo', async () => {
    const seed = await seedSimples();
    const { p, empresaC } = await tenantVizinho();
    const cliente = await p.cliente.create({ data: { empresaId: empresaC.id, nome: 'Cliente do vizinho', segmento: 'PF' } });
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);
    const res = await app.inject({ method: 'DELETE', url: `/clientes/${cliente.id}`, headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(403);
    expect((await p.cliente.findUnique({ where: { id: cliente.id } }))?.deletedAt).toBeNull();
  });

  it('DELETE /fornecedores/:id alheio → 403', async () => {
    const seed = await seedSimples();
    const { p, empresaC } = await tenantVizinho();
    const f = await p.fornecedor.create({ data: { empresaId: empresaC.id, nome: 'Fornec do vizinho', categoria: 'X' } });
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);
    const res = await app.inject({ method: 'DELETE', url: `/fornecedores/${f.id}`, headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(403);
    expect((await p.fornecedor.findUnique({ where: { id: f.id } }))?.deletedAt).toBeNull();
  });

  it('DELETE /receitas/:id alheia → 403 e a receita continua viva', async () => {
    const seed = await seedSimples();
    const { p, empresaC } = await tenantVizinho();
    const r = await p.receita.create({ data: { empresaId: empresaC.id, descricao: 'Receita do vizinho', categoria: 'Vendas', data: new Date(), valor: 500, status: 'Pendente' } });
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);
    const res = await app.inject({ method: 'DELETE', url: `/receitas/${r.id}`, headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(403);
    expect((await p.receita.findUnique({ where: { id: r.id } }))?.deletedAt).toBeNull();
  });

  it('DELETE /rh/funcionarios/:id alheio → 403 e não vira Desligado', async () => {
    const seed = await seedSimples();
    const { p, empresaC } = await tenantVizinho();
    const unidadeC = await p.unidade.create({ data: { empresaId: empresaC.id, nome: 'Loja C', codigo: 'C1', cidade: 'Recife' } });
    const func = await p.funcionario.create({
      data: { empresaId: empresaC.id, unidadeId: unidadeC.id, nome: 'Funcionário do vizinho', cargo: 'Caixa', salario: 2000, dataAdmissao: new Date(), status: 'Ativo' },
    });
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);
    const res = await app.inject({ method: 'DELETE', url: `/rh/funcionarios/${func.id}`, headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(403);
    expect((await p.funcionario.findUnique({ where: { id: func.id } }))?.status).toBe('Ativo');
  });

  it('DELETE /pedidos/:id alheio → 403 e GET /pedidos/:id/historico alheio → 403', async () => {
    const seed = await seedSimples();
    const { p, empresaC } = await tenantVizinho();
    const pedido = await p.pedido.create({
      data: { empresaId: empresaC.id, numero: `PED-VIZINHO-${Date.now()}`, tipo: 'Venda', data: new Date(), valorTotal: 100, status: 'Pendente' },
    });
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);

    const del = await app.inject({ method: 'DELETE', url: `/pedidos/${pedido.id}`, headers: { authorization: `Bearer ${token}` } });
    expect(del.statusCode).toBe(403);
    expect((await p.pedido.findUnique({ where: { id: pedido.id } }))?.deletedAt).toBeNull();

    const hist = await app.inject({ method: 'GET', url: `/pedidos/${pedido.id}/historico`, headers: { authorization: `Bearer ${token}` } });
    expect(hist.statusCode).toBe(403);
  });

  it('PATCH /alertas/:id/lido alheio → 403 e o alerta segue não lido', async () => {
    const seed = await seedSimples();
    const { p, empresaC } = await tenantVizinho();
    const alerta = await p.alerta.create({
      data: { empresaId: empresaC.id, severidade: 'atencao', fonte: 'estoque', titulo: 'Alerta do vizinho', descricao: 'x', chaveUnica: `k-vizinho-${Date.now()}`, lido: false },
    });
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);
    const res = await app.inject({ method: 'PATCH', url: `/alertas/${alerta.id}/lido`, headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(403);
    expect((await p.alerta.findUnique({ where: { id: alerta.id } }))?.lido).toBe(false);
  });
});

/**
 * `/export` sob RBAC de módulo — dívida Média fechada.
 *
 * Antes: um usuário sem acesso a financeiro exportava as despesas em PDF. As rotas
 * de RH e inventário adicionadas depois pioravam isso (salário e custo de estoque).
 */
describe('Export respeita o RBAC de módulo', () => {
  beforeAll(async () => { await getApp(); });
  afterAll(async () => { await closeAll(); });
  beforeEach(async () => { await resetDb(); });

  it('staff só de estoque NÃO exporta despesas nem folha de RH', async () => {
    const seed = await seedSimples(); // staff tem apenas estoque (PERMISSOES_STAFF)
    const app = await getApp();
    const token = await login(seed.staff.email, seed.staff.senha);

    for (const rota of ['/export/despesas.pdf', '/export/receitas.pdf', '/export/rh.pdf']) {
      const r = await app.inject({ method: 'GET', url: rota, headers: { authorization: `Bearer ${token}` } });
      expect(r.statusCode, rota).toBe(403);
      expect(r.json().code).toBe('sem_permissao_modulo');
    }
  });

  it('staff de estoque EXPORTA o inventário — quem vê o dado pode levá-lo', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const token = await login(seed.staff.email, seed.staff.senha);

    const r = await app.inject({ method: 'GET', url: '/export/inventario.pdf', headers: { authorization: `Bearer ${token}` } });
    expect(r.statusCode).toBe(200);
    expect(r.headers['content-type']).toContain('application/pdf');
  });

  it('master exporta tudo (bypass de módulo) e os PDFs novos respondem', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);

    for (const rota of ['/export/clientes.pdf', '/export/fornecedores.pdf', '/export/rh.pdf', '/export/inventario.pdf']) {
      const r = await app.inject({ method: 'GET', url: rota, headers: { authorization: `Bearer ${token}` } });
      expect(r.statusCode, rota).toBe(200);
      expect(r.headers['content-type']).toContain('application/pdf');
    }
  });
});

/**
 * Convites — achado de auditoria (2026-09-03), verificado EXPLORANDO antes do fix.
 *
 * `GET /convites` montava o filtro com dois ramos que escapavam o escopo:
 * `user.papel === 'master' ? {}` (master é dono do GRUPO, não da plataforma —
 * ADR-019) e um fallback que aceitava qualquer `empresaId` da query sem checar
 * propriedade. Pior: o `findMany` não tinha `select`, então o campo `token` —
 * que é credencial de aceite — saía na resposta.
 *
 * A cadeia completa foi executada: master do tenant A listava os convites da
 * plataforma inteira, aceitava um convite `master` alheio pela rota pública
 * `/convites/aceitar` escolhendo a própria senha, e logava como master da vítima.
 */
describe('Convites — escopo e sigilo do token', () => {
  beforeAll(async () => { await getApp(); });
  afterAll(async () => { await closeAll(); });
  beforeEach(async () => { await resetDb(); });

  async function convitePendenteDeOutroTenant() {
    const p = getPrisma();
    const empresaC = await p.empresa.create({ data: { nome: 'Empresa C (outro tenant)' } });
    const masterC = await p.usuario.create({
      data: {
        nome: 'Master do Tenant C',
        email: `master-c-${Date.now()}@outrotenant.test`,
        senhaHash: 'x',
        empresas: { create: [{ empresaId: empresaC.id, papel: 'master', permissoes: [] }] },
      },
    });
    const convite = await p.conviteUsuario.create({
      data: {
        email: `socio-${Date.now()}@outrotenant.test`,
        token: `tok-secreto-${Date.now()}`,
        papel: 'master',
        empresaId: empresaC.id,
        permissoes: [{ modulo: '*', acoes: ['visualizar', 'criar', 'editar', 'excluir', 'exportar'] }],
        criadoPorId: masterC.id,
        expiresAt: new Date(Date.now() + 86400_000),
      },
    });
    return { empresaC, convite };
  }

  it('master NÃO vê convite pendente de outro tenant', async () => {
    const seed = await seedSimples();
    const { convite } = await convitePendenteDeOutroTenant();
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);

    const res = await app.inject({ method: 'GET', url: '/convites', headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(200);
    expect((res.json() as { id: string }[]).map((c) => c.id)).not.toContain(convite.id);
  });

  it('a listagem NUNCA expõe o token do convite', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);
    await app.inject({
      method: 'POST', url: '/convites', headers: { authorization: `Bearer ${token}` },
      payload: { email: `novo-${Date.now()}@test.com`, papel: 'staff', empresaId: seed.empresa.id, permissoes: [] },
    });

    const res = await app.inject({ method: 'GET', url: '/convites', headers: { authorization: `Bearer ${token}` } });
    const lista = res.json() as Record<string, unknown>[];
    expect(lista.length).toBeGreaterThan(0); // o convite do próprio grupo aparece
    expect(lista.filter((c) => 'token' in c)).toHaveLength(0);
  });

  it('admin NÃO lista convites passando o empresaId de outro tenant', async () => {
    const seed = await seedSimples();
    const { empresaC, convite } = await convitePendenteDeOutroTenant();
    const app = await getApp();
    const token = await login(seed.admin.email, seed.admin.senha);

    const res = await app.inject({
      method: 'GET', url: `/convites?empresaId=${empresaC.id}`,
      headers: { authorization: `Bearer ${token}` },
    });
    if (res.statusCode === 200) {
      expect((res.json() as { id: string }[]).map((c) => c.id)).not.toContain(convite.id);
    } else {
      expect(res.statusCode).toBe(403);
    }
  });

  it('a cadeia de takeover morre na listagem (nenhum token alheio disponível)', async () => {
    const seed = await seedSimples();
    const { empresaC } = await convitePendenteDeOutroTenant();
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);

    const res = await app.inject({ method: 'GET', url: '/convites', headers: { authorization: `Bearer ${token}` } });
    const alheio = (res.json() as { empresaId: string }[]).find((c) => c.empresaId === empresaC.id);
    expect(alheio).toBeUndefined();
  });
});

/**
 * Escrita cross-tenant — dois achados da mesma auditoria (2026-09-03), ambos
 * verificados EXPLORANDO antes do fix. Não são leitura indevida: são *plantio*
 * e *sequestro* de registro alheio, invisíveis para a vítima.
 *
 * - PUT /admin/operadores/:id só checava `papel !== 'master'` e nunca comparava
 *   `op.grupoId` com o do ator — qualquer master trocava o PIN e promovia a
 *   `administrador` um operador de outro tenant (e o evento replicava o pinHash
 *   novo para o PDV da vítima). O DELETE logo abaixo sempre fez a checagem certa.
 *
 * - Os PUT que derramam `schema.partial()` no Prisma aceitavam `empresaId` no
 *   corpo. Com `admin` o requireModulo barrava por acidente (lê empresaId do
 *   body); com **master**, que ele bypassa, o registro mudava de dono: despesa
 *   entrando no DRE de outro cliente, item indo para o catálogo do PDV alheio.
 */
describe('Escrita cross-tenant (mass-assignment e IDOR)', () => {
  beforeAll(async () => { await getApp(); });
  afterAll(async () => { await closeAll(); });
  beforeEach(async () => { await resetDb(); });

  /** seedSimples + grupo real no token, e um tenant vizinho separado. */
  async function doisTenantsComGrupo() {
    const p = getPrisma();
    const seed = await seedSimples();
    const grupoA = await p.grupo.create({ data: { nome: 'Grupo A' } });
    await p.empresa.updateMany({ where: { id: { in: [seed.empresa.id, seed.empresaB.id] } }, data: { grupoId: grupoA.id } });
    const grupoC = await p.grupo.create({ data: { nome: 'Grupo C (outro tenant)' } });
    const empresaC = await p.empresa.create({ data: { nome: 'Empresa C', grupoId: grupoC.id } });
    return { seed, grupoA, grupoC, empresaC };
  }

  it('master de outro grupo NÃO edita operador de caixa alheio', async () => {
    const { seed, grupoC, empresaC } = await doisTenantsComGrupo();
    const p = getPrisma();
    const op = await p.operadorCaixa.create({
      data: { grupoId: grupoC.id, nome: 'Caixa da Vítima', codigo: `V${Date.now()}`.slice(0, 12),
        pinHash: 'hash-original', papel: 'operador', empresasAutorizadas: [empresaC.id] },
    });
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);

    const res = await app.inject({
      method: 'PUT', url: `/admin/operadores/${op.id}`,
      headers: { authorization: `Bearer ${token}` },
      payload: { pin: '9999', papel: 'administrador' },
    });

    expect(res.statusCode).toBe(403);
    const depois = await p.operadorCaixa.findUnique({ where: { id: op.id } });
    expect(depois?.papel).toBe('operador');       // não foi promovido
    expect(depois?.pinHash).toBe('hash-original'); // PIN não foi trocado
  });

  it('PUT não move despesa/cliente/item para a empresa de outro tenant', async () => {
    const { seed, empresaC } = await doisTenantsComGrupo();
    const p = getPrisma();
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);
    const H = { authorization: `Bearer ${token}` };

    const despesa = await p.despesa.create({ data: { empresaId: seed.empresa.id, descricao: 'Plantada',
      categoria: 'Fixas', dataVencimento: new Date(), valor: 500, status: 'Pendente' } });
    const cliente = await p.cliente.create({ data: { empresaId: seed.empresa.id, nome: 'Cliente A', segmento: 'PF' } });
    const item = await p.itemEstoque.create({ data: { empresaId: seed.empresa.id, tipoEstoque: 'carnes',
      nome: 'Picanha', categoria: 'Bovinos', unidadeMedida: 'KG', quantidadeAtual: 10,
      quantidadeMinima: 1, custoUnitario: 50 } });

    await app.inject({ method: 'PUT', url: `/despesas/${despesa.id}`, headers: H, payload: { empresaId: empresaC.id } });
    await app.inject({ method: 'PUT', url: `/clientes/${cliente.id}`, headers: H, payload: { empresaId: empresaC.id } });
    await app.inject({ method: 'PUT', url: `/estoque/itens/${item.id}`, headers: H, payload: { empresaId: empresaC.id } });

    expect((await p.despesa.findUnique({ where: { id: despesa.id } }))?.empresaId).toBe(seed.empresa.id);
    expect((await p.cliente.findUnique({ where: { id: cliente.id } }))?.empresaId).toBe(seed.empresa.id);
    expect((await p.itemEstoque.findUnique({ where: { id: item.id } }))?.empresaId).toBe(seed.empresa.id);
  });
});
