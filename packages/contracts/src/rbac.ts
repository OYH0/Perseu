/**
 * RBAC do ecossistema (fonte ÚNICA de papéis e permissões).
 *
 * Compartilhado por CRM, PDV e futuros clientes (Mobile) para que TODOS usem a
 * mesma matriz. Permissão nunca é só do frontend: o backend revalida com
 * `temPermissao(papel, permissao)` antes de executar a ação (ADR-011).
 */

/** Catálogo de permissões (string estável; o que pode ser feito). */
export const PERMISSOES = [
  // PDV — operação de caixa
  'pdv.vender',
  'pdv.imprimir',
  'pdv.reimprimir',
  'pdv.sangria_suprimento',
  'pdv.cadastrar_cliente',
  'pdv.fechar_caixa',
  'pdv.aplicar_desconto',      // desconto acima do limite
  'pdv.cancelar_venda',
  'pdv.devolver_venda',
  'pdv.reabrir_caixa',
  'pdv.diferenca_caixa',       // autorizar diferença grande no fechamento
  'pdv.configurar_impressora',
  'pdv.ver_relatorios',
  // CRM — gestão
  'crm.produtos.visualizar',
  'crm.produtos.editar',
  'crm.financeiro.visualizar',
  'crm.financeiro.editar',
  'crm.usuarios.visualizar',
  'crm.usuarios.editar',
] as const;
export type Permissao = (typeof PERMISSOES)[number];

/** Papéis (ordem crescente de poder). `master` tem tudo. */
export const PAPEIS = ['operador', 'supervisor', 'gerente', 'administrador', 'master'] as const;
export type Papel = (typeof PAPEIS)[number];

// Permissões PRÓPRIAS de cada papel (sem herança; a herança é montada abaixo).
const PROPRIAS: Record<Exclude<Papel, 'master'>, Permissao[]> = {
  operador: ['pdv.vender', 'pdv.imprimir', 'pdv.reimprimir', 'pdv.sangria_suprimento', 'pdv.cadastrar_cliente', 'pdv.fechar_caixa'],
  supervisor: ['pdv.aplicar_desconto', 'pdv.cancelar_venda', 'pdv.devolver_venda', 'pdv.reabrir_caixa', 'pdv.diferenca_caixa', 'pdv.configurar_impressora'],
  gerente: ['pdv.ver_relatorios', 'crm.produtos.visualizar', 'crm.financeiro.visualizar', 'crm.usuarios.visualizar'],
  administrador: ['crm.produtos.editar', 'crm.financeiro.editar', 'crm.usuarios.editar'],
};

const HERANCA: Exclude<Papel, 'master'>[] = ['operador', 'supervisor', 'gerente', 'administrador'];

/** Permissões efetivas de um papel (cumulativas; master = todas). */
export function permissoesDoPapel(papel: Papel): Permissao[] {
  if (papel === 'master') return [...PERMISSOES];
  const idx = HERANCA.indexOf(papel);
  if (idx < 0) return [...PROPRIAS.operador]; // fallback seguro
  const acc = new Set<Permissao>();
  for (let i = 0; i <= idx; i++) for (const p of PROPRIAS[HERANCA[i]!]) acc.add(p);
  return [...acc];
}

/** Backend e frontend usam isto para decidir o que um papel pode fazer. */
export function temPermissao(papel: Papel | string | null | undefined, permissao: Permissao): boolean {
  if (papel === 'master') return true;
  if (!papel || !(PAPEIS as readonly string[]).includes(papel)) return false;
  return permissoesDoPapel(papel as Papel).includes(permissao);
}

/** Mapeia a ação do "Supervisor PIN" para a permissão exigida do aprovador. */
export const ACAO_PERMISSAO: Record<string, Permissao> = {
  desconto: 'pdv.aplicar_desconto',
  cancelar_venda: 'pdv.cancelar_venda',
  devolver_venda: 'pdv.devolver_venda',
  reabrir_caixa: 'pdv.reabrir_caixa',
  fechar_caixa: 'pdv.diferenca_caixa',
};
