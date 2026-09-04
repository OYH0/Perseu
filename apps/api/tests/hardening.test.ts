import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { getApp, getPrisma, resetDb, seedSimples, login, closeAll } from './helpers';
import { gerarBackupCodes, consumirBackupCode } from '../src/modules/auth/auth.service.js';
import { requirePlataforma, type JwtPayload } from '../src/middleware/auth.js';

describe('#63 Hardening', () => {
  beforeAll(async () => { await getApp(); });
  afterAll(async () => { await closeAll(); });
  beforeEach(async () => { await resetDb(); });

  it('login com forcarTrocaSenha → 428; troca inicial destrava; login funciona', async () => {
    const seed = await seedSimples();
    await getPrisma().usuario.update({ where: { id: seed.master.id }, data: { forcarTrocaSenha: true } });
    const app = await getApp();

    // 1) login bloqueado
    const r1 = await app.inject({ method: 'POST', url: '/auth/login', payload: { email: seed.master.email, senha: seed.master.senha } });
    expect(r1.statusCode).toBe(428);
    expect(r1.json().code).toBe('troca_senha_requerida');

    // 2) troca inicial — senha curta recusada
    const curta = await app.inject({ method: 'POST', url: '/auth/trocar-senha-inicial', payload: { email: seed.master.email, senhaAtual: seed.master.senha, novaSenha: 'curta' } });
    expect(curta.statusCode).toBe(400);

    // 3) troca inicial válida
    const r2 = await app.inject({ method: 'POST', url: '/auth/trocar-senha-inicial', payload: { email: seed.master.email, senhaAtual: seed.master.senha, novaSenha: 'NovaSenha#Forte123' } });
    expect(r2.statusCode).toBe(200);

    // 4) senha antiga não loga mais; nova loga
    const velha = await app.inject({ method: 'POST', url: '/auth/login', payload: { email: seed.master.email, senha: seed.master.senha } });
    expect(velha.statusCode).toBe(401);
    const nova = await app.inject({ method: 'POST', url: '/auth/login', payload: { email: seed.master.email, senha: 'NovaSenha#Forte123' } });
    expect(nova.statusCode).toBe(200);
    expect(nova.json().accessToken).toBeTruthy();
  });

  it('conta sem forcarTrocaSenha não usa a rota de troca inicial (409)', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const r = await app.inject({ method: 'POST', url: '/auth/trocar-senha-inicial', payload: { email: seed.master.email, senhaAtual: seed.master.senha, novaSenha: 'NovaSenha#Forte123' } });
    expect(r.statusCode).toBe(409);
  });

  it('backup codes: gera 10, consome 1 só uma vez', async () => {
    const seed = await seedSimples();
    const codes = await gerarBackupCodes(seed.master.id);
    expect(codes.length).toBe(10);
    expect(await consumirBackupCode(seed.master.id, codes[0]!)).toBe(true);
    expect(await consumirBackupCode(seed.master.id, codes[0]!)).toBe(false); // consumido
    expect(await consumirBackupCode(seed.master.id, 'nao-existe')).toBe(false);
    expect(await consumirBackupCode(seed.master.id, codes[1]!)).toBe(true);
  });

  it('requirePlataforma exige 2FA fora do ambiente de teste', () => {
    const fakeReply = () => {
      const r = { codigo: 0, corpo: null as unknown, code(c: number) { this.codigo = c; return this; }, send(b: unknown) { this.corpo = b; return this; } };
      return r;
    };
    const devSem2fa: JwtPayload = { sub: 'd', email: 'dev@x', papel: 'master', papelSistema: 'dev', tfa: false, empresaIds: [], grupoId: null };
    const devCom2fa: JwtPayload = { ...devSem2fa, tfa: true };

    const antes = process.env['NODE_ENV'];
    process.env['NODE_ENV'] = 'production';
    try {
      const r1 = fakeReply();
      expect(requirePlataforma({ user: devSem2fa } as never, r1 as never)).toBe(false);
      expect(r1.codigo).toBe(403);
      expect((r1.corpo as { code?: string }).code).toBe('2fa_requerido');

      const r2 = fakeReply();
      expect(requirePlataforma({ user: devCom2fa } as never, r2 as never)).toBe(true);
    } finally {
      process.env['NODE_ENV'] = antes;
    }
  });

  it('health: /health/live sempre ok; /health/ready reporta deps', async () => {
    const app = await getApp();
    const live = await app.inject({ method: 'GET', url: '/health/live' });
    expect(live.statusCode).toBe(200);
    const ready = await app.inject({ method: 'GET', url: '/health/ready' });
    expect([200, 503]).toContain(ready.statusCode);
    expect(ready.json().deps.postgres).toBe('ok'); // banco de teste está de pé
  });
});

