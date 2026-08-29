import { describe, it, expect } from 'vitest';
import { tonsPorCategoria, tomDe, TONS_CATEGORIA } from './categoria-tom';

const tons = (ns: string[]) => { const m = tonsPorCategoria(ns); return ns.map((n) => tomDe(m, n)); };

describe('tonsPorCategoria', () => {
  /**
   * O bug que motivou o helper: os mapas fixos da web só conheciam o vocabulário
   * da churrascaria, então um grupo recém-provisionado tinha quatro das cinco
   * categorias na MESMA cor — donut ilegível.
   */
  it('dá cor distinta a cada categoria que o provisionador cria', () => {
    const doProvisionador = ['Fixas', 'Fornecedores', 'Impostos', 'Folha', 'Marketing'];
    expect(new Set(tons(doProvisionador)).size).toBe(5);
  });

  it('funciona igual para um ramo que o produto nunca viu', () => {
    expect(new Set(tons(['Armações', 'Lentes', 'Aluguel', 'Comissões'])).size).toBe(4);
    expect(new Set(tons(['Ração', 'Banho e tosa', 'Medicamentos'])).size).toBe(3);
  });

  it('é estável quando a lista chega em outra ordem — o donut ordena por valor', () => {
    const a = tonsPorCategoria(['Fixas', 'Impostos', 'Folha']);
    const b = tonsPorCategoria(['Folha', 'Fixas', 'Impostos']);
    for (const n of ['Fixas', 'Impostos', 'Folha']) expect(tomDe(a, n)).toBe(tomDe(b, n));
  });

  it('ignora caixa, acento e espaço nas bordas', () => {
    const m = tonsPorCategoria(['Variáveis', 'Impostos']);
    expect(tomDe(m, 'VARIAVEIS')).toBe(tomDe(m, 'Variáveis'));
    expect(tomDe(m, '  impostos ')).toBe(tomDe(m, 'Impostos'));
  });

  it('duplicata não consome um tom', () => {
    const m = tonsPorCategoria(['Fixas', 'FIXAS', 'fixas', 'Impostos']);
    expect(m.size).toBe(2);
  });

  it('acima da paleta repete, mas espalhado — nunca tudo num fallback só', () => {
    const oito = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
    const usados = tons(oito);
    expect(new Set(usados).size).toBe(TONS_CATEGORIA.length);
  });

  it('nome fora do conjunto e lista vazia não quebram', () => {
    expect(TONS_CATEGORIA).toContain(tomDe(tonsPorCategoria([]), 'Qualquer'));
    expect(tonsPorCategoria(['', '  ']).size).toBe(0);
  });
});
