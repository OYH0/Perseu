import type { FastifyPluginAsync } from 'fastify';
import { prisma } from '../../db/prisma.js';
import { redis } from '../../db/redis.js';
import { calcularJuros, estaAtrasado, MESES_ABREV, mesInicialDoGrafico } from '@churrascaria/shared';
import { ehDev, type JwtPayload } from '../../middleware/auth.js';
import { getPeriodoBounds, type PeriodoModo } from '../../lib/periodo.js';

const KPI_TTL = 300;

const dashboardRoutes: FastifyPluginAsync = async (app) => {
  // GET /dashboard/kpis?empresaId=&periodo=hoje|semana|mes|semestre|ano|personalizado[&inicio&fim]
  app.get('/kpis', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { empresaId, periodo = 'mes', inicio: ini, fim: fi } = request.query as { empresaId: string; periodo?: PeriodoModo; inicio?: string; fim?: string };
    const user = request.user as JwtPayload;

    if (!ehDev(user) && !user.empresaIds.includes(empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }

    const cacheKey = `dashboard:kpis:${empresaId}:${periodo}:${ini ?? ''}:${fi ?? ''}`;
    const cached = await redis.get(cacheKey);
    if (cached) return reply.send(JSON.parse(cached));

    const { inicio, fim, inicioAnterior, fimAnterior } = getPeriodoBounds(periodo, ini, fi);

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

    if (!ehDev(user) && !user.empresaIds.includes(empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }

    const anoNum = parseInt(ano ?? String(new Date().getFullYear()));
    const mesAtual = new Date().getMonth(); // 0-indexed
    const anoAtual = new Date().getFullYear();

    // v2 no nome: o payload ganhou `antesDoInicio`; sem isso o cache antigo
    // (TTL 5min) serviria meses sem o campo e o gráfico voltaria a começar em janeiro.
    const cacheKey = `dashboard:grafico:v2:${empresaId}:${anoNum}`;
    const cached = await redis.get(cacheKey);
    if (cached) return reply.send(JSON.parse(cached));

    // Perf: 2 queries no ano inteiro + agregação em memória (antes: até 24 queries/carga).
    const inicioAno = new Date(anoNum, 0, 1);
    const fimAno = new Date(anoNum, 11, 31, 23, 59, 59);
    const [empresa, receitas, despesas] = await Promise.all([
      prisma.empresa.findUnique({ where: { id: empresaId }, select: { createdAt: true } }),
      prisma.receita.findMany({
        where: { empresaId, data: { gte: inicioAno, lte: fimAno }, status: { not: 'Cancelada' }, deletedAt: null },
        select: { data: true, valor: true },
      }),
      prisma.despesa.findMany({
        where: { empresaId, dataVencimento: { gte: inicioAno, lte: fimAno }, status: { not: 'Cancelado' }, deletedAt: null },
        select: { dataVencimento: true, valor: true },
      }),
    ]);

    const recPorMes = Array<number>(12).fill(0);
    const despPorMes = Array<number>(12).fill(0);
    for (const r of receitas) { const m = r.data.getMonth(); recPorMes[m] = (recPorMes[m] ?? 0) + Number(r.valor); }
    for (const d of despesas) { const m = d.dataVencimento.getMonth(); despPorMes[m] = (despPorMes[m] ?? 0) + Number(d.valor); }

    // Onde o gráfico começa: mês de abertura da empresa, ou janeiro quando ela já
    // existia no ano anterior. Meses com movimento antes do cadastro puxam o início
    // para trás — recorte nenhum pode esconder lançamento real (ver grafico-meses.ts).
    const comDado = recPorMes.map((_, i) => i).filter((i) => (recPorMes[i] ?? 0) > 0 || (despPorMes[i] ?? 0) > 0);
    const mesInicio = mesInicialDoGrafico(anoNum, empresa?.createdAt ?? null, comDado);

    const meses = Array.from({ length: 12 }, (_, i) => {
      // `futuro` só faz sentido no ano corrente: em ano passado, mês nenhum é futuro.
      const ehFuturo = anoNum > anoAtual || (anoNum === anoAtual && i > mesAtual);
      const antesDoInicio = i < mesInicio;
      if (ehFuturo) {
        return { mes: MESES_ABREV[i], mesIndex: i, receitas: null, despesas: null, futuro: true, antesDoInicio };
      }
      return { mes: MESES_ABREV[i], mesIndex: i, receitas: r2(recPorMes[i] ?? 0), despesas: r2(despPorMes[i] ?? 0), futuro: false, antesDoInicio };
    });

    await redis.setex(cacheKey, KPI_TTL, JSON.stringify(meses));
    return reply.send(meses);
  });

  // GET /dashboard/itens-movimentados?empresaId=
  app.get('/itens-movimentados', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { empresaId } = request.query as { empresaId: string };
    const user = request.user as JwtPayload;
    if (!ehDev(user) && !user.empresaIds.includes(empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }

    const cacheKey = `dashboard:itens-mov:${empresaId}`;
    const cached = await redis.get(cacheKey);
    if (cached) return reply.send(JSON.parse(cached));

    const sete_dias_atras = new Date(Date.now() - 7 * 86_400_000);

    // Perf: 1 groupBy (item × tipo) + 1 findMany de nomes (antes: 1 + 3N queries).
    const movs = await prisma.movimentacaoEstoque.groupBy({
      by: ['itemId', 'tipo'],
      where: { data: { gte: sete_dias_atras }, item: { empresaId } },
      _count: { _all: true },
      _sum: { quantidade: true },
    });

    const porItem = new Map<string, { total: number; entradas: number; saidas: number }>();
    for (const m of movs) {
      const cur = porItem.get(m.itemId) ?? { total: 0, entradas: 0, saidas: 0 };
      cur.total += m._count._all;
      const q = Number(m._sum.quantidade ?? 0);
      if (m.tipo === 'entrada') cur.entradas += q;
      else if (m.tipo === 'saida') cur.saidas += q;
      porItem.set(m.itemId, cur);
    }

    // Ordenar: total desc, empate → saidas desc; top 5
    const ranking = [...porItem.entries()]
      .sort((a, b) => b[1].total - a[1].total || b[1].saidas - a[1].saidas)
      .slice(0, 5);

    const nomes = await prisma.itemEstoque.findMany({
      where: { id: { in: ranking.map(([id]) => id) } },
      select: { id: true, nome: true },
    });
    const nomePorId = new Map(nomes.map((n) => [n.id, n.nome]));

    const top5 = ranking.map(([itemId, v]) => ({
      itemId,
      nome: nomePorId.get(itemId) ?? '',
      totalMovimentacoes: v.total,
      entradas: v.entradas,
      saidas: v.saidas,
    }));

    await redis.setex(cacheKey, KPI_TTL, JSON.stringify(top5));
    return reply.send(top5);
  });

  // GET /dashboard/alertas-recentes?empresaId=
  app.get('/alertas-recentes', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { empresaId } = request.query as { empresaId: string };
    const user = request.user as JwtPayload;
    if (!ehDev(user) && !user.empresaIds.includes(empresaId)) {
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


function r2(n: number) { return Math.round(n * 100) / 100; }

export default dashboardRoutes;
