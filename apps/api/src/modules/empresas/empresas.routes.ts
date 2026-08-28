import type { FastifyPluginAsync } from 'fastify';
import { prisma } from '../../db/prisma.js';
import { type JwtPayload, ehDev, podeAcessarEmpresa } from '../../middleware/auth.js';

const empresasRoutes: FastifyPluginAsync = async (app) => {
  // GET /empresas — empresas do usuário (já vem no /auth/login, mas endpoint útil)
  app.get('/', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const empresas = await prisma.empresa.findMany({
      // ADR-009/013: master é dono do GRUPO. Só o DEV lista a plataforma inteira.
      where: ehDev(user) ? {} : { id: { in: user.empresaIds } },
      orderBy: { nome: 'asc' },
    });
    return reply.send(empresas);
  });

  // GET /empresas/:id/unidades
  app.get('/:id/unidades', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const { id } = request.params as { id: string };
    if (!podeAcessarEmpresa(user, id)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }
    const unidades = await prisma.unidade.findMany({
      where: { empresaId: id },
      orderBy: { nome: 'asc' },
    });
    return reply.send(unidades);
  });
};

export default empresasRoutes;
