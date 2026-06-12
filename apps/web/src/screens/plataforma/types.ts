/** Tipos compartilhados do módulo 🌎 Plataforma (#66). */

export interface Limite { atual: number; max: number | null }

export interface PlanoRow {
  id: string;
  nome: string;
  descricao: string | null;
  precoMensal: number | null;
  ativo: boolean;
  maxEmpresas: number | null;
  maxTiposEstoque: number | null;
  maxUsuariosCrm: number | null;
  maxOperadoresPdv: number | null;
  apiLiberada: boolean;
  relatoriosAvancados: boolean;
  multiUnidade: boolean;
  suportePrioritario: boolean;
  whiteLabel: boolean;
}

export interface AssinaturaRow {
  grupoId: string;
  grupoNome: string;
  grupoSlogan: string | null;
  planoId: string;
  planoNome: string;
  precoMensal: number | null;
  status: string;
  statusEfetivo: string;
  trialAte: string | null;
  proximaCobranca: string | null;
  expiraEm: string | null;
  pagamentoManual: boolean;
  liberadoPor: string | null;
  observacoes: string | null;
  provedorPagamento: string | null;
  uso: { empresas: Limite; tiposEstoque: Limite; usuariosCrm: Limite; operadoresPdv: Limite };
}

export interface AssinaturasResp { assinaturas: AssinaturaRow[]; planos: PlanoRow[] }

export interface DashboardResp {
  grupos: { total: number; ativos: number; trial: number; cortesia: number; suspensos: number; inadimplentes: number };
  receitaMensalEstimada: number;
  distribuicaoPorPlano: Record<string, number>;
  servicos: Record<string, boolean>;
}

export const STATUS_TONE: Record<string, 'success' | 'warning' | 'danger' | 'accent' | 'neutral'> = {
  ativo: 'success', cortesia: 'accent', trial: 'warning', inadimplente: 'danger', suspenso: 'danger',
};

export const fmtLimite = (l: Limite) => `${l.atual} / ${l.max ?? '∞'}`;
export const fmtData = (d: string | null) => (d ? new Date(d).toLocaleDateString('pt-BR') : '—');
export const fmtPreco = (p: number | null) => (p != null ? `R$ ${p}/mês` : 'sob consulta');
