import { describe, it, expect } from 'vitest';
import { validarSenhaForte } from './senha';

describe('validarSenhaForte — spec 18.3', () => {
  it('senha "Senha@123" é válida (8+ chars, maiúscula, número, especial)', () => {
    const r = validarSenhaForte('Senha@123');
    expect(r.valida).toBe(true);
    expect(r.erros).toEqual([]);
  });

  it('"senha123" — sem maiúscula e sem especial', () => {
    const r = validarSenhaForte('senha123');
    expect(r.valida).toBe(false);
    expect(r.erros).toContain('Senha deve conter pelo menos 1 letra maiúscula');
    expect(r.erros).toContain('Senha deve conter pelo menos 1 caractere especial');
  });

  it('"SENHA@1" — apenas 7 caracteres', () => {
    const r = validarSenhaForte('SENHA@1');
    expect(r.valida).toBe(false);
    expect(r.erros).toContain('Senha deve ter no mínimo 8 caracteres');
  });

  it('"Senha@@@" — sem número', () => {
    const r = validarSenhaForte('Senha@@@');
    expect(r.valida).toBe(false);
    expect(r.erros).toContain('Senha deve conter pelo menos 1 número');
  });

  it('senha vazia falha em todas as regras', () => {
    const r = validarSenhaForte('');
    expect(r.valida).toBe(false);
    expect(r.erros.length).toBeGreaterThanOrEqual(4);
  });

  it('aceita caracteres especiais variados (!@#$%^&*)', () => {
    expect(validarSenhaForte('Senha!123').valida).toBe(true);
    expect(validarSenhaForte('Senha#123').valida).toBe(true);
    expect(validarSenhaForte('Senha$123').valida).toBe(true);
    expect(validarSenhaForte('Senha%123').valida).toBe(true);
    expect(validarSenhaForte('Senha&123').valida).toBe(true);
  });

  it('underscore e ponto NÃO contam como caractere especial', () => {
    // Spec exemplifica !@#$%... — caracteres "letra-like" ficam fora
    const r = validarSenhaForte('Senha_123');
    expect(r.valida).toBe(false);
    expect(r.erros).toContain('Senha deve conter pelo menos 1 caractere especial');
  });
});
