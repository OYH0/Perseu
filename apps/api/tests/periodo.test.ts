import { describe, it, expect } from 'vitest';
import { getPeriodoBounds, variacaoPct } from '../src/lib/periodo.js';

describe('#70 período financeiro unificado', () => {
  it('mês: início no dia 1, anterior = mês passado', () => {
    const b = getPeriodoBounds('mes');
    expect(b.inicio.getDate()).toBe(1);
    expect(b.fim >= b.inicio).toBe(true);
    // anterior termina logo antes do início atual
    expect(b.fimAnterior < b.inicio).toBe(true);
    expect(b.inicioAnterior < b.fimAnterior).toBe(true);
  });

  it('semestre: 6 meses, depende da data atual', () => {
    const b = getPeriodoBounds('semestre');
    const mesInicio = b.inicio.getMonth();
    expect(mesInicio === 0 || mesInicio === 6).toBe(true); // jan ou jul
    expect(b.inicio.getDate()).toBe(1);
  });

  it('ano: 01/01 a 31/12 e anterior é o ano passado', () => {
    const b = getPeriodoBounds('ano');
    expect(b.inicio.getMonth()).toBe(0);
    expect(b.inicio.getDate()).toBe(1);
    expect(b.fim.getMonth()).toBe(11);
    expect(b.fim.getDate()).toBe(31);
    expect(b.inicioAnterior.getFullYear()).toBe(b.inicio.getFullYear() - 1);
  });

  it('personalizado: usa as datas (local) e período anterior de mesma duração', () => {
    const b = getPeriodoBounds('personalizado', '2026-03-01', '2026-03-31');
    expect(b.inicio.getMonth()).toBe(2); // março (local, sem deslocar por fuso)
    expect(b.inicio.getDate()).toBe(1);
    expect(b.fim.getMonth()).toBe(2);
    expect(b.fim.getDate()).toBe(31);
    // anterior termina imediatamente antes do início
    expect(b.fimAnterior.getTime()).toBeLessThan(b.inicio.getTime());
    expect(b.inicioAnterior.getTime()).toBeLessThan(b.fimAnterior.getTime());
  });

  it('personalizado inválido (início > fim) lança 400', () => {
    expect(() => getPeriodoBounds('personalizado', '2026-03-31', '2026-03-01')).toThrow();
  });

  it('variacaoPct: calcula % e protege divisão por zero', () => {
    expect(variacaoPct(120, 100)).toBe(20);
    expect(variacaoPct(80, 100)).toBe(-20);
    expect(variacaoPct(100, 0)).toBeNull();
  });
});
