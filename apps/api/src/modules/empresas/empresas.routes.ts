import type { FastifyPluginAsync } from 'fastify';
import { prisma } from '../../db/prisma.js';
import type { JwtPayload } from '../../middleware/auth.js';

const empresasRoutes: FastifyPluginAsync = async (app) => {
  // GET /empresas — empresas do usuário (já vem no /auth/login, mas endpoint útil)
  app.get('/', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const empresas = await prisma.empresa.findMany({
      where: user.papel === 'master' ? {} : { id: { in: user.empresaIds } },
      orderBy: { nome: 'asc' },
    });
    return reply.send(empresas);
  });

  // GET /empresas/:id/unidades
  app.get('/:id/unidades', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const { id } = request.params as { id: string };
    if (user.papel !== 'master' && !user.empresaIds.includes(id)) {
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
