import { describe, it, expect } from 'vitest';
import { formatarBannerAtrasadas, calcularValorPago, gerarParcelas, statusPorPagamento, saldoPendente } from './despesa';

describe('formatarBannerAtrasadas — spec 4.2', () => {
  it('5 fornecedores → lista 3 primeiros + "e mais 2"', () => {
    // Cenário exato da spec: "Le Creuset, Brisa, Unimed, e mais 2"
    const banner = formatarBannerAtrasadas(
      ['Le Creuset', 'Brisa', 'Unimed', 'Imposto Fiscal', 'Outra'],
      5,
      7393.95,
    );
    expect(banner.titulo).toBe('5 despesas atrasadas de meses anteriores');
    expect(banner.fornecedoresTexto).toBe('Le Creuset, Brisa, Unimed, e mais 2');
  });

  it('exatamente 3 fornecedores → lista todos, sem "e mais"', () => {
    const banner = formatarBannerAtrasadas(['Le Creuset', 'Brisa', 'Unimed'], 3, 1000);
    expect(banner.fornecedoresTexto).toBe('Le Creuset, Brisa, Unimed');
  });

  it('2 fornecedores → junta com vírgula', () => {
    const banner = formatarBannerAtrasadas(['Le Creuset', 'Brisa'], 2, 500);
    expect(banner.fornecedoresTexto).toBe('Le Creuset, Brisa');
  });

  it('1 fornecedor → só o nome (singular do título também)', () => {
    const banner = formatarBannerAtrasadas(['Le Creuset'], 1, 100);
    expect(banner.titulo).toBe('1 despesa atrasada de meses anteriores');
    expect(banner.fornecedoresTexto).toBe('Le Creuset');
  });

  it('4 fornecedores → 3 + "e mais 1" (singular)', () => {
    const banner = formatarBannerAtrasadas(['A', 'B', 'C', 'D'], 4, 100);
    expect(banner.fornecedoresTexto).toBe('A, B, C, e mais 1');
  });

  it('total = 0 retorna sem mostrar banner (visivel = false)', () => {
    const banner = formatarBannerAtrasadas([], 0, 0);
    expect(banner.visivel).toBe(false);
  });

  it('formata o valor em BRL e devolve no objeto', () => {
    const banner = formatarBannerAtrasadas(['Le Creuset'], 1, 4951.17);
    expect(banner.valorFormatado).toBe('R$ 4.951,17');
  });
});

describe('calcularValorPago — original + juros + multa − desconto', () => {
  it('exemplo da spec: 5000 + 150 + 50 − 0 = 5200', () => {
    expect(calcularValorPago(5000, 150, 50, 0)).toBe(5200);
  });
  it('aplica desconto', () => {
    expect(calcularValorPago(1000, 0, 0, 100)).toBe(900);
  });
  it('sem encargos = valor original', () => {
    expect(calcularValorPago(800)).toBe(800);
  });
  it('nunca negativo (desconto maior que tudo)', () => {
    expect(calcularValorPago(100, 0, 0, 999)).toBe(0);
  });
});

describe('gerarParcelas — vencimento mensal e soma exata', () => {
  it('12000 em 6x = 6 parcelas de 2000, vencendo mês a mês', () => {
    const ps = gerarParcelas(12000, 6, '2026-01-10');
    expect(ps).toHaveLength(6);
    expect(ps.map((p) => p.valor)).toEqual([2000, 2000, 2000, 2000, 2000, 2000]);
    expect(ps[0]!.dataVencimento).toBe('2026-01-10');
    expect(ps[1]!.dataVencimento).toBe('2026-02-10');
    expect(ps[5]!.dataVencimento).toBe('2026-06-10');
    expect(ps[0]!.numero).toBe(1);
    expect(ps[0]!.total).toBe(6);
  });
  it('resíduo de arredondamento vai na última parcela; soma = total', () => {
    const ps = gerarParcelas(100, 3, '2026-01-31');
    const soma = ps.reduce((s, p) => s + p.valor, 0);
    expect(Math.round(soma * 100) / 100).toBe(100);
    expect(ps[0]!.valor).toBe(33.33);
    expect(ps[2]!.valor).toBe(33.34);
  });
});

describe('statusPorPagamento / saldoPendente — pagamentos parciais', () => {
  it('nada pago → Pendente; parte → Parcial; tudo → Pago', () => {
    expect(statusPorPagamento(1000, 0)).toBe('Pendente');
    expect(statusPorPagamento(1000, 400)).toBe('Parcial');
    expect(statusPorPagamento(1000, 1000)).toBe('Pago');
    expect(statusPorPagamento(1000, 1000.004)).toBe('Pago'); // tolerância de centavos
  });
  it('saldo = valor − pago, nunca negativo', () => {
    expect(saldoPendente(1000, 400)).toBe(600);
    expect(saldoPendente(1000, 1200)).toBe(0);
  });
});
