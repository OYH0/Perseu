import { describe, it, expect } from 'vitest';
import { calcularJuros, calcularDiasAtraso } from './juros';

describe('calcularJuros — spec 4.1', () => {
  it('R$ 4.951,17 × 0,00033 × 102 dias ≈ R$ 166,66', () => {
    // Spec exibe "R$ 166,49" mas a aritmética correta da própria fórmula
    // (valor × 0,00033 × 102) dá R$ 166,66. Confiamos na fórmula, não no exemplo numérico.
    const juros = calcularJuros(4951.17, '2026-02-01', new Date('2026-05-14T12:00:00Z'));
    expect(juros).toBeCloseTo(166.66, 1);
  });

  it('juros são simples, não compostos (proporcional aos dias)', () => {
    // 1000 × 0,00033 × 31 = 10,23
    const juros = calcularJuros(1000, '2026-01-01', new Date('2026-02-01T12:00:00Z'));
    expect(juros).toBeCloseTo(10.23, 2);
  });

  it('retorna 0 se a despesa não está atrasada', () => {
    const ref = new Date('2026-05-14T12:00:00Z');
    expect(calcularJuros(1000, '2026-05-14', ref)).toBe(0);
    expect(calcularJuros(1000, '2026-06-01', ref)).toBe(0);
  });

  it('aceita taxa customizada', () => {
    const ref = new Date('2026-01-11T12:00:00Z'); // 10 dias após
    const juros = calcularJuros(1000, '2026-01-01', ref, 0.001);
    expect(juros).toBeCloseTo(10, 2);
  });
});

describe('calcularDiasAtraso', () => {
  it('retorna 0 para datas futuras', () => {
    const ref = new Date('2026-05-14T12:00:00Z');
    expect(calcularDiasAtraso('2026-06-01', ref)).toBe(0);
  });

  it('retorna 0 para vencimento de hoje (mesmo dia não é atraso)', () => {
    const ref = new Date('2026-05-14T12:00:00Z');
    expect(calcularDiasAtraso('2026-05-14', ref)).toBe(0);
  });

  it('conta dias corridos corretamente', () => {
    const ref = new Date('2026-05-14T12:00:00Z');
    expect(calcularDiasAtraso('2026-02-01', ref)).toBe(102);
  });

  it('compara apenas datas (ignora horário) — evita bug de timezone', () => {
    const ref = new Date('2026-05-14T12:00:00Z');
    expect(calcularDiasAtraso('2026-05-13', ref)).toBe(1);
  });
});
