/** Autenticação do PDV — operador autenticado por código + PIN (JWT próprio). */
import jwt from '@fastify/jwt';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { temPermissao, type Papel, type Permissao } from '@perseu/contracts';

export interface OperadorToken {
  sub: string;            // operadorId
  nome: string;
  tenantId: string;       // grupoId
  papel: Papel;           // RBAC (ADR-011)
  empresas: { id: string; nome: string }[]; // lojas autorizadas
}

declare module '@fastify/jwt' {
  interface FastifyJWT { payload: OperadorToken; user: OperadorToken }
}
declare module 'fastify' {
  interface FastifyInstance {
    authenticate: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}

export async function registerAuth(app: FastifyInstance): Promise<void> {
  // #63: em produção NUNCA subir com secret de dev — fail-fast no boot.
  const secret = process.env['JWT_SECRET'] ?? 'pdv-dev-secret';
  if (process.env['NODE_ENV'] === 'production' && (secret === 'pdv-dev-secret' || secret.length < 32)) {
    throw new Error('[segurança] JWT_SECRET ausente ou fraco (mín. 32 chars) — defina no ambiente.');
  }
  await app.register(jwt, { secret });
  app.decorate('authenticate', async (req: FastifyRequest, reply: FastifyReply) => {
    try { await req.jwtVerify(); } catch { await reply.code(401).send({ error: 'Sessão inválida. Faça login no caixa.' }); }
  });
}

/** Confere se o operador autenticado pode operar nesta empresa (loja). */
export function autorizadoNaEmpresa(req: FastifyRequest, empresaId: string): boolean {
  return (req.user?.empresas ?? []).some((e) => e.id === empresaId);
}

/**
 * Escopo de loja para queries — espelha `escopoEmpresa` do CRM (ADR-009/019).
 * SEM `empresaId` cai nas lojas do TOKEN, nunca em "todas": o padrão anterior
 * (`...(empresaId && { empresaId })`) fazia o filtro sumir junto com o guard,
 * então omitir o parâmetro era mais permissivo que pedir a loja alheia.
 * COM `empresaId`, valide antes com `autorizadoNaEmpresa`.
 */
export function escopoLoja(req: FastifyRequest, empresaId?: string): string | { in: string[] } {
  if (empresaId) return empresaId;
  const ids = (req.user?.empresas ?? []).map((e) => e.id);
  return { in: ids.length > 0 ? ids : ['__sem_acesso__'] };
}

/** RBAC: o operador autenticado tem a permissão? (revalidado no backend — ADR-011). */
export function pode(req: FastifyRequest, permissao: Permissao): boolean {
  return temPermissao(req.user?.papel, permissao);
}

/**
 * Token curto de autorização de supervisor (PIN supervisor).
 * Emitido por POST /auth/supervisor e exigido por ações críticas (ex.: desconto
 * acima do limite). Escopo amarrado a ação + loja + supervisor; expira em minutos.
 */
export interface AprovacaoSupervisor {
  tipo: 'aprovacao';
  acao: string;        // desconto | cancelar_venda | reabrir_caixa
  empresaId: string;
  supervisorId: string;
  supervisorNome: string;
}

export function assinarAprovacao(app: FastifyInstance, dados: Omit<AprovacaoSupervisor, 'tipo'>): string {
  return app.jwt.sign({ ...dados, tipo: 'aprovacao' } as unknown as OperadorToken, { expiresIn: '3m' });
}

/** Valida o token e confere que ele autoriza ESTA ação NESTA loja. Retorna null se inválido. */
export function verificarAprovacao(app: FastifyInstance, token: string, acao: string, empresaId: string): AprovacaoSupervisor | null {
  try {
    const p = app.jwt.verify(token) as unknown as AprovacaoSupervisor;
    if (p?.tipo !== 'aprovacao' || p.acao !== acao || p.empresaId !== empresaId) return null;
    return p;
  } catch { return null; }
}
