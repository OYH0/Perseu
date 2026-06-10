import type { FastifyPluginAsync } from 'fastify';
import { oportunidadeSchema, moverEtapaSchema, parseDataLocal } from '@churrascaria/shared';
import { prisma } from '../../db/prisma.js';
import type { JwtPayload } from '../../middleware/auth.js';
import { escopoEmpresa } from '../../middleware/auth.js';
import { registrarAuditoria } from '../audit/audit.service.js';

const oportunidadesRoutes: FastifyPluginAsync = async (app) => {
  // GET /oportunidades?empresaId= — board do pipeline (todas as etapas)
  app.get('/', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const { empresaId } = request.query as { empresaId?: string };
    if (empresaId && user.papel !== 'master' && !user.empresaIds.includes(empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }
    const data = await prisma.oportunidade.findMany({
      where: { deletedAt: null, empresaId: escopoEmpresa(user, empresaId) },
      orderBy: { updatedAt: 'desc' },
      include: {
        lead: { select: { nome: true } },
        cliente: { select: { nome: true } },
      },
    });
    return reply.send(data);
  });

  // POST /oportunidades
  app.post('/', { onRequest: [app.authenticate] }, async (request, reply) => {
    const input = oportunidadeSchema.parse(request.body);
    const user = request.user as JwtPayload;
    if (user.papel !== 'master' && !user.empresaIds.includes(input.empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }
    const op = await prisma.oportunidade.create({
      data: {
        empresaId: input.empresaId,
        leadId: input.leadId ?? null,
        clienteId: input.clienteId ?? null,
        titulo: input.titulo,
        etapa: input.etapa,
        valorEstimado: input.valorEstimado,
        probabilidade: input.probabilidade,
        ...(input.dataFechamentoPrevista && { dataFechamentoPrevista: parseDataLocal(input.dataFechamentoPrevista) }),
        responsavelId: user.sub,
        createdById: user.sub,
      },
    });
    await registrarAuditoria({ req: request, acao: 'create', modulo: 'oportunidade', entidadeId: op.id, empresaId: input.empresaId, descricao: `Criou oportunidade "${op.titulo}"`, depois: op });
    return reply.code(201).send(op);
  });

  // PUT /oportunidades/:id
  app.put('/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const input = oportunidadeSchema.partial().parse(request.body);
    const op = await prisma.oportunidade.findUnique({ where: { id } });
    if (!op || op.deletedAt) return reply.code(404).send({ error: 'Oportunidade não encontrada' });
    const user = request.user as JwtPayload;
    if (user.papel !== 'master' && !user.empresaIds.includes(op.empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }
    const { dataFechamentoPrevista, empresaId: _e, ...resto } = input;
    void _e;
    const updated = await prisma.oportunidade.update({
      where: { id },
      data: { ...resto, ...(dataFechamentoPrevista && { dataFechamentoPrevista: parseDataLocal(dataFechamentoPrevista) }) },
    });
    return reply.send(updated);
  });

  // PATCH /oportunidades/:id/etapa — mover no pipeline (kanban)
  app.patch('/:id/etapa', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { etapa, motivoPerda } = moverEtapaSchema.parse(request.body);
    const op = await prisma.oportunidade.findUnique({ where: { id } });
    if (!op || op.deletedAt) return reply.code(404).send({ error: 'Oportunidade não encontrada' });
    const user = request.user as JwtPayload;
    if (user.papel !== 'master' && !user.empresaIds.includes(op.empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }
    const updated = await prisma.oportunidade.update({
      where: { id },
      data: { etapa, ...(etapa === 'fechado_perdido' && { motivoPerda: motivoPerda ?? null }) },
    });
    await registrarAuditoria({ req: request, acao: 'update', modulo: 'oportunidade', entidadeId: id, empresaId: op.empresaId, descricao: `Moveu "${op.titulo}": ${op.etapa} → ${etapa}`, antes: { etapa: op.etapa }, depois: { etapa } });
    return reply.send(updated);
  });

  // DELETE /oportunidades/:id
  app.delete('/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const user = request.user as JwtPayload;
    if (user.papel === 'staff') return reply.code(403).send({ error: 'Ação requer papel Admin ou Master' });
    const op = await prisma.oportunidade.findUnique({ where: { id } });
    if (!op || op.deletedAt) return reply.code(404).send({ error: 'Oportunidade não encontrada' });
    if (user.papel !== 'master' && !user.empresaIds.includes(op.empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }
    await prisma.oportunidade.update({ where: { id }, data: { deletedAt: new Date() } });
    return reply.send({ ok: true });
  });
};

export default oportunidadesRoutes;