/**
 * Achados de auditoria (2026-09-03) na superfície de credencial.
 *
 * - /auth/refresh reconstruía as claims do banco mas NÃO repetia os gates do
 *   /login: um grupo suspenso por inadimplência (ADR-014) seguia emitindo
 *   access token de 8h por até 30 dias, bastando ao usuário não deslogar.
 * - /auth/2fa/setup sobrescrevia o segredo TOTP de uma conta com 2FA JÁ ATIVO
 *   sem pedir nenhum fator: quem tivesse só um access token roubado tomava o
 *   segundo fator da vítima.
 */
describe('Credenciais — gates de refresh e reconfiguração de 2FA', () => {
  beforeAll(async () => { await getApp(); });
  afterAll(async () => { await closeAll(); });
  beforeEach(async () => { await resetDb(); });

  it('refresh de grupo suspenso é recusado (não renova o access token)', async () => {
    const p = getPrisma();
    const seed = await seedSimples();
    const grupo = await p.grupo.create({ data: { nome: 'Grupo Inadimplente' } });
    await p.empresa.updateMany({ where: { id: { in: [seed.empresa.id, seed.empresaB.id] } }, data: { grupoId: grupo.id } });
    const app = await getApp();

    const entrada = await app.inject({ method: 'POST', url: '/auth/login', payload: { email: seed.master.email, senha: seed.master.senha } });
    expect(entrada.statusCode).toBe(200);
    const refreshToken = entrada.json().refreshToken as string;

    // antes da suspensão o refresh funciona
    expect((await app.inject({ method: 'POST', url: '/auth/refresh', payload: { refreshToken } })).statusCode).toBe(200);

    await p.assinatura.upsert({
      where: { grupoId: grupo.id },
      create: { grupoId: grupo.id, planoId: 'pro', status: 'suspenso' },
      update: { status: 'suspenso' },
    });

    const depois = await app.inject({ method: 'POST', url: '/auth/refresh', payload: { refreshToken } });
    expect(depois.statusCode).toBe(403);
    expect(depois.json().code).toBe('grupo_suspenso');
  });

  it('reconfigurar 2FA já ativo exige a senha atual', async () => {
    const p = getPrisma();
    const seed = await seedSimples();
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);
    await p.usuario.update({ where: { id: seed.master.id }, data: { twoFactorEnabled: true, twoFactorSecret: 'SEGREDO-ORIGINAL' } });

    const semSenha = await app.inject({ method: 'POST', url: '/auth/2fa/setup', headers: { authorization: `Bearer ${token}` }, payload: {} });
    expect(semSenha.statusCode).toBe(403);
    expect(semSenha.json().code).toBe('senha_requerida');
    expect((await p.usuario.findUnique({ where: { id: seed.master.id } }))?.twoFactorSecret).toBe('SEGREDO-ORIGINAL');

    const senhaErrada = await app.inject({ method: 'POST', url: '/auth/2fa/setup', headers: { authorization: `Bearer ${token}` }, payload: { senhaAtual: 'ErradaErrada@1' } });
    expect(senhaErrada.statusCode).toBe(403);

    const comSenha = await app.inject({ method: 'POST', url: '/auth/2fa/setup', headers: { authorization: `Bearer ${token}` }, payload: { senhaAtual: seed.master.senha } });
    expect(comSenha.statusCode).toBe(200);
    expect((await p.usuario.findUnique({ where: { id: seed.master.id } }))?.twoFactorSecret).not.toBe('SEGREDO-ORIGINAL');
  });

  it('primeiro setup de 2FA (conta sem 2FA) não pede senha', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);
    const r = await app.inject({ method: 'POST', url: '/auth/2fa/setup', headers: { authorization: `Bearer ${token}` }, payload: {} });
    expect(r.statusCode).toBe(200);
  });
});
