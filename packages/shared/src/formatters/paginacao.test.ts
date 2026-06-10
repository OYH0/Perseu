import { describe, it, expect } from 'vitest';
import { formatarPaginacao } from './paginacao';

describe('formatarPaginacao — spec 20.3', () => {
  it('primeira página de 138 com pageSize 50 → "Exibindo 1-50 de 138 registros"', () => {
    expect(formatarPaginacao(1, 50, 138)).toBe('Exibindo 1-50 de 138 registros');
  });

  it('última página (parcial) → "Exibindo 101-138 de 138 registros"', () => {
    expect(formatarPaginacao(3, 50, 138)).toBe('Exibindo 101-138 de 138 registros');
  });

  it('zero registros → "Nenhum registro"', () => {
    expect(formatarPaginacao(1, 50, 0)).toBe('Nenhum registro');
  });

  it('exatamente 1 registro → singular "1 registro"', () => {
    expect(formatarPaginacao(1, 50, 1)).toBe('Exibindo 1-1 de 1 registro');
  });

  it('mobile (pageSize 20) — 1ª página de 100', () => {
    expect(formatarPaginacao(1, 20, 100)).toBe('Exibindo 1-20 de 100 registros');
  });

  it('tablet (pageSize 30) — 2ª página de 100', () => {
    expect(formatarPaginacao(2, 30, 100)).toBe('Exibindo 31-60 de 100 registros');
  });

  it('página única menor que pageSize → "Exibindo 1-15 de 15 registros"', () => {
    expect(formatarPaginacao(1, 50, 15)).toBe('Exibindo 1-15 de 15 registros');
  });
});
