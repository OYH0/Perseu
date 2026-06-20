import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { getApp, getPrisma, resetDb, seedSimples, login, closeAll } from './helpers';

/**
 * Centro de custo hierárquico: CRUD + trava de ciclo, guardas de exclusão,
 * rollup (soma dos filhos no pai), DRE por centro (com descendentes), isolamento
 * multiempresa e RBAC (financeiro).
 */
describe('Centro de Custo Hierárquico', () => {
  beforeAll(async () => { await getApp(); });
  afterAll(async () => { await closeAll(); });
  beforeEach(async () => { await resetDb(); });

  const PERIODO = 'periodo=personalizado&inicio=2020-01-01&fim=2035-12-31';
  const H = (tk: string) => ({ authorization: `Bearer ${tk}` });

  async function criar(app: Awaited<ReturnType<typeof getApp>>, tk: string, empresaId: string, nome: string, paiId?: string) {
    const r = await app.inject({ method: 'POST', url: '/financeiro/centros-custo', headers: H(tk), payload: { empresaId, nome, paiId } });
    return r.json();
  }

  it('CRUD + hierarquia: cria raiz e filho, lista com paiId', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const tk = await login(seed.admin.email, seed.admin.senha);
    const op = await criar(app, tk, seed.empresa.id, 'Operações');
    const coz = await criar(app, tk, seed.empresa.id, 'Cozinha', op.id);
    expect(coz.paiId).toBe(op.id);
    const lista = (await app.inject({ method: 'GET', url: `/financeiro/centros-custo?empresaId=${seed.empresa.id}`, headers: H(tk) })).json();
    expect(lista).toHaveLength(2);
  });

  it('impede ciclo ao mover (pai vira filho do próprio descendente)', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const tk = await login(seed.admin.email, seed.admin.senha);
    const op = await criar(app, tk, seed.empresa.id, 'Operações');
    const coz = await criar(app, tk, seed.empresa.id, 'Cozinha', op.id);
    const r1 = await app.inject({ method: 'PUT', url: `/financeiro/centros-custo/${op.id}`, headers: H(tk), payload: { paiId: coz.id } });
    expect(r1.statusCode).toBe(400);
    const r2 = await app.inject({ method: 'PUT', url: `/financeiro/centros-custo/${op.id}`, headers: H(tk), payload: { paiId: op.id } });
    expect(r2.statusCode).toBe(400);
  });

  it('exclusão: bloqueia com filhos (409) e com lançamentos (409); permite folha vazia', async () => {
    const seed = await seedSimples();
    const p = getPrisma();
    const app = await getApp();
    const tk = await login(seed.admin.email, seed.admin.senha);
    const op = await criar(app, tk, seed.empresa.id, 'Operações');
    const coz = await criar(app, tk, seed.empresa.id, 'Cozinha', op.id);

    // pai com filho → 409
    expect((await app.inject({ method: 'DELETE', url: `/financeiro/centros-custo/${op.id}`, headers: H(tk) })).statusCode).toBe(409);
    // centro com lançamento → 409
    await p.despesa.create({ data: { empresaId: seed.empresa.id, descricao: 'X', categoria: 'Fixas', dataVencimento: new Date('2026-06-01'), valor: 100, status: 'Pendente', centroCustoId: coz.id } });
    expect((await app.inject({ method: 'DELETE', url: `/financeiro/centros-custo/${coz.id}`, headers: H(tk) })).statusCode).toBe(409);
    // folha vazia → 200
    const livre = await criar(app, tk, seed.empresa.id, 'Marketing');
    expect((await app.inject({ method: 'DELETE', url: `/financeiro/centros-custo/${livre.id}`, headers: H(tk) })).statusCode).toBe(200);
  });

  it('rollup: soma despesas/receitas dos filhos no pai; lançamentos sem centro à parte', async () => {
    const seed = await seedSimples();
    const p = getPrisma();
    const app = await getApp();
    const tk = await login(seed.admin.email, seed.admin.senha);
    const op = await criar(app, tk, seed.empresa.id, 'Operações');
    const coz = await criar(app, tk, seed.empresa.id, 'Cozinha', op.id);
    const del = await criar(app, tk, seed.empresa.id, 'Delivery', op.id);

    const D = new Date('2026-06-10');
    await p.despesa.create({ data: { empresaId: seed.empresa.id, descricao: 'Gás', categoria: 'Fixas', dataVencimento: D, valor: 100, status: 'Pendente', centroCustoId: coz.id } });
    await p.despesa.create({ data: { empresaId: seed.empresa.id, descricao: 'Moto', categoria: 'Fixas', dataVencimento: D, valor: 30, status: 'Pendente', centroCustoId: del.id } });
    await p.receita.create({ data: { empresaId: seed.empresa.id, descricao: 'iFood', categoria: 'Vendas', data: D, valor: 200, status: 'Recebida', centroCustoId: del.id } });
    await p.despesa.create({ data: { empresaId: seed.empresa.id, descricao: 'Sem centro', categoria: 'Fixas', dataVencimento: D, valor: 999, status: 'Pendente' } });

    const roll = (await app.inject({ method: 'GET', url: `/financeiro/centros-custo/rollup?empresaId=${seed.empresa.id}&${PERIODO}`, headers: H(tk) })).json();
    const raizOp = roll.arvore.find((n: { centro: { id: string } }) => n.centro.id === op.id);
    expect(raizOp.total.despesas).toBe(130); // 100 + 30
    expect(raizOp.total.receitas).toBe(200);
    expect(raizOp.saldo).toBe(70); // 200 − 130
    expect(raizOp.proprio.despesas).toBe(0); // nada direto no pai
    expect(roll.semCentro.despesas).toBe(999);
  });

  it('DRE por centro inclui descendentes e zera CMV (com aviso)', async () => {
    const seed = await seedSimples();
    const p = getPrisma();
    const app = await getApp();
    const tk = await login(seed.admin.email, seed.admin.senha);
    const op = await criar(app, tk, seed.empresa.id, 'Operações');
    const coz = await criar(app, tk, seed.empresa.id, 'Cozinha', op.id);
    const D = new Date('2026-06-10');
    await p.despesa.create({ data: { empresaId: seed.empresa.id, descricao: 'Aluguel cozinha', categoria: 'Aluguel', dataVencimento: D, valor: 500, status: 'Pendente', centroCustoId: coz.id } });
    await p.receita.create({ data: { empresaId: seed.empresa.id, descricao: 'Vendas cozinha', categoria: 'Vendas', data: D, valor: 1500, status: 'Recebida', centroCustoId: coz.id } });
    // despesa de outro centro NÃO deve entrar
    const adm = await criar(app, tk, seed.empresa.id, 'Administrativo');
    await p.despesa.create({ data: { empresaId: seed.empresa.id, descricao: 'RH', categoria: 'Aluguel', dataVencimento: D, valor: 9000, status: 'Pendente', centroCustoId: adm.id } });

    const dre = (await app.inject({ method: 'GET', url: `/relatorios/dre?empresaId=${seed.empresa.id}&${PERIODO}&centroCustoId=${op.id}`, headers: H(tk) })).json();
    expect(dre.centroCustoId).toBe(op.id);
    expect(dre.receitaBruta).toBe(1500);
    expect(dre.despesasOperacionais).toBe(500); // só a cozinha (descendente de Operações), não o Administrativo
    expect(dre.cmv).toBe(0);
    expect(dre.avisoCentro).toBeTruthy();
  });

  it('isola por empresa: admin de A não cria nem lê centros de B', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const tk = await login(seed.admin.email, seed.admin.senha); // admin só de A
    expect((await app.inject({ method: 'POST', url: '/financeiro/centros-custo', headers: H(tk), payload: { empresaId: seed.empresaB.id, nome: 'X' } })).statusCode).toBe(403);
    expect((await app.inject({ method: 'GET', url: `/financeiro/centros-custo?empresaId=${seed.empresaB.id}`, headers: H(tk) })).statusCode).toBe(403);
  });

  it('staff sem permissão de financeiro é bloqueado (RBAC)', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const tk = await login(seed.staff.email, seed.staff.senha);
    expect((await app.inject({ method: 'GET', url: `/financeiro/centros-custo?empresaId=${seed.empresa.id}`, headers: H(tk) })).statusCode).toBe(403);
  });
});
