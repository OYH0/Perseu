import type { FastifyPluginAsync } from 'fastify';
import { calcularMargem, calcularROI, calcularPercentuaisEmpresa, MESES_ABREV } from '@churrascaria/shared';
import { prisma } from '../../db/prisma.js';
import { ehDev, type JwtPayload } from '../../middleware/auth.js';
import { getPeriodoBounds, type PeriodoModo, type PeriodoBounds } from '../../lib/periodo.js';

async function totalReceitas(empresaIds: string[], inicio: Date, fim: Date): Promise<number> {
  const r = await prisma.receita.aggregate({
    where: { empresaId: { in: empresaIds }, data: { gte: inicio, lte: fim }, deletedAt: null, status: { not: 'Cancelada' } },
    _sum: { valor: true },
  });
  return Number(r._sum.valor ?? 0);
}

async function totalDespesas(empresaIds: string[], inicio: Date, fim: Date): Promise<number> {
  const r = await prisma.despesa.aggregate({
    where: { empresaId: { in: empresaIds }, dataVencimento: { gte: inicio, lte: fim }, deletedAt: null, status: { not: 'Cancelado' } },
    _sum: { valor: true },
  });
  return Number(r._sum.valor ?? 0);
}

async function totalRecebido(empresaIds: string[], inicio: Date, fim: Date): Promise<number> {
  const r = await prisma.receita.aggregate({
    where: { empresaId: { in: empresaIds }, data: { gte: inicio, lte: fim }, deletedAt: null, status: 'Recebida' },
    _sum: { valor: true },
  });
  return Number(r._sum.valor ?? 0);
}

async function totalPago(empresaIds: string[], inicio: Date, fim: Date): Promise<number> {
  // Reflete o valor EFETIVAMENTE pago (com juros/multa/desconto); fallback p/ dados antigos.
  const pagas = await prisma.despesa.findMany({
    where: { empresaId: { in: empresaIds }, dataVencimento: { gte: inicio, lte: fim }, deletedAt: null, status: 'Pago' },
    select: { valor: true, valorPago: true },
  });
  return pagas.reduce((s, d) => s + Number(d.valorPago ?? d.valor), 0);
}

async function aReceber(empresaIds: string[]): Promise<number> {
  const r = await prisma.receita.aggregate({
    where: { empresaId: { in: empresaIds }, deletedAt: null, status: { in: ['Pendente', 'Inadimplente'] } },
    _sum: { valor: true },
  });
  return Number(r._sum.valor ?? 0);
}

async function aPagar(empresaIds: string[]): Promise<number> {
  const r = await prisma.despesa.aggregate({
    where: { empresaId: { in: empresaIds }, deletedAt: null, status: { in: ['Pendente', 'Atrasado'] } },
    _sum: { valor: true },
  });
  return Number(r._sum.valor ?? 0);
}

