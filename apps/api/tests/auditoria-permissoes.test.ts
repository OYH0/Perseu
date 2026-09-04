import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { getApp, getPrisma, resetDb, seedSimples, seedDev, login, closeAll } from './helpers';

/**
 * Auditoria de permissões — fixa o que o backend REALMENTE enforça hoje:
 *  (a) isolamento multiempresa (tenant); (b) papel de 3 níveis (master/admin/staff)
 *  com travas de ação (excluir/aprovar). Documenta o gap: NÃO há permissão por
 *  MÓDULO no backend (o JWT carrega só papel + empresaIds; `permissoes` é do front).
 */
describe('Auditoria de permissões', () => {
  beforeAll(async () => { await getApp(); });
  afterAll(async () => { await closeAll(); });
  beforeEach(async () => { await resetDb(); });

  async function despesaEm(empresaId: string) {
    return getPrisma().despesa.create({ data: { empresaId, descricao: 'X', categoria: 'Fixas', dataVencimento: new Date('2026-06-01'), valor: 100, status: 'Pendente' } });
  }

  /* ── Tenant ── */
  it('ADMIN da empresa A não exclui despesa da empresa B (cross-tenant)', async () => {
    const seed = await seedSimples();
    const dB = await despesaEm(seed.empresaB.id);
    const app = await getApp();
    const token = await login(seed.admin.email, seed.admin.senha); // admin só de A
    const res = await app.inject({ method: 'DELETE', url: `/despesas/${dB.id}`, headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(403);
    expect((await getPrisma().despesa.findUnique({ where: { id: dB.id } }))!.deletedAt).toBeNull(); // intacta
  });

  it('MASTER do grupo NÃO acessa empresa de outro grupo (dashboard de empresa fora)', async () => {
    const seed = await seedSimples();
    const empresaC = await getPrisma().empresa.create({ data: { nome: 'Empresa C (outro grupo)' } });
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);
    const res = await app.inject({ method: 'GET', url: `/dashboard/kpis?empresaId=${empresaC.id}&periodo=mes`, headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(403);
  });

  /* ── Papel / ação ── */
  it('STAFF não exclui despesa; ADMIN exclui', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const staffTk = await login(seed.staff.email, seed.staff.senha);
    const adminTk = await login(seed.admin.email, seed.admin.senha);

    const d1 = await despesaEm(seed.empresa.id);
    expect((await app.inject({ method: 'DELETE', url: `/despesas/${d1.id}`, headers: { authorization: `Bearer ${staffTk}` } })).statusCode).toBe(403);

    const d2 = await despesaEm(seed.empresa.id);
    expect((await app.inject({ method: 'DELETE', url: `/despesas/${d2.id}`, headers: { authorization: `Bearer ${adminTk}` } })).statusCode).toBe(200);
  });

  it('STAFF não aprova ajuste de estoque (precisa admin/master)', async () => {
    const seed = await seedSimples();
    const p = getPrisma();
    const item = await p.itemEstoque.create({ data: { empresaId: seed.empresa.id, tipoEstoque: 't', nome: 'Item', categoria: 'X', quantidadeAtual: 50, quantidadeMinima: 1, custoUnitario: 10 } });
    const app = await getApp();
    const staffTk = await login(seed.staff.email, seed.staff.senha);
    const criado = await app.inject({ method: 'POST', url: '/estoque/ajustes', headers: { authorization: `Bearer ${staffTk}` }, payload: { itemId: item.id, tipo: 'saida', motivo: 'perda', quantidade: 1, justificativa: 'teste' } });
    const res = await app.inject({ method: 'PATCH', url: `/estoque/ajustes/${criado.json().id}/aprovar`, headers: { authorization: `Bearer ${staffTk}` } });
    expect(res.statusCode).toBe(403);
  });

  /* ── Plataforma (DEV) ── */
  it('Usuário de cliente (master) NÃO acessa rotas de plataforma; só o DEV', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const masterTk = await login(seed.master.email, seed.master.senha);
    const res = await app.inject({ method: 'GET', url: '/admin/plataforma/grupos', headers: { authorization: `Bearer ${masterTk}` } });
    expect([403, 404]).toContain(res.statusCode); // bloqueado p/ não-DEV
  });

  /* ── RBAC por MÓDULO (gap fechado): staff só-estoque não acessa financeiro ── */
  it('STAFF (só estoque) NÃO acessa o módulo Financeiro (403 sem_permissao_modulo)', async () => {
    const seed = await seedSimples(); // staff = permissões só de estoque (visualizar/criar)
    const app = await getApp();
    const staffTk = await login(seed.staff.email, seed.staff.senha);
    const res = await app.inject({ method: 'GET', url: `/despesas?empresaId=${seed.empresa.id}`, headers: { authorization: `Bearer ${staffTk}` } });
    expect(res.statusCode).toBe(403);
    expect(res.json().code).toBe('sem_permissao_modulo');
    void seedDev;
  });

  it('STAFF (só estoque) ACESSA o módulo Estoque da sua empresa', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const staffTk = await login(seed.staff.email, seed.staff.senha);
    const res = await app.inject({ method: 'GET', url: `/estoque/itens?empresaId=${seed.empresa.id}`, headers: { authorization: `Bearer ${staffTk}` } });
    expect(res.statusCode).toBe(200);
  });

  it('Admin altera permissões de um usuário e o RBAC reflete (estoque → financeiro)', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const adminTk = await login(seed.admin.email, seed.admin.senha);

    // staff começa só com estoque → bloqueado no financeiro
    let staffTk = await login(seed.staff.email, seed.staff.senha);
    expect((await app.inject({ method: 'GET', url: `/despesas?empresaId=${seed.empresa.id}`, headers: { authorization: `Bearer ${staffTk}` } })).statusCode).toBe(403);

    // admin troca as permissões para financeiro-only
    const upd = await app.inject({ method: 'PUT', url: `/admin/usuarios/${seed.staff.id}/permissoes`, headers: { authorization: `Bearer ${adminTk}` }, payload: { empresaId: seed.empresa.id, permissoes: [{ modulo: 'financeiro', acoes: ['visualizar'] }] } });
    expect(upd.statusCode).toBe(200);

    // re-login (token novo) → agora acessa financeiro, bloqueado no estoque
    staffTk = await login(seed.staff.email, seed.staff.senha);
    expect((await app.inject({ method: 'GET', url: `/despesas?empresaId=${seed.empresa.id}`, headers: { authorization: `Bearer ${staffTk}` } })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: `/estoque/itens?empresaId=${seed.empresa.id}`, headers: { authorization: `Bearer ${staffTk}` } })).statusCode).toBe(403);
  });

  it('Editar permissões: staff bloqueado; admin fora do escopo 403; alvo master 400', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const staffTk = await login(seed.staff.email, seed.staff.senha);
    const adminTk = await login(seed.admin.email, seed.admin.senha);
    expect((await app.inject({ method: 'PUT', url: `/admin/usuarios/${seed.staff.id}/permissoes`, headers: { authorization: `Bearer ${staffTk}` }, payload: { empresaId: seed.empresa.id, permissoes: [] } })).statusCode).toBe(403);
    expect((await app.inject({ method: 'PUT', url: `/admin/usuarios/${seed.staff.id}/permissoes`, headers: { authorization: `Bearer ${adminTk}` }, payload: { empresaId: seed.empresaB.id, permissoes: [] } })).statusCode).toBe(403);
    expect((await app.inject({ method: 'PUT', url: `/admin/usuarios/${seed.master.id}/permissoes`, headers: { authorization: `Bearer ${adminTk}` }, payload: { empresaId: seed.empresa.id, permissoes: [] } })).statusCode).toBe(400);
  });

  it('MASTER e ADMIN (permissões *) acessam todos os módulos', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    for (const u of [seed.master, seed.admin]) {
      const tk = await login(u.email, u.senha);
      const fin = await app.inject({ method: 'GET', url: `/despesas?empresaId=${seed.empresa.id}`, headers: { authorization: `Bearer ${tk}` } });
      const est = await app.inject({ method: 'GET', url: `/estoque/itens?empresaId=${seed.empresa.id}`, headers: { authorization: `Bearer ${tk}` } });
      expect(fin.statusCode).toBe(200);
      expect(est.statusCode).toBe(200);
    }
  });
});

