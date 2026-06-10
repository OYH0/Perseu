import type { UUID } from './common';

export type SegmentoCliente = 'PF' | 'PJ';
export type ScoreFornecedor = 'Crédito A' | 'Crédito B' | 'Crédito C';

export interface Cliente {
  id: UUID;
  empresaId: UUID;
  nome: string;
  email?: string;
  telefone?: string;
  segmento: SegmentoCliente;
  cpfCnpj?: string;
  ticketMedio: number;
  ultimaCompra?: string;
  totalCompras: number;
  ativo: boolean;
  createdAt: string;
}

export interface Fornecedor {
  id: UUID;
  empresaId: UUID;
  nome: string;
  email?: string;
  telefone?: string;
  cnpj?: string;
  categoria: string;
  score: ScoreFornecedor;
  volume30d: number;
  createdAt: string;
}

export interface KpisClientes {
  total: number;
  ativos: number;
  pf: number;
  pj: number;
  ticketMedio: number;
}

export interface KpisFornecedores {
  total: number;
  volume30d: number;
  creditoA: number;
  categorias: number;
}
