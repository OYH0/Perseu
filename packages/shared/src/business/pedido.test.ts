import { describe, it, expect } from 'vitest';
import { transicaoValida, gerarNumeroPedido } from './pedido';

describe('transicaoValida — spec 13.1', () => {
  it('fluxo feliz: Rascunho → Pendente → Aprovado → Processando → Enviado → Entregue', () => {
    expect(transicaoValida('Rascunho', 'Pendente')).toBe(true);
    expect(transicaoValida('Pendente', 'Aprovado')).toBe(true);
    expect(transicaoValida('Aprovado', 'Processando')).toBe(true);
    expect(transicaoValida('Processando', 'Enviado')).toBe(true);
    expect(transicaoValida('Enviado', 'Entregue')).toBe(true);
  });

  it('Cancelado pode ser atingido de qualquer estado antes de Entregue', () => {
    expect(transicaoValida('Rascunho', 'Cancelado')).toBe(true);
    expect(transicaoValida('Pendente', 'Cancelado')).toBe(true);
    expect(transicaoValida('Aprovado', 'Cancelado')).toBe(true);
    expect(transicaoValida('Processando', 'Cancelado')).toBe(true);
    // mesmo Enviado pode cancelar (com aviso de devolução conforme spec)
    expect(transicaoValida('Enviado', 'Cancelado')).toBe(true);
  });

  it('Cancelado é terminal — pedido cancelado não pode ser reativado', () => {
    expect(transicaoValida('Cancelado', 'Pendente')).toBe(false);
    expect(transicaoValida('Cancelado', 'Aprovado')).toBe(false);
    expect(transicaoValida('Cancelado', 'Entregue')).toBe(false);
  });

  it('Entregue é terminal', () => {
    expect(transicaoValida('Entregue', 'Processando')).toBe(false);
    expect(transicaoValida('Entregue', 'Cancelado')).toBe(false);
  });

  it('rejeita pulos no fluxo (não pode pular Aprovado)', () => {
    expect(transicaoValida('Pendente', 'Processando')).toBe(false);
    expect(transicaoValida('Pendente', 'Entregue')).toBe(false);
    expect(transicaoValida('Rascunho', 'Aprovado')).toBe(false);
  });
});

describe('gerarNumeroPedido — spec 13.1 (formato ORD-AAAAMM-NNNNN)', () => {
  it('gera ORD-202510-00001 para 1º pedido de outubro/2025', () => {
    expect(gerarNumeroPedido(new Date('2025-10-15T12:00:00Z'), 1)).toBe('ORD-202510-00001');
  });

  it('preenche o mês com zero à esquerda', () => {
    expect(gerarNumeroPedido(new Date('2026-05-01T12:00:00Z'), 42)).toBe('ORD-202605-00042');
  });

  it('preenche o sequencial com 5 dígitos', () => {
    expect(gerarNumeroPedido(new Date('2026-01-01T12:00:00Z'), 12345)).toBe('ORD-202601-12345');
  });
});
