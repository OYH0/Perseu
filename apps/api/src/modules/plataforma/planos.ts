/**
 * Catálogo de PLANOS (#66 / ADR-014) — fonte única, em código.
 * Filosofia: cobrar pela ESTRUTURA da operação (empresas, tipos de estoque),
 * não por usuário — usuário custa quase nada; o que custa é operação e dados.
 * `null` = ilimitado. Preços em R$/mês (gateway Asaas entra na fase 2).
 */

export type PlanoId = 'base' | 'pro' | 'enterprise' | 'custom';

export interface Plano {
  id: PlanoId;
  nome: string;
  precoMensal: number | null; // null = sob consulta
  maxEmpresas: number | null;
  maxTiposEstoque: number | null;
  maxUsuariosCrm: number | null;
  maxOperadoresPdv: number | null;
  modulos: string[] | null; // null = todos
  api: boolean;
  whiteLabel: boolean;
}

export const PLANOS: Record<PlanoId, Plano> = {
  base: {
    id: 'base', nome: 'Base', precoMensal: 99,
    maxEmpresas: 2, maxTiposEstoque: 2, maxUsuariosCrm: 5, maxOperadoresPdv: 10,
    modulos: ['financeiro', 'crm', 'estoque'], api: false, whiteLabel: false,
  },
  pro: {
    id: 'pro', nome: 'Pro', precoMensal: 199,
    maxEmpresas: 5, maxTiposEstoque: 5, maxUsuariosCrm: null, maxOperadoresPdv: null,
    modulos: ['financeiro', 'crm', 'estoque', 'pedidos', 'alertas'], api: true, whiteLabel: false,
  },
  enterprise: {
    id: 'enterprise', nome: 'Enterprise', precoMensal: 399,
    maxEmpresas: null, maxTiposEstoque: null, maxUsuariosCrm: null, maxOperadoresPdv: null,
    modulos: null, api: true, whiteLabel: false,
  },
  custom: {
    id: 'custom', nome: 'Custom', precoMensal: null,
    maxEmpresas: null, maxTiposEstoque: null, maxUsuariosCrm: null, maxOperadoresPdv: null,
    modulos: null, api: true, whiteLabel: true,
  },
};

/** Status da assinatura (existem desde já, mesmo sem cobrança — ADR-014). */
export const STATUS_ASSINATURA = ['trial', 'ativo', 'inadimplente', 'suspenso', 'cortesia'] as const;
export type StatusAssinatura = (typeof STATUS_ASSINATURA)[number];

export function planoDe(id: string | null | undefined): Plano {
  return PLANOS[(id ?? 'base') as PlanoId] ?? PLANOS.base;
}
