import { describe, it, expect } from 'vitest';
import { normalizarDescricaoProduto, similaridadeDescricao } from './produto-match';

describe('normalizarDescricaoProduto', () => {
  it('remove acentos, pontuação e baixa caixa', () => {
    expect(normalizarDescricaoProduto('PICANHA BOV. RESF')).toBe('picanha bov resf');
    expect(normalizarDescricaoProduto('Coração de Galinha')).toBe('coracao de galinha');
  });
});

describe('similaridadeDescricao', () => {
  it('reconhece o produto contido na descrição da nota', () => {
    // "Picanha" deve casar forte com "PICANHA BOV RESF"
    expect(similaridadeDescricao('PICANHA BOV RESF', 'Picanha')).toBeGreaterThanOrEqual(0.85);
  });

  it('dá score alto para descrições praticamente iguais', () => {
    expect(similaridadeDescricao('FRALDINHA BOV', 'Fraldinha')).toBeGreaterThanOrEqual(0.85);
  });

  it('dá score baixo para produtos diferentes', () => {
    expect(similaridadeDescricao('PICANHA BOV RESF', 'Refrigerante Cola 2L')).toBeLessThan(0.3);
  });
});
