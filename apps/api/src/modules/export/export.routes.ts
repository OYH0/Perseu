import type { FastifyPluginAsync } from 'fastify';
import { prisma } from '../../db/prisma.js';
import { escopoEmpresa, type JwtPayload } from '../../middleware/auth.js';
import { gerarPdfTabela, brl } from './pdf.helpers.js';

const exportRoutes: FastifyPluginAsync = async (app) => {
  // GET /export/despesas.pdf?empresaId=&status=&categoria=
  app.get('/despesas.pdf', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const { empresaId, status, categoria, busca } = request.query as Record<string, string>;
    if (user.papel !== 'master' && empresaId && !user.empresaIds.includes(empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }

    const empresa = empresaId
      ? await prisma.empresa.findUnique({ where: { id: empresaId }, select: { nome: true } })
      : null;

    const despesas = await prisma.despesa.findMany({
      where: {
        deletedAt: null,
        empresaId: escopoEmpresa(user, empresaId),
        ...(status && status !== 'Todas' && { status }),
        ...(categoria && { categoria }),
        ...(busca && busca.length >= 2 && { descricao: { contains: busca, mode: 'insensitive' as const } }),
      },
      orderBy: { dataVencimento: 'desc' },
      take: 1000,
    });

    const usuario = await prisma.usuario.findUnique({ where: { id: user.sub }, select: { nome: true } });

    const stream = gerarPdfTabela(
      {
        titulo: 'Relatório de Despesas',
        modulo: 'Financeiro › Despesas',
        empresa: empresa?.nome,
        geradoPor: usuario?.nome ?? user.email,
        filtros: { status, categoria, busca },
      },
      {
        headers: ['Data', 'Descrição', 'Categoria', 'NF', 'Status', 'Valor'],
        alignment: ['left', 'left', 'left', 'left', 'left', 'right'],
        rows: despesas.map((d) => ({
          cols: [
            d.dataVencimento.toISOString().slice(0, 10).split('-').reverse().join('/'),
            d.descricao,
            d.categoria,
            d.numeronf ?? '—',
            d.status,
            brl(Number(d.valor)),
          ],
        })),
      },
    );

    return reply
      .header('content-type', 'application/pdf')
      .header('content-disposition', `attachment; filename="despesas-${Date.now()}.pdf"`)
      .send(stream);
  });

  // GET /export/receitas.pdf?empresaId=&status=&busca=
  app.get('/receitas.pdf', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const { empresaId, status, busca } = request.query as Record<string, string>;
    if (user.papel !== 'master' && empresaId && !user.empresaIds.includes(empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }
    const empresa = empresaId
      ? await prisma.empresa.findUnique({ where: { id: empresaId }, select: { nome: true } })
      : null;
    const receitas = await prisma.receita.findMany({
      where: {
        deletedAt: null,
        empresaId: escopoEmpresa(user, empresaId),
        ...(status && status !== 'Todas' && { status }),
        ...(busca && busca.length >= 2 && { descricao: { contains: busca, mode: 'insensitive' as const } }),
      },
      orderBy: { data: 'desc' },
      take: 1000,
      include: { cliente: { select: { nome: true } } },
    });
    const usuario = await prisma.usuario.findUnique({ where: { id: user.sub }, select: { nome: true } });

    const stream = gerarPdfTabela(
      {
        titulo: 'Relatório de Receitas',
        modulo: 'Financeiro › Receitas',
        empresa: empresa?.nome,
        geradoPor: usuario?.nome ?? user.email,
        filtros: { status, busca },
      },
      {
        headers: ['Data', 'Descrição', 'Cliente', 'Categoria', 'Status', 'Valor'],
        alignment: ['left', 'left', 'left', 'left', 'left', 'right'],
        rows: receitas.map((r) => ({
          cols: [
            r.data.toISOString().slice(0, 10).split('-').reverse().join('/'),
            r.descricao,
            r.cliente?.nome ?? '—',
            r.categoria,
            r.status,
            brl(Number(r.valor)),
          ],
        })),
      },
    );

    return reply
      .header('content-type', 'application/pdf')
      .header('content-disposition', `attachment; filename="receitas-${Date.now()}.pdf"`)
      .send(stream);
  });

  // GET /export/pedidos.pdf?empresaId=&status=
  app.get('/pedidos.pdf', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const { empresaId, status } = request.query as Record<string, string>;
    if (user.papel !== 'master' && empresaId && !user.empresaIds.includes(empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }

    const empresa = empresaId
      ? await prisma.empresa.findUnique({ where: { id: empresaId }, select: { nome: true } })
      : null;

    const pedidos = await prisma.pedido.findMany({
      where: {
        deletedAt: null,
        empresaId: escopoEmpresa(user, empresaId),
        ...(status && status !== 'Todos' && { status }),
      },
      orderBy: { createdAt: 'desc' },
      take: 1000,
      include: { cliente: { select: { nome: true } }, fornecedor: { select: { nome: true } } },
    });

    const usuario = await prisma.usuario.findUnique({ where: { id: user.sub }, select: { nome: true } });

    const stream = gerarPdfTabela(
      {
        titulo: 'Relatório de Pedidos',
        modulo: 'Estoque › Pedidos',
        empresa: empresa?.nome,
        geradoPor: usuario?.nome ?? user.email,
        filtros: { status },
      },
      {
        headers: ['Número', 'Tipo', 'Parte', 'Data', 'Status', 'Pagamento', 'Total'],
        alignment: ['left', 'left', 'left', 'left', 'left', 'left', 'right'],
        rows: pedidos.map((p) => ({
          cols: [
            p.numero,
            p.tipo,
            p.cliente?.nome ?? p.fornecedor?.nome ?? '—',
            p.data.toISOString().slice(0, 10).split('-').reverse().join('/'),
            p.status,
            p.pagamento,
            p.tipo === 'Transferência' ? '—' : brl(Number(p.valorTotal)),
          ],
        })),
      },
    );

    return reply
      .header('content-type', 'application/pdf')
      .header('content-disposition', `attachment; filename="pedidos-${Date.now()}.pdf"`)
      .send(stream);
  });

  // GET /export/relatorios.pdf?empresaId=&periodo=
  app.get('/relatorios.pdf', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const { empresaId, periodo = 'mes' } = request.query as Record<string, string>;
    if (user.papel !== 'master' && empresaId && !user.empresaIds.includes(empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }

    // Reusa o handler interno do relatorios via fetch HTTP? Simples: chama o prisma direto
    // mas pra evitar duplicação, faz uma chamada interna ao próprio app.
    const inner = await app.inject({
      method: 'GET',
      url: `/relatorios/consolidado?empresaId=${empresaId}&periodo=${periodo}&grupo=${empresaId ? 'false' : 'true'}`,
      headers: { authorization: request.headers['authorization'] ?? '' },
    });
    if (inner.statusCode !== 200) {
      return reply.code(inner.statusCode).send(inner.json());
    }
    const data = inner.json() as {
      kpis: { totalReceitas: number; totalDespesas: number; lucroLiquido: number; margemPct: number };
      indicadores: { saldoPeriodo: number; totalRecebido: number; totalPago: number; aReceber: number; aPagar: number; roiEstimadoPct: number };
      distribuicaoDespesas: { categoria: string; valor: number; percentual: number }[];
    };

    const usuario = await prisma.usuario.findUnique({ where: { id: user.sub }, select: { nome: true } });

    const stream = gerarPdfTabela(
      {
        titulo: `Relatório Financeiro (${periodo})`,
        modulo: 'Financeiro › Relatórios',
        geradoPor: usuario?.nome ?? user.email,
        filtros: { periodo },
      },
      {
        headers: ['Indicador', 'Valor'],
        alignment: ['left', 'right'],
        rows: [
          { cols: ['Total Receitas', brl(data.kpis.totalReceitas)] },
          { cols: ['Total Despesas', brl(data.kpis.totalDespesas)] },
          { cols: ['Lucro Líquido', brl(data.kpis.lucroLiquido)] },
          { cols: ['Margem (%)', `${data.kpis.margemPct.toFixed(1)}%`] },
          { cols: ['Saldo do Período', brl(data.indicadores.saldoPeriodo)] },
          { cols: ['Total Recebido', brl(data.indicadores.totalRecebido)] },
          { cols: ['Total Pago', brl(data.indicadores.totalPago)] },
          { cols: ['A Receber', brl(data.indicadores.aReceber)] },
          { cols: ['A Pagar', brl(data.indicadores.aPagar)] },
          { cols: ['ROI estimado (%)', `${data.indicadores.roiEstimadoPct.toFixed(1)}%`] },
          ...data.distribuicaoDespesas.map((d) => ({
            cols: [`Despesas › ${d.categoria}`, `${brl(d.valor)} (${d.percentual}%)`],
          })),
        ],
      },
    );

    return reply
      .header('content-type', 'application/pdf')
      .header('content-disposition', `attachment; filename="relatorio-${periodo}-${Date.now()}.pdf"`)
      .send(stream);
  });
};

export default exportRoutes;