const relatoriosRoutes: FastifyPluginAsync = async (app) => {
  // GET /relatorios/consolidado?empresaId=&periodo=mes|trimestre|semestre|ano|personalizado&inicio=&fim=&grupo=true
  app.get('/consolidado', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const { empresaId, periodo = 'mes', inicio: ini, fim: fi, grupo } = request.query as {
      empresaId?: string;
      periodo?: PeriodoModo;
      inicio?: string;
      fim?: string;
      grupo?: string;
    };

    // §1.1: consolidado do grupo só para admin/master
    const consolidadoGrupo = grupo === 'true';
    if (consolidadoGrupo && user.papel === 'staff') {
      return reply.code(403).send({ error: 'Apenas Admin/Master podem ver relatório consolidado do grupo' });
    }

    let empresaIds: string[];
    if (consolidadoGrupo) {
      // P0 multiempresa: só o DEV (plataforma) consolida TODOS os grupos.
      // master/admin ficam restritos às empresas do próprio grupo (user.empresaIds).
      empresaIds = ehDev(user)
        ? (await prisma.empresa.findMany({ select: { id: true } })).map((e) => e.id)
        : user.empresaIds;
    } else {
      if (!empresaId) return reply.code(400).send({ error: 'empresaId é obrigatório quando grupo=false' });
      if (!ehDev(user) && !user.empresaIds.includes(empresaId)) {
        return reply.code(403).send({ error: 'Acesso não autorizado a esta empresa' });
      }
      empresaIds = [empresaId];
    }

    let bounds: PeriodoBounds;
    try {
      bounds = getPeriodoBounds(periodo, ini, fi);
    } catch (err) {
      const e = err as { statusCode?: number; message?: string };
      return reply.code(e.statusCode ?? 400).send({ error: e.message ?? 'Período inválido' });
    }

    const [tr, td, trAnt, tdAnt, trec, tpago, areceber, apagar] = await Promise.all([
      totalReceitas(empresaIds, bounds.inicio, bounds.fim),
      totalDespesas(empresaIds, bounds.inicio, bounds.fim),
      totalReceitas(empresaIds, bounds.inicioAnterior, bounds.fimAnterior),
      totalDespesas(empresaIds, bounds.inicioAnterior, bounds.fimAnterior),
      totalRecebido(empresaIds, bounds.inicio, bounds.fim),
      totalPago(empresaIds, bounds.inicio, bounds.fim),
      aReceber(empresaIds),
      aPagar(empresaIds),
    ]);

    const lucroLiquido = tr - td;
    const lucroAnterior = trAnt - tdAnt;
    const margem = calcularMargem(lucroLiquido, tr);
    const roi = calcularROI(lucroLiquido, tpago);

    // Distribuição de despesas por categoria — spec §6.3
    const distribuicaoRaw = await prisma.despesa.groupBy({
      by: ['categoria'],
      where: { empresaId: { in: empresaIds }, dataVencimento: { gte: bounds.inicio, lte: bounds.fim }, deletedAt: null, status: { not: 'Cancelado' } },
      _sum: { valor: true },
    });
    const totalDist = distribuicaoRaw.reduce((s, r) => s + Number(r._sum.valor ?? 0), 0);
    const distribuicao = distribuicaoRaw.map((r) => ({
      categoria: r.categoria,
      valor: Number(r._sum.valor ?? 0),
      percentual: totalDist > 0 ? Math.round((Number(r._sum.valor ?? 0) / totalDist) * 1000) / 10 : 0,
    }));

    // Receitas por empresa — spec §6.2 — só faz sentido em modo consolidado/grupo
    let receitasPorEmpresa: { empresaId: string; nome: string; valor: number; percentual: number }[] = [];
    if (consolidadoGrupo) {
      const porEmpresaRaw = await prisma.receita.groupBy({
        by: ['empresaId'],
        where: { empresaId: { in: empresaIds }, data: { gte: bounds.inicio, lte: bounds.fim }, deletedAt: null, status: { not: 'Cancelada' } },
        _sum: { valor: true },
      });
      const nomes = await prisma.empresa.findMany({
        where: { id: { in: porEmpresaRaw.map((r) => r.empresaId) } },
        select: { id: true, nome: true },
      });
      // ERRO_COMUM §6.2: não incluir empresas com receita 0
      const valores = porEmpresaRaw.map((r) => Number(r._sum.valor ?? 0)).filter((v) => v > 0);
      const pcts = calcularPercentuaisEmpresa(valores);
      receitasPorEmpresa = porEmpresaRaw
        .filter((r) => Number(r._sum.valor ?? 0) > 0)
        .map((r, i) => ({
          empresaId: r.empresaId,
          nome: nomes.find((n) => n.id === r.empresaId)?.nome ?? '?',
          valor: Number(r._sum.valor ?? 0),
          percentual: pcts[i] ?? 0,
        }))
        .sort((a, b) => b.valor - a.valor);
    }

    // Evolução mensal — 12 meses do ano corrente
    const anoCorrente = bounds.fim.getFullYear();
    const mesAtual = new Date().getMonth();
    const evolucao = await Promise.all(
      Array.from({ length: 12 }, async (_, i) => {
        const ini = new Date(anoCorrente, i, 1);
        const fim = new Date(anoCorrente, i + 1, 0, 23, 59, 59);
        const futuro = i > mesAtual && anoCorrente === new Date().getFullYear();
        if (futuro) {
          return { mes: MESES_ABREV[i]!, mesIndex: i, receitas: null, despesas: null, lucro: null, futuro: true };
        }
        const [r, d] = await Promise.all([
          totalReceitas(empresaIds, ini, fim),
          totalDespesas(empresaIds, ini, fim),
        ]);
        return {
          mes: MESES_ABREV[i]!,
          mesIndex: i,
          receitas: Math.round(r * 100) / 100,
          despesas: Math.round(d * 100) / 100,
          lucro: Math.round((r - d) * 100) / 100,
          futuro: false,
        };
      }),
    );

    return reply.send({
      periodo: { tipo: periodo, inicio: bounds.inicio.toISOString(), fim: bounds.fim.toISOString() },
      kpis: {
        totalReceitas: Math.round(tr * 100) / 100,
        totalDespesas: Math.round(td * 100) / 100,
        lucroLiquido: Math.round(lucroLiquido * 100) / 100,
        margemPct: margem,
        comparativoAnterior: {
          totalReceitas: Math.round(trAnt * 100) / 100,
          totalDespesas: Math.round(tdAnt * 100) / 100,
          lucroLiquido: Math.round(lucroAnterior * 100) / 100,
        },
      },
      indicadores: {
        saldoPeriodo: Math.round(lucroLiquido * 100) / 100,
        totalRecebido: Math.round(trec * 100) / 100,
        totalPago: Math.round(tpago * 100) / 100,
        aReceber: Math.round(areceber * 100) / 100,
        aPagar: Math.round(apagar * 100) / 100,
        roiEstimadoPct: roi,
      },
      distribuicaoDespesas: distribuicao,
      receitasPorEmpresa,
      evolucaoMensal: evolucao,
    });
  });
};

export default relatoriosRoutes;
