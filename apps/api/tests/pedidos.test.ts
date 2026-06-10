import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { getApp, getPrisma, resetDb, seedSimples, login, closeAll } from './helpers';

async function criarItemEstoque(empresaId: string, qtdInicial = 0) {
  return getPrisma().itemEstoque.create({
    data: {
      empresaId,
      tipoEstoque: 'estoque-seco',
      nome: 'Açúcar 1kg',
      categoria: 'Acompanhamento',
      quantidadeAtual: qtdInicial,
      quantidadeMinima: 5,
      custoUnitario: 4.5,
    },
  });
}

async function criarFornecedor(empresaId: string) {
  return getPrisma().fornecedor.create({
    data: { empresaId, nome: 'Fornecedor X', categoria: 'Insumos' },
  });
}

describe('Pedidos — transições e atualização de estoque (§13)', () => {
  beforeAll(async () => {
    await getApp();
  });
  afterAll(async () => {
    await closeAll();
  });
  beforeEach(async () => {
    await resetDb();
  });

  it('cria pedido de Compra Rascunho', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const item = await criarItemEstoque(seed.empresa.id, 0);
    const fornecedor = await criarFornecedor(seed.empresa.id);
    const token = await login(seed.master.email, seed.master.senha);

    const res = await app.inject({
      method: 'POST',
      url: '/pedidos',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        empresaId: seed.empresa.id,
        tipo: 'Compra',
        fornecedorId: fornecedor.id,
        data: '2026-05-25',
        itens: [{ produtoId: item.id, quantidade: 10, precoUnitario: 4.5 }],
      },
    });
    expect(res.statusCode).toBe(201);
    const p = res.json();
    expect(p.status).toBe('Rascunho');
    expect(p.numero).toMatch(/^ORD-202605-\d{5}$/);
    expect(Number(p.valorTotal)).toBe(45);
  });

  it('estoque NÃO atualiza quando muda para Aprovado — só em Entregue (erro #21.1)', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const item = await criarItemEstoque(seed.empresa.id, 0);
    const fornecedor = await criarFornecedor(seed.empresa.id);
    const token = await login(seed.master.email, seed.master.senha);

    const create = await app.inject({
      method: 'POST',
      url: '/pedidos',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        empresaId: seed.empresa.id,
        tipo: 'Compra',
        fornecedorId: fornecedor.id,
        data: '2026-05-25',
        itens: [{ produtoId: item.id, quantidade: 10, precoUnitario: 4.5 }],
      },
    });
    const id = create.json().id;

    // Avança até Aprovado
    for (const status of ['Pendente', 'Aprovado']) {
      const r = await app.inject({
        method: 'PATCH',
        url: `/pedidos/${id}/status`,
        headers: { authorization: `Bearer ${token}` },
        payload: { status },
      });
      expect(r.statusCode).toBe(200);
    }

    const aindaZero = await getPrisma().itemEstoque.findUnique({ where: { id: item.id } });
    expect(Number(aindaZero!.quantidadeAtual)).toBe(0);
  });

  it('Entregue (Compra) cria movimentação de entrada e atualiza estoque', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const item = await criarItemEstoque(seed.empresa.id, 0);
    const fornecedor = await criarFornecedor(seed.empresa.id);
    const token = await login(seed.master.email, seed.master.senha);

    const create = await app.inject({
      method: 'POST',
      url: '/pedidos',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        empresaId: seed.empresa.id,
        tipo: 'Compra',
        fornecedorId: fornecedor.id,
        data: '2026-05-25',
        itens: [{ produtoId: item.id, quantidade: 10, precoUnitario: 4.5 }],
      },
    });
    const id = create.json().id;

    for (const status of ['Pendente', 'Aprovado', 'Processando', 'Enviado', 'Entregue']) {
      const r = await app.inject({
        method: 'PATCH',
        url: `/pedidos/${id}/status`,
        headers: { authorization: `Bearer ${token}` },
        payload: { status },
      });
      expect(r.statusCode).toBe(200);
    }

    const atualizado = await getPrisma().itemEstoque.findUnique({ where: { id: item.id } });
    expect(Number(atualizado!.quantidadeAtual)).toBe(10);

    const movs = await getPrisma().movimentacaoEstoque.findMany({ where: { itemId: item.id } });
    expect(movs).toHaveLength(1);
    expect(movs[0]!.tipo).toBe('entrada');
    expect(Number(movs[0]!.quantidade)).toBe(10);
  });

  it('Cancelado não pode ser reativado (§13.1)', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const item = await criarItemEstoque(seed.empresa.id, 0);
    const fornecedor = await criarFornecedor(seed.empresa.id);
    const token = await login(seed.master.email, seed.master.senha);

    const create = await app.inject({
      method: 'POST',
      url: '/pedidos',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        empresaId: seed.empresa.id,
        tipo: 'Compra',
        fornecedorId: fornecedor.id,
        data: '2026-05-25',
        itens: [{ produtoId: item.id, quantidade: 5, precoUnitario: 4.5 }],
      },
    });
    const id = create.json().id;

    await app.inject({
      method: 'PATCH',
      url: `/pedidos/${id}/status`,
      headers: { authorization: `Bearer ${token}` },
      payload: { status: 'Cancelado' },
    });

    const tenta = await app.inject({
      method: 'PATCH',
      url: `/pedidos/${id}/status`,
      headers: { authorization: `Bearer ${token}` },
      payload: { status: 'Pendente' },
    });
    expect(tenta.statusCode).toBe(400);
    expect(tenta.json().error).toMatch(/cancelado/i);
  });

  it('rejeita transição inválida (pular Aprovado)', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const item = await criarItemEstoque(seed.empresa.id, 0);
    const fornecedor = await criarFornecedor(seed.empresa.id);
    const token = await login(seed.master.email, seed.master.senha);

    const create = await app.inject({
      method: 'POST',
      url: '/pedidos',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        empresaId: seed.empresa.id,
        tipo: 'Compra',
        fornecedorId: fornecedor.id,
        data: '2026-05-25',
        itens: [{ produtoId: item.id, quantidade: 5, precoUnitario: 4.5 }],
      },
    });
    const id = create.json().id;

    await app.inject({
      method: 'PATCH',
      url: `/pedidos/${id}/status`,
      headers: { authorization: `Bearer ${token}` },
      payload: { status: 'Pendente' },
    });

    // tenta pular Aprovado direto pra Processando
    const r = await app.inject({
      method: 'PATCH',
      url: `/pedidos/${id}/status`,
      headers: { authorization: `Bearer ${token}` },
      payload: { status: 'Processando' },
    });
    expect(r.statusCode).toBe(400);
    expect(r.json().error).toMatch(/transição inválida/i);
  });

  it('compra sem fornecedor é rejeitada pelo zod (§13.3)', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const item = await criarItemEstoque(seed.empresa.id, 0);
    const token = await login(seed.master.email, seed.master.senha);

    const res = await app.inject({
      method: 'POST',
      url: '/pedidos',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        empresaId: seed.empresa.id,
        tipo: 'Compra',
        data: '2026-05-25',
        itens: [{ produtoId: item.id, quantidade: 5, precoUnitario: 4.5 }],
      },
    });
    expect(res.statusCode).toBe(400);
  });

  it('Entregue (Venda) com estoque insuficiente falha e mantém a transação atômica', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const item = await criarItemEstoque(seed.empresa.id, 2); // só 2 em estoque
    const p = getPrisma();
    const cliente = await p.cliente.create({
      data: { empresaId: seed.empresa.id, nome: 'Cliente C', segmento: 'PF' },
    });
    const token = await login(seed.master.email, seed.master.senha);

    const create = await app.inject({
      method: 'POST',
      url: '/pedidos',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        empresaId: seed.empresa.id,
        tipo: 'Venda',
        clienteId: cliente.id,
        data: '2026-05-25',
        itens: [{ produtoId: item.id, quantidade: 10, precoUnitario: 8 }], // pedido > estoque
      },
    });
    const id = create.json().id;

    for (const status of ['Pendente', 'Aprovado', 'Processando', 'Enviado']) {
      await app.inject({
        method: 'PATCH',
        url: `/pedidos/${id}/status`,
        headers: { authorization: `Bearer ${token}` },
        payload: { status },
      });
    }
    const entregar = await app.inject({
      method: 'PATCH',
      url: `/pedidos/${id}/status`,
      headers: { authorization: `Bearer ${token}` },
      payload: { status: 'Entregue' },
    });
    expect(entregar.statusCode).toBe(400);
    expect(entregar.json().error).toMatch(/insuficiente/i);

    // estoque NÃO foi alterado — transação rollback
    const item2 = await p.itemEstoque.findUnique({ where: { id: item.id } });
    expect(Number(item2!.quantidadeAtual)).toBe(2);

    // pedido continua em Enviado (não foi pra Entregue)
    const pedido = await p.pedido.findUnique({ where: { id } });
    expect(pedido!.status).toBe('Enviado');
  });
});
