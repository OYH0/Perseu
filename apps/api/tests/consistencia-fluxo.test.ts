import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { randomUUID } from 'node:crypto';
import { criarEvento } from '@churrascaria/contracts';
import { getApp, getPrisma, resetDb, seedSimples, login, closeAll } from './helpers';
import { aplicarVendaRealizada } from '../src/eventos/aplicar-venda.js';
import { aplicarVendaCancelada } from '../src/eventos/aplicar-venda-cancelada.js';
import { aplicarVendaDevolvida } from '../src/eventos/aplicar-venda-devolvida.js';

/**
 * Auditoria de consistência — toda informação capturada precisa refletir
 * corretamente no Fluxo de Caixa, sem divergência: Compra, Venda, Cancelamento
 * e Devolução. (Encontrou 3 divergências reais: NF→Fluxo, Venda→Fluxo, Devolução→Fluxo.)
 */
describe('Consistência Compra/Venda/Cancelamento/Devolução → Fluxo', () => {
  beforeAll(async () => { await getApp(); });
  afterAll(async () => { await closeAll(); });
  beforeEach(async () => { await resetDb(); });

  async function ctx() {
    const seed = await seedSimples();
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);
    return { seed, app, headers: { authorization: `Bearer ${token}` }, emp: seed.empresa.id };
  }
  async function totais(app: Awaited<ReturnType<typeof getApp>>, headers: Record<string, string>, emp: string) {
    return (await app.inject({ method: 'GET', url: `/financeiro/fluxo-caixa?empresaId=${emp}&periodo=ano`, headers })).json().totais as {
      entradasRealizadas: number; entradasPrevistas: number; saidasRealizadas: number; saidasPrevistas: number; saldoPrevisto: number;
    };
  }
  async function venda(emp: string, clienteId: string, produtoId: string, total: number, pago: boolean) {
    const vendaId = randomUUID();
    await aplicarVendaRealizada(criarEvento('venda.realizada', {
      vendaId, empresaId: emp, operadorNome: 'Op', clienteId,
      itens: [{ produtoId, produtoNome: 'Item', quantidade: 2, precoUnitario: total / 2 }],
      subtotal: total, desconto: 0, total, formaPagamento: pago ? 'pix' : 'fiado', pago, ocorridaEm: new Date().toISOString(),
    }));
    return vendaId;
  }

  it('Venda à vista entra no fluxo realizado; cancelamento a remove', async () => {
    const { seed, app, headers, emp } = await ctx();
    const p = getPrisma();
    const cliente = await p.cliente.create({ data: { empresaId: emp, nome: 'C', segmento: 'PF' } });
    const item = await p.itemEstoque.create({ data: { empresaId: emp, tipoEstoque: 't', nome: 'Item', categoria: 'X', quantidadeAtual: 50, quantidadeMinima: 1, custoUnitario: 10 } });

    const vendaId = await venda(emp, cliente.id, item.id, 100, true);
    expect((await totais(app, headers, emp)).entradasRealizadas).toBe(100);

    await aplicarVendaCancelada(criarEvento('venda.cancelada', { vendaId, empresaId: emp, motivo: 'erro de caixa' }));
    expect((await totais(app, headers, emp)).entradasRealizadas).toBe(0); // saiu do fluxo
    void seed;
  });

  it('Devolução reduz o fluxo realizado (contra-receita negativa entra)', async () => {
    const { app, headers, emp } = await ctx();
    const p = getPrisma();
    const cliente = await p.cliente.create({ data: { empresaId: emp, nome: 'C', segmento: 'PF' } });
    const item = await p.itemEstoque.create({ data: { empresaId: emp, tipoEstoque: 't', nome: 'Item', categoria: 'X', quantidadeAtual: 50, quantidadeMinima: 1, custoUnitario: 10 } });

    const vendaId = await venda(emp, cliente.id, item.id, 100, true);
    await aplicarVendaDevolvida(criarEvento('venda.devolvida', {
      devolucaoId: randomUUID(), vendaId, empresaId: emp, operadorNome: 'Op', clienteId: cliente.id,
      itens: [{ produtoId: item.id, produtoNome: 'Item', quantidade: 1, precoUnitario: 40 }],
      total: 40, tipo: 'parcial', formaReembolso: 'dinheiro', motivo: 'defeito', ocorridaEm: new Date().toISOString(),
    }));

    // 100 (venda) − 40 (devolução) = 60 líquido no caixa realizado
    expect((await totais(app, headers, emp)).entradasRealizadas).toBe(60);
  });

  it('Compra (NF) entra no fluxo como saída prevista', async () => {
    const { app, headers, emp } = await ctx();
    const p = getPrisma();
    const produto = await p.itemEstoque.create({ data: { empresaId: emp, tipoEstoque: 't', nome: 'Insumo X', categoria: 'X', quantidadeAtual: 5, quantidadeMinima: 1, custoUnitario: 8 } });

    const doc = (await app.inject({ method: 'POST', url: '/compras/documentos/manual', headers, payload: { empresaId: emp, fornecedorNome: 'Forn', numeroNota: '77', itens: [{ descricaoNota: 'Insumo X', quantidade: 10, unidade: 'un', valorUnitario: 9 }] } })).json();
    await app.inject({ method: 'PATCH', url: `/compras/itens/${doc.itens[0].id}`, headers, payload: { empresaId: emp, produtoId: produto.id } });
    await app.inject({ method: 'POST', url: `/compras/documentos/${doc.id}/aprovar`, headers, payload: { empresaId: emp } });

    expect((await totais(app, headers, emp)).saidasPrevistas).toBe(90); // 10 × 9
  });

  it('Venda fiado + recebimento parcial: previsto vira realizado conforme recebe', async () => {
    const { app, headers, emp } = await ctx();
    const p = getPrisma();
    const cliente = await p.cliente.create({ data: { empresaId: emp, nome: 'C', segmento: 'PF' } });
    const item = await p.itemEstoque.create({ data: { empresaId: emp, tipoEstoque: 't', nome: 'Item', categoria: 'X', quantidadeAtual: 50, quantidadeMinima: 1, custoUnitario: 10 } });

    const vendaId = await venda(emp, cliente.id, item.id, 200, false); // fiado → receita Pendente
    const receita = await p.receita.findFirst({ where: { origemVendaId: vendaId } });
    // dá uma previsão de recebimento (sem isso, fiado não entra no fluxo — regra do projeto)
    await app.inject({ method: 'PUT', url: `/receitas/${receita!.id}`, headers, payload: { dataPrevistaRecebimento: new Date().toISOString().slice(0, 10) } });
    expect((await totais(app, headers, emp)).entradasPrevistas).toBe(200);

    // recebe 120 → 120 realizado, 80 previsto restante
    await app.inject({ method: 'POST', url: `/receitas/${receita!.id}/recebimentos`, headers, payload: { valor: 120, data: new Date().toISOString().slice(0, 10) } });
    const t = await totais(app, headers, emp);
    expect(t.entradasRealizadas).toBe(120);
    expect(t.entradasPrevistas).toBe(80);
  });
});
