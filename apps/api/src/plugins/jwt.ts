import type { FastifyPluginAsync, FastifyRequest, FastifyReply } from 'fastify';
import fp from 'fastify-plugin';
import fastifyJwt from '@fastify/jwt';

declare module 'fastify' {
  interface FastifyInstance {
    authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}

const jwtPlugin: FastifyPluginAsync = async (app) => {
  // #63: em produção NUNCA subir com secret de dev — fail-fast no boot.
  const secret = process.env['JWT_SECRET'] ?? 'dev-secret-change-me';
  if (process.env['NODE_ENV'] === 'production' && (secret === 'dev-secret-change-me' || secret.length < 32)) {
    throw new Error('[segurança] JWT_SECRET ausente ou fraco (mín. 32 chars) — defina no ambiente.');
  }
  await app.register(fastifyJwt, {
    secret,
    sign: { expiresIn: process.env['JWT_EXPIRES_IN'] ?? '8h' },
  });

  app.decorate('authenticate', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      await request.jwtVerify();
    } catch {
      reply.code(401).send({ error: 'Sessão expirada ou inválida' });
    }
  });
};

export default fp(jwtPlugin);
