import { describe, it, expect } from 'vitest';
import { mesInicialDoGrafico, limitesDoSemestre } from './grafico-meses';

const emAgosto = new Date(2026, 7, 15); // 7 = agosto

describe('mesInicialDoGrafico', () => {
  it('empresa aberta em agosto: a primeira barra do ano é agosto', () => {
    expect(mesInicialDoGrafico(2026, emAgosto)).toBe(7);
  });

  it('virou o ano: volta a janeiro sozinho, sem caso especial', () => {
    expect(mesInicialDoGrafico(2027, emAgosto)).toBe(0);
  });

  it('empresa antiga: sempre janeiro', () => {
    expect(mesInicialDoGrafico(2026, new Date(2019, 2, 1))).toBe(0);
  });

  /** O recorte não pode esconder lançamento real — histórico importado, seed. */
  it('movimento anterior ao cadastro vence a data de criação', () => {
    expect(mesInicialDoGrafico(2026, emAgosto, [2, 3, 8, 9])).toBe(2);
  });

  it('movimento posterior ao cadastro não empurra o início para frente', () => {
    expect(mesInicialDoGrafico(2026, emAgosto, [9, 10])).toBe(7);
  });

  it('sem data de criação conhecida, mostra o ano todo', () => {
    expect(mesInicialDoGrafico(2026, null)).toBe(0);
    expect(mesInicialDoGrafico(2026, undefined, [5])).toBe(0);
  });

  it('ano anterior à existência da empresa não esconde nada', () => {
    expect(mesInicialDoGrafico(2025, emAgosto)).toBe(0);
  });

  it('dezembro é limite válido, não estoura', () => {
    expect(mesInicialDoGrafico(2026, new Date(2026, 11, 31))).toBe(11);
  });
});

describe('limitesDoSemestre', () => {
  it('primeiro semestre para janeiro–junho', () => {
    for (const m of [0, 3, 5]) expect(limitesDoSemestre(m)).toEqual({ inicio: 0, fim: 5 });
  });

  it('segundo semestre para julho–dezembro', () => {
    for (const m of [6, 9, 11]) expect(limitesDoSemestre(m)).toEqual({ inicio: 6, fim: 11 });
  });

  it('a janela é fixa: o eixo não muda de forma de um mês para o outro', () => {
    expect(limitesDoSemestre(6)).toEqual(limitesDoSemestre(11));
  });
});
