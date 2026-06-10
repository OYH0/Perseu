import { describe, it, expect } from 'vitest';
import { formatarBannerAtrasadas } from './despesa';

describe('formatarBannerAtrasadas — spec 4.2', () => {
  it('5 fornecedores → lista 3 primeiros + "e mais 2"', () => {
    // Cenário exato da spec: "Le Creuset, Brisa, Unimed, e mais 2"
    const banner = formatarBannerAtrasadas(
      ['Le Creuset', 'Brisa', 'Unimed', 'Imposto Fiscal', 'Outra'],
      5,
      7393.95,
    );
    expect(banner.titulo).toBe('5 despesas atrasadas de meses anteriores');
    expect(banner.fornecedoresTexto).toBe('Le Creuset, Brisa, Unimed, e mais 2');
  });

  it('exatamente 3 fornecedores → lista todos, sem "e mais"', () => {
    const banner = formatarBannerAtrasadas(['Le Creuset', 'Brisa', 'Unimed'], 3, 1000);
    expect(banner.fornecedoresTexto).toBe('Le Creuset, Brisa, Unimed');
  });

  it('2 fornecedores → junta com vírgula', () => {
    const banner = formatarBannerAtrasadas(['Le Creuset', 'Brisa'], 2, 500);
    expect(banner.fornecedoresTexto).toBe('Le Creuset, Brisa');
  });

  it('1 fornecedor → só o nome (singular do título também)', () => {
    const banner = formatarBannerAtrasadas(['Le Creuset'], 1, 100);
    expect(banner.titulo).toBe('1 despesa atrasada de meses anteriores');
    expect(banner.fornecedoresTexto).toBe('Le Creuset');
  });

  it('4 fornecedores → 3 + "e mais 1" (singular)', () => {
    const banner = formatarBannerAtrasadas(['A', 'B', 'C', 'D'], 4, 100);
    expect(banner.fornecedoresTexto).toBe('A, B, C, e mais 1');
  });

  it('total = 0 retorna sem mostrar banner (visivel = false)', () => {
    const banner = formatarBannerAtrasadas([], 0, 0);
    expect(banner.visivel).toBe(false);
  });

  it('formata o valor em BRL e devolve no objeto', () => {
    const banner = formatarBannerAtrasadas(['Le Creuset'], 1, 4951.17);
    expect(banner.valorFormatado).toBe('R$ 4.951,17');
  });
});
