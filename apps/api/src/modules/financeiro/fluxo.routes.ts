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
  // GET /financeiro/dashboard-executivo?empresaId= — risco + top clientes/fornecedores/
  // categorias/centros + agenda financeira. Saúde+gráfico vêm de /fluxo-caixa.
  app.get('/dashboard-executivo', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { empresaId } = request.query as { empresaId?: string };
    const user = request.user as JwtPayload;
    if (!empresaId) return reply.code(400).send({ error: 'empresaId é obrigatório' });
    if (!ehDev(user) && !user.empresaIds.includes(empresaId)) return reply.code(403).send({ error: 'Acesso não autorizado' });

    const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
    const base = { empresaId, deletedAt: null } as const;

    const [
      vencidasPagar, vencidasReceber,
      porFornecedor, porCliente, porCategoria, porCentro,
      proxDespesas, proxReceitas,
    ] = await Promise.all([
      prisma.despesa.findMany({ where: { ...base, status: { notIn: ['Pago', 'Cancelado'] }, dataVencimento: { lt: hoje } }, select: { valor: true } }),
      prisma.receita.findMany({ where: { ...base, status: { in: ['Pendente', 'Parcial', 'Inadimplente'] }, data: { lt: hoje } }, select: { valor: true } }),
      prisma.despesa.groupBy({ by: ['fornecedorId'], where: { ...base, status: { not: 'Cancelado' }, fornecedorId: { not: null } }, _sum: { valor: true } }),
      prisma.receita.groupBy({ by: ['clienteId'], where: { ...base, status: { not: 'Cancelada' }, clienteId: { not: null }, valor: { gt: 0 } }, _sum: { valor: true } }),
      prisma.despesa.groupBy({ by: ['categoria'], where: { ...base, status: { not: 'Cancelado' } }, _sum: { valor: true } }),
      prisma.despesa.groupBy({ by: ['centroCusto'], where: { ...base, status: { not: 'Cancelado' }, centroCusto: { not: null } }, _sum: { valor: true } }),
      prisma.despesa.findMany({ where: { ...base, status: { notIn: ['Pago', 'Cancelado'] }, dataPrevistaPagamento: { gte: hoje } }, orderBy: { dataPrevistaPagamento: 'asc' }, take: 12, select: { descricao: true, valor: true, dataPrevistaPagamento: true, fornecedor: { select: { nome: true } } } }),
      prisma.receita.findMany({ where: { ...base, status: { in: ['Pendente', 'Parcial', 'Inadimplente'] }, dataPrevistaRecebimento: { gte: hoje } }, orderBy: { dataPrevistaRecebimento: 'asc' }, take: 12, select: { descricao: true, valor: true, dataPrevistaRecebimento: true, cliente: { select: { nome: true } } } }),
    ]);

    // Nomes p/ os tops por id (fornecedor/cliente).
    const fornIds = porFornecedor.map((g) => g.fornecedorId!).filter(Boolean);
    const cliIds = porCliente.map((g) => g.clienteId!).filter(Boolean);
    const [forns, clis] = await Promise.all([
      prisma.fornecedor.findMany({ where: { id: { in: fornIds } }, select: { id: true, nome: true } }),
      prisma.cliente.findMany({ where: { id: { in: cliIds } }, select: { id: true, nome: true } }),
    ]);
    const fornNome = new Map(forns.map((f) => [f.id, f.nome]));
    const cliNome = new Map(clis.map((c) => [c.id, c.nome]));

    const topBy = <T>(rows: T[], val: (t: T) => number, label: (t: T) => string, n = 10) =>
      rows.map((t) => ({ label: label(t), total: r2(val(t)) })).filter((x) => x.total > 0).sort((a, b) => b.total - a.total).slice(0, n);

    const diasAte = (d: Date) => Math.round((new Date(d).setHours(0, 0, 0, 0) - hoje.getTime()) / 86_400_000);
    const agenda = [
      ...proxDespesas.map((d) => ({ tipo: 'pagar' as const, descricao: d.descricao, parte: d.fornecedor?.nome ?? null, valor: Number(d.valor), data: d.dataPrevistaPagamento!, dias: diasAte(d.dataPrevistaPagamento!) })),
      ...proxReceitas.map((r) => ({ tipo: 'receber' as const, descricao: r.descricao, parte: r.cliente?.nome ?? null, valor: Number(r.valor), data: r.dataPrevistaRecebimento!, dias: diasAte(r.dataPrevistaRecebimento!) })),
    ].sort((a, b) => +new Date(a.data) - +new Date(b.data)).slice(0, 8);

    return reply.send({
      risco: {
        contasVencidas: vencidasPagar.length,
        valorVencido: r2(vencidasPagar.reduce((s, d) => s + Number(d.valor), 0)),
        recebimentosVencidos: vencidasReceber.length,
        valorAReceberVencido: r2(vencidasReceber.reduce((s, r) => s + Number(r.valor), 0)),
      },
      topClientes: topBy(porCliente, (g) => Number(g._sum.valor ?? 0), (g) => cliNome.get(g.clienteId!) ?? '—'),
      topFornecedores: topBy(porFornecedor, (g) => Number(g._sum.valor ?? 0), (g) => fornNome.get(g.fornecedorId!) ?? '—'),
      topCategorias: topBy(porCategoria, (g) => Number(g._sum.valor ?? 0), (g) => g.categoria),
      topCentrosCusto: topBy(porCentro, (g) => Number(g._sum.valor ?? 0), (g) => g.centroCusto ?? '—'),
      agenda,
    });
  });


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

    const [recLedger, recSimples, recProj, despLedger, despSimples, despProj] = await Promise.all([
      // REALIZADO via ledger (cada recebimento/pagamento na sua data)
      prisma.recebimentoReceita.findMany({ where: { data: { gte: inicio, lte: fim }, receita: { empresaId, deletedAt: null } }, select: { valor: true, data: true } }),
      // REALIZADO simples (Recebida sem ledger — caminho de quitação direta)
      prisma.receita.findMany({ where: { empresaId, deletedAt: null, status: 'Recebida', dataRecebimento: { gte: inicio, lte: fim }, recebimentos: { none: {} } }, select: { valor: true, dataRecebimento: true } }),
      // PROJETADO (saldo em aberto na data prevista)
      prisma.receita.findMany({ where: { empresaId, deletedAt: null, status: { in: ['Pendente', 'Parcial', 'Inadimplente'] }, dataPrevistaRecebimento: { gte: inicio, lte: fim } }, select: { valor: true, dataPrevistaRecebimento: true, recebimentos: { select: { valor: true } } } }),
      prisma.pagamentoDespesa.findMany({ where: { data: { gte: inicio, lte: fim }, despesa: { empresaId, deletedAt: null } }, select: { valor: true, juros: true, multa: true, desconto: true, data: true } }),
      prisma.despesa.findMany({ where: { empresaId, deletedAt: null, status: 'Pago', dataPagamento: { gte: inicio, lte: fim }, pagamentos: { none: {} } }, select: { valor: true, valorPago: true, dataPagamento: true } }),
      prisma.despesa.findMany({ where: { empresaId, deletedAt: null, status: { in: ['Pendente', 'Parcial', 'Atrasado'] }, dataPrevistaPagamento: { gte: inicio, lte: fim } }, select: { valor: true, dataPrevistaPagamento: true, pagamentos: { select: { valor: true } } } }),
    ]);

    const dias = new Map<string, { entradas: number; saidas: number }>();
    const add = (data: Date, campo: 'entradas' | 'saidas', v: number) => {
      const k = iso(data);
      const cur = dias.get(k) ?? { entradas: 0, saidas: 0 };
      cur[campo] = r2(cur[campo] + v);
      dias.set(k, cur);
    };

    let entradasRealizadas = 0, entradasPrevistas = 0, saidasRealizadas = 0, saidasPrevistas = 0;
    for (const x of recLedger) { const v = Number(x.valor); entradasRealizadas += v; add(x.data, 'entradas', v); }
    for (const r of recSimples) { const v = Number(r.valor); entradasRealizadas += v; add(r.dataRecebimento!, 'entradas', v); }
    for (const r of recProj) { const pago = r.recebimentos.reduce((s, x) => s + Number(x.valor), 0); const v = Math.max(0, Number(r.valor) - pago); if (v > 0) { entradasPrevistas += v; add(r.dataPrevistaRecebimento!, 'entradas', v); } }
    for (const p of despLedger) { const v = Number(p.valor) + Number(p.juros) + Number(p.multa) - Number(p.desconto); saidasRealizadas += v; add(p.data, 'saidas', v); }
    for (const d of despSimples) { const v = d.valorPago != null ? Number(d.valorPago) : Number(d.valor); saidasRealizadas += v; add(d.dataPagamento!, 'saidas', v); }
    for (const d of despProj) { const pago = d.pagamentos.reduce((s, x) => s + Number(x.valor), 0); const v = Math.max(0, Number(d.valor) - pago); if (v > 0) { saidasPrevistas += v; add(d.dataPrevistaPagamento!, 'saidas', v); } }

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
