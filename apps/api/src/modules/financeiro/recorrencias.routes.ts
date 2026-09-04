import type { FastifyPluginAsync } from 'fastify';
import { recorrenciaSchema, primeiraGeracao } from '@perseu/shared';
import { prisma } from '../../db/prisma.js';
import { type JwtPayload, podeAcessarEmpresa } from '../../middleware/auth.js';
import { escopoEmpresa } from '../../middleware/auth.js';
import { registrarAuditoria } from '../audit/audit.service.js';
import { rodarRecorrencias } from '../../jobs/recorrencias.worker.js';

const recorrenciasRoutes: FastifyPluginAsync = async (app) => {
  // GET /recorrencias?empresaId=&tipo=
  app.get('/', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const { empresaId, tipo } = request.query as { empresaId?: string; tipo?: string };
    if (empresaId && !podeAcessarEmpresa(user, empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }
    const data = await prisma.recorrenciaFinanceira.findMany({
      where: { empresaId: escopoEmpresa(user, empresaId), ...(tipo && { tipo }) },
      orderBy: [{ ativa: 'desc' }, { diaVencimento: 'asc' }],
    });
    return reply.send(data);
  });

  // POST /recorrencias
  app.post('/', { onRequest: [app.authenticate] }, async (request, reply) => {
    const input = recorrenciaSchema.parse(request.body);
    const user = request.user as JwtPayload;
    if (user.papel === 'staff') return reply.code(403).send({ error: 'Ação requer papel Admin ou Master' });
    if (!podeAcessarEmpresa(user, input.empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }
    const rec = await prisma.recorrenciaFinanceira.create({
      data: {
        empresaId: input.empresaId,
        tipo: input.tipo,
        descricao: input.descricao,
        categoria: input.categoria,
        subcategoria: input.subcategoria ?? null,
        valor: input.valor,
        diaVencimento: input.diaVencimento,
        ativa: input.ativa,
        observacoes: input.observacoes,
        proximaGeracao: primeiraGeracao(input.diaVencimento),
        createdById: user.sub,
      },
    });
    await registrarAuditoria({ req: request, acao: 'create', modulo: 'recorrencia', entidadeId: rec.id, empresaId: input.empresaId, descricao: `Criou recorrência "${rec.descricao}" (dia ${rec.diaVencimento})`, depois: rec });
    return reply.code(201).send(rec);
  });

  // PUT /recorrencias/:id
  app.put('/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
        // ADR-009: `empresaId` é IMUTÁVEL no update. Os schemas aceitam o campo (o POST
    // precisa dele) e o `...input` derramava no Prisma, que reatribui o escalar — um
    // master movia despesa/cliente/item para a empresa de OUTRO tenant com status 200.
    // Mesmo padrão que oportunidades.routes.ts já aplicava.
    const { empresaId: _imutavel, ...input } = recorrenciaSchema.partial().parse(request.body);
    void _imutavel;
    const rec = await prisma.recorrenciaFinanceira.findUnique({ where: { id } });
    if (!rec) return reply.code(404).send({ error: 'Recorrência não encontrada' });
    const user = request.user as JwtPayload;
    if (user.papel === 'staff') return reply.code(403).send({ error: 'Ação requer papel Admin ou Master' });
    if (!podeAcessarEmpresa(user, rec.empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }
    // Se mudou o dia de vencimento, recalcula a próxima geração.
    const novaProxima = input.diaVencimento && input.diaVencimento !== rec.diaVencimento
      ? { proximaGeracao: primeiraGeracao(input.diaVencimento) }
      : {};
    const updated = await prisma.recorrenciaFinanceira.update({ where: { id }, data: { ...input, ...novaProxima } });
    await registrarAuditoria({ req: request, acao: 'update', modulo: 'recorrencia', entidadeId: id, empresaId: rec.empresaId, descricao: `Editou recorrência "${rec.descricao}"`, antes: rec, depois: updated });
    return reply.send(updated);
  });

  // DELETE /recorrencias/:id
  app.delete('/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const user = request.user as JwtPayload;
    if (user.papel === 'staff') return reply.code(403).send({ error: 'Ação requer papel Admin ou Master' });
    const rec = await prisma.recorrenciaFinanceira.findUnique({ where: { id } });
    if (!rec) return reply.code(404).send({ error: 'Recorrência não encontrada' });
    if (!podeAcessarEmpresa(user, rec.empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }
    await prisma.recorrenciaFinanceira.delete({ where: { id } });
    await registrarAuditoria({ req: request, acao: 'delete', modulo: 'recorrencia', entidadeId: id, empresaId: rec.empresaId, descricao: `Excluiu recorrência "${rec.descricao}"`, antes: rec });
    return reply.send({ ok: true });
  });

  // POST /recorrencias/rodar-agora — dispara a geração manualmente (admin/master)
  app.post('/rodar-agora', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    if (user.papel === 'staff') return reply.code(403).send({ error: 'Ação requer papel Admin ou Master' });
    const r = await rodarRecorrencias();
    return reply.send(r);
  });
};

export default recorrenciasRoutes;
