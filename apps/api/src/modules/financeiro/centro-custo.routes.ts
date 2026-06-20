import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { rollupCentros, idsComDescendentes, movimentoValido, type CentroBase } from '@churrascaria/shared';
import { prisma } from '../../db/prisma.js';
import { ehDev, type JwtPayload } from '../../middleware/auth.js';
import { getPeriodoBounds, type PeriodoModo, type PeriodoBounds } from '../../lib/periodo.js';
import { registrarAuditoria } from '../audit/audit.service.js';

function podeEmpresa(user: JwtPayload, empresaId: string): boolean {
  return ehDev(user) || user.empresaIds.includes(empresaId);
}

async function listarCentros(empresaId: string): Promise<CentroBase[]> {
  return prisma.centroCusto.findMany({
    where: { empresaId },
    select: { id: true, paiId: true, nome: true, codigo: true, ativo: true, ordem: true },
    orderBy: [{ ordem: 'asc' }, { nome: 'asc' }],
  });
}

const centroCustoRoutes: FastifyPluginAsync = async (app) => {
  // GET /financeiro/centros-custo?empresaId= — lista plana (o front monta a árvore)
  app.get('/', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const { empresaId } = request.query as { empresaId?: string };
    if (!empresaId) return reply.code(400).send({ error: 'empresaId é obrigatório' });
    if (!podeEmpresa(user, empresaId)) return reply.code(403).send({ error: 'Acesso não autorizado' });
    return reply.send(await listarCentros(empresaId));
  });

  const criarSchema = z.object({
    empresaId: z.string().uuid(),
    nome: z.string().min(1).max(80),
    paiId: z.string().uuid().optional().nullable(),
    codigo: z.string().max(20).optional().nullable(),
    ordem: z.number().int().optional(),
  });
  app.post('/', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const parsed = criarSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Dados inválidos', detalhes: parsed.error.flatten() });
    const { empresaId, nome, paiId, codigo, ordem } = parsed.data;
    if (!podeEmpresa(user, empresaId)) return reply.code(403).send({ error: 'Acesso não autorizado' });
    if (paiId) {
      const pai = await prisma.centroCusto.findFirst({ where: { id: paiId, empresaId }, select: { id: true } });
      if (!pai) return reply.code(400).send({ error: 'Centro pai inválido para esta empresa' });
    }
    const centro = await prisma.centroCusto.create({
      data: { empresaId, nome, paiId: paiId ?? null, codigo: codigo ?? null, ordem: ordem ?? 0, createdById: user.sub },
    });
    await registrarAuditoria({ req: request, acao: 'create', modulo: 'centro-custo', entidadeId: centro.id, empresaId, descricao: `Criou centro de custo "${nome}"` });
    return reply.code(201).send(centro);
  });

  const editarSchema = z.object({
    nome: z.string().min(1).max(80).optional(),
    paiId: z.string().uuid().nullable().optional(),
    codigo: z.string().max(20).nullable().optional(),
    ativo: z.boolean().optional(),
    ordem: z.number().int().optional(),
  });
  app.put('/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const { id } = request.params as { id: string };
    const parsed = editarSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Dados inválidos', detalhes: parsed.error.flatten() });

    const centro = await prisma.centroCusto.findUnique({ where: { id }, select: { id: true, empresaId: true } });
    if (!centro) return reply.code(404).send({ error: 'Centro de custo não encontrado' });
    if (!podeEmpresa(user, centro.empresaId)) return reply.code(403).send({ error: 'Acesso não autorizado' });

    // Mover de pai: valida empresa do novo pai + ausência de ciclo.
    if (parsed.data.paiId !== undefined && parsed.data.paiId !== null) {
      const pai = await prisma.centroCusto.findFirst({ where: { id: parsed.data.paiId, empresaId: centro.empresaId }, select: { id: true } });
      if (!pai) return reply.code(400).send({ error: 'Centro pai inválido para esta empresa' });
      const todos = await listarCentros(centro.empresaId);
      if (!movimentoValido(id, parsed.data.paiId, todos)) {
        return reply.code(400).send({ error: 'Movimento inválido: criaria um ciclo na hierarquia' });
      }
    }

    const atualizado = await prisma.centroCusto.update({ where: { id }, data: parsed.data });
    await registrarAuditoria({ req: request, acao: 'update', modulo: 'centro-custo', entidadeId: id, empresaId: centro.empresaId, descricao: `Editou centro de custo "${atualizado.nome}"` });
    return reply.send(atualizado);
  });

  // DELETE — bloqueia se tiver filhos ou lançamentos vinculados (sugere desativar).
  app.delete('/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const { id } = request.params as { id: string };
    const centro = await prisma.centroCusto.findUnique({ where: { id }, select: { id: true, empresaId: true, nome: true } });
    if (!centro) return reply.code(404).send({ error: 'Centro de custo não encontrado' });
    if (!podeEmpresa(user, centro.empresaId)) return reply.code(403).send({ error: 'Acesso não autorizado' });

    const [filhos, despesas, receitas] = await Promise.all([
      prisma.centroCusto.count({ where: { paiId: id } }),
      prisma.despesa.count({ where: { centroCustoId: id } }),
      prisma.receita.count({ where: { centroCustoId: id } }),
    ]);
    if (filhos > 0) return reply.code(409).send({ error: 'Centro possui subcentros. Remova-os ou mova-os antes.', code: 'tem_filhos' });
    if (despesas + receitas > 0) return reply.code(409).send({ error: 'Centro possui lançamentos vinculados. Desative-o em vez de excluir.', code: 'tem_lancamentos' });

    await prisma.centroCusto.delete({ where: { id } });
    await registrarAuditoria({ req: request, acao: 'delete', modulo: 'centro-custo', entidadeId: id, empresaId: centro.empresaId, descricao: `Excluiu centro de custo "${centro.nome}"` });
    return reply.send({ ok: true });
  });

  // GET /financeiro/centros-custo/rollup?empresaId=&periodo=&inicio=&fim=
  // Árvore com despesas/receitas/saldo por centro (rollup nos pais) + total sem centro.
  app.get('/rollup', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const { empresaId, periodo = 'mes', inicio: ini, fim: fi } = request.query as {
      empresaId?: string; periodo?: PeriodoModo; inicio?: string; fim?: string;
    };
    if (!empresaId) return reply.code(400).send({ error: 'empresaId é obrigatório' });
    if (!podeEmpresa(user, empresaId)) return reply.code(403).send({ error: 'Acesso não autorizado' });

    let bounds: PeriodoBounds;
    try { bounds = getPeriodoBounds(periodo, ini, fi); }
    catch (err) { const e = err as { statusCode?: number; message?: string }; return reply.code(e.statusCode ?? 400).send({ error: e.message ?? 'Período inválido' }); }
    const { inicio, fim } = bounds;

    const centros = await listarCentros(empresaId);
    const [despGrp, recGrp, despSem, recSem] = await Promise.all([
      prisma.despesa.groupBy({ by: ['centroCustoId'], where: { empresaId, deletedAt: null, status: { not: 'Cancelado' }, dataVencimento: { gte: inicio, lte: fim }, centroCustoId: { not: null } }, _sum: { valor: true } }),
      prisma.receita.groupBy({ by: ['centroCustoId'], where: { empresaId, deletedAt: null, status: { not: 'Cancelada' }, valor: { gt: 0 }, data: { gte: inicio, lte: fim }, centroCustoId: { not: null } }, _sum: { valor: true } }),
      prisma.despesa.aggregate({ where: { empresaId, deletedAt: null, status: { not: 'Cancelado' }, dataVencimento: { gte: inicio, lte: fim }, centroCustoId: null }, _sum: { valor: true } }),
      prisma.receita.aggregate({ where: { empresaId, deletedAt: null, status: { not: 'Cancelada' }, valor: { gt: 0 }, data: { gte: inicio, lte: fim }, centroCustoId: null }, _sum: { valor: true } }),
    ]);

    const valores = new Map<string, { despesas: number; receitas: number }>();
    const garante = (id: string) => { if (!valores.has(id)) valores.set(id, { despesas: 0, receitas: 0 }); return valores.get(id)!; };
    for (const d of despGrp) if (d.centroCustoId) garante(d.centroCustoId).despesas += Number(d._sum.valor ?? 0);
    for (const r of recGrp) if (r.centroCustoId) garante(r.centroCustoId).receitas += Number(r._sum.valor ?? 0);

    return reply.send({
      periodo: { tipo: periodo, inicio: inicio.toISOString(), fim: fim.toISOString() },
      arvore: rollupCentros(centros, valores),
      semCentro: {
        despesas: Math.round(Number(despSem._sum.valor ?? 0) * 100) / 100,
        receitas: Math.round(Number(recSem._sum.valor ?? 0) * 100) / 100,
      },
    });
  });
};

/** Resolve os ids de um centro + descendentes p/ filtrar lançamentos com rollup. */
export async function resolverIdsCentro(empresaId: string, centroCustoId: string): Promise<string[]> {
  const centros = await listarCentros(empresaId);
  return idsComDescendentes(centroCustoId, centros);
}

export default centroCustoRoutes;
