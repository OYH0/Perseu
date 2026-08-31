/**
 * Endereço do Redis, resolvido de um jeito só.
 *
 * O MESMO problema que já existia no pdv-api existe aqui: `db/redis.ts` lê
 * `REDIS_URL`, enquanto o publisher, o consumer, os workers e o health leem
 * `REDIS_HOST`/`REDIS_PORT` — SEIS lugares. Quem definir só uma das formas fica
 * com metade do app apontando para outro lugar, em silêncio.
 *
 * No PDV isso já custou tempo: com `REDIS_URL` numa porta morta, a outbox marcou
 * eventos como ENVIADOS porque o barramento tinha ignorado a variável. Aqui o
 * risco é o mesmo — publicar achando que entregou, sem ninguém do outro lado.
 *
 * `REDIS_URL` tem precedência por ser a forma que funciona numa string só
 * (docker-compose, VPS).
 */
export function conexaoRedis(): { host: string; port: number; password?: string } {
  const url = process.env['REDIS_URL'];
  if (url) {
    try {
      const u = new URL(url);
      return {
        host: u.hostname,
        port: u.port ? parseInt(u.port) : 6379,
        ...(u.password ? { password: decodeURIComponent(u.password) } : {}),
      };
    } catch {
      // URL malformada cai no par host/porta em vez de derrubar o processo:
      // config errada não pode impedir o caixa de abrir.
    }
  }
  return {
    host: process.env['REDIS_HOST'] ?? 'localhost',
    port: parseInt(process.env['REDIS_PORT'] ?? '6379'),
  };
}
