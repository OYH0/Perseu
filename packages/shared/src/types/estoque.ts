import type { UUID, ISODate, ISODateTime } from './common';

export type TipoEstoque = 'camara-fria' | 'camara-refrigerada' | 'estoque-seco' | 'bebidas' | 'descartaveis';

export type StatusItem = 'OK' | 'Baixo';

export type CategoriaCarnes =
  | 'Bovino'
  | 'Suíno'
  | 'Aves'
  | 'Pescados'
  | 'Outros';

export type CategoriaEstoqueSeco =
  | 'Tempero'
  | 'Combustível'
  | 'Padaria'
  | 'Acompanhamento'
  | 'Grão'
  | 'Óleo'
  | 'Limpeza';

export type CategoriaBebidas = 'Refrigerante' | 'Suco' | 'Cerveja' | 'Água' | 'Vinho';

export type CategoriaDescartaveis = 'Higiene' | 'Embalagem' | 'Limpeza' | 'Talher';

export interface ItemEstoque {
  id: UUID;
  empresaId: UUID;
  tipoEstoque: TipoEstoque;
  nome: string;
  categoria: string;
  codigoQr?: string;
  unidadeId?: UUID;
  unidadeCodigo?: string; // 'FOR' | 'JN'
  quantidadeAtual: number;
  quantidadeMinima: number;
  custoUnitario: number;
  dataValidade?: ISODate;
  status: StatusItem;
  percentualBarra: number; // 0-100
  createdAt: string;
  updatedAt: string;
}

export interface MovimentacaoEstoque {
  id: UUID;
  itemId: UUID;
  tipo: 'entrada' | 'saida' | 'transferencia';
  quantidade: number;
  data: ISODateTime;
  responsavel: string;
  observacao?: string;
  transferenciaId?: UUID;
  origem?: string;
  destino?: string;
}

export interface TransferenciaEstoque {
  itemId: UUID;
  quantidade: number;
  origemUnidadeId: UUID;
  destinoUnidadeId: UUID;
}

export interface ItemDescongelamento {
  id: UUID;
  itemId: UUID;
  itemNome: string;
  unidadeCodigo: string;
  quantidade: number;
  inicioDescongelamento: ISODateTime;
  status: 'Descongelando' | 'Pronto';
  concluidoEm?: ISODateTime;
}

export interface KpisInventario {
  totalItens: number;
  quantidadeEstoques: number;
  baixoEstoque: number;
  movimentacoes7d: number;
  valorInventariado: number;
}

export interface ResumoEstoque {
  tipo: TipoEstoque;
  totalItens: number;
  itensBaixo: number;
  percentualOcupacao: number;
}
