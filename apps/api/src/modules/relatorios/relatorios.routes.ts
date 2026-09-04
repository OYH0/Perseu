import type { FastifyPluginAsync } from 'fastify';
import {
  calcularMargem, calcularROI, calcularPercentuaisEmpresa, MESES_ABREV, mesInicialDoGrafico,
  classificarDespesaDRE, montarDRE, type GrupoDespesaDRE,
} from '@perseu/shared';
import { prisma } from '../../db/prisma.js';
import { ehDev, type JwtPayload } from '../../middleware/auth.js';
import { getPeriodoBounds, type PeriodoModo, type PeriodoBounds } from '../../lib/periodo.js';
import { resolverIdsCentro } from '../financeiro/centro-custo.routes.js';

/**
 * Resolve as empresas-alvo de um relatório respeitando escopo multiempresa.
 * grupo=true → consolidado do grupo (DEV vê todos; master/admin só o próprio grupo).
 * Lança { statusCode, error } para o handler converter em resposta.
 */
async function resolverEmpresas(
  user: JwtPayload,
  q: { empresaId?: string; grupo?: string },
): Promise<string[]> {
  const consolidadoGrupo = q.grupo === 'true';
  if (consolidadoGrupo && user.papel === 'staff') {
    throw { statusCode: 403, error: 'Apenas Admin/Master podem ver relatório consolidado do grupo' };
  }
  if (consolidadoGrupo) {
    // P0 multiempresa: só o DEV consolida TODOS os grupos; master/admin só o próprio.
    return ehDev(user)
      ? (await prisma.empresa.findMany({ select: { id: true } })).map((e) => e.id)
      : user.empresaIds;
  }
  if (!q.empresaId) throw { statusCode: 400, error: 'empresaId é obrigatório quando grupo=false' };
  if (!ehDev(user) && !user.empresaIds.includes(q.empresaId)) {
    throw { statusCode: 403, error: 'Acesso não autorizado a esta empresa' };
  }
  return [q.empresaId];
}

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

/**
 * Carteira em aberto. O status `Parcial` existe (recomputarDespesa/recomputarReceita)
 * e ficava de FORA destes dois filtros: uma empresa com tudo em pagamento parcial via
 * "nada a pagar / nada a receber". Do que está parcialmente quitado conta só o SALDO —
 * mesmo cálculo que fluxo.routes.ts já fazia para a projeção.
 */
async function aReceber(empresaIds: string[]): Promise<number> {
  const abertas = await prisma.receita.findMany({
    where: { empresaId: { in: empresaIds }, deletedAt: null, status: { in: ['Pendente', 'Inadimplente', 'Parcial'] } },
    select: { valor: true, recebimentos: { select: { valor: true } } },
  });
  return abertas.reduce((s, r) => {
    const recebido = r.recebimentos.reduce((t, x) => t + Number(x.valor), 0);
    return s + Math.max(0, Number(r.valor) - recebido);
  }, 0);
}

