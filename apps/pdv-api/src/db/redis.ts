import Redis from 'ioredis';

export const redis = new Redis(process.env['REDIS_URL'] ?? 'redis://localhost:6379', {
  maxRetriesPerRequest: null, // exigido pelo BullMQ
  lazyConnect: true,
});

redis.on('error', (err) => console.error('[pdv-api] Redis error:', err.message));
