import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { getApp, getPrisma, resetDb, seedSimples, login, closeAll } from './helpers';

/**
 * DRE gerencial (regime de competência). Fixa a estrutura exata e o princípio do CMV:
 * o custo da mercadoria entra pelas SAÍDAS de estoque (custo médio), não pela categoria
 * "Compras". Despesas de compra ficam FORA das linhas de despesa (custo via CMV).
 */
describe('DRE Formal', () => {
  beforeAll(async () => { await getApp(); });
  afterAll(async () => { await closeAll(); });
  beforeEach(async () => { await resetDb(); });

  // janela ampla → captura tudo que o teste semeia, independente do relógio
  const PERIODO = 'periodo=personalizado&inicio=2020-01-01&fim=2035-12-31';
  const D = new Date('2026-06-10T12:00:00');

  async function cenario(empresaId: string) {
    const p = getPrisma();
    const item = await p.itemEstoque.create({
      data: { empresaId, tipoEstoque: 't', nome: 'Produto', categoria: 'X', quantidadeAtual: 100, quantidadeMinima: 1, custoUnitario: 10 },
    });
    // CMV: saída de venda 100×10=1000 ; entrada de devolução 10×10=100 → CMV líquido 900
    await p.movimentacaoEstoque.create({ data: { itemId: item.id, tipo: 'saida', motivo: 'venda', quantidade: 100, custoUnitario: 10, responsavel: 'PDV', data: D } });
    await p.movimentacaoEstoque.create({ data: { itemId: item.id, tipo: 'entrada', motivo: 'devolucao', quantidade: 10, custoUnitario: 10, responsavel: 'PDV', data: D } });
    // baixa manual de perda NÃO entra no CMV (motivo != venda)
    await p.movimentacaoEstoque.create({ data: { itemId: item.id, tipo: 'saida', motivo: 'perda', quantidade: 5, custoUnitario: 10, responsavel: 'admin', data: D } });

    // Receita bruta = 3000 + 500 = 3500 ; devoluções = 300 (contra-receita negativa)
    await p.receita.create({ data: { empresaId, data: D, descricao: 'Venda', categoria: 'Vendas', valor: 3000, status: 'Recebida' } });
    await p.receita.create({ data: { empresaId, data: D, descricao: 'Serviço', categoria: 'Serviços', valor: 500, status: 'Recebida' } });
    await p.receita.create({ data: { empresaId, data: D, descricao: 'Devolução', categoria: 'Devolução', valor: -300, status: 'Recebida' } });

    // Despesas por grupo do DRE
    await p.despesa.create({ data: { empresaId, descricao: 'ICMS', categoria: 'Impostos', dataVencimento: D, valor: 200, status: 'Pendente' } });
    await p.despesa.create({ data: { empresaId, descricao: 'Tarifa', categoria: 'Tarifas bancárias', dataVencimento: D, valor: 50, status: 'Pendente' } });
    await p.despesa.create({ data: { empresaId, descricao: 'Aluguel', categoria: 'Aluguel', dataVencimento: D, valor: 800, status: 'Pendente' } });
    // COMPRA (categoria 'Compras') — custo reconhecido via CMV, NÃO entra como despesa
    await p.despesa.create({ data: { empresaId, descricao: 'NF mercadoria', categoria: 'Compras', dataVencimento: D, valor: 5000, status: 'Pendente' } });
    // Despesa Cancelada não conta
    await p.despesa.create({ data: { empresaId, descricao: 'Cancelada', categoria: 'Aluguel', dataVencimento: D, valor: 9999, status: 'Cancelado' } });
  }

  it('monta a cascata correta e exclui Compras das despesas (custo via CMV)', async () => {
    const seed = await seedSimples();
    await cenario(seed.empresa.id);
    const app = await getApp();
    const tk = await login(seed.admin.email, seed.admin.senha);

    const res = await app.inject({ method: 'GET', url: `/relatorios/dre?empresaId=${seed.empresa.id}&${PERIODO}`, headers: { authorization: `Bearer ${tk}` } });
    expect(res.statusCode).toBe(200);
    const b = res.json();

    expect(b.regime).toBe('competencia');
    expect(b.receitaBruta).toBe(3500);
    expect(b.devolucoes).toBe(300);
    expect(b.impostos).toBe(200);
    expect(b.receitaLiquida).toBe(3000); // 3500 − 300 − 200
    expect(b.cmv).toBe(900); // 1000 saída − 100 devolução
    expect(b.lucroBruto).toBe(2100); // 3000 − 900
    expect(b.despesasOperacionais).toBe(800); // só Aluguel (Compras fora; Cancelado fora)
    expect(b.ebitda).toBe(1300); // 2100 − 800
    expect(b.despesasFinanceiras).toBe(50);
    expect(b.resultadoLiquido).toBe(1250); // 1300 − 50

    // detalhes auditáveis
    expect(b.detalhes.cmv).toMatchObject({ saidasVenda: 1000, entradasDevolucao: 100, liquido: 900 });
    expect(b.detalhes.comprasExcluidas.valor).toBe(5000);
    const catsOpex = b.detalhes.despesasOperacionais.map((d: { categoria: string }) => d.categoria);
    expect(catsOpex).toContain('Aluguel');
    expect(catsOpex).not.toContain('Compras');

    // linhas na ordem da especificação
    expect(b.linhas.map((l: { chave: string }) => l.chave)).toEqual([
      'receitaBruta', 'devolucoes', 'impostos', 'receitaLiquida', 'cmv',
      'lucroBruto', 'despesasOperacionais', 'ebitda', 'despesasFinanceiras', 'resultadoLiquido',
    ]);
  });

  it('isola por empresa: venda de outra empresa não infla o CMV', async () => {
    const seed = await seedSimples();
    await cenario(seed.empresa.id);
    await cenario(seed.empresaB.id); // master cobre as duas; não pode vazar p/ a empresa A
    const app = await getApp();
    const tk = await login(seed.master.email, seed.master.senha);

    const res = await app.inject({ method: 'GET', url: `/relatorios/dre?empresaId=${seed.empresa.id}&${PERIODO}`, headers: { authorization: `Bearer ${tk}` } });
    expect(res.statusCode).toBe(200);
    expect(res.json().cmv).toBe(900); // só a empresa A
  });

  it('consolidado do grupo (grupo=true) soma as empresas do master', async () => {
    const seed = await seedSimples();
    await cenario(seed.empresa.id);
    await cenario(seed.empresaB.id);
    const app = await getApp();
    const tk = await login(seed.master.email, seed.master.senha);

    const res = await app.inject({ method: 'GET', url: `/relatorios/dre?grupo=true&${PERIODO}`, headers: { authorization: `Bearer ${tk}` } });
    expect(res.statusCode).toBe(200);
    expect(res.json().cmv).toBe(1800); // A + B
    expect(res.json().resultadoLiquido).toBe(2500);
  });

  it('staff sem permissão de financeiro é bloqueado (RBAC por módulo)', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const tk = await login(seed.staff.email, seed.staff.senha);
    const res = await app.inject({ method: 'GET', url: `/relatorios/dre?empresaId=${seed.empresa.id}&${PERIODO}`, headers: { authorization: `Bearer ${tk}` } });
    expect(res.statusCode).toBe(403);
  });

  it('empresa fora do escopo → 403', async () => {
    const seed = await seedSimples();
    const empresaC = await getPrisma().empresa.create({ data: { nome: 'Empresa C (outro grupo)' } });
    const app = await getApp();
    const tk = await login(seed.admin.email, seed.admin.senha);
    const res = await app.inject({ method: 'GET', url: `/relatorios/dre?empresaId=${empresaC.id}&${PERIODO}`, headers: { authorization: `Bearer ${tk}` } });
    expect(res.statusCode).toBe(403);
  });
});