async function aPagar(empresaIds: string[]): Promise<number> {
  const abertas = await prisma.despesa.findMany({
    where: { empresaId: { in: empresaIds }, deletedAt: null, status: { in: ['Pendente', 'Atrasado', 'Parcial'] } },
    select: { valor: true, pagamentos: { select: { valor: true } } },
  });
  return abertas.reduce((s, d) => {
    const pago = d.pagamentos.reduce((t, x) => t + Number(x.valor), 0);
    return s + Math.max(0, Number(d.valor) - pago);
  }, 0);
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

    // Evolução mensal — do início da operação até dezembro do ano corrente.
    // Em visão consolidada o início é o da empresa MAIS ANTIGA do recorte: o
    // gráfico só pode esconder um mês em que nenhuma das empresas existia.
    const anoCorrente = bounds.fim.getFullYear();
    const mesAtual = new Date().getMonth();
    const maisAntiga = await prisma.empresa.findFirst({
      where: { id: { in: empresaIds } },
      orderBy: { createdAt: 'asc' },
      select: { createdAt: true },
    });
    const evolucaoBruta = await Promise.all(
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

    const comDado = evolucaoBruta
      .filter((m) => (m.receitas ?? 0) > 0 || (m.despesas ?? 0) > 0)
      .map((m) => m.mesIndex);
    const mesInicio = mesInicialDoGrafico(anoCorrente, maisAntiga?.createdAt ?? null, comDado);
    const evolucao = evolucaoBruta.map((m) => ({ ...m, antesDoInicio: m.mesIndex < mesInicio }));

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

  // GET /relatorios/dre?empresaId=&periodo=&inicio=&fim=&grupo=true
  // DRE gerencial (regime de competência): Receita Bruta → Resultado Líquido.
  // CMV = custo médio das SAÍDAS de estoque (movimentação de venda), não "Compras".
  app.get('/dre', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const q = request.query as {
      empresaId?: string; periodo?: PeriodoModo; inicio?: string; fim?: string; grupo?: string; centroCustoId?: string;
    };

    let empresaIds: string[];
    try {
      empresaIds = await resolverEmpresas(user, q);
    } catch (err) {
      const e = err as { statusCode?: number; error?: string };
      return reply.code(e.statusCode ?? 400).send({ error: e.error ?? 'Requisição inválida' });
    }

    let bounds: PeriodoBounds;
    try {
      bounds = getPeriodoBounds(q.periodo ?? 'mes', q.inicio, q.fim);
    } catch (err) {
      const e = err as { statusCode?: number; message?: string };
      return reply.code(e.statusCode ?? 400).send({ error: e.message ?? 'Período inválido' });
    }
    const { inicio, fim } = bounds;
    const escopo = { empresaId: { in: empresaIds }, deletedAt: null } as const;

    // Filtro por centro de custo (com rollup dos descendentes). Só faz sentido para
    // UMA empresa (centro é por empresa) — ignorado no consolidado de grupo.
    let filtroCentro: { centroCustoId: { in: string[] } } | Record<string, never> = {};
    const centroAtivo = !!q.centroCustoId && empresaIds.length === 1;
    if (centroAtivo) {
      const ids = await resolverIdsCentro(empresaIds[0]!, q.centroCustoId!);
      filtroCentro = { centroCustoId: { in: ids } };
    }

    // ── Receitas (por categoria) — bruta = valor>0; devoluções = valor<0 (contra-receita) ──
    const receitasRaw = await prisma.receita.groupBy({
      by: ['categoria'],
      where: { ...escopo, ...filtroCentro, data: { gte: inicio, lte: fim }, status: { not: 'Cancelada' } },
      _sum: { valor: true },
    });
    const receitasDetalhe: { categoria: string; valor: number }[] = [];
    const devolucoesDetalhe: { categoria: string; valor: number }[] = [];
    let receitaBruta = 0;
    let devolucoes = 0;
    for (const r of receitasRaw) {
      const v = Number(r._sum.valor ?? 0);
      if (v >= 0) {
        receitaBruta += v;
        if (v > 0) receitasDetalhe.push({ categoria: r.categoria, valor: round2(v) });
      } else {
        devolucoes += -v;
        devolucoesDetalhe.push({ categoria: r.categoria, valor: round2(-v) });
      }
    }

    // ── Despesas — classificadas por grupo do DRE (compra é excluída: custo vem do CMV) ──
    const despesas = await prisma.despesa.findMany({
      where: { ...escopo, ...filtroCentro, dataVencimento: { gte: inicio, lte: fim }, status: { not: 'Cancelado' } },
      select: { categoria: true, subcategoria: true, valor: true, documentoCompraId: true },
    });
    const porGrupo: Record<GrupoDespesaDRE, Map<string, number>> = {
      compra: new Map(), imposto: new Map(), financeira: new Map(), operacional: new Map(),
    };
    const totalGrupo: Record<GrupoDespesaDRE, number> = { compra: 0, imposto: 0, financeira: 0, operacional: 0 };
    for (const d of despesas) {
      const g = classificarDespesaDRE(d.categoria, d.subcategoria, d.documentoCompraId != null);
      const v = Number(d.valor);
      totalGrupo[g] += v;
      porGrupo[g].set(d.categoria, (porGrupo[g].get(d.categoria) ?? 0) + v);
    }
    const detalheDe = (g: GrupoDespesaDRE) =>
      [...porGrupo[g].entries()].map(([categoria, valor]) => ({ categoria, valor: round2(valor) })).sort((a, b) => b.valor - a.valor);

    // ── CMV = custo médio das saídas de venda − custo das entradas por devolução ──
    // Movimentações de estoque não têm centro de custo → ao filtrar por centro o CMV
    // não é rateável; fica 0 com aviso (DRE por centro = visão de contribuição).
    let saidasVenda = 0;
    let entradasDevolucao = 0;
    if (!centroAtivo) {
      const movs = await prisma.movimentacaoEstoque.findMany({
        where: {
          item: { empresaId: { in: empresaIds } },
          status: 'aprovada',
          data: { gte: inicio, lte: fim },
          OR: [
            { tipo: 'saida', motivo: 'venda' },
            { tipo: 'entrada', motivo: 'devolucao' },
          ],
        },
        select: { tipo: true, quantidade: true, custoUnitario: true },
      });
      for (const m of movs) {
        const custo = Number(m.quantidade) * Number(m.custoUnitario ?? 0);
        if (m.tipo === 'saida') saidasVenda += custo;
        else entradasDevolucao += custo;
      }
    }
    const cmv = saidasVenda - entradasDevolucao;

    const dre = montarDRE({
      receitaBruta,
      devolucoes,
      impostos: totalGrupo.imposto,
      cmv,
      despesasOperacionais: totalGrupo.operacional,
      despesasFinanceiras: totalGrupo.financeira,
    });

    return reply.send({
      periodo: { tipo: q.periodo ?? 'mes', inicio: inicio.toISOString(), fim: fim.toISOString() },
      regime: 'competencia',
      centroCustoId: centroAtivo ? q.centroCustoId : null,
      avisoCentro: centroAtivo ? 'CMV não é rateado por centro (movimentações de estoque não têm centro de custo). Esta é uma visão de contribuição do centro.' : null,
      ...dre,
      detalhes: {
        receitas: receitasDetalhe.sort((a, b) => b.valor - a.valor),
        devolucoes: devolucoesDetalhe.sort((a, b) => b.valor - a.valor),
        impostos: detalheDe('imposto'),
        despesasOperacionais: detalheDe('operacional'),
        despesasFinanceiras: detalheDe('financeira'),
        cmv: { saidasVenda: round2(saidasVenda), entradasDevolucao: round2(entradasDevolucao), liquido: round2(cmv) },
        comprasExcluidas: {
          valor: round2(totalGrupo.compra),
          categorias: detalheDe('compra'),
          nota: 'Compras de mercadoria não entram como despesa: o custo é reconhecido via CMV quando o item sai do estoque (venda).',
        },
      },
    });
  });
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export default relatoriosRoutes;
