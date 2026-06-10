import { describe, it, expect } from 'vitest';
import { formatarVariacao, calcularVariacaoPct, calcularPercentualBarra } from './numero';

describe('formatarVariacao — spec 3.1', () => {
  it('receita 39.680 vs 35.400 → "+12.1%"', () => {
    // (39680 - 35400) / 35400 = 0.1209 → 12.1%
    expect(formatarVariacao(39_680, 35_400)).toBe('+12.1%');
  });

  it('despesa 8.420 vs 8.686 → "-3.1%"', () => {
    expect(formatarVariacao(8_420, 8_686)).toBe('-3.1%');
  });

  it('quando anterior = 0, retorna "—" (evita divisão por zero)', () => {
    // ERRO_COMUM 3.1: variação com ontem=0
    expect(formatarVariacao(1000, 0)).toBe('—');
  });

  it('valores iguais → +0.0%', () => {
    expect(formatarVariacao(100, 100)).toBe('+0.0%');
  });
});

describe('calcularVariacaoPct', () => {
  it('retorna null quando anterior = 0', () => {
    expect(calcularVariacaoPct(1000, 0)).toBeNull();
  });

  it('retorna número, não string', () => {
    expect(calcularVariacaoPct(110, 100)).toBeCloseTo(10, 5);
  });
});

describe('calcularPercentualBarra — limite 100%', () => {
  it('nunca passa de 100 mesmo com qtd >> mínimo', () => {
    expect(calcularPercentualBarra(1400, 1)).toBe(100);
    expect(calcularPercentualBarra(100, 10)).toBe(100);
  });

  it('mínimo = 0 retorna 100% (sem div por zero)', () => {
    expect(calcularPercentualBarra(5, 0)).toBe(100);
  });
});
