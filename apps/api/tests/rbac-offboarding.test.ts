import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { getApp, getPrisma, resetDb, seedSimples, login, closeAll } from './helpers';

/**
 * RBAC-02 — Off-boarding. Remove o VÍNCULO usuário-empresa (não o usuário), com as
 * decisões: bloquear último master, acesso revogado na hora, preservar auditoria,
 * cancelar convites pendentes.
 */
describe('RBAC-02 — Off-boarding de usuário', () => {
  beforeAll(async () => { await getApp(); });
  afterAll(async () => { await closeAll(); });
  beforeEach(async () => { await resetDb(); });

  const H = (tk: string) => ({ authorization: `Bearer ${tk}` });
  const del = async (tk: string, usuarioId: string, empresaId: string, motivo?: string) => {
    const app = await getApp();
    return app.inject({ method: 'DELETE', url: `/admin/usuarios/${usuarioId}/empresas/${empresaId}`, headers: H(tk), payload: motivo ? { motivo } : {} });
  };

  it('REMOÇÃO NORMAL: master remove staff da empresa → 200; vínculo some, usuário permanece', async () => {
    const seed = await seedSimples();
    const p = getPrisma();
    const tk = await login(seed.master.email, seed.master.senha);

    const r = await del(tk, seed.staff.id, seed.empresa.id, 'desligamento');
    expect(r.statusCode).toBe(200);
    // vínculo removido…
    expect(await p.usuarioEmpresa.findUnique({ where: { usuarioId_empresaId: { usuarioId: seed.staff.id, empresaId: seed.empresa.id } } })).toBeNull();
    // …mas o usuário continua existindo (decisão #3: não apaga a conta)
    expect(await p.usuario.findUnique({ where: { id: seed.staff.id } })).not.toBeNull();
  });

  it('ÚLTIMO MASTER (auto-remoção): master único não pode se remover → 403 ULTIMO_MASTER, vínculo intacto', async () => {
    const seed = await seedSimples();
    const p = getPrisma();
    const tk = await login(seed.master.email, seed.master.senha);
    // garante que só há 1 master na empresa
    const masters = await p.usuarioEmpresa.count({ where: { empresaId: seed.empresa.id, papel: 'master' } });
    expect(masters).toBe(1);

    const r = await del(tk, seed.master.id, seed.empresa.id);
    expect(r.statusCode).toBe(403);
    expect(r.json().code).toBe('ULTIMO_MASTER');
    // vínculo do master segue lá
    expect(await p.usuarioEmpresa.findUnique({ where: { usuarioId_empresaId: { usuarioId: seed.master.id, empresaId: seed.empresa.id } } })).not.toBeNull();
  });

  it('ACESSO CIRÚRGICO (multiempresa): removido de A perde A na hora e MANTÉM B, sem re-login', async () => {
    const seed = await seedSimples();
    const p = getPrisma();
    const app = await getApp();
    // admin já está em A; dá financeiro em A e vincula também à B (mesmo token cobre A e B)
    await p.usuarioEmpresa.updateMany({ where: { usuarioId: seed.admin.id, empresaId: seed.empresa.id }, data: { permissoes: [{ modulo: 'financeiro', acoes: ['visualizar'] }] } });
    await p.usuarioEmpresa.create({ data: { usuarioId: seed.admin.id, empresaId: seed.empresaB.id, papel: 'admin', permissoes: [{ modulo: 'financeiro', acoes: ['visualizar'] }] } });

    const adminTk = await login(seed.admin.email, seed.admin.senha); // token com A e B assados
    const masterTk = await login(seed.master.email, seed.master.senha);
    const desp = (emp: string, tk: string) => app.inject({ method: 'GET', url: `/despesas?empresaId=${emp}`, headers: H(tk) });

    // antes: acessa A e B
    expect((await desp(seed.empresa.id, adminTk)).statusCode).toBe(200);
    expect((await desp(seed.empresaB.id, adminTk)).statusCode).toBe(200);

    // remove o admin SÓ da empresa A
    expect((await del(masterTk, seed.admin.id, seed.empresa.id)).statusCode).toBe(200);

    // depois, com o MESMO token: A cai na hora (403), B continua (200) — revogação cirúrgica
    expect((await desp(seed.empresa.id, adminTk)).statusCode).toBe(403);
    expect((await desp(seed.empresaB.id, adminTk)).statusCode).toBe(200);
  });

  it('CONCORRÊNCIA: remover o mesmo vínculo duas vezes não quebra (2ª → 404, sem 500)', async () => {
    const seed = await seedSimples();
    const tk = await login(seed.master.email, seed.master.senha);
    expect((await del(tk, seed.staff.id, seed.empresa.id)).statusCode).toBe(200);
    const segunda = await del(tk, seed.staff.id, seed.empresa.id);
    expect(segunda.statusCode).toBe(404); // vínculo já não existe; nada de 500
  });

  it('AUDITORIA: a remoção registra trilha (decisão #4 / guarda 3)', async () => {
    const seed = await seedSimples();
    const p = getPrisma();
    const tk = await login(seed.master.email, seed.master.senha);
    await del(tk, seed.staff.id, seed.empresa.id, 'fim de contrato');

    const log = await p.auditLog.findFirst({ where: { modulo: 'usuario', acao: 'delete', entidadeId: seed.staff.id }, orderBy: { createdAt: 'desc' } });
    expect(log).not.toBeNull();
    expect(log!.descricao).toMatch(/Removeu/i);
    expect(log!.descricao).toMatch(/fim de contrato/);
  });

  it('CONVITE PENDENTE: remover o usuário cancela o convite aberto dele para a empresa (guarda 2)', async () => {
    const seed = await seedSimples();
    const p = getPrisma();
    await p.conviteUsuario.create({ data: { email: seed.staff.email, token: 'token-offboarding-12345', papel: 'staff', empresaId: seed.empresa.id, permissoes: [], criadoPorId: seed.master.id, expiresAt: new Date(Date.now() + 1_000_000_000) } });
    const tk = await login(seed.master.email, seed.master.senha);

    const r = await del(tk, seed.staff.id, seed.empresa.id);
    expect(r.statusCode).toBe(200);
    expect(r.json().convitesCancelados).toBe(1);
    expect(await p.conviteUsuario.count({ where: { email: seed.staff.email, empresaId: seed.empresa.id, usadoEm: null } })).toBe(0);
  });

  it('RBAC: staff não pode remover ninguém → 403', async () => {
    const seed = await seedSimples();
    const tk = await login(seed.staff.email, seed.staff.senha);
    const r = await del(tk, seed.admin.id, seed.empresa.id);
    expect(r.statusCode).toBe(403);
  });
});
