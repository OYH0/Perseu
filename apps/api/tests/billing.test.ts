import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { getApp, getPrisma, resetDb, seedSimples, seedDev, login, closeAll } from './helpers';
import { verificarLimite, LimitePlanoError, grupoOperante, statusEfetivo } from '../src/modules/plataforma/assinatura.service.js';

async function grupoComEmpresa(nome = 'G') {
  const p = getPrisma();
  const grupo = await p.grupo.create({ data: { nome } });
  await p.empresa.create({ data: { nome: `${nome} Matriz`, grupoId: grupo.id } });
  return grupo.id;
}

describe('#66 Billing / Assinaturas', () => {
  beforeAll(async () => { await getApp(); });
  afterAll(async () => { await closeAll(); });
  beforeEach(async () => { await resetDb(); });

  it('statusEfetivo: trial vencido e cortesia expirada viram suspenso', () => {
    const ontem = new Date(Date.now() - 86400000);
    const amanha = new Date(Date.now() + 86400000);
    expect(statusEfetivo({ status: 'trial', trialAte: ontem, expiraEm: null })).toBe('suspenso');
    expect(statusEfetivo({ status: 'trial', trialAte: amanha, expiraEm: null })).toBe('trial');
    expect(statusEfetivo({ status: 'cortesia', trialAte: null, expiraEm: ontem })).toBe('suspenso');
    expect(statusEfetivo({ status: 'cortesia', trialAte: null, expiraEm: null })).toBe('cortesia');
  });

  it('plano Base limita empresas (2) — erro 403 com código específico', async () => {
    const grupoId = await grupoComEmpresa('Base'); // já tem 1 empresa
    await getPrisma().assinatura.create({ data: { grupoId, planoId: 'base', status: 'cortesia' } });
    // 2ª empresa: ok (uso 1 -> 2). 3ª: estoura.
    await expect(verificarLimite(grupoId, 'empresas')).resolves.toBeUndefined();
    await getPrisma().empresa.create({ data: { nome: 'Base 2', grupoId } });
    try {
      await verificarLimite(grupoId, 'empresas');
      expect.unreachable('deveria ter lançado LimitePlanoError');
    } catch (e) {
      expect(e).toBeInstanceOf(LimitePlanoError);
      expect((e as LimitePlanoError).statusCode).toBe(403);
      expect((e as LimitePlanoError).code).toBe('limite_empresas_atingido');
    }
  });

  it('plano Enterprise é ilimitado', async () => {
    const grupoId = await grupoComEmpresa('Ent');
    await getPrisma().assinatura.create({ data: { grupoId, planoId: 'enterprise', status: 'cortesia' } });
    for (let i = 0; i < 10; i++) await getPrisma().empresa.create({ data: { nome: `e${i}`, grupoId } });
    await expect(verificarLimite(grupoId, 'empresas')).resolves.toBeUndefined();
  });

  it('grupoOperante: suspenso/expirado bloqueia; cortesia opera', async () => {
    const a = await grupoComEmpresa('A');
    await getPrisma().assinatura.create({ data: { grupoId: a, planoId: 'pro', status: 'suspenso' } });
    expect(await grupoOperante(a)).toBe(false);

    const b = await grupoComEmpresa('B');
    await getPrisma().assinatura.create({ data: { grupoId: b, planoId: 'enterprise', status: 'cortesia', expiraEm: null } });
    expect(await grupoOperante(b)).toBe(true);
  });

  it('rota de criar empresa devolve 403 limite_empresas_atingido ao estourar o plano', async () => {
    const seed = await seedSimples();
    const p = getPrisma();
    // vincula as 2 empresas do seed a um grupo com plano Base (max 2 empresas)
    const grupo = await p.grupo.create({ data: { nome: 'Lotado' } });
    await p.empresa.update({ where: { id: seed.empresa.id }, data: { grupoId: grupo.id } });
    await p.empresa.update({ where: { id: seed.empresaB.id }, data: { grupoId: grupo.id } });
    await p.assinatura.create({ data: { grupoId: grupo.id, planoId: 'base', status: 'cortesia' } });

    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);
    const r = await app.inject({
      method: 'POST', url: '/admin/empresas',
      headers: { authorization: `Bearer ${token}` },
      payload: { nome: 'Terceira Empresa' },
    });
    expect(r.statusCode).toBe(403);
    expect(r.json().code).toBe('limite_empresas_atingido');
  });

  it('endpoint /admin/plataforma/assinaturas é exclusivo do DEV (planos vêm do banco)', async () => {
    const seed = await seedSimples();
    const dev = await seedDev();
    const app = await getApp();

    const tMaster = await login(seed.master.email, seed.master.senha);
    const r403 = await app.inject({ method: 'GET', url: '/admin/plataforma/assinaturas', headers: { authorization: `Bearer ${tMaster}` } });
    expect(r403.statusCode).toBe(403);

    const tDev = await login(dev.email, dev.senha);
    const ok = await app.inject({ method: 'GET', url: '/admin/plataforma/assinaturas', headers: { authorization: `Bearer ${tDev}` } });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().planos.length).toBe(4); // base/pro/enterprise/custom (tabela Plano)
    const base = ok.json().planos.find((p: { id: string }) => p.id === 'base');
    expect(base.maxEmpresas).toBe(2);
    expect(base.maxTiposEstoque).toBe(2);
  });

  it('DEV coloca grupo em cortesia via PUT (com observações) e o histórico registra', async () => {
    const dev = await seedDev();
    const grupoId = await grupoComEmpresa('Camerino');
    const app = await getApp();
    const tDev = await login(dev.email, dev.senha);
    const r = await app.inject({
      method: 'PUT', url: `/admin/plataforma/assinaturas/${grupoId}`,
      headers: { authorization: `Bearer ${tDev}` },
      payload: { planoId: 'enterprise', status: 'cortesia', expiraEm: null, observacoes: 'Parceiro beta — sem cobrança' },
    });
    expect(r.statusCode).toBe(200);
    expect(r.json().status).toBe('cortesia');
    expect(r.json().planoId).toBe('enterprise');
    expect(r.json().observacoes).toBe('Parceiro beta — sem cobrança');

    const h = await app.inject({ method: 'GET', url: `/admin/plataforma/assinaturas/${grupoId}/historico`, headers: { authorization: `Bearer ${tDev}` } });
    expect(h.statusCode).toBe(200);
    expect(h.json().itens.length).toBeGreaterThanOrEqual(1);
    expect(h.json().itens[0].descricao).toContain('cortesia');
  });

  it('GET /admin/plataforma/dashboard é exclusivo do DEV e traz contagens + serviços', async () => {
    const seed = await seedSimples();
    const dev = await seedDev();
    const p = getPrisma();
    const grupo = await p.grupo.create({ data: { nome: 'Dash' } });
    await p.empresa.update({ where: { id: seed.empresa.id }, data: { grupoId: grupo.id } });
    await p.assinatura.create({ data: { grupoId: grupo.id, planoId: 'enterprise', status: 'cortesia' } });

    const app = await getApp();
    const tMaster = await login(seed.master.email, seed.master.senha);
    const r403 = await app.inject({ method: 'GET', url: '/admin/plataforma/dashboard', headers: { authorization: `Bearer ${tMaster}` } });
    expect(r403.statusCode).toBe(403);

    const tDev = await login(dev.email, dev.senha);
    const ok = await app.inject({ method: 'GET', url: '/admin/plataforma/dashboard', headers: { authorization: `Bearer ${tDev}` } });
    expect(ok.statusCode).toBe(200);
    const body = ok.json();
    expect(body.grupos.total).toBe(1);
    expect(body.grupos.cortesia).toBe(1);
    expect(body.servicos.postgres).toBe(true);
    expect(body.servicos.crmApi).toBe(true);
    expect(body.distribuicaoPorPlano.Enterprise).toBe(1);
  });

  it('login de usuário de grupo suspenso é bloqueado (403 grupo_suspenso)', async () => {
    const seed = await seedSimples();
    const p = getPrisma();
    const grupo = await p.grupo.create({ data: { nome: 'Susp' } });
    await p.empresa.update({ where: { id: seed.empresa.id }, data: { grupoId: grupo.id } });
    await p.empresa.update({ where: { id: seed.empresaB.id }, data: { grupoId: grupo.id } });
    await p.assinatura.create({ data: { grupoId: grupo.id, planoId: 'pro', status: 'suspenso' } });

    const app = await getApp();
    const r = await app.inject({ method: 'POST', url: '/auth/login', payload: { email: seed.master.email, senha: seed.master.senha } });
    expect(r.statusCode).toBe(403);
    expect(r.json().code).toBe('grupo_suspenso');
  });

  it('DEV edita nome/slogan do grupo via PUT /admin/grupos/:id', async () => {
    const dev = await seedDev();
    const grupoId = await grupoComEmpresa('Antigo');
    const app = await getApp();
    const tDev = await login(dev.email, dev.senha);
    const r = await app.inject({
      method: 'PUT', url: `/admin/grupos/${grupoId}`,
      headers: { authorization: `Bearer ${tDev}` },
      payload: { nome: 'Novo Nome', slogan: 'Slogan novo' },
    });
    expect(r.statusCode).toBe(200);
    expect(r.json().nome).toBe('Novo Nome');
    const g = await getPrisma().grupo.findUnique({ where: { id: grupoId } });
    expect(g?.slogan).toBe('Slogan novo');
  });
});
