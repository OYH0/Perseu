/**
 * PLANOS (#66 / ADR-014) — catálogo vive no BANCO (tabela Plano); este arquivo é o
 * seed inicial + tipos. Filosofia: cobrar pela ESTRUTURA da operação (empresas,
 * tipos de estoque), não por usuário — usuário custa quase nada; o que custa é
 * operação e dados. `null` = ilimitado. Preços em R$/mês (gateway na fase 2).
 *
 * O seed é create-if-missing: o DEV pode ajustar preço/limites direto no banco
 * sem o boot sobrescrever.
 */
import { prisma } from '../../db/prisma.js';

export type PlanoId = 'base' | 'pro' | 'enterprise' | 'custom';

export interface PlanoSeed {
  id: PlanoId;
  nome: string;
  descricao: string;
  precoMensal: number | null; // null = sob consulta
  maxEmpresas: number | null;
  maxTiposEstoque: number | null;
  maxUsuariosCrm: number | null;
  maxOperadoresPdv: number | null;
  apiLiberada: boolean;
  relatoriosAvancados: boolean;
  multiUnidade: boolean;
  suportePrioritario: boolean;
  whiteLabel: boolean;
  modulos: string[]; // vazio = todos
}

export const PLANOS_SEED: PlanoSeed[] = [
  {
    id: 'base', nome: 'Base', descricao: 'Para operações iniciando', precoMensal: 99,
    maxEmpresas: 2, maxTiposEstoque: 2, maxUsuariosCrm: 5, maxOperadoresPdv: 10,
    apiLiberada: false, relatoriosAvancados: false, multiUnidade: false, suportePrioritario: false, whiteLabel: false,
    modulos: ['financeiro', 'crm', 'estoque'],
  },
  {
    id: 'pro', nome: 'Pro', descricao: 'Para operações em crescimento', precoMensal: 199,
    maxEmpresas: 5, maxTiposEstoque: 5, maxUsuariosCrm: null, maxOperadoresPdv: null,
    apiLiberada: true, relatoriosAvancados: true, multiUnidade: true, suportePrioritario: false, whiteLabel: false,
    modulos: ['financeiro', 'crm', 'estoque', 'pedidos', 'alertas'],
  },
  {
    id: 'enterprise', nome: 'Enterprise', descricao: 'Para redes e franquias', precoMensal: 399,
    maxEmpresas: null, maxTiposEstoque: null, maxUsuariosCrm: null, maxOperadoresPdv: null,
    apiLiberada: true, relatoriosAvancados: true, multiUnidade: true, suportePrioritario: true, whiteLabel: false,
    modulos: [],
  },
  {
    id: 'custom', nome: 'Custom', descricao: 'Sob consulta — contrato dedicado', precoMensal: null,
    maxEmpresas: null, maxTiposEstoque: null, maxUsuariosCrm: null, maxOperadoresPdv: null,
    apiLiberada: true, relatoriosAvancados: true, multiUnidade: true, suportePrioritario: true, whiteLabel: true,
    modulos: [],
  },
];

/** Status da assinatura (existem desde já, mesmo sem cobrança — ADR-014). */
export const STATUS_ASSINATURA = ['trial', 'ativo', 'inadimplente', 'suspenso', 'cortesia'] as const;
export type StatusAssinatura = (typeof STATUS_ASSINATURA)[number];

/** Garante os planos iniciais no banco (idempotente; NÃO sobrescreve edições do DEV). */
export async function seedPlanos(): Promise<void> {
  for (const p of PLANOS_SEED) {
    await prisma.plano.upsert({ where: { id: p.id }, create: p, update: {} });
  }
}

/** Lista os planos do banco em ordem de preço (sob consulta por último). */
export async function listarPlanos() {
  return prisma.plano.findMany({ orderBy: { precoMensal: { sort: 'asc', nulls: 'last' } } });
}
