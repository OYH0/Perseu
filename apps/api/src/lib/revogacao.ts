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
const KEY = (usuarioId: string, empresaId: string) => `auth:revogado:${usuarioId}:${empresaId}`;
const TTL_SEGUNDOS = 8 * 60 * 60; // = TTL do access token; depois disso o token expira sozinho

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
