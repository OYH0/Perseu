import type { UUID, ISODate } from './common';

export type StatusDespesa = 'Pendente' | 'Pago' | 'Atrasado' | 'Cancelado';
export type CategoriaDespesa = 'Fixas' | 'Variáveis' | 'Insumos' | 'Retiradas';

export type StatusReceita = 'Recebida' | 'Pendente' | 'Inadimplente' | 'Cancelada';
export type CategoriaReceita = 'Vendas' | 'Serviços' | 'Outros';

export interface Despesa {
  id: UUID;
  empresaId: UUID;
  dataVencimento: ISODate;
  descricao: string;
  categoria: CategoriaDespesa;
  numeronf?: string;
  valor: number;
  status: StatusDespesa;
  observacoes?: string;
  jurosCalculados?: number;
  diasAtraso?: number;
  createdAt: string;
  updatedAt: string;
}

export interface Receita {
  id: UUID;
  empresaId: UUID;
  data: ISODate;
  descricao: string;
  categoria: CategoriaReceita;
  valor: number;
  status: StatusReceita;
  observacoes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface KpisDespesas {
  total: number;
  pagas: number;
  pendentes: number;
  atrasadas: number;
  jurosAplicados: number;
  quantidadeAtrasadas: number;
}

export interface KpisReceitas {
  total: number;
  recebidas: number;
  pendentes: number;
  inadimplentes: number;
}

export interface KpisRelatorio {
  totalReceitas: number;
  totalDespesas: number;
  lucroLiquido: number;
  margemLucro: number;
  crescimentoReceitas: number;
  crescimentoDespesas: number;
}

export interface IndicadoresPeriodo {
  saldoPeriodo: number;
  totalRecebido: number;
  totalPago: number;
  aReceber: number;
  aPagar: number;
  roiEstimado: number;
}

export interface ReceitaPorEmpresa {
  empresaId: UUID;
  empresaNome: string;
  valor: number;
  percentual: number;
}

export interface DespesaPorCategoria {
  categoria: CategoriaDespesa;
  valor: number;
  percentual: number;
}
