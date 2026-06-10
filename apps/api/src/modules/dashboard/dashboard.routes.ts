import type { FastifyPluginAsync } from 'fastify';
import { prisma } from '../../db/prisma.js';
import { redis } from '../../db/redis.js';
import { calcularJuros, estaAtrasado, MESES_ABREV } from '@churrascaria/shared';
import type { JwtPayload } from '../../middleware/auth.js';

const KPI_TTL = 300;

const dashboardRoutes: FastifyPluginAsync = async (app) => {
  // GET /dashboard/kpis?empresaId=&periodo=hoje|semana|mes|ano
  app.get('/kpis', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { empresaId, periodo = 'hoje' } = request.query as { empresaId: string; periodo?: string };
    const user = request.user as JwtPayload;

    if (user.papel !== 'master' && !user.empresaIds.includes(empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }

    const cacheKey = `dashboard:kpis:${empresaId}:${periodo}`;
    const cached = await redis.get(cacheKey);
    if (cached) return reply.send(JSON.parse(cached));

    const { inicio, fim, inicioAnterior, fimAnterior } = getPeriodoBoundsComAnterior(periodo);

    const [receitasAtual, receitasAnterior, despesasAtual, despesasAnterior, pedidosAbertos] = await Promise.all([
      somarReceitas(empresaId, inicio, fim),
      somarReceitas(empresaId, inicioAnterior, fimAnterior),
      somarDespesas(empresaId, inicio, fim),
      somarDespesas(empresaId, inicioAnterior, fimAnterior),
      prisma.pedido.count({ where: { empresaId, status: { in: ['Pendente', 'Aprovado', 'Processando'] }, deletedAt: null } }),
    ]);

    const pedidosPendentes = await prisma.pedido.count({ where: { empresaId, status: 'Pendente', deletedAt: null } });

    const lucroAtual = receitasAtual - despesasAtual;
    const lucroAnterior = receitasAnterior - despesasAnterior;

    const kpis = {
      receitaHoje: r2(receitasAtual),
      receitaAnterior: r2(receitasAnterior),
      despesasHoje: r2(despesasAtual),
      despesasAnterior: r2(despesasAnterior),
      lucroLiquido: r2(lucroAtual),
      lucroAnterior: r2(lucroAnterior),
      pedidosAbertos,
      pedidosPendentes,
    };

    await redis.setex(cacheKey, KPI_TTL, JSON.stringify(kpis));
    return reply.send(kpis);
  });

  // GET /dashboard/grafico-financeiro?empresaId=&ano=
  app.get('/grafico-financeiro', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { empresaId, ano } = request.query as { empresaId: string; ano?: string };
    const user = request.user as JwtPayload;

    if (user.papel !== 'master' && !user.empresaIds.includes(empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }

    const anoNum = parseInt(ano ?? String(new Date().getFullYear()));
    const mesAtual = new Date().getMonth(); // 0-indexed

    const meses = await Promise.all(
      Array.from({ length: 12 }, async (_, i) => {
        const inicio = new Date(anoNum, i, 1);
        const fim = new Date(anoNum, i + 1, 0, 23, 59, 59);
        const ehFuturo = i > mesAtual || (i === mesAtual && new Date() < inicio);

        if (ehFuturo) {
          return { mes: MESES_ABREV[i], mesIndex: i, receitas: null, despesas: null, futuro: true };
        }

        const [rec, desp] = await Promise.all([
          somarReceitas(empresaId, inicio, fim),
          somarDespesas(empresaId, inicio, fim),
        ]);

        return { mes: MESES_ABREV[i], mesIndex: i, receitas: r2(rec), despesas: r2(desp), futuro: false };
      }),
    );

    return reply.send(meses);
  });

  // GET /dashboard/itens-movimentados?empresaId=
  app.get('/itens-movimentados', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { empresaId } = request.query as { empresaId: string };
    const user = request.user as JwtPayload;
    if (user.papel !== 'master' && !user.empresaIds.includes(empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }

    const sete_dias_atras = new Date(Date.now() - 7 * 86_400_000);

    const movs = await prisma.movimentacaoEstoque.groupBy({
      by: ['itemId'],
      where: { data: { gte: sete_dias_atras }, item: { empresaId } },
      _count: { _all: true },
      _sum: { quantidade: true },
    });

    // Buscar detalhes e ordenar
    const comDetalhes = await Promise.all(
      movs.map(async (m) => {
        const item = await prisma.itemEstoque.findUnique({ where: { id: m.itemId }, select: { nome: true } });
        const entradas = await prisma.movimentacaoEstoque.aggregate({
          where: { itemId: m.itemId, tipo: 'entrada', data: { gte: sete_dias_atras } },
          _sum: { quantidade: true },
        });
        const saidas = await prisma.movimentacaoEstoque.aggregate({
          where: { itemId: m.itemId, tipo: 'saida', data: { gte: sete_dias_atras } },
          _sum: { quantidade: true },
        });
        return {
          itemId: m.itemId,
          nome: item?.nome ?? '',
          totalMovimentacoes: m._count._all,
          entradas: Number(entradas._sum.quantidade ?? 0),
          saidas: Number(saidas._sum.quantidade ?? 0),
        };
      }),
    );

    // Ordenar: total desc, empate → saidas desc
    const top5 = comDetalhes
      .sort((a, b) => b.totalMovimentacoes - a.totalMovimentacoes || b.saidas - a.saidas)
      .slice(0, 5);

    return reply.send(top5);
  });

  // GET /dashboard/alertas-recentes?empresaId=
  app.get('/alertas-recentes', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { empresaId } = request.query as { empresaId: string };
    const user = request.user as JwtPayload;
    if (user.papel !== 'master' && !user.empresaIds.includes(empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }

    const [alertas, totalCriticos] = await Promise.all([
      prisma.alerta.findMany({
        where: { empresaId },
        orderBy: { geradoEm: 'desc' },
        take: 5,
      }),
      prisma.alerta.count({ where: { empresaId, severidade: 'critico', lido: false } }),
    ]);

    return reply.send({ alertas, totalCriticos });
  });
};

