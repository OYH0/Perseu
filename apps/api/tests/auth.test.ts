import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { getApp, getPrisma, resetDb, seedSimples, closeAll } from './helpers';

describe('Auth (spec §2.1)', () => {
  beforeAll(async () => {
    await getApp();
  });
  afterAll(async () => {
    await closeAll();
  });
  beforeEach(async () => {
    await resetDb();
    // limpa Redis das tentativas — chave por email
    const { redis } = await import('../src/db/redis.js');
    try {
      const keys = await redis.keys('login:tentativas:*');
      if (keys.length) await redis.del(...keys);
    } catch {
      /* redis pode não estar conectado se rate-limit desabilitado */
    }
  });

  it('credenciais válidas → 200 com accessToken + refreshToken + empresas', async () => {
    const seed = await seedSimples();
    const app = await getApp();

    const res = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: seed.master.email, senha: seed.master.senha },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.accessToken).toBeTypeOf('string');
    expect(body.refreshToken).toBeTypeOf('string');
    expect(body.usuario.papel).toBe('master');
    expect(body.usuario.empresas).toHaveLength(2);
    expect(body.usuario.empresas[0].nome).toBeTruthy();
  });

  it('senha errada → 401 "Credenciais inválidas" (anti-enumeração)', async () => {
    const seed = await seedSimples();
    const app = await getApp();

    const res = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: seed.master.email, senha: 'errada' },
    });

    expect(res.statusCode).toBe(401);
    expect(res.json().error).toBe('Credenciais inválidas');
  });

  it('email inexistente → 401 com a MESMA mensagem (anti-enumeração §21.3)', async () => {
    const app = await getApp();
    const res = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: 'nao-existe@test.com', senha: 'qualquer' },
    });
    expect(res.statusCode).toBe(401);
    expect(res.json().error).toBe('Credenciais inválidas');
  });

  it('5 tentativas falhas → 6ª retorna 429 "Conta temporariamente bloqueada"', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    for (let i = 0; i < 5; i++) {
      await app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: { email: seed.master.email, senha: 'errada' },
      });
    }
    const res = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: seed.master.email, senha: seed.master.senha }, // senha CORRETA
    });
    expect(res.statusCode).toBe(429);
    expect(res.json().error).toMatch(/bloqueada/i);
  });

  it('logout invalida o refresh token', async () => {
    const seed = await seedSimples();
    const app = await getApp();

    const login = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: seed.master.email, senha: seed.master.senha },
    });
    const { accessToken, refreshToken } = login.json();

    const logoutRes = await app.inject({
      method: 'POST',
      url: '/auth/logout',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { refreshToken },
    });
    expect(logoutRes.statusCode).toBe(200);

    // sessão removida do banco
    const sessao = await getPrisma().sessao.findUnique({ where: { token: refreshToken } });
    expect(sessao).toBeNull();
  });

  it('refresh com token inválido → 401', async () => {
    const app = await getApp();
    const res = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refreshToken: 'invalido' },
    });
    expect(res.statusCode).toBe(401);
  });

  it('rota protegida sem token → 401', async () => {
    const app = await getApp();
    const res = await app.inject({ method: 'GET', url: '/auth/me' });
    expect(res.statusCode).toBe(401);
  });

  it('login atualiza ultimoLoginEm do usuário', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const antes = await getPrisma().usuario.findUnique({ where: { id: seed.master.id } });
    expect(antes?.ultimoLoginEm).toBeNull();

    await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: seed.master.email, senha: seed.master.senha },
    });

    const depois = await getPrisma().usuario.findUnique({ where: { id: seed.master.id } });
    expect(depois?.ultimoLoginEm).toBeInstanceOf(Date);
  });
});
