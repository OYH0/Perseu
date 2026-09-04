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

export interface SegredoPdv {
  secret: string;
  /** true quando o PDV está assinando com a MESMA chave do CRM (ADR-001 pede chaves distintas). */
  compartilhadoComCrm: boolean;
}

/**
 * Resolve a chave de assinatura do PDV (ADR-001).
 *
 * `PDV_JWT_SECRET` tem precedência. O fallback para `JWT_SECRET` existe para não derrubar
 * instalação já rodando no próximo deploy — mas é degradação, não desenho: com chave
 * única, CRM e PDV assinam tokens mutuamente verificáveis. A trava de FORMATO no
 * `authenticate` cobre o caso prático (um token do CRM não tem a forma de OperadorToken),
 * e esta função existe para que a defesa em profundidade seja configurável e visível.
 *
 * Pura de propósito: recebe o ambiente para poder ser testada sem subir o servidor.
 */
export function resolverSegredoPdv(env: NodeJS.ProcessEnv = process.env): SegredoPdv {
  const proprio = env['PDV_JWT_SECRET']?.trim();
  const doCrm = env['JWT_SECRET']?.trim();
  if (proprio) {
    return { secret: proprio, compartilhadoComCrm: !!doCrm && proprio === doCrm };
  }
  return { secret: doCrm || 'pdv-dev-secret', compartilhadoComCrm: !!doCrm };
}

export async function registerAuth(app: FastifyInstance): Promise<void> {
  // #63: em produção NUNCA subir com secret de dev — fail-fast no boot.
  const { secret, compartilhadoComCrm } = resolverSegredoPdv();
  if (process.env['NODE_ENV'] === 'production' && (secret === 'pdv-dev-secret' || secret.length < 32)) {
    throw new Error('[segurança] PDV_JWT_SECRET/JWT_SECRET ausente ou fraco (mín. 32 chars) — defina no ambiente.');
  }
  if (process.env['NODE_ENV'] === 'production' && compartilhadoComCrm) {
    // Aviso, não fail-fast: derrubar o caixa de quem já está em produção por causa de uma
    // variável nova seria pior que a degradação que ele já tinha. Trocar a chave também
    // INVALIDA os tokens de operador em circulação — todo caixa é deslogado no deploy.
    // Por isso a adoção é deliberada, com janela escolhida (ver DEPLOY.md).
    console.warn(
      '[segurança] PDV assinando com a MESMA chave do CRM (ADR-001 pede chaves distintas). ' +
        'Defina PDV_JWT_SECRET no .env.producao. Atenção: ao trocar, todo operador precisa refazer login no caixa.',
    );
  }
  await app.register(jwt, { secret });
  app.decorate('authenticate', async (req: FastifyRequest, reply: FastifyReply) => {
    try {
      await req.jwtVerify();
    } catch {
      await reply.code(401).send({ error: 'Sessão inválida. Faça login no caixa.' });
      return;
    }
    // ADR-001: o PDV só aceita token de OperadorCaixa. Verificar a assinatura não basta —
    // docker-compose.prod.yml entrega o MESMO JWT_SECRET ao CRM e ao PDV, então um access
    // token do CRM passava no jwtVerify. O `papel` do CRM ('master') coincide com o papel
    // de topo do RBAC do PDV, que libera todas as permissões em `pode()`; só o
    // `autorizadoNaEmpresa` segurava, por acaso, porque o CRM manda `empresaIds` (strings)
    // e não `empresas` ([{id,nome}]). Aqui a fronteira passa a ser explícita.
    const u = req.user as Partial<OperadorToken> | undefined;
    const ehTokenDeOperador =
      typeof u?.sub === 'string' &&
      typeof u?.tenantId === 'string' &&
      typeof u?.papel === 'string' &&
      Array.isArray(u?.empresas);
    if (!ehTokenDeOperador) {
      await reply.code(401).send({ error: 'Sessão inválida. Faça login no caixa.', code: 'token_nao_e_do_pdv' });
    }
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
