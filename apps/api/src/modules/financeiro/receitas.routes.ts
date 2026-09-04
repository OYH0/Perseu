import type { FastifyPluginAsync } from 'fastify';
import { receitaSchema, recebimentoReceitaSchema, parseDataLocal, saldoPendente } from '@perseu/shared';
import type { Prisma } from '@prisma/client';
import { registrarAuditoria } from '../audit/audit.service.js';
import { prisma } from '../../db/prisma.js';
import { redis } from '../../db/redis.js';
import { type JwtPayload, podeAcessarEmpresa } from '../../middleware/auth.js';
import { escopoEmpresa } from '../../middleware/auth.js';
import { getPeriodoBounds, type PeriodoModo } from '../../lib/periodo.js';

const KPI_TTL = 300;

const receitasRoutes: FastifyPluginAsync = async (app) => {
  // GET /receitas/kpis
  app.get('/kpis', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { empresaId, periodo = 'mes', inicio: ini, fim: fi } = request.query as { empresaId: string; periodo?: PeriodoModo; inicio?: string; fim?: string };
    const user = request.user as JwtPayload;
    if (!podeAcessarEmpresa(user, empresaId)) {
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

    if (empresaId && !podeAcessarEmpresa(user, empresaId)) {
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
        include: { cliente: { select: { id: true, nome: true } }, recebimentos: { select: { valor: true } } },
      }),
    ]);

    const comSaldo = data.map((r) => {
      const { recebimentos, ...rest } = r;
      const valor = Number(r.valor);
      const totalRecebidoPrincipal = r2(recebimentos.reduce((s, x) => s + Number(x.valor), 0));
      return { ...rest, totalRecebidoPrincipal, saldoPendente: saldoPendente(valor, totalRecebidoPrincipal) };
    });

    return reply.send({ data: comSaldo, total, page: p, pageSize: ps, totalPages: Math.ceil(total / ps) });
  });

  // POST /receitas
  app.post('/', { onRequest: [app.authenticate] }, async (request, reply) => {
    const input = receitaSchema.parse(request.body);
    const user = request.user as JwtPayload;
    if (!podeAcessarEmpresa(user, input.empresaId)) {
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
        // ADR-009: `empresaId` é IMUTÁVEL no update. Os schemas aceitam o campo (o POST
    // precisa dele) e o `...input` derramava no Prisma, que reatribui o escalar — um
    // master movia despesa/cliente/item para a empresa de OUTRO tenant com status 200.
    // Mesmo padrão que oportunidades.routes.ts já aplicava.
    const { empresaId: _imutavel, ...input } = receitaSchema.partial().parse(request.body);
    void _imutavel;
    const receita = await prisma.receita.findUnique({ where: { id }, include: { recebimentos: { select: { valor: true } } } });
    if (!receita || receita.deletedAt) return reply.code(404).send({ error: 'Receita não encontrada' });
    const user = request.user as JwtPayload;
    if (!podeAcessarEmpresa(user, receita.empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }

    // Mesmo princípio do PUT /despesas: havendo ledger, ele manda no status. Marcar
    // "Recebida" por cima de um recebimento parcial fazia o saldo restante sumir do
    // fluxo de caixa (nem projetado, nem realizado). A quitação direta por PUT segue
    // valendo para receita SEM ledger.
    const principalRecebido = receita.recebimentos.reduce((sm, x) => sm + Number(x.valor), 0);
    if (receita.recebimentos.length > 0) {
      if (input.status !== undefined && input.status !== receita.status) {
        return reply.code(409).send({
          error: 'Esta receita tem recebimentos registrados: mude o status pelo ledger (/receitas/:id/recebimentos).',
          code: 'use_ledger_recebimentos',
        });
      }
      if (input.valor !== undefined && input.valor < principalRecebido - 0.0049) {
        return reply.code(409).send({
          error: `Valor (${input.valor}) é menor que o total já recebido (${principalRecebido}).`,
          code: 'valor_menor_que_recebido',
        });
      }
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
    if (receita.recebimentos.length > 0) await prisma.$transaction(async (trx) => recomputarReceita(trx, id));
    await invalidarCache(receita.empresaId);
    await registrarAuditoria({
      req: request, acao: 'update', modulo: 'receita', entidadeId: id,
      empresaId: receita.empresaId, descricao: `Editou receita "${receita.descricao}"`, antes: receita, depois: updated,
    });
    return reply.send(updated);
  });

  // POST /receitas/:id/recebimentos — registra recebimento PARCIAL ou total (ledger).
  app.post('/:id/recebimentos', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const input = recebimentoReceitaSchema.parse(request.body);
    const user = request.user as JwtPayload;
    const receita = await prisma.receita.findUnique({ where: { id }, include: { recebimentos: { select: { valor: true } } } });
    if (!receita || receita.deletedAt) return reply.code(404).send({ error: 'Receita não encontrada' });
    if (!podeAcessarEmpresa(user, receita.empresaId)) return reply.code(403).send({ error: 'Acesso não autorizado' });
    if (receita.status === 'Cancelada') return reply.code(409).send({ error: 'Receita cancelada não recebe recebimentos.' });

    // Mesma correção do pagamento de despesa: leitura do ledger + guarda de saldo
    // dentro da transação, sob trava de linha. Fora dela, dois recebimentos
    // simultâneos passavam os dois e o ledger ultrapassava o valor da receita.
    const resultado = await prisma.$transaction(async (trx) => {
      await trx.$queryRaw`SELECT id FROM "Receita" WHERE id = ${id} FOR UPDATE`;
      const recebidos = await trx.recebimentoReceita.aggregate({ where: { receitaId: id }, _sum: { valor: true } });
      const principalRecebido = Number(recebidos._sum.valor ?? 0);
      const saldo = saldoPendente(Number(receita.valor), principalRecebido);
      if (input.valor > saldo + 0.0049) {
        return { excedeu: `Valor (${input.valor}) excede o saldo a receber (${saldo}).` } as const;
      }
      await trx.recebimentoReceita.create({
        data: { receitaId: id, valor: input.valor, data: parseDataLocal(input.data), formaPagamento: input.formaPagamento ?? null, observacao: input.observacao ?? null, createdById: user.sub },
      });
      return { receita: await recomputarReceita(trx, id), principalRecebido } as const;
    });

    if ('excedeu' in resultado) {
      return reply.code(400).send({ error: resultado.excedeu, code: 'excede_saldo' });
    }
    const { receita: updated, principalRecebido } = resultado;
    await invalidarCache(receita.empresaId);
    await registrarAuditoria({
      req: request, acao: 'update', modulo: 'receita', entidadeId: id,
      empresaId: receita.empresaId, descricao: `Recebimento de ${input.valor} em "${receita.descricao}"`, depois: updated,
    });
    return reply.code(201).send({ receita: updated, saldoPendente: saldoPendente(Number(receita.valor), principalRecebido + input.valor) });
  });

  // GET /receitas/:id/recebimentos — histórico do ledger + saldo.
  app.get('/:id/recebimentos', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const user = request.user as JwtPayload;
    const receita = await prisma.receita.findUnique({ where: { id }, include: { recebimentos: { orderBy: { data: 'asc' } } } });
    if (!receita || receita.deletedAt) return reply.code(404).send({ error: 'Receita não encontrada' });
    if (!podeAcessarEmpresa(user, receita.empresaId)) return reply.code(403).send({ error: 'Acesso não autorizado' });
    const principalRecebido = receita.recebimentos.reduce((s, x) => s + Number(x.valor), 0);
    return reply.send({
      recebimentos: receita.recebimentos,
      totalRecebidoPrincipal: r2(principalRecebido),
      saldoPendente: saldoPendente(Number(receita.valor), principalRecebido),
      status: receita.status,
    });
  });

  // DELETE /receitas/:id
  app.delete('/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const receita = await prisma.receita.findUnique({ where: { id } });
    if (!receita || receita.deletedAt) return reply.code(404).send({ error: 'Receita não encontrada' });
    const user = request.user as JwtPayload;
    if (user.papel === 'staff') return reply.code(403).send({ error: 'Ação requer papel Admin ou Master' });
    if (!podeAcessarEmpresa(user, receita.empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }
    await prisma.receita.update({ where: { id }, data: { deletedAt: new Date() } });
    await invalidarCache(receita.empresaId);
    await registrarAuditoria({
      req: request, acao: 'delete', modulo: 'receita', entidadeId: id,
      empresaId: receita.empresaId, descricao: `Excluiu receita "${receita.descricao}"`, antes: receita,
    });
    return reply.send({ ok: true });
  });
};

