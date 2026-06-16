import type { FastifyPluginAsync } from 'fastify';
import { receitaSchema, parseDataLocal } from '@churrascaria/shared';
import { registrarAuditoria } from '../audit/audit.service.js';
import { prisma } from '../../db/prisma.js';
import { redis } from '../../db/redis.js';
import type { JwtPayload } from '../../middleware/auth.js';
import { escopoEmpresa } from '../../middleware/auth.js';
import { getPeriodoBounds, type PeriodoModo } from '../../lib/periodo.js';

const KPI_TTL = 300;

const receitasRoutes: FastifyPluginAsync = async (app) => {
  // GET /receitas/kpis
  app.get('/kpis', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { empresaId, periodo = 'mes', inicio: ini, fim: fi } = request.query as { empresaId: string; periodo?: PeriodoModo; inicio?: string; fim?: string };
    const user = request.user as JwtPayload;
    if (user.papel !== 'master' && !user.empresaIds.includes(empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }

    const cacheKey = `kpis:receitas:${empresaId}:${periodo}:${ini ?? ''}:${fi ?? ''}`;
    const cached = await redis.get(cacheKey);
    if (cached) return reply.send(JSON.parse(cached));

    const { inicio, fim } = getPeriodoBounds(periodo, ini, fi);

    const receitas = await prisma.receita.findMany({
      where: { empresaId, data: { gte: inicio, lte: fim }, deletedAt: null, status: { not: 'Cancelada' } },
    });

    let total = 0, recebidas = 0, pendentes = 0, inadimplentes = 0;
    for (const r of receitas) {
      const valor = Number(r.valor);
      total += valor;
      if (r.status === 'Recebida') recebidas += valor;
      else if (r.status === 'Inadimplente') inadimplentes += valor;
      else pendentes += valor;
    }

    const kpis = { total: r2(total), recebidas: r2(recebidas), pendentes: r2(pendentes), inadimplentes: r2(inadimplentes) };
    await redis.setex(cacheKey, KPI_TTL, JSON.stringify(kpis));
    return reply.send(kpis);
  });

  // GET /receitas
  app.get('/', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const { empresaId, status, busca, inicio, fim, page = '1', pageSize = '50' } = request.query as Record<string, string>;

    if (user.papel !== 'master' && empresaId && !user.empresaIds.includes(empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }

    const p = parseInt(page);
    const ps = parseInt(pageSize);
    const where: NonNullable<Parameters<typeof prisma.receita.findMany>[0]>['where'] = {
      deletedAt: null,
      empresaId: escopoEmpresa(user, empresaId),
      ...(status && status !== 'Todas' && { status }),
      ...(busca && busca.length >= 2 && { descricao: { contains: busca, mode: 'insensitive' as const } }),
      ...((inicio || fim) && { data: { ...(inicio && { gte: new Date(inicio) }), ...(fim && { lte: new Date(fim) }) } }),
    };

    const [total, data] = await Promise.all([
      prisma.receita.count({ where }),
      prisma.receita.findMany({
        where,
        orderBy: { data: 'desc' },
        skip: (p - 1) * ps,
        take: ps,
        include: { cliente: { select: { id: true, nome: true } } },
      }),
    ]);

    return reply.send({ data, total, page: p, pageSize: ps, totalPages: Math.ceil(total / ps) });
  });

  // POST /receitas
  app.post('/', { onRequest: [app.authenticate] }, async (request, reply) => {
    const input = receitaSchema.parse(request.body);
    const user = request.user as JwtPayload;
    if (user.papel !== 'master' && !user.empresaIds.includes(input.empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }
    const { data, dataPrevistaRecebimento, dataRecebimento, status, ...resto } = input;
    const recebida = status === 'Recebida';
    const receita = await prisma.receita.create({
      data: {
        ...resto,
        status,
        data: parseDataLocal(data),
        dataPrevistaRecebimento: dataPrevistaRecebimento ? parseDataLocal(dataPrevistaRecebimento) : null,
        // Recebida sem data informada → carimba a data efetiva (fluxo realizado).
        dataRecebimento: recebida ? parseDataLocal(dataRecebimento ?? data) : dataRecebimento ? parseDataLocal(dataRecebimento) : null,
      },
    });
    await invalidarCache(input.empresaId);
    await registrarAuditoria({
      req: request, acao: 'create', modulo: 'receita', entidadeId: receita.id,
      empresaId: input.empresaId, descricao: `Criou receita "${receita.descricao}"`, depois: receita,
    });
    return reply.code(201).send(receita);
  });

  // PUT /receitas/:id
  app.put('/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const input = receitaSchema.partial().parse(request.body);
    const receita = await prisma.receita.findUnique({ where: { id } });
    if (!receita || receita.deletedAt) return reply.code(404).send({ error: 'Receita não encontrada' });
    const user = request.user as JwtPayload;
    if (user.papel !== 'master' && !user.empresaIds.includes(receita.empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }
    const { data: d, dataPrevistaRecebimento: dpr, dataRecebimento: dr, ...resto } = input;
    const novoStatus = input.status ?? receita.status;
    const updated = await prisma.receita.update({
      where: { id },
      data: {
        ...resto,
        ...(d && { data: parseDataLocal(d) }),
        ...(dpr !== undefined && { dataPrevistaRecebimento: dpr ? parseDataLocal(dpr) : null }),
        ...(dr !== undefined && { dataRecebimento: dr ? parseDataLocal(dr) : null }),
        // Ao virar Recebida sem data efetiva informada, carimba (fluxo realizado).
        ...(novoStatus === 'Recebida' && dr === undefined && receita.dataRecebimento == null && {
          dataRecebimento: parseDataLocal(d ?? receita.data.toISOString().slice(0, 10)),
        }),
      },
    });
    await invalidarCache(receita.empresaId);
    await registrarAuditoria({
      req: request, acao: 'update', modulo: 'receita', entidadeId: id,
      empresaId: receita.empresaId, descricao: `Editou receita "${receita.descricao}"`, antes: receita, depois: updated,
    });
    return reply.send(updated);
  });

  // DELETE /receitas/:id
  app.delete('/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const receita = await prisma.receita.findUnique({ where: { id } });
    if (!receita || receita.deletedAt) return reply.code(404).send({ error: 'Receita não encontrada' });
    const user = request.user as JwtPayload;
    if (user.papel === 'staff') return reply.code(403).send({ error: 'Ação requer papel Admin ou Master' });
    await prisma.receita.update({ where: { id }, data: { deletedAt: new Date() } });
    await invalidarCache(receita.empresaId);
    await registrarAuditoria({
      req: request, acao: 'delete', modulo: 'receita', entidadeId: id,
      empresaId: receita.empresaId, descricao: `Excluiu receita "${receita.descricao}"`, antes: receita,
    });
    return reply.send({ ok: true });
  });
};

async function invalidarCache(empresaId: string) {
  const keys = await redis.keys(`kpis:receitas:${empresaId}:*`);
  // #auditoria Fase 1/3: o dashboard (kpis + grafico-financeiro) depende destas somas.
  const dash = await redis.keys(`dashboard:*:${empresaId}:*`);
  const todas = [...keys, ...dash];
  if (todas.length) await redis.del(...todas);
}

function r2(n: number) { return Math.round(n * 100) / 100; }

export default receitasRoutes;
