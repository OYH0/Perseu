import type { FastifyPluginAsync } from 'fastify';
import { despesaSchema, despesaFiltroSchema } from '@churrascaria/shared';
import { calcularJuros, calcularDiasAtraso, estaAtrasado, parseDataLocal } from '@churrascaria/shared';
import { registrarAuditoria } from '../audit/audit.service.js';
import { prisma } from '../../db/prisma.js';
import { redis } from '../../db/redis.js';
import type { JwtPayload } from '../../middleware/auth.js';
import { authorizeEmpresa } from '../../middleware/auth.js';

const KPI_TTL = 300; // 5 minutos

const despesasRoutes: FastifyPluginAsync = async (app) => {

  // GET /despesas/kpis?empresaId=&periodo=
  app.get('/kpis', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { empresaId, periodo } = request.query as { empresaId: string; periodo?: string };
    const user = request.user as JwtPayload;

    if (user.papel !== 'master' && !user.empresaIds.includes(empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }

    const cacheKey = `kpis:despesas:${empresaId}:${periodo ?? 'mes'}`;
    const cached = await redis.get(cacheKey);
    if (cached) return reply.send(JSON.parse(cached));

    const { inicio, fim } = getPeriodoBounds(periodo ?? 'mes');

    const despesas = await prisma.despesa.findMany({
      where: {
        empresaId,
        dataVencimento: { gte: inicio, lte: fim },
        deletedAt: null,
        status: { not: 'Cancelado' },
      },
    });

    const hoje = new Date();

    let total = 0, pagas = 0, pendentes = 0, atrasadas = 0, jurosAplicados = 0;
    let quantidadeAtrasadas = 0;

    for (const d of despesas) {
      const valor = Number(d.valor);
      total += valor;

      if (d.status === 'Pago') {
        pagas += valor;
      } else if (estaAtrasado(d.dataVencimento.toISOString().slice(0, 10)) && d.status !== 'Pago') {
        atrasadas += valor;
        quantidadeAtrasadas++;
        jurosAplicados += calcularJuros(valor, d.dataVencimento.toISOString().slice(0, 10), hoje);
      } else {
        pendentes += valor;
      }
    }

    const kpis = {
      total: round2(total),
      pagas: round2(pagas),
      pendentes: round2(pendentes),
      atrasadas: round2(atrasadas),
      jurosAplicados: round2(jurosAplicados),
      quantidadeAtrasadas,
    };

    await redis.setex(cacheKey, KPI_TTL, JSON.stringify(kpis));
    return reply.send(kpis);
  });

  // GET /despesas?empresaId=&status=&categoria=&busca=&page=&pageSize=
  app.get('/', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const filtros = despesaFiltroSchema.parse(request.query);

    if (user.papel !== 'master' && filtros.empresaId && !user.empresaIds.includes(filtros.empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }

    const empresaIds = user.papel === 'master'
      ? filtros.empresaId ? [filtros.empresaId] : undefined
      : filtros.empresaId ? [filtros.empresaId] : user.empresaIds;

    const where: NonNullable<Parameters<typeof prisma.despesa.findMany>[0]>['where'] = {
      deletedAt: null,
      ...(empresaIds && { empresaId: { in: empresaIds } }),
      ...(filtros.status && filtros.status !== 'Todas' && { status: filtros.status }),
      ...(filtros.categoria && { categoria: filtros.categoria }),
      ...(filtros.subcategoria && { subcategoria: filtros.subcategoria }),
      ...(filtros.busca && {
        descricao: { contains: filtros.busca, mode: 'insensitive' as const },
      }),
    };

    const [total, data] = await Promise.all([
      prisma.despesa.count({ where }),
      prisma.despesa.findMany({
        where,
        orderBy: { [filtros.orderBy ?? 'dataVencimento']: filtros.orderDir },
        skip: (filtros.page - 1) * filtros.pageSize,
        take: filtros.pageSize,
      }),
    ]);

    const hoje = new Date();
    const despesasComJuros = data.map((d) => {
      const valor = Number(d.valor);
      const diasAtraso = calcularDiasAtraso(d.dataVencimento.toISOString().slice(0, 10), hoje);
      return {
        ...d,
        valor,
        jurosCalculados: diasAtraso > 0 ? round2(calcularJuros(valor, d.dataVencimento.toISOString().slice(0, 10), hoje)) : 0,
        diasAtraso,
      };
    });

    return reply.send({
      data: despesasComJuros,
      total,
      page: filtros.page,
      pageSize: filtros.pageSize,
      totalPages: Math.ceil(total / filtros.pageSize),
    });
  });

  // POST /despesas
  // authorizeEmpresa lê o empresaId do BODY → precisa rodar em preHandler (body já parseado).
  app.post('/', { onRequest: [app.authenticate], preHandler: [authorizeEmpresa('empresaId')] }, async (request, reply) => {
    const input = despesaSchema.parse(request.body);
    const despesa = await prisma.despesa.create({
      data: {
        ...input,
        valor: input.valor,
        dataVencimento: parseDataLocal(input.dataVencimento),
      },
    });
    await invalidarCacheKpis(input.empresaId);
    await registrarAuditoria({
      req: request, acao: 'create', modulo: 'despesa', entidadeId: despesa.id,
      empresaId: input.empresaId, descricao: `Criou despesa "${despesa.descricao}"`, depois: despesa,
    });
    return reply.code(201).send(despesa);
  });

  // PUT /despesas/:id
  app.put('/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const input = despesaSchema.partial().parse(request.body);

    const despesa = await prisma.despesa.findUnique({ where: { id } });
    if (!despesa || despesa.deletedAt) return reply.code(404).send({ error: 'Despesa não encontrada' });

    const user = request.user as JwtPayload;
    if (user.papel !== 'master' && !user.empresaIds.includes(despesa.empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }

    const updated = await prisma.despesa.update({
      where: { id },
      data: {
        ...input,
        ...(input.dataVencimento && { dataVencimento: parseDataLocal(input.dataVencimento) }),
      },
    });
    await invalidarCacheKpis(despesa.empresaId);
    await registrarAuditoria({
      req: request, acao: 'update', modulo: 'despesa', entidadeId: id,
      empresaId: despesa.empresaId, descricao: `Editou despesa "${despesa.descricao}"`, antes: despesa, depois: updated,
    });
    return reply.send(updated);
  });

  // DELETE /despesas/:id
  app.delete('/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const despesa = await prisma.despesa.findUnique({ where: { id } });
    if (!despesa || despesa.deletedAt) return reply.code(404).send({ error: 'Despesa não encontrada' });

    const user = request.user as JwtPayload;
    if (user.papel === 'staff') return reply.code(403).send({ error: 'Ação requer papel Admin ou Master' });
    if (user.papel !== 'master' && !user.empresaIds.includes(despesa.empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }

    await prisma.despesa.update({ where: { id }, data: { deletedAt: new Date() } });
    await invalidarCacheKpis(despesa.empresaId);
    await registrarAuditoria({
      req: request, acao: 'delete', modulo: 'despesa', entidadeId: id,
      empresaId: despesa.empresaId, descricao: `Excluiu despesa "${despesa.descricao}"`, antes: despesa,
    });
    return reply.send({ ok: true });
  });
};

function getPeriodoBounds(periodo: string): { inicio: Date; fim: Date } {
  const agora = new Date();
  const inicio = new Date();
  const fim = new Date();

  switch (periodo) {
    case 'hoje':
      inicio.setHours(0, 0, 0, 0);
      fim.setHours(23, 59, 59, 999);
      break;
    case 'semana':
      inicio.setDate(agora.getDate() - agora.getDay());
      inicio.setHours(0, 0, 0, 0);
      fim.setHours(23, 59, 59, 999);
      break;
    case 'mes':
      inicio.setDate(1);
      inicio.setHours(0, 0, 0, 0);
      fim.setHours(23, 59, 59, 999);
      break;
    case 'ano':
      inicio.setMonth(0, 1);
      inicio.setHours(0, 0, 0, 0);
      fim.setHours(23, 59, 59, 999);
      break;
    default:
      inicio.setDate(1);
      inicio.setHours(0, 0, 0, 0);
      fim.setHours(23, 59, 59, 999);
  }

  return { inicio, fim };
}

async function invalidarCacheKpis(empresaId: string) {
  const keys = await redis.keys(`kpis:despesas:${empresaId}:*`);
  if (keys.length > 0) await redis.del(...keys);
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

export default despesasRoutes;
