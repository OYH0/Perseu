import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { getApp, getPrisma, resetDb, seedPdv, criarProduto, login, closeAll, type SeedPdv } from './helpers';

/**
 * pdv-api — produto independente. Autenticação de operador, venda offline-first
 * (grava local + outbox) e caixa. O fluxo já foi validado E2E ao vivo; aqui travamos
 * o comportamento contra regressão.
 */
describe('pdv-api', () => {
  let seed: SeedPdv;
  beforeAll(async () => { await getApp(); });
  afterAll(async () => { await closeAll(); });
  beforeEach(async () => { await resetDb(); seed = await seedPdv(); });

  async function post(url: string, payload: unknown, token?: string) {
    const app = await getApp();
    return app.inject({ method: 'POST', url, payload, headers: token ? { authorization: `Bearer ${token}` } : {} });
  }
  async function get(url: string, token?: string) {
    const app = await getApp();
    return app.inject({ method: 'GET', url, headers: token ? { authorization: `Bearer ${token}` } : {} });
  }

  /* ── Autenticação ── */
  it('login com PIN errado retorna 401', async () => {
    const res = await post('/auth/login', { codigo: seed.codigo, pin: '0000' });
    expect(res.statusCode).toBe(401);
  });

  it('login válido retorna token e só as lojas autorizadas', async () => {
    const res = await post('/auth/login', { codigo: seed.codigo, pin: seed.pin });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.token).toBeTruthy();
    expect(body.empresas).toHaveLength(1);
    expect(body.empresas[0].id).toBe(seed.empresaId);
  });

  it('endpoints protegidos exigem token (401 sem token)', async () => {
    expect((await get(`/produtos?empresaId=${seed.empresaId}`)).statusCode).toBe(401);
    expect((await post('/vendas', {}, undefined)).statusCode).toBe(401);
    expect((await post('/caixa/abrir', { empresaId: seed.empresaId }, undefined)).statusCode).toBe(401);
  });

  it('operador não acessa loja fora das autorizadas (403)', async () => {
    const token = await login(seed.codigo, seed.pin);
    expect((await get(`/produtos?empresaId=${seed.empresaOutra}`, token)).statusCode).toBe(403);
    const venda = await post('/vendas', { empresaId: seed.empresaOutra, itens: [{ produtoId: 'x', quantidade: 1, precoUnitario: 1 }], formaPagamento: 'dinheiro' }, token);
    expect(venda.statusCode).toBe(403);
  });

  /* ── Venda (offline-first) ── */
  it('venda baixa a réplica local, grava operadorId e enfileira o evento (outbox)', async () => {
    const token = await login(seed.codigo, seed.pin);
    const prod = await criarProduto(seed.empresaId, 'Cabo', 10, 30);
    const res = await post('/vendas', { empresaId: seed.empresaId, itens: [{ produtoId: prod.id, quantidade: 2, precoUnitario: 30 }], formaPagamento: 'dinheiro', valorPago: 100 }, token);
    expect(res.statusCode).toBe(201);
    expect(res.json().total).toBe(60);
    expect(res.json().troco).toBe(40);

    const p = getPrisma();
    const v = await p.venda.findFirst({ where: { empresaId: seed.empresaId } });
    expect(v!.operadorId).toBe(seed.operadorId);
    expect(v!.operador).toBe('Caixa Teste'); // nome do TOKEN, não do body
    const atual = await p.produtoPdv.findUnique({ where: { id: prod.id } });
    expect(Number(atual!.estoqueDisponivel)).toBe(8); // 10 - 2
    const outbox = await p.eventoOutbox.findFirst({ where: { tipo: 'venda.realizada' } });
    expect(outbox).not.toBeNull();
  });

  it('recusa venda com estoque insuficiente', async () => {
    const token = await login(seed.codigo, seed.pin);
    const prod = await criarProduto(seed.empresaId, 'Item', 1, 10);
    const res = await post('/vendas', { empresaId: seed.empresaId, itens: [{ produtoId: prod.id, quantidade: 5, precoUnitario: 10 }], formaPagamento: 'dinheiro' }, token);
    expect(res.statusCode).toBe(400);
    expect(await getPrisma().venda.count()).toBe(0);
  });

  it('fiado exige cliente identificado', async () => {
    const token = await login(seed.codigo, seed.pin);
    const prod = await criarProduto(seed.empresaId, 'Item', 5, 10);
    const res = await post('/vendas', { empresaId: seed.empresaId, itens: [{ produtoId: prod.id, quantidade: 1, precoUnitario: 10 }], formaPagamento: 'fiado' }, token);
    expect(res.statusCode).toBe(400);
  });

  /* ── Caixa ── */
  it('abre caixa, registra sangria e fecha com resumo', async () => {
    const token = await login(seed.codigo, seed.pin);
    const prod = await criarProduto(seed.empresaId, 'Item', 10, 50);

    const abrir = await post('/caixa/abrir', { empresaId: seed.empresaId, valorAbertura: 100 }, token);
    expect(abrir.statusCode).toBe(201);
    const caixaId = abrir.json().id;

    await post('/vendas', { empresaId: seed.empresaId, caixaId, itens: [{ produtoId: prod.id, quantidade: 1, precoUnitario: 50 }], formaPagamento: 'dinheiro' }, token);
    await post(`/caixa/${caixaId}/movimento`, { tipo: 'sangria', valor: 30 }, token);

    const resumo = await get(`/caixa/aberto?empresaId=${seed.empresaId}`, token);
    const r = resumo.json();
    expect(r.aberto).toBe(true);
    expect(r.quantidadeVendas).toBe(1);
    expect(r.sangrias).toBe(30);
    expect(r.saldoEsperado).toBe(120); // 100 abertura + 50 venda dinheiro - 30 sangria

    const fechar = await post(`/caixa/${caixaId}/fechar`, { valorFechamento: 120 }, token);
    expect(fechar.statusCode).toBe(200);
    expect((await getPrisma().caixa.findUnique({ where: { id: caixaId } }))!.status).toBe('fechado');
  });

  it('não abre dois caixas para a mesma loja', async () => {
    const token = await login(seed.codigo, seed.pin);
    expect((await post('/caixa/abrir', { empresaId: seed.empresaId, valorAbertura: 0 }, token)).statusCode).toBe(201);
    expect((await post('/caixa/abrir', { empresaId: seed.empresaId, valorAbertura: 0 }, token)).statusCode).toBe(409);
  });
});

// import tardio p/ evitar ciclo no topo
import { closeAll } from './helpers';