/**
 * ADR-020 — permissão de módulo resolve a empresa do RECURSO, não só do query/body.
 *
 * Achado de 2026-09-03: em toda rota `/:id` o `empresaId` não está na query nem no
 * corpo, está implícito no recurso. O `requireModulo` só olhava query/body, então
 * resolvia `undefined` e `temPermissaoModulo` caía no ramo permissivo — bastava ter a
 * permissão em QUALQUER empresa do token.
 *
 * O isolamento entre tenants nunca esteve em risco (quem garante é o
 * `podeAcessarEmpresa` da rota, e ele vem do token). O que se perdia era a
 * granularidade DENTRO do grupo, que é justamente o que a matriz de permissões promete.
 */
describe('ADR-020 — permissão por módulo vale na empresa do recurso', () => {
  beforeAll(async () => { await getApp(); });
  afterAll(async () => { await closeAll(); });
  beforeEach(async () => { await resetDb(); });

  /** Staff nas duas lojas do grupo: pode editar estoque em A, só visualizar em B. */
  async function staffComPermissaoAssimetrica() {
    const p = getPrisma();
    const seed = await seedSimples();
    const bcrypt = (await import('bcryptjs')).default;
    const senha = 'Teste@1234';
    const usuario = await p.usuario.create({
      data: {
        nome: 'Staff Duas Lojas',
        email: `staff2-${Date.now()}@test.com`,
        senhaHash: await bcrypt.hash(senha, 4),
        empresas: {
          create: [
            { empresaId: seed.empresa.id, papel: 'staff', permissoes: [{ modulo: 'estoque', acoes: ['visualizar', 'editar'] }] },
            { empresaId: seed.empresaB.id, papel: 'staff', permissoes: [{ modulo: 'estoque', acoes: ['visualizar'] }] },
          ],
        },
      },
    });
    return { seed, email: usuario.email, senha };
  }

  async function itemEm(empresaId: string, nome: string) {
    return getPrisma().itemEstoque.create({
      data: { empresaId, tipoEstoque: 'carnes', nome, categoria: 'Bovinos', unidadeMedida: 'KG',
        quantidadeAtual: 10, quantidadeMinima: 1, custoUnitario: 50 },
    });
  }

  it('staff com "editar" só na loja A NÃO edita item da loja B', async () => {
    const { seed, email, senha } = await staffComPermissaoAssimetrica();
    const itemB = await itemEm(seed.empresaB.id, 'Picanha da Loja B');
    const app = await getApp();
    const token = await login(email, senha);

    const res = await app.inject({
      method: 'PUT', url: `/estoque/itens/${itemB.id}`,
      headers: { authorization: `Bearer ${token}` },
      payload: { custoUnitario: 999 },
    });

    expect(res.statusCode).toBe(403);
    expect(res.json().code).toBe('sem_permissao_modulo');
    // o preço não mudou — e portanto não foi publicado para o PDV da loja B
    expect(Number((await getPrisma().itemEstoque.findUnique({ where: { id: itemB.id } }))!.custoUnitario)).toBe(50);
  });

  it('o mesmo staff CONTINUA editando item da loja A', async () => {
    const { seed, email, senha } = await staffComPermissaoAssimetrica();
    const itemA = await itemEm(seed.empresa.id, 'Picanha da Loja A');
    const app = await getApp();
    const token = await login(email, senha);

    const res = await app.inject({
      method: 'PUT', url: `/estoque/itens/${itemA.id}`,
      headers: { authorization: `Bearer ${token}` },
      payload: { custoUnitario: 60 },
    });

    expect(res.statusCode).toBe(200);
    expect(Number((await getPrisma().itemEstoque.findUnique({ where: { id: itemA.id } }))!.custoUnitario)).toBe(60);
  });

  it('leitura permanece liberada nas duas lojas', async () => {
    const { seed, email, senha } = await staffComPermissaoAssimetrica();
    const itemB = await itemEm(seed.empresaB.id, 'Item da Loja B');
    const app = await getApp();
    const token = await login(email, senha);

    // não existe GET /estoque/itens/:id — o extrato é a leitura por id que existe
    const res = await app.inject({ method: 'GET', url: `/estoque/itens/${itemB.id}/extrato`, headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(200);
  });
});
