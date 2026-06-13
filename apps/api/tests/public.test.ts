import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { getApp, getPrisma, resetDb, seedSimples, seedDev, login, closeAll } from './helpers';

describe('#67 Rotas públicas da landing', () => {
  beforeAll(async () => { await getApp(); });
  afterAll(async () => { await closeAll(); });
  beforeEach(async () => { await resetDb(); });

  it('GET /public/planos lista planos ativos SEM autenticação', async () => {
    const app = await getApp();
    const r = await app.inject({ method: 'GET', url: '/public/planos' });
    expect(r.statusCode).toBe(200);
    const planos = r.json().planos as { id: string; precoMensal: number | null; maxEmpresas: number | null }[];
    expect(planos.length).toBeGreaterThanOrEqual(3);
    const base = planos.find((p) => p.id === 'base');
    expect(base?.precoMensal).toBe(99);
    expect(base?.maxEmpresas).toBe(2);
    // ordenado por preço: base primeiro
    expect(planos[0]?.id).toBe('base');
  });

  it('POST /public/leads salva lead da landing (sem token)', async () => {
    const app = await getApp();
    const r = await app.inject({
      method: 'POST', url: '/public/leads',
      payload: { nome: 'João Dono', empresa: 'Padaria Central', telefone: '85 99999-0000', email: 'JOAO@padaria.com' },
    });
    expect(r.statusCode).toBe(201);
    expect(r.json().ok).toBe(true);

    const lead = await getPrisma().leadPlataforma.findFirst();
    expect(lead?.nome).toBe('João Dono');
    expect(lead?.email).toBe('joao@padaria.com'); // normalizado p/ minúsculas
    expect(lead?.origem).toBe('landing');
  });

  it('POST /public/leads valida campos (400) e honeypot não salva nada', async () => {
    const app = await getApp();
    const invalido = await app.inject({
      method: 'POST', url: '/public/leads',
      payload: { nome: 'X', empresa: '', telefone: '1', email: 'nao-eh-email' },
    });
    expect(invalido.statusCode).toBe(400);

    // bot preencheu o honeypot: responde 201 (sem dar pista) mas NÃO persiste
    const bot = await app.inject({
      method: 'POST', url: '/public/leads',
      payload: { nome: 'Bot Spam', empresa: 'Spam Inc', telefone: '11 1111-1111', email: 'bot@spam.com', website: 'http://spam' },
    });
    expect(bot.statusCode).toBe(201);
    expect(await getPrisma().leadPlataforma.count()).toBe(0);
  });

  it('GET /admin/plataforma/leads é exclusivo do DEV', async () => {
    const seed = await seedSimples();
    const dev = await seedDev();
    await getPrisma().leadPlataforma.create({
      data: { nome: 'Maria', empresa: 'Mercado M', telefone: '85 98888-7777', email: 'maria@m.com' },
    });

    const app = await getApp();
    const tMaster = await login(seed.master.email, seed.master.senha);
    const r403 = await app.inject({ method: 'GET', url: '/admin/plataforma/leads', headers: { authorization: `Bearer ${tMaster}` } });
    expect(r403.statusCode).toBe(403);

    const tDev = await login(dev.email, dev.senha);
    const ok = await app.inject({ method: 'GET', url: '/admin/plataforma/leads', headers: { authorization: `Bearer ${tDev}` } });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().total).toBe(1);
    expect(ok.json().itens[0].nome).toBe('Maria');
  });
});
