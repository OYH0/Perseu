import { describe, it, expect } from 'vitest';
import { dataVencimentoNoMes, primeiraGeracao, proximaGeracaoApos } from './recorrencia';

describe('recorrência — datas', () => {
  it('dataVencimentoNoMes respeita mês curto (dia 31 em fev → 28)', () => {
    const d = dataVencimentoNoMes(2026, 1, 31); // fev/2026 (não bissexto)
    expect(d.getMonth()).toBe(1);
    expect(d.getDate()).toBe(28);
  });

  it('dataVencimentoNoMes mantém o dia em mês longo', () => {
    const d = dataVencimentoNoMes(2026, 0, 15); // jan
    expect(d.getDate()).toBe(15);
  });

  it('primeiraGeracao usa este mês se o dia ainda não passou', () => {
    const hoje = new Date(2026, 5, 1); // 01/jun
    const d = primeiraGeracao(10, hoje);
    expect(d.getMonth()).toBe(5);
    expect(d.getDate()).toBe(10);
  });

  it('primeiraGeracao pula para o próximo mês se o dia já passou', () => {
    const hoje = new Date(2026, 5, 20); // 20/jun
    const d = primeiraGeracao(10, hoje);
    expect(d.getMonth()).toBe(6); // jul
    expect(d.getDate()).toBe(10);
  });

  it('primeiraGeracao inclui o próprio dia de hoje', () => {
    const hoje = new Date(2026, 5, 10);
    const d = primeiraGeracao(10, hoje);
    expect(d.getMonth()).toBe(5);
    expect(d.getDate()).toBe(10);
  });

  it('proximaGeracaoApos avança um mês', () => {
    const d = proximaGeracaoApos(new Date(2026, 5, 10), 10); // jun → jul
    expect(d.getMonth()).toBe(6);
    expect(d.getDate()).toBe(10);
  });

  it('proximaGeracaoApos de dez vai para jan do ano seguinte', () => {
    const d = proximaGeracaoApos(new Date(2026, 11, 5), 5);
    expect(d.getFullYear()).toBe(2027);
    expect(d.getMonth()).toBe(0);
  });
});
