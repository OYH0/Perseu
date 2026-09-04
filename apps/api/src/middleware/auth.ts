import type { FastifyRequest, FastifyReply } from 'fastify';
import type { Papel, Modulo, Acao } from '@perseu/shared';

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
  // RBAC por módulo (granular): { [empresaId]: { [modulo]: acoes[] } }. Vazio p/ master/dev (bypass).
  permissoes?: Record<string, Record<string, string[]>>;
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
 * - DEV + sem empresaId    → todas as empresas (`undefined` = sem filtro)
 * - DEV + empresaId        → aquela empresa
 * - demais + empresaId     → aquela empresa SE pertencer ao usuário; senão ['__sem_acesso__']
 * - demais + sem empresaId → restringe às empresas do token (`{ in: empresaIds }`)
 *
 * ATENÇÃO: "demais" inclui o MASTER. Ele é dono do grupo, não da plataforma — o
 * login já expandiu o `empresaIds` dele para todas as empresas do próprio grupo.
 * (Este bloco já descreveu "master → todas as empresas", o que nunca foi o
 * comportamento do código e foi o que induziu rotas a escopar à mão e vazar
 * dados entre tenants — ADR-009/013.)
 */
/**
 * Guard de rota: este usuário pode operar NESTA empresa? Espelha a mesma regra do
 * `escopoEmpresa` abaixo — só o DEV (plataforma) escapa do escopo; master/admin/staff
 * ficam presos às empresas do token (para o master, o login já expandiu para todo o
 * grupo, e SÓ o grupo dele).
 *
 * Existe para matar o padrão `user.papel !== 'master' && !user.empresaIds.includes(id)`,
 * que deixava o master de um tenant passar com o empresaId de outro — foi assim que
 * `/despesas` acabou entregando contas a pagar de outro grupo (ADR-009/013).
 */
export function podeAcessarEmpresa(user: JwtPayload, empresaId: string | undefined): boolean {
  if (ehDev(user)) return true;
  return !!empresaId && user.empresaIds.includes(empresaId);
}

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

/**
 * RBAC granular por MÓDULO (#auditoria-permissoes). DEV e master têm acesso total.
 * Demais: precisam da ação no módulo (ou '*') nas permissões da empresa-alvo; sem
 * empresa específica, basta ter a permissão em QUALQUER empresa do usuário.
 */
export function temPermissaoModulo(user: JwtPayload, empresaId: string | undefined, modulo: string, acao: string): boolean {
  if (ehDev(user) || user.papel === 'master') return true;
  const perms = user.permissoes ?? {};
  const liberaEm = (mp: Record<string, string[]> | undefined): boolean => {
    if (!mp) return false;
    const glob = mp['*'];
    if (glob && (glob.includes('*') || glob.includes(acao))) return true;
    const ac = mp[modulo];
    return !!ac && (ac.includes('*') || ac.includes(acao));
  };
  if (empresaId) return liberaEm(perms[empresaId]);
  return Object.values(perms).some(liberaEm);
}

const ACAO_POR_METODO: Record<string, string> = { GET: 'visualizar', HEAD: 'visualizar', POST: 'criar', PUT: 'editar', PATCH: 'editar', DELETE: 'excluir' };

/**
 * Modelos que sabem responder "de qual empresa é este id?" (ADR-020). Declarar o recurso
 * no `comModulo` é o que permite ao middleware resolver a empresa de uma rota `/:id`.
 */
export type RecursoEscopado = 'itemEstoque' | 'pedido' | 'despesa' | 'receita' | 'cliente' | 'fornecedor' | 'lead' | 'alerta';

export interface OpcoesModulo {
  acaoFixa?: Acao | string;
  /** Tabela onde buscar o `empresaId` quando a rota for `/:id`. Ver ADR-020. */
  recurso?: RecursoEscopado;
}

/**
 * preHandler que exige permissão no módulo. A ação vem do método HTTP (GET→visualizar,
 * POST→criar, PUT/PATCH→editar, DELETE→excluir) salvo override.
 *
 * ADR-020 — a empresa-alvo é resolvida em ordem: params → query → body → RECURSO.
 * Antes só olhava query/body, então em toda rota `/:id` (a maioria) o empresaId ficava
 * `undefined` e `temPermissaoModulo` caía no ramo permissivo — bastava ter a permissão em
 * QUALQUER empresa do token. Um staff com `editar` na loja A editava item da loja B, onde
 * só tinha `visualizar`. Isolamento entre tenants nunca esteve em risco (quem garante isso
 * é o `podeAcessarEmpresa` da rota); o que se perdia era a granularidade DENTRO do grupo.
 *
 * Rode APÓS o authenticate (precisa de request.user).
 */
export function requireModulo(modulo: Modulo | string, opcoes?: OpcoesModulo | Acao | string) {
  const opts: OpcoesModulo = typeof opcoes === 'string' ? { acaoFixa: opcoes } : (opcoes ?? {});
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const user = request.user as JwtPayload | undefined;
    if (!user) { await reply.code(401).send({ error: 'Não autenticado' }); return; }
    if (ehDev(user) || user.papel === 'master') return;
    const acao = opts.acaoFixa ?? ACAO_POR_METODO[request.method] ?? 'visualizar';
    const p = request.params as Record<string, string> | undefined;
    const q = request.query as Record<string, string> | undefined;
    const b = request.body as Record<string, unknown> | null | undefined;

    let empresaId =
      p?.['empresaId'] ??
      q?.['empresaId'] ??
      (b && typeof b['empresaId'] === 'string' ? (b['empresaId'] as string) : undefined);

    // Rota `/:id` de um recurso declarado: a empresa vem do próprio registro.
    if (!empresaId && opts.recurso && typeof p?.['id'] === 'string') {
      const { prisma } = await import('../db/prisma.js');
      const delegate = prisma[opts.recurso] as { findUnique: (args: unknown) => Promise<{ empresaId: string } | null> };
      const dono = await delegate.findUnique({ where: { id: p['id'] }, select: { empresaId: true } });
      // Registro inexistente: deixa a ROTA responder 404 — não vazamos existência via 403.
      if (dono) empresaId = dono.empresaId;
    }

    if (!temPermissaoModulo(user, empresaId, modulo, acao)) {
      await reply.code(403).send({ error: `Sem permissão no módulo "${modulo}" (${acao}).`, code: 'sem_permissao_modulo' });
    }
  };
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
