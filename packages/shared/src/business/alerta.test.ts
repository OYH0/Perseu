import { describe, it, expect } from 'vitest';
import { severidadeValidade, severidadeAtraso } from './alerta';

const HOJE = new Date('2026-05-14T12:00:00Z');

describe('severidadeValidade — spec 14.1', () => {
  it('crítico quando o item vence hoje (Bacalhau 14/05)', () => {
    expect(severidadeValidade('2026-05-14', HOJE)).toBe('critico');
  });

  it('crítico quando o item já está vencido', () => {
    expect(severidadeValidade('2026-05-13', HOJE)).toBe('critico');
    expect(severidadeValidade('2026-04-01', HOJE)).toBe('critico');
  });

  it('atenção quando vence em 1 a 3 dias', () => {
    expect(severidadeValidade('2026-05-15', HOJE)).toBe('atencao');
    expect(severidadeValidade('2026-05-16', HOJE)).toBe('atencao');
    expect(severidadeValidade('2026-05-17', HOJE)).toBe('atencao');
  });

  it('info quando vence em 4 a 7 dias (Coração de Frango 19/05 = 5 dias)', () => {
    expect(severidadeValidade('2026-05-18', HOJE)).toBe('info');
    expect(severidadeValidade('2026-05-19', HOJE)).toBe('info');
    expect(severidadeValidade('2026-05-21', HOJE)).toBe('info');
  });

  it('nenhum alerta quando vence em mais de 7 dias', () => {
    expect(severidadeValidade('2026-05-22', HOJE)).toBeNull();
    expect(severidadeValidade('2026-06-01', HOJE)).toBeNull();
  });
});

describe('severidadeAtraso — spec 14.1', () => {
  it('nenhum alerta se não está em atraso', () => {
    expect(severidadeAtraso(0)).toBeNull();
    expect(severidadeAtraso(-5)).toBeNull();
  });

  it('atenção entre 1 e 30 dias de atraso', () => {
    expect(severidadeAtraso(1)).toBe('atencao');
    expect(severidadeAtraso(15)).toBe('atencao');
    expect(severidadeAtraso(30)).toBe('atencao');
  });

  it('crítico após 30 dias de atraso (Le Creuset 42d)', () => {
    expect(severidadeAtraso(31)).toBe('critico');
    expect(severidadeAtraso(42)).toBe('critico');
    expect(severidadeAtraso(102)).toBe('critico');
  });
});
