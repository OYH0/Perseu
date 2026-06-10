import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  formatarData,
  formatarMesAbrev,
  normalizarData,
  estaAtrasado,
  formatarRelativo,
  parseDataLocal,
  MESES_ABREV,
} from './data';

describe('parseDataLocal — grava data "só dia" como meia-noite LOCAL (evita timezone bug)', () => {
  it('YYYY-MM-DD vira meia-noite local, não UTC', () => {
    const d = parseDataLocal('2026-06-01');
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(5); // junho (0-indexed)
    expect(d.getDate()).toBe(1);
    expect(d.getHours()).toBe(0);
    expect(d.getMinutes()).toBe(0);
  });

  it('o dia/mês NÃO muda ao salvar (off-by-one de fuso eliminado)', () => {
    // Em UTC-3, new Date('2026-06-01') daria 31/05 21h local — aqui deve ser 01/06.
    const d = parseDataLocal('2026-06-01');
    expect(d.getDate()).toBe(1);
    expect(d.getMonth()).toBe(5);
  });

  it('aceita data com hora (ISO completo) sem alterar', () => {
    const iso = '2026-06-01T15:30:00.000Z';
    expect(parseDataLocal(iso).toISOString()).toBe(iso);
  });

  it('aceita objeto Date e o devolve intacto', () => {
    const orig = new Date(2026, 5, 1, 10, 0, 0);
    expect(parseDataLocal(orig).getTime()).toBe(orig.getTime());
  });
});

describe('formatarData — spec 20.2', () => {
  it('ISO yyyy-mm-dd → DD/MM/AAAA', () => {
    expect(formatarData('2026-05-14')).toBe('14/05/2026');
    expect(formatarData('2026-02-01')).toBe('01/02/2026');
  });
});

describe('formatarMesAbrev — spec 3.2', () => {
  it('meses Jan-Dez (não JAN/FEV)', () => {
    expect(formatarMesAbrev(0)).toBe('Jan');
    expect(formatarMesAbrev(4)).toBe('Mai');
    expect(formatarMesAbrev(11)).toBe('Dez');
  });

  it('lista canônica completa', () => {
    expect(MESES_ABREV).toEqual([
      'Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun',
      'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez',
    ]);
  });
});

describe('normalizarData — evita bug de timezone (erro #21.1)', () => {
  it('zera horas independente da entrada', () => {
    const d = normalizarData('2026-05-14T23:59:59Z');
    expect(d.getHours()).toBe(0);
    expect(d.getMinutes()).toBe(0);
    expect(d.getSeconds()).toBe(0);
    expect(d.getMilliseconds()).toBe(0);
  });
});

describe('estaAtrasado', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-05-14T15:00:00'));
  });

  afterEach(() => vi.useRealTimers());

  it('vencimento de ontem é atraso', () => {
    expect(estaAtrasado('2026-05-13')).toBe(true);
  });

  it('vencimento de hoje NÃO é atraso (mesmo dia)', () => {
    expect(estaAtrasado('2026-05-14')).toBe(false);
  });

  it('vencimento futuro não é atraso', () => {
    expect(estaAtrasado('2026-06-01')).toBe(false);
  });
});

describe('formatarRelativo — spec 20.2', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-05-14T12:00:00Z'));
  });

  afterEach(() => vi.useRealTimers());

  it('< 2 min → "agora"', () => {
    expect(formatarRelativo('2026-05-14T11:59:30Z')).toBe('agora');
  });

  it('horas → "Nh"', () => {
    expect(formatarRelativo('2026-05-14T10:00:00Z')).toBe('2h');
  });

  it('dias → "Nd"', () => {
    expect(formatarRelativo('2026-05-11T12:00:00Z')).toBe('3d');
  });

  it('semanas → "N sem"', () => {
    expect(formatarRelativo('2026-04-30T12:00:00Z')).toBe('2 sem');
  });
});
