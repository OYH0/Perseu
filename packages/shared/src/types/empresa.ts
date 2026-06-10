import type { UUID } from './common';

export interface Empresa {
  id: UUID;
  nome: string;
  cnpj?: string;
  unidades: Unidade[];
  createdAt: string;
}

export interface Unidade {
  id: UUID;
  empresaId: UUID;
  nome: string;
  codigo: string; // ex: 'FOR', 'JN'
  cidade: string;
}
