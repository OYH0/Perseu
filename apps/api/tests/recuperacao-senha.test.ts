import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import crypto from 'node:crypto';
import { getApp, getPrisma, resetDb, seedSimples, login, closeAll } from './helpers';

/**
 * Fase 2 (#auditoria) — Recuperação de senha por e-mail.
 * Em teste, o envio cai para no-op (sem RESEND_API_KEY); validamos a mecânica:
 * token (hash) no banco, anti-enumeração, expiração e invalidação de sessões.
 */
describe('Recuperação de senha', () => {
  beforeAll(async () => { await getApp(); });
  afterAll(async () => { await closeAll(); });
  beforeEach(async () => { await resetDb(); });

  function tokenPar() {
    const raw = crypto.randomBytes(16).toString('hex');
    const hash = crypto.createHash('sha256').update(raw).digest('hex');
    return { raw, hash };
  }

  it('esqueci-senha de e-mail INEXISTENTE → 200 (não revela) e não cria token', async () => {
    await seedSimples();
    const app = await getApp();
    const res = await app.inject({ method: 'POST', url: '/auth/esqueci-senha', payload: { email: 'naoexiste@x.com' } });
    expect(res.statusCode).toBe(200);
    expect(await getPrisma().usuario.count({ where: { resetToken: { not: null } } })).toBe(0);
  });

  it('esqueci-senha de e-mail EXISTENTE → 200 e grava token+expiração futura', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const res = await app.inject({ method: 'POST', url: '/auth/esqueci-senha', payload: { email: seed.admin.email } });
    expect(res.statusCode).toBe(200);
    const u = await getPrisma().usuario.findUnique({ where: { id: seed.admin.id } });
    expect(u!.resetToken).toBeTruthy();
    expect(u!.resetTokenExpires!.getTime()).toBeGreaterThan(Date.now());
  });

  it('redefinir-senha com token VÁLIDO troca a senha, mata sessões e permite login', async () => {
    const seed = await seedSimples();
    const p = getPrisma();
    const app = await getApp();

    await login(seed.admin.email, seed.admin.senha); // cria sessão
    expect(await p.sessao.count({ where: { usuarioId: seed.admin.id } })).toBeGreaterThan(0);

    const { raw, hash } = tokenPar();
    await p.usuario.update({ where: { id: seed.admin.id }, data: { resetToken: hash, resetTokenExpires: new Date(Date.now() + 3_600_000) } });

    const novaSenha = 'NovaSenha@2026';
    const res = await app.inject({ method: 'POST', url: '/auth/redefinir-senha', payload: { token: raw, novaSenha } });
    expect(res.statusCode).toBe(200);

    const u = await p.usuario.findUnique({ where: { id: seed.admin.id } });
    expect(u!.resetToken).toBeNull();
    expect(await p.sessao.count({ where: { usuarioId: seed.admin.id } })).toBe(0);

    const tokenNovo = await login(seed.admin.email, novaSenha); // login com a senha nova funciona
    expect(tokenNovo).toBeTruthy();
  });

  it('redefinir-senha com token INVÁLIDO → 400', async () => {
    await seedSimples();
    const app = await getApp();
    const res = await app.inject({ method: 'POST', url: '/auth/redefinir-senha', payload: { token: 'inexistente', novaSenha: 'NovaSenha@2026' } });
    expect(res.statusCode).toBe(400);
  });

  it('redefinir-senha com token EXPIRADO → 400', async () => {
    const seed = await seedSimples();
    const p = getPrisma();
    const app = await getApp();
    const { raw, hash } = tokenPar();
    await p.usuario.update({ where: { id: seed.admin.id }, data: { resetToken: hash, resetTokenExpires: new Date(Date.now() - 1000) } });
    const res = await app.inject({ method: 'POST', url: '/auth/redefinir-senha', payload: { token: raw, novaSenha: 'NovaSenha@2026' } });
    expect(res.statusCode).toBe(400);
  });

  it('redefinir-senha com senha FRACA → 400', async () => {
    const seed = await seedSimples();
    const p = getPrisma();
    const app = await getApp();
    const { raw, hash } = tokenPar();
    await p.usuario.update({ where: { id: seed.admin.id }, data: { resetToken: hash, resetTokenExpires: new Date(Date.now() + 3_600_000) } });
    const res = await app.inject({ method: 'POST', url: '/auth/redefinir-senha', payload: { token: raw, novaSenha: 'fraca' } });
    expect(res.statusCode).toBe(400);
  });
});
