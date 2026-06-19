import { describe, it, expect } from 'vitest';
import { classificarDespesaDRE, montarDRE } from './dre';

describe('classificarDespesaDRE', () => {
  it('despesa nascida de NF de compra → grupo compra (custo via CMV, fora das linhas)', () => {
    expect(classificarDespesaDRE('Qualquer', null, true)).toBe('compra');
    // documentoCompra vence até palavra de imposto
    expect(classificarDespesaDRE('ICMS', 'x', true)).toBe('compra');
  });

  it('categoria "Compras" (constante da compra-motor) → grupo compra mesmo sem documento', () => {
    expect(classificarDespesaDRE('Compras')).toBe('compra');
    expect(classificarDespesaDRE('compras')).toBe('compra');
  });

  it('mercadoria/insumo/revenda → compra (acento e caixa irrelevantes)', () => {
    expect(classificarDespesaDRE('Matéria-prima')).toBe('compra');
    expect(classificarDespesaDRE('INSUMOS')).toBe('compra');
    expect(classificarDespesaDRE('Produto para revenda')).toBe('compra');
  });

  it('tributos → imposto', () => {
    expect(classificarDespesaDRE('Impostos')).toBe('imposto');
    expect(classificarDespesaDRE('ICMS a recolher')).toBe('imposto');
    expect(classificarDespesaDRE('Simples Nacional')).toBe('imposto');
    expect(classificarDespesaDRE('PIS/COFINS')).toBe('imposto');
  });

  it('encargos bancários/juros → financeira', () => {
    expect(classificarDespesaDRE('Juros de empréstimo')).toBe('financeira');
    expect(classificarDespesaDRE('Tarifas bancárias')).toBe('financeira');
    expect(classificarDespesaDRE('IOF')).toBe('financeira');
    expect(classificarDespesaDRE('Antecipação de recebíveis')).toBe('financeira');
  });

  it('resto cai em operacional (default)', () => {
    expect(classificarDespesaDRE('Aluguel')).toBe('operacional');
    expect(classificarDespesaDRE('Folha de pagamento')).toBe('operacional');
    expect(classificarDespesaDRE('Energia elétrica')).toBe('operacional');
    expect(classificarDespesaDRE('Marketing', 'Tráfego pago')).toBe('operacional');
  });

  it('casa palavra-chave também na subcategoria', () => {
    expect(classificarDespesaDRE('Financeiro', 'IOF sobre crédito')).toBe('financeira');
    expect(classificarDespesaDRE('Obrigações', 'ISS mensal')).toBe('imposto');
  });
});

describe('montarDRE — cascata', () => {
  it('cascateia Receita Bruta → Resultado Líquido na ordem exata', () => {
    const dre = montarDRE({
      receitaBruta: 100000,
      devolucoes: 5000,
      impostos: 8000,
      cmv: 40000,
      despesasOperacionais: 20000,
      despesasFinanceiras: 3000,
    });
    expect(dre.receitaLiquida).toBe(87000); // 100000 − 5000 − 8000
    expect(dre.lucroBruto).toBe(47000); // 87000 − 40000
    expect(dre.ebitda).toBe(27000); // 47000 − 20000
    expect(dre.resultadoLiquido).toBe(24000); // 27000 − 3000

    // ordem e sinais das linhas
    expect(dre.linhas.map((l) => l.chave)).toEqual([
      'receitaBruta', 'devolucoes', 'impostos', 'receitaLiquida', 'cmv',
      'lucroBruto', 'despesasOperacionais', 'ebitda', 'despesasFinanceiras', 'resultadoLiquido',
    ]);
    expect(dre.linhas.find((l) => l.chave === 'devolucoes')!.valor).toBe(-5000);
    expect(dre.linhas.find((l) => l.chave === 'cmv')!.valor).toBe(-40000);
    expect(dre.linhas.find((l) => l.chave === 'resultadoLiquido')!.valor).toBe(24000);
  });

  it('margens são percentuais sobre a Receita Líquida (1 casa)', () => {
    const dre = montarDRE({
      receitaBruta: 87000, devolucoes: 0, impostos: 0,
      cmv: 40000, despesasOperacionais: 20000, despesasFinanceiras: 3000,
    });
    // RL=87000, LB=47000, EBITDA=27000, RLiq=24000
    expect(dre.margemBrutaPct).toBeCloseTo(54.0, 1);
    expect(dre.margemEbitdaPct).toBeCloseTo(31.0, 1);
    expect(dre.margemLiquidaPct).toBeCloseTo(27.6, 1);
  });

  it('receita líquida 0 → margens 0 (sem divisão por zero)', () => {
    const dre = montarDRE({ receitaBruta: 0, devolucoes: 0, impostos: 0, cmv: 0, despesasOperacionais: 0, despesasFinanceiras: 0 });
    expect(dre.margemBrutaPct).toBe(0);
    expect(dre.resultadoLiquido).toBe(0);
  });

  it('resultado pode ser negativo (prejuízo)', () => {
    const dre = montarDRE({
      receitaBruta: 10000, devolucoes: 0, impostos: 1000,
      cmv: 6000, despesasOperacionais: 5000, despesasFinanceiras: 500,
    });
    // RL=9000, LB=3000, EBITDA=−2000, RLiq=−2500
    expect(dre.ebitda).toBe(-2000);
    expect(dre.resultadoLiquido).toBe(-2500);
    expect(dre.margemLiquidaPct).toBeLessThan(0);
  });
});
