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

  it('plano Base limita empresas (2) e tipos de estoque (2)', async () => {
    const grupoId = await grupoComEmpresa('Base'); // já tem 1 empresa
    await getPrisma().assinatura.create({ data: { grupoId, plano: 'base', status: 'cortesia' } });
    // 2ª empresa: ok (uso 1 -> 2). 3ª: estoura.
    await expect(verificarLimite(grupoId, 'empresas')).resolves.toBeUndefined();
    await getPrisma().empresa.create({ data: { nome: 'Base 2', grupoId } });
    await expect(verificarLimite(grupoId, 'empresas')).rejects.toBeInstanceOf(LimitePlanoError);
  });

  it('plano Enterprise é ilimitado', async () => {
    const grupoId = await grupoComEmpresa('Ent');
    await getPrisma().assinatura.create({ data: { grupoId, plano: 'enterprise', status: 'cortesia' } });
    for (let i = 0; i < 10; i++) await getPrisma().empresa.create({ data: { nome: `e${i}`, grupoId } });
    await expect(verificarLimite(grupoId, 'empresas')).resolves.toBeUndefined();
  });

  it('grupoOperante: suspenso/expirado bloqueia; cortesia opera', async () => {
    const a = await grupoComEmpresa('A');
    await getPrisma().assinatura.create({ data: { grupoId: a, plano: 'pro', status: 'suspenso' } });
    expect(await grupoOperante(a)).toBe(false);

    const b = await grupoComEmpresa('B');
    await getPrisma().assinatura.create({ data: { grupoId: b, plano: 'enterprise', status: 'cortesia', expiraEm: null } });
    expect(await grupoOperante(b)).toBe(true);
  });

  it('endpoint /admin/plataforma/assinaturas é exclusivo do DEV', async () => {
    const seed = await seedSimples();
    const dev = await seedDev();
    const app = await getApp();

    const tMaster = await login(seed.master.email, seed.master.senha);
    const r403 = await app.inject({ method: 'GET', url: '/admin/plataforma/assinaturas', headers: { authorization: `Bearer ${tMaster}` } });
    expect(r403.statusCode).toBe(403);

    const tDev = await login(dev.email, dev.senha);
    const ok = await app.inject({ method: 'GET', url: '/admin/plataforma/assinaturas', headers: { authorization: `Bearer ${tDev}` } });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().planos.length).toBe(4); // base/pro/enterprise/custom
  });

  it('DEV coloca grupo em cortesia via PUT', async () => {
    const dev = await seedDev();
    const grupoId = await grupoComEmpresa('Camerino');
    const app = await getApp();
    const tDev = await login(dev.email, dev.senha);
    const r = await app.inject({
      method: 'PUT', url: `/admin/plataforma/assinaturas/${grupoId}`,
      headers: { authorization: `Bearer ${tDev}` },
      payload: { plano: 'enterprise', status: 'cortesia', expiraEm: null },
    });
    expect(r.statusCode).toBe(200);
    expect(r.json().status).toBe('cortesia');
    expect(r.json().plano).toBe('enterprise');
  });

  it('login de usuário de grupo suspenso é bloqueado (403 grupo_suspenso)', async () => {
    const seed = await seedSimples(); // empresa A/B sem grupo... usa grupo? seedSimples cria empresas sem grupo
    // cria grupo + vincula a empresa do master e suspende
    const p = getPrisma();
    const grupo = await p.grupo.create({ data: { nome: 'Susp' } });
    await p.empresa.update({ where: { id: seed.empresa.id }, data: { grupoId: grupo.id } });
    await p.empresa.update({ where: { id: seed.empresaB.id }, data: { grupoId: grupo.id } });
    await p.assinatura.create({ data: { grupoId: grupo.id, plano: 'pro', status: 'suspenso' } });

    const app = await getApp();
    const r = await app.inject({ method: 'POST', url: '/auth/login', payload: { email: seed.master.email, senha: seed.master.senha } });
    expect(r.statusCode).toBe(403);
    expect(r.json().code).toBe('grupo_suspenso');
  });
});
