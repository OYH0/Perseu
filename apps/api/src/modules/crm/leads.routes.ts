import type { FastifyPluginAsync } from 'fastify';
import { leadSchema, leadStatusSchema, clienteSchema } from '@perseu/shared';
import { prisma } from '../../db/prisma.js';
import { type JwtPayload, podeAcessarEmpresa } from '../../middleware/auth.js';
import { escopoEmpresa } from '../../middleware/auth.js';
import { registrarAuditoria } from '../audit/audit.service.js';

const leadsRoutes: FastifyPluginAsync = async (app) => {
  // GET /leads/kpis?empresaId= — dashboard comercial
  app.get('/kpis', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const { empresaId } = request.query as { empresaId?: string };
    const escopo = escopoEmpresa(user, empresaId);

    const leads = await prisma.lead.findMany({
      where: { deletedAt: null, empresaId: escopo },
      select: { status: true },
    });
    const total = leads.length;
    const convertidos = leads.filter((l) => l.status === 'convertido').length;
    const perdidos = leads.filter((l) => l.status === 'perdido').length;
    const ativos = total - convertidos - perdidos;
    const taxaConversao = total > 0 ? Math.round((convertidos / total) * 1000) / 10 : 0;

    const oportunidades = await prisma.oportunidade.findMany({
      where: { deletedAt: null, empresaId: escopo },
      select: { etapa: true, valorEstimado: true, probabilidade: true },
    });
    const abertas = oportunidades.filter((o) => !o.etapa.startsWith('fechado'));
    const receitaPrevista = abertas.reduce((s, o) => s + Number(o.valorEstimado) * (o.probabilidade / 100), 0);
    const receitaGanha = oportunidades
      .filter((o) => o.etapa === 'fechado_ganho')
      .reduce((s, o) => s + Number(o.valorEstimado), 0);
    const ganhas = oportunidades.filter((o) => o.etapa === 'fechado_ganho').length;
    const ticketMedio = ganhas > 0 ? Math.round((receitaGanha / ganhas) * 100) / 100 : 0;

    return reply.send({
      totalLeads: total, leadsAtivos: ativos, convertidos, perdidos, taxaConversao,
      receitaPrevista: Math.round(receitaPrevista * 100) / 100,
      receitaGanha: Math.round(receitaGanha * 100) / 100,
      ticketMedio,
    });
  });

  // GET /leads?empresaId=&status=&busca=
  app.get('/', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const { empresaId, status, busca, page = '1', pageSize = '50' } = request.query as Record<string, string>;
    if (empresaId && !podeAcessarEmpresa(user, empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }
    const p = parseInt(page), ps = parseInt(pageSize);
    const where = {
      deletedAt: null,
      empresaId: escopoEmpresa(user, empresaId),
      ...(status && status !== 'Todos' && { status }),
      ...(busca && busca.length >= 2 && { nome: { contains: busca, mode: 'insensitive' as const } }),
    };
    const [total, data] = await Promise.all([
      prisma.lead.count({ where }),
      prisma.lead.findMany({
        where, orderBy: { createdAt: 'desc' }, skip: (p - 1) * ps, take: ps,
        include: { _count: { select: { oportunidades: true } } },
      }),
    ]);
    return reply.send({ data, total, page: p, pageSize: ps, totalPages: Math.ceil(total / ps) });
  });

  // POST /leads
  app.post('/', { onRequest: [app.authenticate] }, async (request, reply) => {
    const input = leadSchema.parse(request.body);
    const user = request.user as JwtPayload;
    if (!podeAcessarEmpresa(user, input.empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }
    const lead = await prisma.lead.create({
      data: {
        ...input,
        responsavelId: user.sub,
        createdById: user.sub,
        historico: { create: { evento: 'criado', descricao: `Lead criado (origem: ${input.origem})`, usuarioEmail: user.email } },
      },
    });
    await registrarAuditoria({ req: request, acao: 'create', modulo: 'lead', entidadeId: lead.id, empresaId: input.empresaId, descricao: `Criou lead "${lead.nome}"`, depois: lead });
    return reply.code(201).send(lead);
  });

  // PUT /leads/:id
  app.put('/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
        // ADR-009: `empresaId` é IMUTÁVEL no update. Os schemas aceitam o campo (o POST
    // precisa dele) e o `...input` derramava no Prisma, que reatribui o escalar — um
    // master movia despesa/cliente/item para a empresa de OUTRO tenant com status 200.
    // Mesmo padrão que oportunidades.routes.ts já aplicava.
    const { empresaId: _imutavel, ...input } = leadSchema.partial().parse(request.body);
    void _imutavel;
    const lead = await prisma.lead.findUnique({ where: { id } });
    if (!lead || lead.deletedAt) return reply.code(404).send({ error: 'Lead não encontrado' });
    const user = request.user as JwtPayload;
    if (!podeAcessarEmpresa(user, lead.empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }
    const updated = await prisma.lead.update({ where: { id }, data: input });
    await registrarAuditoria({ req: request, acao: 'update', modulo: 'lead', entidadeId: id, empresaId: lead.empresaId, descricao: `Editou lead "${lead.nome}"`, antes: lead, depois: updated });
    return reply.send(updated);
  });

  // PATCH /leads/:id/status
  app.patch('/:id/status', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { status, nota } = leadStatusSchema.parse(request.body);
    const lead = await prisma.lead.findUnique({ where: { id } });
    if (!lead || lead.deletedAt) return reply.code(404).send({ error: 'Lead não encontrado' });
    const user = request.user as JwtPayload;
    if (!podeAcessarEmpresa(user, lead.empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }
    const updated = await prisma.$transaction(async (trx) => {
      const u = await trx.lead.update({ where: { id }, data: { status } });
      await trx.leadHistorico.create({ data: { leadId: id, evento: 'status', descricao: `Status: ${lead.status} → ${status}${nota ? ` — ${nota}` : ''}`, usuarioEmail: user.email } });
      return u;
    });
    return reply.send(updated);
  });

  // POST /leads/:id/converter — cria Cliente a partir do lead e marca convertido
  app.post('/:id/converter', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const lead = await prisma.lead.findUnique({ where: { id } });
    if (!lead || lead.deletedAt) return reply.code(404).send({ error: 'Lead não encontrado' });
    const user = request.user as JwtPayload;
    if (!podeAcessarEmpresa(user, lead.empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }
    if (lead.status === 'convertido' && lead.clienteId) {
      return reply.code(409).send({ error: 'Lead já convertido' });
    }

    const { segmento } = request.body as { segmento?: string };
    const dadosCliente = clienteSchema.parse({
      empresaId: lead.empresaId,
      nome: lead.nome,
      email: lead.email ?? undefined,
      telefone: lead.telefone ?? undefined,
      segmento: segmento === 'PJ' ? 'PJ' : 'PF',
    });

    const cliente = await prisma.$transaction(async (trx) => {
      const c = await trx.cliente.create({ data: { ...dadosCliente, createdById: user.sub } });
      await trx.lead.update({ where: { id }, data: { status: 'convertido', clienteId: c.id } });
      await trx.leadHistorico.create({ data: { leadId: id, evento: 'convertido', descricao: `Convertido em cliente "${c.nome}"`, usuarioEmail: user.email } });
      return c;
    });
    await registrarAuditoria({ req: request, acao: 'update', modulo: 'lead', entidadeId: id, empresaId: lead.empresaId, descricao: `Converteu lead "${lead.nome}" em cliente`, depois: { clienteId: cliente.id } });
    return reply.code(201).send({ cliente, leadId: id });
  });

  // GET /leads/:id/historico
  app.get('/:id/historico', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const lead = await prisma.lead.findUnique({ where: { id }, select: { empresaId: true } });
    if (!lead) return reply.code(404).send({ error: 'Lead não encontrado' });
    if (!podeAcessarEmpresa(request.user as JwtPayload, lead.empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }
    const historico = await prisma.leadHistorico.findMany({ where: { leadId: id }, orderBy: { createdAt: 'desc' } });
    return reply.send(historico);
  });

  // DELETE /leads/:id
  app.delete('/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const user = request.user as JwtPayload;
    if (user.papel === 'staff') return reply.code(403).send({ error: 'Ação requer papel Admin ou Master' });
    const lead = await prisma.lead.findUnique({ where: { id } });
    if (!lead || lead.deletedAt) return reply.code(404).send({ error: 'Lead não encontrado' });
    if (!podeAcessarEmpresa(user, lead.empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }
    await prisma.lead.update({ where: { id }, data: { deletedAt: new Date() } });
    await registrarAuditoria({ req: request, acao: 'delete', modulo: 'lead', entidadeId: id, empresaId: lead.empresaId, descricao: `Excluiu lead "${lead.nome}"`, antes: lead });
    return reply.send({ ok: true });
  });
};

export default leadsRoutes;
