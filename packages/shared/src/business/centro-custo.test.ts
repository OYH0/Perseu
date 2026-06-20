import { describe, it, expect } from 'vitest';
import { montarArvoreCentros, idsComDescendentes, rollupCentros, movimentoValido, type CentroBase } from './centro-custo';

// Operações > {Cozinha, Câmara Fria, Delivery}; Administrativo > {RH, Financeiro}
const CENTROS: CentroBase[] = [
  { id: 'op', paiId: null, nome: 'Operações', ordem: 0 },
  { id: 'adm', paiId: null, nome: 'Administrativo', ordem: 1 },
  { id: 'coz', paiId: 'op', nome: 'Cozinha' },
  { id: 'cf', paiId: 'op', nome: 'Câmara Fria' },
  { id: 'del', paiId: 'op', nome: 'Delivery' },
  { id: 'rh', paiId: 'adm', nome: 'RH' },
  { id: 'fin', paiId: 'adm', nome: 'Financeiro' },
];

describe('montarArvoreCentros', () => {
  it('monta a floresta com raízes ordenadas e níveis', () => {
    const arv = montarArvoreCentros(CENTROS);
    expect(arv.map((n) => n.centro.id)).toEqual(['op', 'adm']);
    expect(arv[0]!.nivel).toBe(0);
    expect(arv[0]!.filhos.map((f) => f.centro.nome)).toEqual(['Câmara Fria', 'Cozinha', 'Delivery']); // ordem→nome
    expect(arv[0]!.filhos[0]!.nivel).toBe(1);
  });

  it('pai inexistente (órfão) vira raiz', () => {
    const arv = montarArvoreCentros([{ id: 'x', paiId: 'fantasma', nome: 'X' }]);
    expect(arv).toHaveLength(1);
    expect(arv[0]!.centro.id).toBe('x');
  });
});

describe('idsComDescendentes', () => {
  it('inclui o próprio nó e toda a subárvore', () => {
    expect(idsComDescendentes('op', CENTROS).sort()).toEqual(['cf', 'coz', 'del', 'op'].sort());
    expect(idsComDescendentes('coz', CENTROS)).toEqual(['coz']); // folha
  });
});

describe('rollupCentros', () => {
  it('acumula valores dos filhos nos pais (rollup)', () => {
    const valores = new Map([
      ['coz', { despesas: 100, receitas: 0 }],
      ['cf', { despesas: 50, receitas: 0 }],
      ['del', { despesas: 30, receitas: 200 }],
      ['rh', { despesas: 80, receitas: 0 }],
    ]);
    const roll = rollupCentros(CENTROS, valores);
    const op = roll.find((r) => r.centro.id === 'op')!;
    const adm = roll.find((r) => r.centro.id === 'adm')!;
    expect(op.total.despesas).toBe(180); // 100+50+30
    expect(op.total.receitas).toBe(200);
    expect(op.saldo).toBe(20); // 200−180
    expect(op.proprio.despesas).toBe(0); // nada lançado direto no pai
    expect(adm.total.despesas).toBe(80);
    // o nó folha mantém próprio == total
    const del = op.filhos.find((f) => f.centro.id === 'del')!;
    expect(del.proprio).toEqual({ despesas: 30, receitas: 200 });
    expect(del.total).toEqual({ despesas: 30, receitas: 200 });
  });

  it('soma também lançamentos do próprio pai + descendentes', () => {
    const valores = new Map([
      ['op', { despesas: 10, receitas: 0 }], // lançado direto na raiz
      ['coz', { despesas: 100, receitas: 0 }],
    ]);
    const op = rollupCentros(CENTROS, valores).find((r) => r.centro.id === 'op')!;
    expect(op.proprio.despesas).toBe(10);
    expect(op.total.despesas).toBe(110);
  });
});

describe('movimentoValido', () => {
  it('impede mover um nó para baixo de si mesmo ou de um descendente (ciclo)', () => {
    expect(movimentoValido('op', 'op', CENTROS)).toBe(false); // para si
    expect(movimentoValido('op', 'coz', CENTROS)).toBe(false); // para descendente
  });
  it('permite mover para outro ramo ou virar raiz', () => {
    expect(movimentoValido('coz', 'adm', CENTROS)).toBe(true);
    expect(movimentoValido('coz', null, CENTROS)).toBe(true);
  });
});
