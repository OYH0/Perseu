import { describe, it, expect } from 'vitest';
import { formatarMoeda, formatarMoedaAbreviada, formatarEixoY } from './moeda';

describe('formatarMoeda — spec 20.1', () => {
  it('formata padrão brasileiro: R$ 1.234,56', () => {
    expect(formatarMoeda(1234.56)).toBe('R$ 1.234,56');
  });

  it('formata zero como R$ 0,00 (nunca "R$ 0" ou "R$ 0.00")', () => {
    expect(formatarMoeda(0)).toBe('R$ 0,00');
  });

  it('valores grandes mantêm separador de milhar', () => {
    expect(formatarMoeda(39680)).toBe('R$ 39.680,00');
    expect(formatarMoeda(4951.17)).toBe('R$ 4.951,17');
  });

  it('valores negativos com sinal', () => {
    expect(formatarMoeda(-1234.56)).toBe('-R$ 1.234,56');
  });
});

describe('formatarEixoY — spec 3.2 (gráfico financeiro)', () => {
  it('formata milhares como Nk (365.000 → "365k")', () => {
    expect(formatarEixoY(365_000)).toBe('365k');
    expect(formatarEixoY(183_000)).toBe('183k');
    expect(formatarEixoY(730_000)).toBe('730k');
  });

  it('formata milhões com 1 casa decimal e vírgula', () => {
    expect(formatarEixoY(1_240_000)).toBe('1,2M');
    expect(formatarEixoY(7_020_000)).toBe('7,0M');
  });

  it('valores pequenos retornam crus', () => {
    expect(formatarEixoY(500)).toBe('500');
  });
});

describe('formatarMoedaAbreviada', () => {
  it('1.240 → "R$ 1k", 1.240.000 → "R$ 1,24M"', () => {
    expect(formatarMoedaAbreviada(1240)).toBe('R$ 1k');
    expect(formatarMoedaAbreviada(1_240_000)).toBe('R$ 1,24M');
  });

  it('valores pequenos usam formato completo', () => {
    expect(formatarMoedaAbreviada(500)).toBe('R$ 500,00');
  });
});
