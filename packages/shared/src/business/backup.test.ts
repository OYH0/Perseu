import { describe, it, expect } from 'vitest';
import { validarBackup, contarTotais, totalRegistros, VERSAO_BACKUP, ENTIDADES_BACKUP } from './backup';

function envelopeValido(over: Record<string, unknown> = {}) {
  return { versao: VERSAO_BACKUP, geradoEm: new Date().toISOString(), empresa: { nome: 'Acme', cnpj: null }, entidades: { despesas: [], receitas: [] }, ...over };
}

describe('validarBackup', () => {
  it('aceita envelope bem formado', () => {
    expect(validarBackup(envelopeValido())).toMatchObject({ ok: true, erros: [] });
  });
  it('rejeita não-objeto', () => {
    expect(validarBackup(null).ok).toBe(false);
    expect(validarBackup('x').ok).toBe(false);
  });
  it('rejeita versão futura', () => {
    const r = validarBackup(envelopeValido({ versao: VERSAO_BACKUP + 5 }));
    expect(r.ok).toBe(false);
    expect(r.erros.join(' ')).toMatch(/nova/i);
  });
  it('exige empresa.nome', () => {
    expect(validarBackup(envelopeValido({ empresa: { nome: '' } })).ok).toBe(false);
  });
  it('exige bloco entidades e que cada entidade seja lista', () => {
    expect(validarBackup(envelopeValido({ entidades: undefined })).ok).toBe(false);
    expect(validarBackup(envelopeValido({ entidades: { despesas: 'nope' } })).ok).toBe(false);
  });
});

describe('contarTotais / totalRegistros', () => {
  it('conta por entidade (zera ausentes) e soma', () => {
    const totais = contarTotais({ despesas: [1, 2, 3], receitas: [1] });
    expect(totais.despesas).toBe(3);
    expect(totais.receitas).toBe(1);
    expect(totais.itensEstoque).toBe(0); // ausente → 0
    // todas as entidades conhecidas presentes
    for (const k of ENTIDADES_BACKUP) expect(k in totais).toBe(true);
    expect(totalRegistros(totais)).toBe(4);
  });
});
