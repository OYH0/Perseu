import type { UUID } from './common';

export type StatusFuncionario = 'Ativo' | 'Em férias' | 'Afastado' | 'Desligado';

export interface Funcionario {
  id: UUID;
  empresaId: UUID;
  unidadeId: UUID;
  nome: string;
  cargo: string;
  status: StatusFuncionario;
  salario: number;
  dataAdmissao: string;
  dataDesligamento?: string;
  createdAt: string;
}

export interface KpisRH {
  total: number;
  folhaMensal: number;
  emFerias: number;
  turnover12m: number;
}
