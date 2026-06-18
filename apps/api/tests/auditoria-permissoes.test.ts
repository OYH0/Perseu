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

  /* ── GAP documentado: não há permissão por MÓDULO no backend ── */
  it('GAP: STAFF acessa o módulo Financeiro da própria empresa (módulo NÃO é restrito hoje)', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const staffTk = await login(seed.staff.email, seed.staff.senha);
    // Hoje isto retorna 200: o backend não restringe por módulo (apenas por empresa + papel).
    // Quando houver RBAC por módulo, este teste deve mudar para 403 p/ um usuário "só estoque".
    const res = await app.inject({ method: 'GET', url: `/despesas?empresaId=${seed.empresa.id}`, headers: { authorization: `Bearer ${staffTk}` } });
    expect(res.statusCode).toBe(200);
    void seedDev;
  });
});
