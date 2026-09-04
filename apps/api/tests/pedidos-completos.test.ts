import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { getApp, getPrisma, resetDb, seedSimples, login, closeAll } from './helpers';

/**
 * Fase 4 — Pedidos completos: editar itens, cancelar com estorno, histórico.
 */
describe('Pedidos — edição, cancelamento e estorno', () => {
  beforeAll(async () => { await getApp(); });
  afterAll(async () => { await closeAll(); });
  beforeEach(async () => { await resetDb(); });

  async function criarProduto(empresaId: string, nome: string, qtd: number) {
    return getPrisma().itemEstoque.create({
      data: { empresaId, tipoEstoque: 'camara-fria', nome, categoria: 'Bovina', quantidadeAtual: qtd, quantidadeMinima: 1, custoUnitario: 30 },
    });
  }

  async function criarFornecedor(empresaId: string) {
    return getPrisma().fornecedor.create({ data: { empresaId, nome: 'Frigorífico Teste', categoria: 'Carnes' } });
  }
  async function criarCliente(empresaId: string) {
    return getPrisma().cliente.create({ data: { empresaId, nome: 'Cliente Teste', segmento: 'PF' } });
  }

  /** Cria pedido resolvendo automaticamente fornecedor (Compra) ou cliente (Venda). */
  async function criarPedido(token: string, empresaId: string, tipo: string, produtoId: string, qtd: number) {
    const app = await getApp();
    const vinc: Record<string, unknown> = {};
    if (tipo === 'Compra') vinc['fornecedorId'] = (await criarFornecedor(empresaId)).id;
    if (tipo === 'Venda') vinc['clienteId'] = (await criarCliente(empresaId)).id;
    const res = await app.inject({
      method: 'POST', url: '/pedidos',
      headers: { authorization: `Bearer ${token}` },
      payload: { empresaId, tipo, data: '2026-06-10', itens: [{ produtoId, quantidade: qtd, precoUnitario: 50 }], ...vinc },
    });
    return res.json();
  }

  it('cria pedido já registra histórico "criado"', async () => {
    const seed = await seedSimples();
    const token = await login(seed.master.email, seed.master.senha);
    const prod = await criarProduto(seed.empresa.id, 'Picanha', 100);
    const pedido = await criarPedido(token, seed.empresa.id, 'Compra', prod.id, 10);

    const hist = await getPrisma().pedidoHistorico.findMany({ where: { pedidoId: pedido.id } });
    expect(hist.length).toBe(1);
    expect(hist[0]!.evento).toBe('criado');
  });

  it('edita itens em Rascunho e recalcula o total', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);
    const prod = await criarProduto(seed.empresa.id, 'Costela', 100);
    const pedido = await criarPedido(token, seed.empresa.id, 'Compra', prod.id, 5);

    const res = await app.inject({
      method: 'PUT', url: `/pedidos/${pedido.id}/itens`,
      headers: { authorization: `Bearer ${token}` },
      payload: { itens: [{ produtoId: prod.id, quantidade: 8, precoUnitario: 25 }] },
    });
    expect(res.statusCode).toBe(200);
    expect(Number(res.json().valorTotal)).toBe(200); // 8 × 25

    const hist = await getPrisma().pedidoHistorico.findMany({ where: { pedidoId: pedido.id, evento: 'editado' } });
    expect(hist.length).toBe(1);
  });

  it('NÃO permite editar itens de pedido Entregue', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);
    const prod = await criarProduto(seed.empresa.id, 'Fraldinha', 100);
    const pedido = await criarPedido(token, seed.empresa.id, 'Compra', prod.id, 5);

    // leva até Entregue
    for (const st of ['Pendente', 'Aprovado', 'Processando', 'Enviado', 'Entregue']) {
      await app.inject({ method: 'PATCH', url: `/pedidos/${pedido.id}/status`, headers: { authorization: `Bearer ${token}` }, payload: { status: st } });
    }
    const res = await app.inject({
      method: 'PUT', url: `/pedidos/${pedido.id}/itens`,
      headers: { authorization: `Bearer ${token}` },
      payload: { itens: [{ produtoId: prod.id, quantidade: 1, precoUnitario: 1 }] },
    });
    expect(res.statusCode).toBe(400);
  });

  it('cancelar pedido de VENDA Entregue DEVOLVE o estoque', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);
    const prod = await criarProduto(seed.empresa.id, 'Maminha', 100);
    const pedido = await criarPedido(token, seed.empresa.id, 'Venda', prod.id, 30);

    for (const st of ['Pendente', 'Aprovado', 'Processando', 'Enviado', 'Entregue']) {
      await app.inject({ method: 'PATCH', url: `/pedidos/${pedido.id}/status`, headers: { authorization: `Bearer ${token}` }, payload: { status: st } });
    }
    // Entregue de venda → 100 - 30 = 70
    let est = await getPrisma().itemEstoque.findUnique({ where: { id: prod.id } });
    expect(Number(est!.quantidadeAtual)).toBe(70);

    const cancel = await app.inject({ method: 'POST', url: `/pedidos/${pedido.id}/cancelar`, headers: { authorization: `Bearer ${token}` }, payload: { motivo: 'cliente desistiu' } });
    expect(cancel.statusCode).toBe(200);
    expect(cancel.json().status).toBe('Cancelado');

    // Estorno → volta para 100
    est = await getPrisma().itemEstoque.findUnique({ where: { id: prod.id } });
    expect(Number(est!.quantidadeAtual)).toBe(100);
  });

  it('cancelar pedido em Rascunho NÃO mexe no estoque', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);
    const prod = await criarProduto(seed.empresa.id, 'Alcatra', 50);
    const pedido = await criarPedido(token, seed.empresa.id, 'Venda', prod.id, 10);

    await app.inject({ method: 'POST', url: `/pedidos/${pedido.id}/cancelar`, headers: { authorization: `Bearer ${token}` }, payload: {} });
    const est = await getPrisma().itemEstoque.findUnique({ where: { id: prod.id } });
    expect(Number(est!.quantidadeAtual)).toBe(50); // intacto
  });

  it('staff não pode cancelar pedido (403)', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const masterTk = await login(seed.master.email, seed.master.senha);
    const staffTk = await login(seed.staff.email, seed.staff.senha);
    const prod = await criarProduto(seed.empresa.id, 'Picanha2', 50);
    const pedido = await criarPedido(masterTk, seed.empresa.id, 'Venda', prod.id, 5);

    const res = await app.inject({ method: 'POST', url: `/pedidos/${pedido.id}/cancelar`, headers: { authorization: `Bearer ${staffTk}` }, payload: {} });
    expect(res.statusCode).toBe(403);
  });

  it('GET /pedidos/:id/historico lista os eventos', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);
    const prod = await criarProduto(seed.empresa.id, 'Cupim', 50);
    const pedido = await criarPedido(token, seed.empresa.id, 'Compra', prod.id, 5);
    await app.inject({ method: 'PATCH', url: `/pedidos/${pedido.id}/status`, headers: { authorization: `Bearer ${token}` }, payload: { status: 'Pendente' } });

    const res = await app.inject({ method: 'GET', url: `/pedidos/${pedido.id}/historico`, headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(200);
    const eventos = res.json().map((h: { evento: string }) => h.evento);
    expect(eventos).toContain('criado');
    expect(eventos).toContain('status');
  });

  /**
   * Achados da auditoria de 2026-09-03.
   *
   * - DELETE de pedido ENTREGUE fazia soft-delete sem estornar nada: o pedido sumia das
   *   listas e dos KPIs, mas o estoque baixado e a conta a pagar continuavam de pé.
   *   Quem estorna é POST /:id/cancelar.
   * - O estorno de COMPRA cancelada clampava o saldo em 0 mas gravava a movimentação com
   *   a quantidade CHEIA: comprou 10, vendeu 8, cancelou a compra → campo em 0 e soma do
   *   ledger em −8. O ramo de Venda sempre recusou nesse caso; o de Compra, não.
   */
  it('DELETE recusa pedido Entregue e manda usar o cancelamento', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);
    const H = { authorization: `Bearer ${token}` };
    const prod = await criarProduto(seed.empresa.id, 'Alcatra', 100);
    const pedido = await criarPedido(token, seed.empresa.id, 'Compra', prod.id, 10);

    for (const status of ['Pendente', 'Aprovado', 'Processando', 'Enviado', 'Entregue']) {
      expect((await app.inject({ method: 'PATCH', url: `/pedidos/${pedido.id}/status`, headers: H, payload: { status } })).statusCode, status).toBe(200);
    }

    const del = await app.inject({ method: 'DELETE', url: `/pedidos/${pedido.id}`, headers: H });
    expect(del.statusCode).toBe(409);
    expect(del.json().code).toBe('use_cancelamento');
    expect((await getPrisma().pedido.findUnique({ where: { id: pedido.id } }))?.deletedAt).toBeNull();
  });

  it('cancelar compra cujo estoque já foi consumido é recusado (ledger não fica negativo)', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);
    const H = { authorization: `Bearer ${token}` };
    const prod = await criarProduto(seed.empresa.id, 'Fraldinha', 0);
    const pedido = await criarPedido(token, seed.empresa.id, 'Compra', prod.id, 10);

    for (const status of ['Pendente', 'Aprovado', 'Processando', 'Enviado', 'Entregue']) {
      await app.inject({ method: 'PATCH', url: `/pedidos/${pedido.id}/status`, headers: H, payload: { status } });
    }
    expect(Number((await getPrisma().itemEstoque.findUnique({ where: { id: prod.id } }))!.quantidadeAtual)).toBe(10);

    // consome 8 do que a compra trouxe
    await getPrisma().itemEstoque.update({ where: { id: prod.id }, data: { quantidadeAtual: 2 } });

    const cancel = await app.inject({ method: 'POST', url: `/pedidos/${pedido.id}/cancelar`, headers: H, payload: { motivo: 'devolução ao fornecedor' } });
    expect(cancel.statusCode).toBe(400);

    // nada mudou: nem o saldo, nem o ledger, nem o status
    expect(Number((await getPrisma().itemEstoque.findUnique({ where: { id: prod.id } }))!.quantidadeAtual)).toBe(2);
    expect((await getPrisma().pedido.findUnique({ where: { id: pedido.id } }))?.status).toBe('Entregue');
  });
});
