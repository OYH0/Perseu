import type { UUID } from './common';

export type Papel = 'master' | 'admin' | 'staff';

export type Acao = 'visualizar' | 'criar' | 'editar' | 'excluir' | 'exportar';

export type Modulo =
  | 'dashboard'
  | 'despesas'
  | 'receitas'
  | 'relatorios'
  | 'estoque'
  | 'pedidos'
  | 'alertas'
  | 'clientes'
  | 'fornecedores'
  | 'rh'
  | 'configuracoes'
  | 'painel-master';

export interface PermissaoModulo {
  modulo: Modulo;
  acoes: Acao[];
}

export interface Usuario {
  id: UUID;
  nome: string;
  email: string;
  papel: Papel;
  empresas: EmpresaAcesso[];
  twoFactorEnabled: boolean;
  createdAt: string;
}

export interface EmpresaAcesso {
  empresaId: UUID;
  empresaNome: string;
  unidades: string[];
  permissoes: PermissaoModulo[];
}

export interface TokenPayload {
  sub: UUID;
  email: string;
  papel: Papel;
  empresaIds: UUID[];
}

export interface LoginRequest {
  email: string;
  senha: string;
  totpCode?: string;
}

export interface LoginResponse {
  accessToken: string;
  refreshToken: string;
  usuario: Usuario;
  requires2FA?: boolean;
}
