/**
 * Endereço do Redis, resolvido de um jeito só.
 *
 * Havia DOIS jeitos de configurar o mesmo Redis no mesmo app: `db/redis.ts` lia
 * `REDIS_URL`, enquanto `eventos/bus.ts`, `eventos/consumer.ts` e o health do
 * `server.ts` liam `REDIS_HOST`/`REDIS_PORT`. Quem definisse só um deles ficava
 * com metade do app apontando para outro lugar — silenciosamente.
 *
 * Isso não é hipótese: aconteceu ao validar o modo offline (ADR-020). Com
 * `REDIS_URL` apontando para uma porta morta, a outbox marcou os eventos como
 * ENVIADOS — porque o barramento tinha ignorado a variável e publicado no Redis
 * real. Por alguns minutos aquilo passou por perda de evento. Se tivesse sido o
 * contrário — publicar achando que entregou, sem ninguém do outro lado — seria
 * venda que o CRM nunca recebe, sem erro em log nenhum.
 *
 * `REDIS_URL` tem precedência por ser a forma que funciona numa string só
 * (docker-compose, VPS, e o PerseuPDV Desktop apontando para o servidor da loja).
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
