import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { getApp, getPrisma, resetDb, seedSimples, login, closeAll } from './helpers';

/**
 * RBAC-01 — Aceitação de convite (jornada que o e-mail inicia e a UI agora fecha).
 * Backend já existia; aqui travamos o fluxo ponta a ponta e os casos de erro que a
 * tela precisa tratar (token usado / expirado) — para nunca criar usuário indevido.
 */
describe('Convites — aceitação ponta a ponta', () => {
  beforeAll(async () => { await getApp(); });
  afterAll(async () => { await closeAll(); });
  beforeEach(async () => { await resetDb(); });

  const H = (tk: string) => ({ authorization: `Bearer ${tk}` });
  const EMAIL = 'novo.colaborador@test.com';
  const SENHA = 'Convite@2026'; // forte: maiúscula + número + especial

  async function criarConvite(empresaId: string, masterTk: string, email = EMAIL) {
    const app = await getApp();
    const r = await app.inject({
      method: 'POST', url: '/convites', headers: H(masterTk),
      payload: { email, papel: 'staff', empresaId, permissoes: [{ modulo: 'estoque', acoes: ['visualizar'] }] },
    });
    return r;
  }

  /** Token bruto (a resposta devolve só o link; a tela recebe ?token=). */
  async function tokenDe(email = EMAIL): Promise<string> {
    const c = await getPrisma().conviteUsuario.findFirst({ where: { email }, orderBy: { createdAt: 'desc' } });
    return c!.token;
  }

  it('JORNADA: master convida → info → aceita → vínculo criado → login funciona', async () => {
    const seed = await seedSimples();
    const masterTk = await login(seed.master.email, seed.master.senha);
    const app = await getApp();

    const criado = await criarConvite(seed.empresa.id, masterTk);
    expect(criado.statusCode).toBe(201);
    const token = await tokenDe();

    // info pública mostra para onde o convite leva
    const info = await app.inject({ method: 'GET', url: `/convites/info/${token}` });
    expect(info.statusCode).toBe(200);
    expect(info.json()).toMatchObject({ email: EMAIL, papel: 'staff' });
    expect(info.json().empresa).toBeTruthy();

    // aceitar cria a conta
    const aceite = await app.inject({ method: 'POST', url: '/convites/aceitar', payload: { token, nome: 'Novo Colaborador', senha: SENHA } });
    expect(aceite.statusCode).toBe(200);
    expect(aceite.json().usuarioId).toBeTruthy();

    // vínculo usuário-empresa criado com o papel/permissões do convite
    const p = getPrisma();
    const usuario = await p.usuario.findUnique({ where: { email: EMAIL }, include: { empresas: true } });
    expect(usuario).not.toBeNull();
    expect(usuario!.empresas).toHaveLength(1);
    expect(usuario!.empresas[0]).toMatchObject({ empresaId: seed.empresa.id, papel: 'staff' });

    // e o login do recém-criado funciona
    const novoTk = await login(EMAIL, SENHA);
    expect(novoTk).toBeTruthy();
  });

  it('TOKEN USADO: aceitar duas vezes → 2ª retorna 410 e não duplica', async () => {
    const seed = await seedSimples();
    const masterTk = await login(seed.master.email, seed.master.senha);
    const app = await getApp();
    await criarConvite(seed.empresa.id, masterTk);
    const token = await tokenDe();

    const primeira = await app.inject({ method: 'POST', url: '/convites/aceitar', payload: { token, nome: 'Novo', senha: SENHA } });
    expect(primeira.statusCode).toBe(200);

    const segunda = await app.inject({ method: 'POST', url: '/convites/aceitar', payload: { token, nome: 'Novo de novo', senha: SENHA } });
    expect(segunda.statusCode).toBe(410); // já utilizado
    // continua existindo só 1 usuário com esse e-mail
    expect(await getPrisma().usuario.count({ where: { email: EMAIL } })).toBe(1);
  });

  it('TOKEN EXPIRADO: info e aceitar retornam 410 e NÃO criam usuário', async () => {
    const seed = await seedSimples();
    const masterTk = await login(seed.master.email, seed.master.senha);
    const app = await getApp();
    await criarConvite(seed.empresa.id, masterTk);
    const token = await tokenDe();
    // força o vencimento no passado
    await getPrisma().conviteUsuario.update({ where: { token }, data: { expiresAt: new Date('2020-01-01') } });

    expect((await app.inject({ method: 'GET', url: `/convites/info/${token}` })).statusCode).toBe(410);
    const aceite = await app.inject({ method: 'POST', url: '/convites/aceitar', payload: { token, nome: 'Tarde', senha: SENHA } });
    expect(aceite.statusCode).toBe(410);
    expect(await getPrisma().usuario.count({ where: { email: EMAIL } })).toBe(0);
  });

  it('TOKEN INEXISTENTE: info retorna 404', async () => {
    const app = await getApp();
    const r = await app.inject({ method: 'GET', url: '/convites/info/inexistente-aaaaaaaaaaaa' });
    expect(r.statusCode).toBe(404);
  });

  it('E-MAIL JÁ EXISTENTE: aceite cria só o vínculo (não duplica usuário nem troca a senha)', async () => {
    const seed = await seedSimples();
    const p = getPrisma();
    const masterTk = await login(seed.master.email, seed.master.senha); // master cobre A e B
    const app = await getApp();

    // convida o admin existente (que já tem empresa A) para a empresa B
    const r = await criarConvite(seed.empresaB.id, masterTk, seed.admin.email);
    expect(r.statusCode).toBe(201);
    const token = await tokenDe(seed.admin.email);

    const aceite = await app.inject({ method: 'POST', url: '/convites/aceitar', payload: { token, nome: 'Ignorado', senha: SENHA } });
    expect(aceite.statusCode).toBe(200);

    // continua sendo UM usuário; ganhou o vínculo da empresa B com o papel do convite
    expect(await p.usuario.count({ where: { email: seed.admin.email } })).toBe(1);
    const admin = await p.usuario.findUnique({ where: { email: seed.admin.email }, include: { empresas: true } });
    expect(admin!.empresas).toHaveLength(2);
    expect(admin!.empresas.some((e) => e.empresaId === seed.empresaB.id && e.papel === 'staff')).toBe(true);

    // a senha original NÃO foi sobrescrita pela senha digitada no aceite
    await expect(login(seed.admin.email, seed.admin.senha)).resolves.toBeTruthy();
    await expect(login(seed.admin.email, SENHA)).rejects.toThrow();
  });

  // ── RBAC-03: cancelamento de convite ──
  it('CANCELAR: master cancela convite pendente → 200 e ele some', async () => {
    const seed = await seedSimples();
    const tk = await login(seed.master.email, seed.master.senha);
    const app = await getApp();
    const id = (await criarConvite(seed.empresa.id, tk)).json().id;

    const del = await app.inject({ method: 'DELETE', url: `/convites/${id}`, headers: H(tk) });
    expect(del.statusCode).toBe(200);
    expect(await getPrisma().conviteUsuario.findUnique({ where: { id } })).toBeNull();
  });

  it('CANCELADO não pode mais ser aceito (token deixa de existir)', async () => {
    const seed = await seedSimples();
    const tk = await login(seed.master.email, seed.master.senha);
    const app = await getApp();
    const id = (await criarConvite(seed.empresa.id, tk)).json().id;
    const token = await tokenDe();
    await app.inject({ method: 'DELETE', url: `/convites/${id}`, headers: H(tk) });

    expect((await app.inject({ method: 'GET', url: `/convites/info/${token}` })).statusCode).toBe(404);
    const aceite = await app.inject({ method: 'POST', url: '/convites/aceitar', payload: { token, nome: 'X', senha: SENHA } });
    expect(aceite.statusCode).toBe(404);
    expect(await getPrisma().usuario.count({ where: { email: EMAIL } })).toBe(0);
  });

  it('CANCELAR DUAS VEZES: a 2ª retorna 404, sem 500 (idempotente)', async () => {
    const seed = await seedSimples();
    const tk = await login(seed.master.email, seed.master.senha);
    const app = await getApp();
    const id = (await criarConvite(seed.empresa.id, tk)).json().id;
    expect((await app.inject({ method: 'DELETE', url: `/convites/${id}`, headers: H(tk) })).statusCode).toBe(200);
    expect((await app.inject({ method: 'DELETE', url: `/convites/${id}`, headers: H(tk) })).statusCode).toBe(404);
  });

  it('RBAC: staff não pode cancelar convite → 403 (convite intacto)', async () => {
    const seed = await seedSimples();
    const masterTk = await login(seed.master.email, seed.master.senha);
    const staffTk = await login(seed.staff.email, seed.staff.senha);
    const app = await getApp();
    const id = (await criarConvite(seed.empresa.id, masterTk)).json().id;

    const del = await app.inject({ method: 'DELETE', url: `/convites/${id}`, headers: H(staffTk) });
    expect(del.statusCode).toBe(403);
    expect(await getPrisma().conviteUsuario.findUnique({ where: { id } })).not.toBeNull();
  });
});
