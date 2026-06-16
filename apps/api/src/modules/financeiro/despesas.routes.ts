import type { FastifyPluginAsync } from 'fastify';
import { randomUUID } from 'node:crypto';
import { despesaSchema, despesaFiltroSchema } from '@churrascaria/shared';
import { calcularJuros, calcularDiasAtraso, estaAtrasado, parseDataLocal, calcularValorPago, gerarParcelas } from '@churrascaria/shared';
import { registrarAuditoria } from '../audit/audit.service.js';
import { prisma } from '../../db/prisma.js';
import { redis } from '../../db/redis.js';
import type { JwtPayload } from '../../middleware/auth.js';
import { authorizeEmpresa } from '../../middleware/auth.js';
import { getPeriodoBounds, type PeriodoModo } from '../../lib/periodo.js';

const KPI_TTL = 300; // 5 minutos

const despesasRoutes: FastifyPluginAsync = async (app) => {

  // GET /despesas/kpis?empresaId=&periodo=
  app.get('/kpis', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { empresaId, periodo = 'mes', inicio: ini, fim: fi } = request.query as { empresaId: string; periodo?: PeriodoModo; inicio?: string; fim?: string };
    const user = request.user as JwtPayload;

    if (user.papel !== 'master' && !user.empresaIds.includes(empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }

    const cacheKey = `kpis:despesas:${empresaId}:${periodo}:${ini ?? ''}:${fi ?? ''}`;
    const cached = await redis.get(cacheKey);
    if (cached) return reply.send(JSON.parse(cached));

    const { inicio, fim } = getPeriodoBounds(periodo, ini, fi);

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
      // Pago reflete o valor EFETIVAMENTE pago (com juros/multa/desconto); fallback p/ dados antigos.
      const efetivo = d.status === 'Pago' && d.valorPago != null ? Number(d.valorPago) : valor;
      total += efetivo;

      if (d.status === 'Pago') {
        pagas += efetivo;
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
      ...(filtros.centroCusto && { centroCusto: filtros.centroCusto }),
      ...(filtros.fornecedorId && { fornecedorId: filtros.fornecedorId }),
      ...(filtros.busca && {
        descricao: { contains: filtros.busca, mode: 'insensitive' as const },
      }),
      ...((filtros.inicio || filtros.fim) && {
        dataVencimento: {
          ...(filtros.inicio && { gte: new Date(filtros.inicio) }),
          ...(filtros.fim && { lte: new Date(filtros.fim) }),
        },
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

  // GET /despesas/centros-custo?empresaId= — valores distintos p/ popular o filtro
  app.get('/centros-custo', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const { empresaId } = request.query as { empresaId?: string };
    if (user.papel !== 'master' && empresaId && !user.empresaIds.includes(empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }
    const empresaIds = user.papel === 'master'
      ? empresaId ? [empresaId] : undefined
      : empresaId ? [empresaId] : user.empresaIds;
    const rows = await prisma.despesa.findMany({
      where: { deletedAt: null, centroCusto: { not: null }, ...(empresaIds && { empresaId: { in: empresaIds } }) },
      select: { centroCusto: true },
      distinct: ['centroCusto'],
      orderBy: { centroCusto: 'asc' },
    });
    return reply.send(rows.map((r) => r.centroCusto).filter(Boolean));
  });

  // POST /despesas
  // authorizeEmpresa lê o empresaId do BODY → precisa rodar em preHandler (body já parseado).
  app.post('/', { onRequest: [app.authenticate], preHandler: [authorizeEmpresa('empresaId')] }, async (request, reply) => {
    const input = despesaSchema.parse(request.body);
    // `parcelas` é só de entrada (gera N linhas); o resto são colunas reais.
    const { parcelas, dataVencimento, dataPagamento, dataPrevistaPagamento, status, valor, juros, multa, desconto, ...resto } = input;

    // ── Parcelamento: gera N despesas (cada uma Pendente) ligadas por grupoParcelamento ──
    if (status === 'Parcelado' && parcelas && parcelas >= 2) {
      const grupo = randomUUID();
      const linhas = gerarParcelas(valor, parcelas, dataVencimento);
      const created = await prisma.$transaction(
        linhas.map((pa) =>
          prisma.despesa.create({
            data: {
              ...resto,
              descricao: `${resto.descricao} (${pa.numero}/${pa.total})`,
              valor: pa.valor,
              dataVencimento: parseDataLocal(pa.dataVencimento),
              status: 'Pendente',
              juros, multa, desconto,
              // Previsão de pagamento da parcela = seu próprio vencimento (plano de quitação).
              dataPrevistaPagamento: parseDataLocal(pa.dataVencimento),
              parcelaNumero: pa.numero,
              parcelaTotal: pa.total,
              grupoParcelamento: grupo,
            },
          }),
        ),
      );
      await invalidarCacheKpis(input.empresaId);
      await registrarAuditoria({
        req: request, acao: 'create', modulo: 'despesa', entidadeId: created[0]?.id,
        empresaId: input.empresaId, descricao: `Criou ${parcelas} parcelas de "${resto.descricao}"`, depois: { grupoParcelamento: grupo, parcelas: created.length },
      });
      return reply.code(201).send({ parcelado: true, grupoParcelamento: grupo, parcelas: created.length, despesas: created });
    }

    // ── Despesa única ──
    const pago = status === 'Pago';
    const despesa = await prisma.despesa.create({
      data: {
        ...resto,
        valor,
        dataVencimento: parseDataLocal(dataVencimento),
        status,
        juros, multa, desconto,
        dataPagamento: pago ? parseDataLocal(dataPagamento ?? dataVencimento) : dataPagamento ? parseDataLocal(dataPagamento) : null,
        dataPrevistaPagamento: dataPrevistaPagamento ? parseDataLocal(dataPrevistaPagamento) : null,
        valorPago: pago ? calcularValorPago(valor, juros, multa, desconto) : null,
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

    // `parcelas` não é coluna; datas precisam de parse local; valorPago é derivado.
    const { parcelas: _p, dataVencimento: dv, dataPagamento: dp, dataPrevistaPagamento: dpp, ...resto } = input;
    const novoStatus = input.status ?? despesa.status;
    const valor = input.valor ?? Number(despesa.valor);
    const juros = input.juros ?? Number(despesa.juros);
    const multa = input.multa ?? Number(despesa.multa);
    const desconto = input.desconto ?? Number(despesa.desconto);
    const pago = novoStatus === 'Pago';

    const updated = await prisma.despesa.update({
      where: { id },
      data: {
        ...resto,
        ...(dv && { dataVencimento: parseDataLocal(dv) }),
        ...(dp !== undefined && { dataPagamento: dp ? parseDataLocal(dp) : null }),
        ...(dpp !== undefined && { dataPrevistaPagamento: dpp ? parseDataLocal(dpp) : null }),
        // Ao virar Pago sem data informada, carimba a data de vencimento; ao sair de Pago, limpa o valorPago.
        ...(pago && dp === undefined && despesa.dataPagamento == null && { dataPagamento: parseDataLocal(dv ?? despesa.dataVencimento.toISOString().slice(0, 10)) }),
        valorPago: pago ? calcularValorPago(valor, juros, multa, desconto) : null,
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

async function invalidarCacheKpis(empresaId: string) {
  const keys = await redis.keys(`kpis:despesas:${empresaId}:*`);
  // #auditoria Fase 1/3: o dashboard (kpis + grafico-financeiro) depende destas somas.
  const dash = await redis.keys(`dashboard:*:${empresaId}:*`);
  const todas = [...keys, ...dash];
  if (todas.length > 0) await redis.del(...todas);
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

export default despesasRoutes;
