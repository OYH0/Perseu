import { describe, it, expect } from 'vitest';
import { calcularMargem, calcularROI, calcularPercentuaisEmpresa } from './relatorio';

describe('calcularMargem — spec 6.1', () => {
  it('770.000 / 7.020.000 = 10.97% → arredonda para "11.0%"', () => {
    // ERRO_COMUM: não tratar div por zero E perder a casa decimal
    expect(calcularMargem(770_000, 7_020_000)).toBe(11);
  });

  it('retorna 0 quando receita = 0 (sem NaN)', () => {
    expect(calcularMargem(100, 0)).toBe(0);
  });

  it('arredonda para 1 casa decimal', () => {
    expect(calcularMargem(123, 1000)).toBe(12.3); // 12.3%
    expect(calcularMargem(1, 7)).toBe(14.3);
  });

  it('aceita lucro negativo (prejuízo)', () => {
    expect(calcularMargem(-100, 1000)).toBe(-10);
  });
});

describe('calcularROI — spec 6.4', () => {
  it('769.600,86 / 6.253.214,67 ≈ 12.3%', () => {
    expect(calcularROI(769_600.86, 6_253_214.67)).toBe(12.3);
  });

  it('retorna 0 quando total_pago = 0', () => {
    expect(calcularROI(1000, 0)).toBe(0);
  });
});

describe('calcularPercentuaisEmpresa — spec 6.2', () => {
  it('Aurora Norte 542.890 + Aurora Centro 240.777 → 69.3% e 30.7%', () => {
    const pcts = calcularPercentuaisEmpresa([542_890, 240_777]);
    expect(pcts).toEqual([69.3, 30.7]);
  });

  it('total = 0 retorna todos os percentuais zerados', () => {
    expect(calcularPercentuaisEmpresa([0, 0, 0])).toEqual([0, 0, 0]);
  });

  it('cada percentual tem 1 casa decimal', () => {
    const pcts = calcularPercentuaisEmpresa([100, 200, 300]);
    expect(pcts).toEqual([16.7, 33.3, 50]);
  });
});
