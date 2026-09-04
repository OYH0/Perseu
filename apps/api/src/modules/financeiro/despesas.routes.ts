import type { FastifyPluginAsync } from 'fastify';
import { randomUUID } from 'node:crypto';
import { despesaSchema, despesaFiltroSchema, pagamentoDespesaSchema } from '@perseu/shared';
import { calcularJuros, calcularDiasAtraso, estaAtrasado, parseDataLocal, calcularValorPago, gerarParcelas, statusPorPagamento, saldoPendente } from '@perseu/shared';
import type { Prisma } from '@prisma/client';
import { registrarAuditoria } from '../audit/audit.service.js';
import { prisma } from '../../db/prisma.js';
import { redis } from '../../db/redis.js';
import type { JwtPayload } from '../../middleware/auth.js';
import { authorizeEmpresa, escopoEmpresa, podeAcessarEmpresa } from '../../middleware/auth.js';
import { getPeriodoBounds, type PeriodoModo } from '../../lib/periodo.js';

const KPI_TTL = 300; // 5 minutos

const despesasRoutes: FastifyPluginAsync = async (app) => {

  // GET /despesas/kpis?empresaId=&periodo=
  app.get('/kpis', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { empresaId, periodo = 'mes', inicio: ini, fim: fi } = request.query as { empresaId: string; periodo?: PeriodoModo; inicio?: string; fim?: string };
    const user = request.user as JwtPayload;

    if (!podeAcessarEmpresa(user, empresaId)) {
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

    if (filtros.empresaId && !podeAcessarEmpresa(user, filtros.empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }

    const where: NonNullable<Parameters<typeof prisma.despesa.findMany>[0]>['where'] = {
      deletedAt: null,
      // ADR-009/013: o escopo é SEMPRE o do token (o do master já é o grupo inteiro).
      // Antes, master sem empresaId virava `undefined` = sem filtro = plataforma toda.
      empresaId: escopoEmpresa(user, filtros.empresaId),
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
        include: { pagamentos: { select: { valor: true } } },
      }),
    ]);

    const hoje = new Date();
    const despesasComJuros = data.map((d) => {
      const { pagamentos, ...rest } = d;
      const valor = Number(d.valor);
      const totalPagoPrincipal = round2(pagamentos.reduce((s, p) => s + Number(p.valor), 0));
      const diasAtraso = calcularDiasAtraso(d.dataVencimento.toISOString().slice(0, 10), hoje);
      return {
        ...rest,
        valor,
        totalPagoPrincipal,
        saldoPendente: saldoPendente(valor, totalPagoPrincipal),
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
    if (empresaId && !podeAcessarEmpresa(user, empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }
    const rows = await prisma.despesa.findMany({
      where: { deletedAt: null, centroCusto: { not: null }, empresaId: escopoEmpresa(user, empresaId) },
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
        // ADR-009: `empresaId` é IMUTÁVEL no update. Os schemas aceitam o campo (o POST
    // precisa dele) e o `...input` derramava no Prisma, que reatribui o escalar — um
    // master movia despesa/cliente/item para a empresa de OUTRO tenant com status 200.
    // Mesmo padrão que oportunidades.routes.ts já aplicava.
    const { empresaId: _imutavel, ...input } = despesaSchema.partial().parse(request.body);
    void _imutavel;

    const despesa = await prisma.despesa.findUnique({ where: { id }, include: { pagamentos: { select: { valor: true } } } });
    if (!despesa || despesa.deletedAt) return reply.code(404).send({ error: 'Despesa não encontrada' });

    const user = request.user as JwtPayload;
    if (!podeAcessarEmpresa(user, despesa.empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }

    // Quando EXISTE ledger, ele é a fonte de verdade de `status`/`valorPago` — o PUT não
    // pode sobrescrevê-los. Marcar "Pago" uma despesa com pagamento parcial gravava
    // valorPago = valor cheio enquanto GET /pagamentos seguia respondendo
    // saldoPendente > 0 com status 'Pago', e o saldo restante sumia do fluxo de caixa:
    // não era mais projetado (o filtro exclui 'Pago') nem realizado (o realizado simples
    // exige `pagamentos: none`). A quitação direta por PUT continua valendo para despesa
    // SEM ledger, que é o caminho coberto por financeiro-validacao.test.ts.
    const principalPago = despesa.pagamentos.reduce((sm, x) => sm + Number(x.valor), 0);
    if (despesa.pagamentos.length > 0) {
      if (input.status !== undefined && input.status !== despesa.status) {
        return reply.code(409).send({
          error: 'Esta despesa tem pagamentos registrados: mude o status pelo ledger (/despesas/:id/pagamentos).',
          code: 'use_ledger_pagamentos',
        });
      }
      if (input.valor !== undefined && input.valor < principalPago - 0.0049) {
        return reply.code(409).send({
          error: `Valor (${input.valor}) é menor que o total já pago (${principalPago}).`,
          code: 'valor_menor_que_pago',
        });
      }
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
        // Com ledger, `valorPago` é derivado dele (recomputado logo abaixo) — nunca do input.
        ...(despesa.pagamentos.length === 0 && { valorPago: pago ? calcularValorPago(valor, juros, multa, desconto) : null }),
      },
    });
    if (despesa.pagamentos.length > 0) await prisma.$transaction(async (trx) => recomputarDespesa(trx, id));
    await invalidarCacheKpis(despesa.empresaId);
    await registrarAuditoria({
      req: request, acao: 'update', modulo: 'despesa', entidadeId: id,
      empresaId: despesa.empresaId, descricao: `Editou despesa "${despesa.descricao}"`, antes: despesa, depois: updated,
    });
    return reply.send(updated);
  });

  // POST /despesas/:id/pagamentos — registra pagamento PARCIAL ou total (ledger).
  app.post('/:id/pagamentos', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const input = pagamentoDespesaSchema.parse(request.body);
    const user = request.user as JwtPayload;
    const despesa = await prisma.despesa.findUnique({ where: { id }, include: { pagamentos: { select: { valor: true } } } });
    if (!despesa || despesa.deletedAt) return reply.code(404).send({ error: 'Despesa não encontrada' });
    if (!podeAcessarEmpresa(user, despesa.empresaId)) return reply.code(403).send({ error: 'Acesso não autorizado' });
    if (despesa.status === 'Cancelado') return reply.code(409).send({ error: 'Despesa cancelada não recebe pagamentos.' });

    // A leitura do ledger e a guarda de saldo vivem DENTRO da transação, sob trava de
    // linha. Antes ficavam fora: dois pagamentos simultâneos liam ambos
    // `principalPago = 0`, os dois passavam pela guarda e o ledger terminava com o
    // dobro do valor da despesa — verificado explorando (R$ 20.000 numa despesa de
    // R$ 10.000, dois 201). O `excede_saldo` nunca disparava.
    const resultado = await prisma.$transaction(async (trx) => {
      await trx.$queryRaw`SELECT id FROM "Despesa" WHERE id = ${id} FOR UPDATE`;
      const pagos = await trx.pagamentoDespesa.aggregate({ where: { despesaId: id }, _sum: { valor: true } });
      const principalPago = Number(pagos._sum.valor ?? 0);
      const saldo = saldoPendente(Number(despesa.valor), principalPago);
      if (input.valor > saldo + 0.0049) {
        return { excedeu: `Valor (${input.valor}) excede o saldo pendente (${saldo}).` } as const;
      }
      await trx.pagamentoDespesa.create({
        data: {
          despesaId: id, valor: input.valor, juros: input.juros, multa: input.multa, desconto: input.desconto,
          data: parseDataLocal(input.data), formaPagamento: input.formaPagamento ?? null, contaBanco: input.contaBanco ?? null,
          observacao: input.observacao ?? null, createdById: user.sub,
        },
      });
      return { despesa: await recomputarDespesa(trx, id), principalPago } as const;
    });

    if ('excedeu' in resultado) {
      return reply.code(400).send({ error: resultado.excedeu, code: 'excede_saldo' });
    }
    const { despesa: updated, principalPago } = resultado;
    await invalidarCacheKpis(despesa.empresaId);
    await registrarAuditoria({
      req: request, acao: 'update', modulo: 'despesa', entidadeId: id,
      empresaId: despesa.empresaId, descricao: `Pagamento de ${input.valor} em "${despesa.descricao}"`, depois: updated,
    });
    return reply.code(201).send({ despesa: updated, saldoPendente: saldoPendente(Number(despesa.valor), principalPago + input.valor) });
  });

  // GET /despesas/:id/pagamentos — histórico do ledger + saldo.
  app.get('/:id/pagamentos', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const user = request.user as JwtPayload;
    const despesa = await prisma.despesa.findUnique({ where: { id }, include: { pagamentos: { orderBy: { data: 'asc' } } } });
    if (!despesa || despesa.deletedAt) return reply.code(404).send({ error: 'Despesa não encontrada' });
    if (!podeAcessarEmpresa(user, despesa.empresaId)) return reply.code(403).send({ error: 'Acesso não autorizado' });
    const principalPago = despesa.pagamentos.reduce((s, p) => s + Number(p.valor), 0);
    return reply.send({
      pagamentos: despesa.pagamentos,
      totalPagoPrincipal: round2(principalPago),
      saldoPendente: saldoPendente(Number(despesa.valor), principalPago),
      status: despesa.status,
    });
  });

  // DELETE /despesas/:id
  app.delete('/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const despesa = await prisma.despesa.findUnique({ where: { id } });
    if (!despesa || despesa.deletedAt) return reply.code(404).send({ error: 'Despesa não encontrada' });

    const user = request.user as JwtPayload;
    if (user.papel === 'staff') return reply.code(403).send({ error: 'Ação requer papel Admin ou Master' });
    if (!podeAcessarEmpresa(user, despesa.empresaId)) {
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

/** Recalcula status/valorPago/dataPagamento de uma despesa a partir do ledger de pagamentos. */
async function recomputarDespesa(trx: Prisma.TransactionClient, despesaId: string) {
  const desp = await trx.despesa.findUnique({ where: { id: despesaId }, include: { pagamentos: true } });
  if (!desp) return null;
  const principal = desp.pagamentos.reduce((s, p) => s + Number(p.valor), 0);
  const caixa = desp.pagamentos.reduce((s, p) => s + Number(p.valor) + Number(p.juros) + Number(p.multa) - Number(p.desconto), 0);
  const status = desp.pagamentos.length === 0 ? 'Pendente' : statusPorPagamento(Number(desp.valor), principal);
  const ultima = desp.pagamentos.reduce<Date | null>((acc, p) => (acc == null || p.data > acc ? p.data : acc), null);
  return trx.despesa.update({
    where: { id: despesaId },
    data: {
      status,
      valorPago: desp.pagamentos.length ? round2(caixa) : null,
      dataPagamento: status === 'Pago' ? ultima : null,
    },
  });
}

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
