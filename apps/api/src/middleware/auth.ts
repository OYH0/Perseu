import type { FastifyRequest, FastifyReply } from 'fastify';
import type { Papel, Modulo, Acao } from '@churrascaria/shared';

/** Papéis de PLATAFORMA (ADR-013). Hoje só 'dev' tem poderes; demais são reservados. */
export type PapelSistema = 'dev' | 'suporte' | 'auditoria';

export interface JwtPayload {
  sub: string;
  email: string;
  papel: Papel;
  papelSistema?: PapelSistema | string | null; // null = usuário de cliente (grupo)
  tfa?: boolean;            // 2FA ativo no momento do login (#63)
  grupoId?: string | null;  // grupo do usuário (master/admin/staff)
  empresaIds: string[];
  jti?: string;
}

/** DEV / dono da plataforma — único papel de sistema com poderes hoje. */
export function ehDev(user: JwtPayload): boolean {
  return user.papelSistema === 'dev';
}

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: JwtPayload;
    user: JwtPayload;
  }
}

export function authorize(papeis: Papel[]) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const user = request.user as JwtPayload;
    if (ehDev(user)) return; // DEV é superusuário
    if (!papeis.includes(user.papel)) {
      reply.code(403).send({ error: 'Acesso não autorizado' });
    }
  };
}

/** Guard de funções de PLATAFORMA (criar grupo, métricas globais, etc.) — só o DEV. */
export function requirePlataforma(request: FastifyRequest, reply: FastifyReply): boolean {
  const user = request.user as JwtPayload;
  if (!ehDev(user)) { reply.code(403).send({ error: 'Acesso restrito ao dono da plataforma.' }); return false; }
  // #63: a conta Root só opera a plataforma com 2FA ativo (claim do login).
  // Em testes o gate é relaxado (a suíte não tem TOTP real).
  if (process.env['NODE_ENV'] !== 'test' && user.tfa !== true) {
    reply.code(403).send({ error: 'Configure o 2FA para acessar a plataforma.', code: '2fa_requerido' });
    return false;
  }
  return true;
}

/**
 * Filtro de isolamento multiempresa para o campo `empresaId` em queries de listagem.
 *
 * - master + sem empresaId  → todas as empresas (`undefined` = sem filtro)
 * - master + empresaId      → aquela empresa
 * - não-master + empresaId  → aquela empresa SE pertencer ao usuário; senão ['__none__'] (nada)
 * - não-master + sem empresaId → restringe às empresas do usuário (`{ in: empresaIds }`)
 *
 * Evita o vazamento onde um admin/staff lista SEM empresaId e recebe dados de
 * todas as empresas do sistema.
 */
export function escopoEmpresa(
  user: JwtPayload,
  empresaId?: string,
): string | { in: string[] } | undefined {
  // Só o DEV (plataforma) enxerga TODOS os grupos. master/admin/staff são presos
  // às suas empresas (para master, o login já expande para todo o grupo).
  if (ehDev(user)) {
    return empresaId ? empresaId : undefined;
  }
  if (empresaId) {
    return user.empresaIds.includes(empresaId) ? empresaId : { in: ['__sem_acesso__'] };
  }
  return { in: user.empresaIds.length > 0 ? user.empresaIds : ['__sem_acesso__'] };
}

export function authorizeEmpresa(empresaIdParam: string = 'empresaId') {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const user = request.user as JwtPayload;
    if (ehDev(user)) return; // DEV acessa tudo

    const params = request.params as Record<string, string>;
    const query = request.query as Record<string, string>;
    const body = request.body as Record<string, string> | null;

    const empresaId =
      params[empresaIdParam] ??
      query[empresaIdParam] ??
      body?.[empresaIdParam];

    if (!empresaId || !user.empresaIds.includes(empresaId)) {
      reply.code(403).send({ error: 'Acesso não autorizado a esta empresa' });
    }
  };
}