/** Recalcula status/dataRecebimento de uma receita a partir do ledger de recebimentos. */
async function recomputarReceita(trx: Prisma.TransactionClient, receitaId: string) {
  const rec = await trx.receita.findUnique({ where: { id: receitaId }, include: { recebimentos: true } });
  if (!rec) return null;
  const recebido = rec.recebimentos.reduce((s, x) => s + Number(x.valor), 0);
  const eps = 0.0049;
  const status = recebido <= eps ? 'Pendente' : recebido + eps >= Number(rec.valor) ? 'Recebida' : 'Parcial';
  const ultima = rec.recebimentos.reduce<Date | null>((acc, x) => (acc == null || x.data > acc ? x.data : acc), null);
  return trx.receita.update({
    where: { id: receitaId },
    data: { status, dataRecebimento: status === 'Recebida' ? ultima : null },
  });
}

async function invalidarCache(empresaId: string) {
  const keys = await redis.keys(`kpis:receitas:${empresaId}:*`);
  // #auditoria Fase 1/3: o dashboard (kpis + grafico-financeiro) depende destas somas.
  const dash = await redis.keys(`dashboard:*:${empresaId}:*`);
  const todas = [...keys, ...dash];
  if (todas.length) await redis.del(...todas);
}

function r2(n: number) { return Math.round(n * 100) / 100; }

export default receitasRoutes;
