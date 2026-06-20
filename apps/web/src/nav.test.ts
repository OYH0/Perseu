import { describe, it, expect } from 'vitest';
import { buildNav } from './nav';

const TODOS = ['estoque', 'pedidos', 'financeiro', 'crm', 'rh', 'alertas'];
const ids = (groups: ReturnType<typeof buildNav>) => groups.map((g) => g.id);
const itensDe = (groups: ReturnType<typeof buildNav>, gid: string) => {
  const g = groups.find((x) => x.id === gid);
  if (!g) return [];
  return [...g.items.map((i) => i.id), ...(g.subgroups ?? []).flatMap((s) => s.items.map((i) => i.id))];
};

describe('buildNav — filtro RBAC por módulo', () => {
  it('sem podeModulo: mostra todos os grupos (compat)', () => {
    const g = buildNav({ modulosAtivos: TODOS, papel: 'master' });
    expect(ids(g)).toEqual(expect.arrayContaining(['home', 'financeiro', 'estoque', 'crm', 'sistema']));
  });

  it('staff só com estoque/pedidos: oculta Financeiro e CRM; mantém Estoque sem Alertas', () => {
    const pode = (m: string) => ['estoque', 'pedidos'].includes(m);
    const g = buildNav({ modulosAtivos: TODOS, papel: 'staff', podeModulo: pode });
    expect(ids(g)).not.toContain('financeiro');
    expect(ids(g)).not.toContain('crm'); // crm + rh negados
    expect(ids(g)).toContain('estoque');
    const estoque = itensDe(g, 'estoque');
    expect(estoque).toContain('inventario');
    expect(estoque).toContain('pedidos');
    expect(estoque).not.toContain('alertas'); // módulo alertas negado
    // Sistema (sem módulo) permanece
    expect(ids(g)).toContain('sistema');
  });

  it('usuário só de financeiro: mantém apenas Financeiro entre os módulos', () => {
    const pode = (m: string) => m === 'financeiro';
    const g = buildNav({ modulosAtivos: TODOS, papel: 'admin', podeModulo: pode });
    expect(ids(g)).toContain('financeiro');
    expect(ids(g)).not.toContain('estoque');
    expect(ids(g)).not.toContain('crm');
    // os itens do Financeiro (topo + subgrupos) seguem presentes
    const fin = itensDe(g, 'financeiro');
    expect(fin).toEqual(expect.arrayContaining(['dashboard-exec', 'contas-pagar', 'dre', 'conciliacao']));
  });

  it('home e sistema nunca são filtrados por módulo', () => {
    const g = buildNav({ modulosAtivos: TODOS, papel: 'staff', podeModulo: () => false });
    expect(ids(g)).toContain('home');
    expect(ids(g)).toContain('sistema');
    expect(ids(g)).not.toContain('financeiro');
  });
});