async function somarReceitas(empresaId: string, inicio: Date, fim: Date): Promise<number> {
  const result = await prisma.receita.aggregate({
    where: { empresaId, data: { gte: inicio, lte: fim }, status: { not: 'Cancelada' }, deletedAt: null },
    _sum: { valor: true },
  });
  return Number(result._sum.valor ?? 0);
}

async function somarDespesas(empresaId: string, inicio: Date, fim: Date): Promise<number> {
  const result = await prisma.despesa.aggregate({
    where: { empresaId, dataVencimento: { gte: inicio, lte: fim }, status: { not: 'Cancelado' }, deletedAt: null },
    _sum: { valor: true },
  });
  return Number(result._sum.valor ?? 0);
}

function getPeriodoBoundsComAnterior(periodo: string) {
  const agora = new Date();
  const inicio = new Date();
  const fim = new Date();
  const inicioAnterior = new Date();
  const fimAnterior = new Date();

  switch (periodo) {
    case 'hoje':
      inicio.setHours(0, 0, 0, 0);
      fim.setHours(23, 59, 59, 999);
      inicioAnterior.setDate(agora.getDate() - 1); inicioAnterior.setHours(0, 0, 0, 0);
      fimAnterior.setDate(agora.getDate() - 1); fimAnterior.setHours(23, 59, 59, 999);
      break;
    case 'semana':
      inicio.setDate(agora.getDate() - agora.getDay()); inicio.setHours(0, 0, 0, 0);
      fim.setHours(23, 59, 59, 999);
      inicioAnterior.setDate(inicio.getDate() - 7);
      fimAnterior.setDate(inicio.getDate() - 1); fimAnterior.setHours(23, 59, 59, 999);
      break;
    case 'mes':
      inicio.setDate(1); inicio.setHours(0, 0, 0, 0);
      fim.setHours(23, 59, 59, 999);
      inicioAnterior.setMonth(agora.getMonth() - 1, 1); inicioAnterior.setHours(0, 0, 0, 0);
      fimAnterior.setDate(0); fimAnterior.setHours(23, 59, 59, 999);
      break;
    case 'ano':
      inicio.setMonth(0, 1); inicio.setHours(0, 0, 0, 0);
      fim.setHours(23, 59, 59, 999);
      inicioAnterior.setFullYear(agora.getFullYear() - 1, 0, 1); inicioAnterior.setHours(0, 0, 0, 0);
      fimAnterior.setFullYear(agora.getFullYear() - 1, 11, 31); fimAnterior.setHours(23, 59, 59, 999);
      break;
    default:
      inicio.setHours(0, 0, 0, 0); fim.setHours(23, 59, 59, 999);
      inicioAnterior.setDate(agora.getDate() - 1); inicioAnterior.setHours(0, 0, 0, 0);
      fimAnterior.setDate(agora.getDate() - 1); fimAnterior.setHours(23, 59, 59, 999);
  }

  return { inicio, fim, inicioAnterior, fimAnterior };
}

function r2(n: number) { return Math.round(n * 100) / 100; }

export default dashboardRoutes;
