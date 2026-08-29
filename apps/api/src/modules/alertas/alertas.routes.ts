import type { FastifyPluginAsync } from 'fastify';
import { prisma } from '../../db/prisma.js';
import { type JwtPayload, podeAcessarEmpresa } from '../../middleware/auth.js';
import { escopoEmpresa } from '../../middleware/auth.js';
import { rodarJobAlertas } from './alertas.service.js';
import { rodarInadimplencia } from '../../jobs/inadimplencia.worker.js';

const alertasRoutes: FastifyPluginAsync = async (app) => {
  // GET /alertas?empresaId=&severidade=&lido=&page=
  app.get('/', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const { empresaId, severidade, lido, page = '1', pageSize = '50' } = request.query as Record<string, string>;

    if (empresaId && !podeAcessarEmpresa(user, empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }

    const p = parseInt(page);
    const ps = parseInt(pageSize);
    const where: NonNullable<Parameters<typeof prisma.alerta.findMany>[0]>['where'] = {
      empresaId: escopoEmpresa(user, empresaId),
      ...(severidade && { severidade }),
      ...(lido !== undefined && { lido: lido === 'true' }),
    };

    const [total, data, naoLidos, criticosNaoLidos] = await Promise.all([
      prisma.alerta.count({ where }),
      prisma.alerta.findMany({
        where,
        orderBy: { geradoEm: 'desc' },
        skip: (p - 1) * ps,
        take: ps,
      }),
      prisma.alerta.count({ where: { ...where, lido: false } }),
      prisma.alerta.count({ where: { ...where, lido: false, severidade: 'critico' } }),
    ]);

    return reply.send({ data, total, page: p, pageSize: ps, totalPages: Math.ceil(total / ps), naoLidos, criticosNaoLidos });
  });

  // PATCH /alertas/:id/lido — marca como lido (não remove — erro #14.2)
  app.patch('/:id/lido', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const alerta = await prisma.alerta.findUnique({ where: { id }, select: { empresaId: true } });
    if (!alerta) return reply.code(404).send({ error: 'Alerta não encontrado' });
    if (!podeAcessarEmpresa(request.user as JwtPayload, alerta.empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }
    await prisma.alerta.update({ where: { id }, data: { lido: true } });
    return reply.send({ ok: true });
  });

  // PATCH /alertas/marcar-todos-lidos?empresaId=
  app.patch('/marcar-todos-lidos', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { empresaId } = request.query as { empresaId?: string };
    const user = request.user as JwtPayload;
    // empresaId é obrigatório mesmo para o DEV: `podeAcessarEmpresa` libera o DEV
    // com empresaId undefined, e aí o updateMany abaixo ficaria com
    // `empresaId: undefined` — que o Prisma DESCARTA, marcando como lidos os
    // alertas de todos os tenants de uma vez.
    if (!empresaId) return reply.code(400).send({ error: 'empresaId é obrigatório' });
    if (!podeAcessarEmpresa(user, empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }
    const { count } = await prisma.alerta.updateMany({
      where: { empresaId, lido: false },
      data: { lido: true },
    });
    return reply.send({ marcados: count });
  });

  // POST /alertas/regerar — endpoint manual de debug/admin (job normal roda em cron)
  app.post('/regerar', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    if (user.papel === 'staff') return reply.code(403).send({ error: 'Acesso não autorizado' });
    const [alertas, inad] = await Promise.all([rodarJobAlertas(), rodarInadimplencia()]);
    return reply.send({ alertas, inadimplencia: inad });
  });
};

export default alertasRoutes;
