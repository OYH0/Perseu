import type { UUID, ISODate, ISODateTime } from './common';

/**
 * Slug do tipo de estoque — **definido pelo cliente**, não pelo produto.
 *
 * Era uma união fechada com os cinco tipos da churrascaria de origem
 * ('camara-fria' | 'bebidas' | …), o que já não descrevia a realidade há tempo:
 * `TipoEstoque` é uma tabela por grupo (`schema.prisma`), o master cria os seus,
 * e um tenant de eletrônicos tem 'smartphones' e 'pecas'. O tipo mentia — dizia
 * que só existiam cinco valores possíveis — e ainda carregava o vocabulário de um
 * único cliente para dentro de um produto white-label.
 */
export type TipoEstoque = string;

export type StatusItem = 'OK' | 'Baixo';

/* As categorias por tipo (CategoriaCarnes, CategoriaBebidas, …) foram removidas:
   eram o cardápio de UM cliente escrito como tipo do produto, e nenhuma linha as
   usava. Categoria hoje é `Categoria` no banco, cadastrada por grupo. */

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
