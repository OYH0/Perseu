import { describe, it, expect } from 'vitest';
import { gtinValido } from './gtin';

describe('gtinValido', () => {
  it('aceita códigos reais de produtos brasileiros', () => {
    expect(gtinValido('7891000100103')).toBe(true); // Leite Moça
    expect(gtinValido('7894900011517')).toBe(true); // Coca-Cola 2L
  });

  it('rejeita dígito verificador errado — o typo mais comum', () => {
    expect(gtinValido('7891000100104')).toBe(false);
    expect(gtinValido('7894900011518')).toBe(false);
  });

  /** Dígito trocado no meio: o verificador denuncia. */
  it('rejeita dígito trocado no meio do código', () => {
    expect(gtinValido('7891000200103')).toBe(false);
  });

  it('aceita os quatro comprimentos do padrão', () => {
    expect(gtinValido('96385074')).toBe(true);       // EAN-8
    expect(gtinValido('012345678905')).toBe(true);   // UPC-A (12)
    expect(gtinValido('4006381333931')).toBe(true);  // EAN-13
  });

  it('rejeita comprimento fora do padrão e lixo', () => {
    expect(gtinValido('123')).toBe(false);
    expect(gtinValido('789100010010')).toBe(false); // 12 dígitos de um EAN-13
    expect(gtinValido('')).toBe(false);
    expect(gtinValido('abcdefghijklm')).toBe(false);
  });

  it('rejeita preenchimento com zeros', () => {
    expect(gtinValido('0000000000000')).toBe(false);
  });

  it('ignora separadores', () => {
    expect(gtinValido('789 1000 100103')).toBe(true);
  });
});
