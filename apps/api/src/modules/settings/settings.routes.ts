import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../db/prisma.js';
import type { JwtPayload } from '../../middleware/auth.js';

const updateSchema = z
  .object({
    pushNotifications: z.boolean().optional(),
    emailAlerts: z.boolean().optional(),
    lembreteVencimento: z.boolean().optional(),
    diasAntecedenciaAlerta: z.number().int().min(1).max(30).optional(),
    fusoHorario: z.string().optional(),
    empresaPadraoId: z.string().uuid().optional(),
    unidadePadraoId: z.string().uuid().optional(),
    temaPreferido: z.enum(['dark', 'light']).optional(),
    densidadePreferida: z.enum(['compact', 'comfortable']).optional(),
  })
  .strict();

const settingsRoutes: FastifyPluginAsync = async (app) => {
  // GET /settings/preferences — devolve preferences do usuário logado
  app.get('/preferences', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const pref = await prisma.userPreference.upsert({
      where: { usuarioId: user.sub },
      create: { usuarioId: user.sub },
      update: {},
    });
    return reply.send(pref);
  });

  // PATCH /settings/preferences
  app.patch('/preferences', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const input = updateSchema.parse(request.body);
    const pref = await prisma.userPreference.upsert({
      where: { usuarioId: user.sub },
      create: { usuarioId: user.sub, ...input },
      update: input,
    });
    return reply.send(pref);
  });
};

export default settingsRoutes;
