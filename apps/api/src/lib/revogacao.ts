import { redis } from '../db/redis.js';

/**
 * Revogação imediata de access token (RBAC-02). O access token é stateless (8h),
 * então remover um vínculo não derruba o token vigente por si só. Aqui marcamos no
 * Redis "todos os tokens deste usuário emitidos ANTES de agora deixam de valer" — o
 * `authenticate` compara o `iat` do token com essa marca. Custo: 1 GET por request
 * autenticado. Fail-open: se o Redis estiver fora, NÃO trancamos o sistema (a janela
 * máxima volta a ser o TTL do token).
 */
const KEY = (usuarioId: string) => `auth:revogado:${usuarioId}`;
const TTL_SEGUNDOS = 8 * 60 * 60; // = TTL do access token; depois disso o token expira sozinho

/** Marca o instante a partir do qual os tokens anteriores do usuário são inválidos. */
export async function revogarAcessoUsuario(usuarioId: string): Promise<void> {
  try {
    await redis.set(KEY(usuarioId), String(Date.now()), 'EX', TTL_SEGUNDOS);
  } catch {
    /* best-effort: sem Redis, o token cai no máximo no fim do TTL */
  }
}

/** True se o token (iat em segundos) foi emitido antes da última revogação do usuário. */
export async function tokenRevogado(usuarioId: string, iatSegundos?: number): Promise<boolean> {
  if (!iatSegundos) return false;
  try {
    const marca = await redis.get(KEY(usuarioId));
    if (!marca) return false;
    return iatSegundos * 1000 < Number(marca);
  } catch {
    return false; // fail-open
  }
}
