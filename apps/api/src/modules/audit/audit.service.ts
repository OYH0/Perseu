import type { FastifyRequest } from 'fastify';
import { prisma } from '../../db/prisma.js';
import type { JwtPayload } from '../../middleware/auth.js';

/**
 * Trilha de auditoria (Fase 6 — Observabilidade).
 * Registra ações sensíveis com quem/empresa/antes/depois/ip.
 * Best-effort: NUNCA derruba a requisição se a gravação falhar.
 */

export type AcaoAudit = 'create' | 'update' | 'delete' | 'approve' | 'reject' | 'login' | 'logout';

// Campos que jamais podem ir para o log (segurança).
const CAMPOS_SENSIVEIS = new Set([
  'senha', 'senhaHash', 'password', 'twoFactorSecret', 'token', 'refreshToken',
  'accessToken', 'resetToken', 'jti', 'secret',
]);

/**
 * Remove campos sensíveis e normaliza valores não-serializáveis em JSON
 * (Date, Prisma.Decimal, bigint) para que o Postgres aceite o JSONB.
 */
export function sanitizar(obj: unknown): unknown {
  if (obj == null) return obj;
  if (obj instanceof Date) return obj.toISOString();
  if (typeof obj === 'bigint') return obj.toString();
  // Prisma.Decimal (Decimal.js): detecta pelo método toFixed em objeto não-plain.
  if (typeof obj === 'object' && typeof (obj as { toFixed?: unknown }).toFixed === 'function') {
    return Number((obj as { toString(): string }).toString());
  }
  if (typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(sanitizar);

  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    out[k] = CAMPOS_SENSIVEIS.has(k) ? '«oculto»' : sanitizar(v);
  }
  return out;
}

interface RegistrarParams {
  req: FastifyRequest;
  acao: AcaoAudit;
  modulo: string;
  entidadeId?: string | null;
  empresaId?: string | null;
  descricao?: string;
  antes?: unknown;
  depois?: unknown;
  /** quando não há JWT ainda (ex.: login), passa o usuário manualmente */
  usuarioOverride?: { id?: string | null; email?: string | null };
}

export async function registrarAuditoria(params: RegistrarParams): Promise<void> {
  const { req, acao, modulo, entidadeId, empresaId, descricao, antes, depois, usuarioOverride } = params;
  try {
    const user = (req as FastifyRequest & { user?: JwtPayload }).user;
    const usuarioId = usuarioOverride?.id ?? user?.sub ?? null;
    const usuarioEmail = usuarioOverride?.email ?? user?.email ?? null;
    const empresaResolvida = empresaId ?? user?.empresaIds?.[0] ?? null;

    await prisma.auditLog.create({
      data: {
        usuarioId,
        usuarioEmail,
        empresaId: empresaResolvida,
        acao,
        modulo,
        entidadeId: entidadeId ?? null,
        descricao: descricao ?? null,
        antes: antes !== undefined ? (sanitizar(antes) as object) : undefined,
        depois: depois !== undefined ? (sanitizar(depois) as object) : undefined,
        ip: req.ip ?? null,
        userAgent: (req.headers['user-agent'] as string | undefined) ?? null,
      },
    });
  } catch (e) {
    // Auditoria nunca quebra a operação principal — só loga o erro.
    req.log.error(`[audit] falha ao registrar ${acao}/${modulo}: ${(e as Error).message}`);
  }
}
