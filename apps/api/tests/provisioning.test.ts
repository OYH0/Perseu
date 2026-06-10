import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { getApp, getPrisma, resetDb, seedSimples, seedDev, login, closeAll, type SeedSimples } from './helpers';

/**
 * Provisionamento de GRUPOS (tenants white-label) — função de PLATAFORMA (ADR-013).
 * Só o DEV (dono do SaaS) cria grupos; master de grupo NÃO pode (403).
 */
describe('Provisionamento de grupos', () => {
  let seed: SeedSimples;
  let dev: { email: string; senha: string };
  beforeAll(async () => { await getApp(); });
  afterAll(async () => { await closeAll(); });
  beforeEach(async () => { await resetDb(); seed = await seedSimples(); dev = await seedDev(); });

  const baseInput = (over: Record<string, unknown> = {}) => ({
    nomeGrupo: 'PPCELL',
    setor: 'smartphones',
    empresaNome: 'PPCELL Matriz',
    masterNome: 'Dono PPCELL',
    masterEmail: `dono-${Date.now()}@ppcell.com.br`,
    masterSenha: 'Ppcell@2026',
    ...over,
  });

  async function provisionar(token: string, payload: Record<string, unknown>) {
    const app = await getApp();
    return app.inject({ method: 'POST', url: '/admin/grupos', headers: { authorization: `Bearer ${token}` }, payload });
  }

  it('DEV provisiona grupo do setor smartphones com tipos, empresa e master próprios', async () => {
    const token = await login(dev.email, dev.senha);
    const input = baseInput();
    const res = await provisionar(token, input);
    expect(res.statusCode).toBe(201);
    const r = res.json();
    expect(r.tiposCriados).toBe(5);

    const p = getPrisma();
    const grupo = await p.grupo.findUnique({ where: { id: r.grupoId } });
    expect(grupo!.nome).toBe('PPCELL');
    expect(grupo!.modulosAtivos).toContain('estoque');

    const tipos = await p.tipoEstoque.findMany({ where: { grupoId: r.grupoId } });
    expect(tipos.map((t) => t.slug).sort()).toEqual(['acessorios', 'audio', 'carregadores', 'pecas', 'smartphones'].sort());

    const empresa = await p.empresa.findUnique({ where: { id: r.empresaId } });
    expect(empresa!.grupoId).toBe(r.grupoId);

    // categorias de financeiro foram semeadas
    const catsReceita = await p.categoria.findMany({ where: { grupoId: r.grupoId, escopo: 'receita' } });
    expect(catsReceita.length).toBeGreaterThan(0);
  });

  it('o master criado consegue logar e enxerga só a própria empresa', async () => {
    const token = await login(dev.email, dev.senha);
    const input = baseInput();
    const res = await provisionar(token, input);
    expect(res.statusCode).toBe(201);

    const novoToken = await login(input.masterEmail, input.masterSenha);
    expect(novoToken).toBeTruthy();

    const app = await getApp();
    const me = await app.inject({ method: 'GET', url: '/auth/me', headers: { authorization: `Bearer ${novoToken}` } });
    const empresas = me.json().empresas;
    expect(empresas.length).toBe(1);
    expect(empresas[0].empresa.nome).toBe('PPCELL Matriz');
  });

  it('recusa e-mail já existente (409)', async () => {
    const token = await login(dev.email, dev.senha);
    const input = baseInput({ masterEmail: seed.admin.email }); // já existe
    const res = await provisionar(token, input);
    expect(res.statusCode).toBe(409);
  });

  it('setor desconhecido cai no template genérico', async () => {
    const token = await login(dev.email, dev.senha);
    const res = await provisionar(token, baseInput({ setor: 'inexistente' }));
    expect(res.statusCode).toBe(201);
    expect(res.json().setor).toBe('generico');
  });

  it('MASTER de grupo NÃO pode provisionar nem listar grupos (403) — ADR-013', async () => {
    const tMaster = await login(seed.master.email, seed.master.senha);
    expect((await provisionar(tMaster, baseInput())).statusCode).toBe(403);
    const app = await getApp();
    const lista = await app.inject({ method: 'GET', url: '/admin/grupos', headers: { authorization: `Bearer ${tMaster}` } });
    expect(lista.statusCode).toBe(403);
  });

  it('admin e staff não podem provisionar (403)', async () => {
    const tAdmin = await login(seed.admin.email, seed.admin.senha);
    const tStaff = await login(seed.staff.email, seed.staff.senha);
    expect((await provisionar(tAdmin, baseInput())).statusCode).toBe(403);
    expect((await provisionar(tStaff, baseInput())).statusCode).toBe(403);
  });

  it('lista grupos (DEV) inclui o recém-criado com contagens', async () => {
    const token = await login(dev.email, dev.senha);
    await provisionar(token, baseInput());
    const app = await getApp();
    const res = await app.inject({ method: 'GET', url: '/admin/grupos', headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    const ppcell = body.grupos.find((g: { nome: string }) => g.nome === 'PPCELL');
    expect(ppcell.totalEmpresas).toBe(1);
    expect(ppcell.totalUsuarios).toBe(1);
    expect(ppcell.tiposEstoque).toBe(5);
    expect(body.setores.length).toBeGreaterThan(0);
  });
});
