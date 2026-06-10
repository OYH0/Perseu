import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { getApp, getPrisma, resetDb, seedSimples, closeAll } from './helpers';
import { rodarReposicaoEstoque } from '../src/modules/estoque/reposicao.service';

/**
 * AUTO Fase C — Reposição automática de estoque.
 * Item abaixo do mínimo → gera rascunho de pedido de compra (se a empresa optou).
 */
describe('Reposição automática de estoque', () => {
  beforeAll(async () => { await getApp(); });
  afterAll(async () => { await closeAll(); });
  beforeEach(async () => { await resetDb(); });

  async function ligarReposicao(empresaId: string, modo: 'aprovar' | 'auto' = 'aprovar') {
    await getPrisma().empresaConfig.upsert({
      where: { empresaId },
      create: { empresaId, automacoes: { reposicaoAuto: true, reposicaoModo: modo } },
      update: { automacoes: { reposicaoAuto: true, reposicaoModo: modo } },
    });
  }

  async function itemBaixo(empresaId: string, nome: string, atual = 1, min = 10) {
    return getPrisma().itemEstoque.create({
      data: { empresaId, tipoEstoque: 'camara-fria', nome, categoria: 'Bovina', quantidadeAtual: atual, quantidadeMinima: min, custoUnitario: 50 },
    });
  }

  it('NÃO repõe se a empresa não ativou a automação', async () => {
    const seed = await seedSimples();
    await itemBaixo(seed.empresa.id, 'Picanha');
    const r = await rodarReposicaoEstoque();
    expect(r.pedidosCriados).toBe(0);
  });

  it('repõe item abaixo do mínimo gerando pedido Rascunho (modo aprovar)', async () => {
    const seed = await seedSimples();
    await ligarReposicao(seed.empresa.id, 'aprovar');
    await itemBaixo(seed.empresa.id, 'Costela', 2, 10);

    const r = await rodarReposicaoEstoque();
    expect(r.pedidosCriados).toBe(1);
    expect(r.itensRepostos).toBe(1);

    const pedido = await getPrisma().pedido.findFirst({ where: { empresaId: seed.empresa.id, tipo: 'Compra' }, include: { itens: true } });
    expect(pedido!.status).toBe('Rascunho');
    // qtd = min*2 - atual = 20 - 2 = 18
    expect(Number(pedido!.itens[0]!.quantidade)).toBe(18);
  });

  it('modo auto gera pedido Pendente', async () => {
    const seed = await seedSimples();
    await ligarReposicao(seed.empresa.id, 'auto');
    await itemBaixo(seed.empresa.id, 'Fraldinha', 0, 5);
    await rodarReposicaoEstoque();
    const pedido = await getPrisma().pedido.findFirst({ where: { empresaId: seed.empresa.id, tipo: 'Compra' } });
    expect(pedido!.status).toBe('Pendente');
  });

  it('NÃO duplica: rodar 2x não cria novo pedido para o mesmo item', async () => {
    const seed = await seedSimples();
    await ligarReposicao(seed.empresa.id);
    await itemBaixo(seed.empresa.id, 'Maminha', 1, 8);
    await rodarReposicaoEstoque();
    await rodarReposicaoEstoque(); // 2ª passada: item já está em pedido aberto
    const pedidos = await getPrisma().pedido.count({ where: { empresaId: seed.empresa.id, tipo: 'Compra' } });
    expect(pedidos).toBe(1);
  });

  it('agrupa itens do mesmo fornecedor habitual em um único pedido', async () => {
    const seed = await seedSimples();
    const p = getPrisma();
    await ligarReposicao(seed.empresa.id);
    const forn = await p.fornecedor.create({ data: { empresaId: seed.empresa.id, nome: 'Frigorífico X', categoria: 'Carnes' } });
    const i1 = await itemBaixo(seed.empresa.id, 'Item A', 1, 10);
    const i2 = await itemBaixo(seed.empresa.id, 'Item B', 1, 10);
    // histórico: ambos comprados desse fornecedor (pedido Entregue antigo)
    const numero = `OLD-${Date.now()}`;
    await p.pedido.create({
      data: {
        empresaId: seed.empresa.id, numero, tipo: 'Compra', fornecedorId: forn.id, data: new Date(), status: 'Entregue', valorTotal: 0,
        itens: { create: [
          { produtoId: i1.id, produtoNome: 'Item A', quantidade: 1, precoUnitario: 1, subtotal: 1 },
          { produtoId: i2.id, produtoNome: 'Item B', quantidade: 1, precoUnitario: 1, subtotal: 1 },
        ] },
      },
    });

    const r = await rodarReposicaoEstoque();
    // 1 pedido novo (Rascunho) com os 2 itens agrupados sob o mesmo fornecedor
    const novos = await p.pedido.findMany({ where: { empresaId: seed.empresa.id, tipo: 'Compra', status: 'Rascunho' }, include: { itens: true } });
    expect(novos.length).toBe(1);
    expect(novos[0]!.fornecedorId).toBe(forn.id);
    expect(novos[0]!.itens.length).toBe(2);
    expect(r.pedidosCriados).toBe(1);
  });

  it('item com estoque OK não é reposto', async () => {
    const seed = await seedSimples();
    await ligarReposicao(seed.empresa.id);
    await itemBaixo(seed.empresa.id, 'Cheio', 50, 10); // acima do mínimo
    const r = await rodarReposicaoEstoque();
    expect(r.pedidosCriados).toBe(0);
  });
});
