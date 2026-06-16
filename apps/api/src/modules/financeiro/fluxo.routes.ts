import type { FastifyPluginAsync } from 'fastify';
import { prisma } from '../../db/prisma.js';
import { ehDev, type JwtPayload } from '../../middleware/auth.js';
import { getPeriodoBounds, type PeriodoModo } from '../../lib/periodo.js';

const r2 = (n: number) => Math.round(n * 100) / 100;
const iso = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Fluxo de Caixa (#Sprint2). Projeção dia a dia de entradas/saídas com saldo
 * acumulado, separando PREVISTO (por dataPrevista*) de REALIZADO (por
 * dataPagamento/dataRecebimento). Vencimento NÃO é usado como previsão — itens
 * sem data de previsão simplesmente não entram na projeção.
 */
const fluxoRoutes: FastifyPluginAsync = async (app) => {
  // GET /financeiro/fluxo-caixa?empresaId=&periodo=&inicio=&fim=&saldoInicial=
  app.get('/fluxo-caixa', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { empresaId, periodo = 'mes', inicio: ini, fim: fi, saldoInicial } =
      request.query as { empresaId?: string; periodo?: PeriodoModo; inicio?: string; fim?: string; saldoInicial?: string };
    const user = request.user as JwtPayload;
    if (!empresaId) return reply.code(400).send({ error: 'empresaId é obrigatório' });
    if (!ehDev(user) && !user.empresaIds.includes(empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }

    let bounds;
    try { bounds = getPeriodoBounds(periodo, ini, fi); }
    catch (e) { return reply.code(400).send({ error: (e as Error).message }); }
    const { inicio, fim } = bounds;

    const [recReal, recPrev, despReal, despPrev] = await Promise.all([
      prisma.receita.findMany({ where: { empresaId, deletedAt: null, status: 'Recebida', dataRecebimento: { gte: inicio, lte: fim } }, select: { valor: true, dataRecebimento: true } }),
      prisma.receita.findMany({ where: { empresaId, deletedAt: null, status: { in: ['Pendente', 'Inadimplente'] }, dataPrevistaRecebimento: { gte: inicio, lte: fim } }, select: { valor: true, dataPrevistaRecebimento: true } }),
      prisma.despesa.findMany({ where: { empresaId, deletedAt: null, status: 'Pago', dataPagamento: { gte: inicio, lte: fim } }, select: { valor: true, valorPago: true, dataPagamento: true } }),
      prisma.despesa.findMany({ where: { empresaId, deletedAt: null, status: { notIn: ['Pago', 'Cancelado'] }, dataPrevistaPagamento: { gte: inicio, lte: fim } }, select: { valor: true, dataPrevistaPagamento: true } }),
    ]);

    const dias = new Map<string, { entradas: number; saidas: number }>();
    const add = (data: Date, campo: 'entradas' | 'saidas', v: number) => {
      const k = iso(data);
      const cur = dias.get(k) ?? { entradas: 0, saidas: 0 };
      cur[campo] = r2(cur[campo] + v);
      dias.set(k, cur);
    };

    let entradasRealizadas = 0, entradasPrevistas = 0, saidasRealizadas = 0, saidasPrevistas = 0;
    for (const r of recReal) { const v = Number(r.valor); entradasRealizadas += v; add(r.dataRecebimento!, 'entradas', v); }
    for (const r of recPrev) { const v = Number(r.valor); entradasPrevistas += v; add(r.dataPrevistaRecebimento!, 'entradas', v); }
    for (const d of despReal) { const v = d.valorPago != null ? Number(d.valorPago) : Number(d.valor); saidasRealizadas += v; add(d.dataPagamento!, 'saidas', v); }
    for (const d of despPrev) { const v = Number(d.valor); saidasPrevistas += v; add(d.dataPrevistaPagamento!, 'saidas', v); }

    const saldoIni = Number(saldoInicial ?? '0') || 0;
    let acumulado = saldoIni;
    const timeline = [...dias.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([data, v]) => {
        const saldoDia = r2(v.entradas - v.saidas);
        acumulado = r2(acumulado + saldoDia);
        return { data, entradas: v.entradas, saidas: v.saidas, saldoDia, saldoAcumulado: acumulado };
      });

    return reply.send({
      saldoInicial: saldoIni,
      dias: timeline,
      totais: {
        entradasPrevistas: r2(entradasPrevistas),
        entradasRealizadas: r2(entradasRealizadas),
        saidasPrevistas: r2(saidasPrevistas),
        saidasRealizadas: r2(saidasRealizadas),
        saldoPrevisto: r2(saldoIni + entradasPrevistas + entradasRealizadas - saidasPrevistas - saidasRealizadas),
      },
    });
  });
};

export default fluxoRoutes;
