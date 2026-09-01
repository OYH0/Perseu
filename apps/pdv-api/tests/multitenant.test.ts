import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { getApp, getPrisma, resetDb, seedPdv, login, closeAll, EMP, EMP_OUTRA, PIN } from './helpers';

/**
 * Isolamento entre lojas no PDV — a mesma classe de falha do ADR-019 no CRM:
 * **id não é autorização, escopo vem do token**.
 *
 * Os dois primeiros casos foram encontrados por auditoria em 2026-09-01 e
 * verificados EXPLORANDO antes da correção. Não são hipóteses:
 *
 * - `GET /lojas` não tinha autenticação NENHUMA e devolvia as empresas de todos
 *   os tenants, com nome do grupo e contagem de produtos;
 * - `POST /caixa/:id/movimento` aceitava sangria no caixa de OUTRA loja — uma
 *   escrita financeira que afeta o fechamento de quem nem soube.
 */
describe('PDV — isolamento entre lojas', () => {
  beforeAll(async () => { await getApp(); });
  afterAll(async () => { await closeAll(); });
  beforeEach(async () => { await resetDb(); });

  it('GET /lojas exige autenticação', async () => {
    await seedPdv();
    const app = await getApp();
    const res = await app.inject({ method: 'GET', url: '/lojas' });
    expect(res.statusCode).toBe(401);
  });

  it('GET /lojas devolve SÓ as lojas do operador, não as dos outros tenants', async () => {
    const seed = await seedPdv();
    const app = await getApp();
    const token = await login(seed.codigo, PIN);

    const res = await app.inject({ method: 'GET', url: '/lojas', headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(200);
    const ids = res.json().data.map((e: { id: string }) => e.id);
    expect(ids).toEqual([EMP]);
    expect(ids).not.toContain(EMP_OUTRA); // a outra loja existe no banco e NÃO pode aparecer
  });

  it('não registra sangria no caixa de outra loja', async () => {
    const seed = await seedPdv();
    const p = getPrisma();
    // Caixa aberto pertencente à OUTRA loja.
    const alheio = await p.caixa.create({
      data: { empresaId: EMP_OUTRA, operador: 'Outro', operadorId: 'x', status: 'aberto', valorAbertura: 100 },
    });
    const app = await getApp();
    const token = await login(seed.codigo, PIN);

    const res = await app.inject({
      method: 'POST', url: `/caixa/${alheio.id}/movimento`,
      headers: { authorization: `Bearer ${token}` },
      payload: { tipo: 'sangria', valor: 50, motivo: 'tentativa cross-tenant' },
    });
    expect(res.statusCode).toBe(403);

    // E o mais importante: nada foi gravado no caixa alheio.
    const movs = await p.movimentoCaixa.count({ where: { caixaId: alheio.id } });
    expect(movs).toBe(0);
  });

  it('não fecha nem lê o log do caixa de outra loja', async () => {
    const seed = await seedPdv();
    const p = getPrisma();
    const alheio = await p.caixa.create({
      data: { empresaId: EMP_OUTRA, operador: 'Outro', operadorId: 'x', status: 'aberto', valorAbertura: 100 },
    });
    const app = await getApp();
    const token = await login(seed.codigo, PIN);
    const h = { authorization: `Bearer ${token}` };

    const fechar = await app.inject({ method: 'POST', url: `/caixa/${alheio.id}/fechar`, headers: h, payload: { valorContado: 100 } });
    expect(fechar.statusCode).toBe(403);
    const log = await app.inject({ method: 'GET', url: `/caixa/${alheio.id}/log`, headers: h });
    expect(log.statusCode).toBe(403);
  });

  it('não lista produtos de outra loja', async () => {
    const seed = await seedPdv();
    const app = await getApp();
    const token = await login(seed.codigo, PIN);

    const res = await app.inject({
      method: 'GET', url: `/produtos?empresaId=${EMP_OUTRA}`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(403);
  });
});
