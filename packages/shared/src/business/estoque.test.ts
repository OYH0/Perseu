import { describe, it, expect } from 'vitest';
import { calcularStatusItem, calcularCorBarra, calcularInfoItem } from './estoque';
import { calcularPercentualBarra } from '../formatters/numero';

describe('calcularStatusItem — spec 7.1/8.1', () => {
  it('OK quando quantidade > mínimo (Contra Filé 14/1)', () => {
    expect(calcularStatusItem(14, 1)).toBe('OK');
  });

  it('OK quando quantidade == mínimo (regra de borda do erro #21.2)', () => {
    // ERRO_COMUM: quantidade == mínimo deve ser OK, não Baixo
    expect(calcularStatusItem(10, 10)).toBe('OK');
  });

  it('Baixo quando quantidade < mínimo (Capa de Filé 2/10)', () => {
    expect(calcularStatusItem(2, 10)).toBe('Baixo');
  });

  it('Baixo quando quantidade = 0 com mínimo > 0 (Bacalhau 0/2)', () => {
    expect(calcularStatusItem(0, 2)).toBe('Baixo');
  });
});

describe('calcularPercentualBarra — spec 7.1', () => {
  it('limita em 100% mesmo se quantidade > mínimo (Contra Filé 14/1)', () => {
    // ERRO_COMUM #21.2: barra > 100% (ex: 1400%)
    expect(calcularPercentualBarra(14, 1)).toBe(100);
  });

  it('calcula proporção quando quantidade < mínimo', () => {
    expect(calcularPercentualBarra(2, 10)).toBe(20);
    expect(calcularPercentualBarra(28, 40)).toBe(70); // farofa
    expect(calcularPercentualBarra(18, 24)).toBe(75); // vinho
    expect(calcularPercentualBarra(14, 20)).toBe(70); // azeite
  });

  it('quantidade = 0 retorna 0', () => {
    expect(calcularPercentualBarra(0, 10)).toBe(0);
  });

  it('mínimo = 0 evita divisão por zero (retorna 100)', () => {
    expect(calcularPercentualBarra(5, 0)).toBe(100);
  });
});

describe('calcularCorBarra', () => {
  it('vazio quando percentual = 0 (Bacalhau ruptura)', () => {
    expect(calcularCorBarra(0)).toBe('vazio');
  });

  it('verde quando percentual >= 100', () => {
    expect(calcularCorBarra(100)).toBe('verde');
    expect(calcularCorBarra(150)).toBe('verde');
  });

  it('amarelo entre 50 e 99 (Farofa 70%)', () => {
    expect(calcularCorBarra(70)).toBe('amarelo');
    expect(calcularCorBarra(50)).toBe('amarelo');
  });

  it('vermelho abaixo de 50 (Copo Plástico 80% — não, vermelho seria abaixo)', () => {
    expect(calcularCorBarra(20)).toBe('vermelho');
    expect(calcularCorBarra(49)).toBe('vermelho');
  });
});

describe('calcularInfoItem — composição', () => {
  it('Bacalhau 0/2 → status Baixo, barra 0, cor vazio', () => {
    const info = calcularInfoItem(0, 2);
    expect(info).toEqual({ status: 'Baixo', percentual: 0, cor: 'vazio' });
  });

  it('Contra Filé 14/1 → status OK, barra 100, cor verde', () => {
    const info = calcularInfoItem(14, 1);
    expect(info).toEqual({ status: 'OK', percentual: 100, cor: 'verde' });
  });

  it('Capa de Filé 2/10 → Baixo, 20%, vermelho', () => {
    const info = calcularInfoItem(2, 10);
    expect(info).toEqual({ status: 'Baixo', percentual: 20, cor: 'vermelho' });
  });
});
