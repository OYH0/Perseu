import { randomUUID } from 'node:crypto';
import { beforeAll, afterAll, beforeEach, describe, expect, it } from 'vitest';
import { getApp, getPrisma, resetDb, seedPdv, criarProduto, login, closeAll, EMP } from './helpers.js';

let token = '';
let produtoId = '';
const auth = () => ({ authorization: `Bearer ${token}` });

beforeAll(async () => { await getApp(); });
afterAll(async () => { await closeAll(); });

beforeEach(async () => {
  await resetDb();
  const seed = await seedPdv();
  token = await login(seed.codigo, seed.pin);
  produtoId = (await criarProduto(EMP, 'Picanha', 10, 50)).id;
});

async function vender(clienteId?: string) {
  const app = await getApp();
  return app.inject({
    method: 'POST', url: '/vendas', headers: auth(),
    payload: { empresaId: EMP, ...(clienteId && { clienteId }), itens: [{ produtoId, quantidade: 1, precoUnitario: 50 }], formaPagamento: 'dinheiro', valorPago: 50 },
  });
}

describe('jornada do cliente — config por loja', () => {
  it('exigirCliente: venda sem cliente → 400 cliente_requerido', async () => {
    await getPrisma().empresaPdv.update({ where: { id: EMP }, data: { exigirCliente: true } });
    const res = await vender();
    expect(res.statusCode).toBe(400);
    expect(res.json().code).toBe('cliente_requerido');
  });

  it('exigirCpf: cliente sem CPF → 400; com CPF → 201', async () => {
    await getPrisma().empresaPdv.update({ where: { id: EMP }, data: { exigirCpf: true } });
    const semCpf = await getPrisma().clientePdv.create({ data: { id: randomUUID(), empresaId: EMP, nome: 'Sem CPF' } });
    const r1 = await vender(semCpf.id);
    expect(r1.statusCode).toBe(400);
    expect(r1.json().code).toBe('cpf_requerido');

    const comCpf = await getPrisma().clientePdv.create({ data: { id: randomUUID(), empresaId: EMP, nome: 'Com CPF', documento: '11122233344' } });
    const r2 = await vender(comCpf.id);
    expect(r2.statusCode).toBe(201);
  });

  it('sem config: venda sem cliente → 201', async () => {
    const res = await vender();
    expect(res.statusCode).toBe(201);
  });
});

describe('histórico do cliente', () => {
  it('GET /clientes/:id retorna métricas + últimas compras', async () => {
    const cli = await getPrisma().clientePdv.create({
      data: { id: randomUUID(), empresaId: EMP, nome: 'Hist', documento: '99988877766', totalCompras: 3, valorTotalComprado: 300, ticketMedio: 100, pontos: 50, nivel: 'prata' },
    });
    await vender(cli.id); // cria uma venda local
    const app = await getApp();
    const res = await app.inject({ method: 'GET', url: `/clientes/${cli.id}?empresaId=${EMP}`, headers: auth() });
    expect(res.statusCode).toBe(200);
    const b = res.json();
    expect(b.totalCompras).toBe(3);
    expect(b.ticketMedio).toBe(100);
    expect(b.nivel).toBe('prata');
    expect(b.ultimasCompras.length).toBe(1);
    expect(b.ultimasCompras[0].total).toBe(50);
  });

  it('histórico de cliente de outra loja → 403', async () => {
    const app = await getApp();
    const res = await app.inject({ method: 'GET', url: `/clientes/${randomUUID()}?empresaId=22222222-2222-2222-2222-222222222222`, headers: auth() });
    expect(res.statusCode).toBe(403);
  });
});
