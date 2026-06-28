import { redis } from '../db/redis.js';

/**
 * Revogação imediata de acesso POR EMPRESA (RBAC-02). O access token é stateless
 * (8h) e carrega `empresaIds` assados no login, então remover um vínculo não derruba
 * o token vigente. Aqui marcamos, por (usuário, empresa), o instante da revogação; o
 * `authenticate` LIVE-FILTRA as empresas revogadas de `request.user.empresaIds` —
 * cirúrgico: sair da empresa A não afeta o acesso à empresa B (sem re-login).
 *
 * Custo: 1 `mget` por request autenticado (lote das empresas do token). Fail-open:
 * se o Redis estiver fora, NÃO trancamos nem filtramos (janela volta ao TTL do token).
 */
// Hash-tag {usuarioId}: força TODAS as chaves de um usuário ao MESMO slot do Redis —
// `MGET` cross-slot falha (CROSSSLOT) em Redis Cluster. Sem efeito em nó único.
const KEY = (usuarioId: string, empresaId: string) => `auth:revogado:{${usuarioId}}:${empresaId}`;

// TTL acoplado ao TTL do access token (JWT_EXPIRES_IN): a marca PRECISA sobreviver a
// qualquer token ainda válido. Se for menor, a marca expira antes do token → janela de
// re-acesso indevido. Hardcoded antes (8h) abria esse buraco se o env mudasse.
function ttlSegundos(): number {
  const raw = (process.env['JWT_EXPIRES_IN'] ?? '8h').trim();
  const m = /^(\d+)\s*([smhd])?$/.exec(raw);
  if (!m) return 8 * 60 * 60; // formato inesperado → fallback seguro
  const n = Number(m[1]);
  const mult = m[2] === 'd' ? 86400 : m[2] === 'h' ? 3600 : m[2] === 'm' ? 60 : 1;
  return Math.max(n * mult, 60);
}
const TTL_SEGUNDOS = ttlSegundos();

/** Marca o instante a partir do qual os tokens anteriores perdem acesso a ESTA empresa. */
export async function revogarAcessoEmpresa(usuarioId: string, empresaId: string): Promise<void> {
  try {
    await redis.set(KEY(usuarioId, empresaId), String(Date.now()), 'EX', TTL_SEGUNDOS);
  } catch {
    /* best-effort: sem Redis, o acesso cai no máximo no fim do TTL */
  }
}

/**
 * Dentre `empresaIds` do token, retorna o conjunto cujas revogações são posteriores
 * ao `iat` (em segundos) — ou seja, as empresas que o token NÃO deve mais acessar.
 */
export async function empresasRevogadas(usuarioId: string, empresaIds: string[], iatSegundos?: number): Promise<Set<string>> {
  if (!iatSegundos || empresaIds.length === 0) return new Set();
  try {
    const valores = await redis.mget(empresaIds.map((e) => KEY(usuarioId, e)));
    const revogadas = new Set<string>();
    empresaIds.forEach((e, i) => {
      const v = valores[i];
      if (v && iatSegundos * 1000 < Number(v)) revogadas.add(e);
    });
    return revogadas;
  } catch {
    return new Set(); // fail-open
  }
}
