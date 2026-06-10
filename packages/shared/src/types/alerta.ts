import type { UUID } from './common';

export type SeveridadeAlerta = 'critico' | 'atencao' | 'info';
export type FonteAlerta = 'estoque' | 'financeiro';

export interface Alerta {
  id: UUID;
  empresaId: UUID;
  severidade: SeveridadeAlerta;
  fonte: FonteAlerta;
  titulo: string;
  descricao: string;
  referenciaId?: UUID;
  lido: boolean;
  createdAt: string;
}
