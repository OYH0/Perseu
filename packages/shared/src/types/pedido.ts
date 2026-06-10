import type { UUID, ISODate } from './common';

export type TipoPedido = 'Compra' | 'Venda' | 'Transferência';

export type StatusPedido =
  | 'Rascunho'
  | 'Pendente'
  | 'Aprovado'
  | 'Processando'
  | 'Enviado'
  | 'Entregue'
  | 'Cancelado';

export interface ItemPedido {
  id: UUID;
  pedidoId: UUID;
  produtoId: UUID;
  produtoNome: string;
  quantidade: number;
  precoUnitario: number;
  subtotal: number;
}

export interface Pedido {
  id: UUID;
  numero: string; // ORD-202510-00001
  empresaId: UUID;
  tipo: TipoPedido;
  clienteId?: UUID;
  clienteNome?: string;
  fornecedorId?: UUID;
  fornecedorNome?: string;
  data: ISODate;
  status: StatusPedido;
  itens: ItemPedido[];
  valorTotal: number;
  observacoes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface KpisPedidos {
  pendentes: number;
  processando: number;
  enviados: number;
  entregues: number;
  receitaTotalAprovados: number;
  receitaHoje: number;
}

export const TRANSICOES_VALIDAS: Record<StatusPedido, StatusPedido[]> = {
  Rascunho: ['Pendente', 'Cancelado'],
  Pendente: ['Aprovado', 'Cancelado'],
  Aprovado: ['Processando', 'Cancelado'],
  Processando: ['Enviado', 'Cancelado'],
  Enviado: ['Entregue', 'Cancelado'],
  Entregue: [],
  Cancelado: [],
};
