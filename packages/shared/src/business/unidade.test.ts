import { describe, it, expect } from 'vitest';
import { normalizarUnidade, unidadesCompativeis, categoriaUnidade } from './unidade';

describe('normalizarUnidade — sinônimos → canônico', () => {
  it('colapsa sinônimos de unidade', () => {
    for (const s of ['UN', 'und', 'Unid', 'unidade', 'PC', 'pç', 'peça']) expect(normalizarUnidade(s)).toBe('UN');
  });
  it('colapsa peso e embalagem', () => {
    for (const s of ['KG', 'kilo', 'QUILO']) expect(normalizarUnidade(s)).toBe('KG');
    for (const s of ['CX', 'caixa', 'CXA']) expect(normalizarUnidade(s)).toBe('CX');
    for (const s of ['RL', 'rolo']) expect(normalizarUnidade(s)).toBe('RL');
  });
  it('desconhecida vira ela mesma (limpa/maiúscula)', () => {
    expect(normalizarUnidade('bdj')).toBe('BDJ');
    expect(normalizarUnidade('')).toBe('');
    expect(normalizarUnidade(null)).toBe('');
  });
});

describe('unidadesCompativeis', () => {
  it('APROVA sinônimos (mesmo canônico)', () => {
    expect(unidadesCompativeis('UN', 'UND')).toBe(true);
    expect(unidadesCompativeis('UN', 'PC')).toBe(true);
    expect(unidadesCompativeis('KG', 'KILO')).toBe(true);
    expect(unidadesCompativeis('CX', 'CAIXA')).toBe(true);
    expect(unidadesCompativeis('RL', 'ROLO')).toBe(true);
  });
  it('BLOQUEIA unidades de naturezas diferentes', () => {
    expect(unidadesCompativeis('KG', 'UN')).toBe(false);
    expect(unidadesCompativeis('KG', 'CX')).toBe(false);
    expect(unidadesCompativeis('UN', 'CX')).toBe(false);
    expect(unidadesCompativeis('RL', 'KG')).toBe(false);
    expect(unidadesCompativeis('LT', 'UN')).toBe(false);
  });
  it('BLOQUEIA mesma categoria, magnitude diferente (KG ≠ G) — sem conversão', () => {
    expect(unidadesCompativeis('KG', 'G')).toBe(false);
    expect(categoriaUnidade('KG')).toBe('peso');
    expect(categoriaUnidade('G')).toBe('peso'); // mesma categoria, mas não compatível
  });
  it('sem unidade de um dos lados → não bloqueia (nada a conferir)', () => {
    expect(unidadesCompativeis('KG', null)).toBe(true);
    expect(unidadesCompativeis('', 'UN')).toBe(true);
    expect(unidadesCompativeis(null, undefined)).toBe(true);
  });
});
