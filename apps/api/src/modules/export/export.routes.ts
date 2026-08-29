import type { FastifyPluginAsync } from 'fastify';
import { prisma } from '../../db/prisma.js';
import { escopoEmpresa, requireModulo, type JwtPayload, podeAcessarEmpresa } from '../../middleware/auth.js';
import { gerarPdfTabela, brl } from './pdf.helpers.js';

/**
 * RBAC por rota, e não por plugin.
 *
 * `/export` atende CINCO módulos (financeiro, pedidos, crm, rh, estoque), então o
 * `comModulo` do server.ts — que aplica um módulo ao plugin inteiro — não serve:
 * travar tudo em `financeiro` bloquearia quem só tem CRM. Sem gate nenhum, porém,
 * um usuário sem acesso a financeiro exportava as despesas em PDF (dívida Média
 * conhecida; as rotas de RH e inventário adicionadas agora tornavam isso pior,
 * porque expõem salário e custo de estoque).
 *
 * Fica a ação padrão do método (GET → `visualizar`): quem já pode VER o dado pode
 * exportá-lo. Distinguir `exportar` como ação própria depende de a matriz da UI
 * passar a concedê-la — hoje não concede, e enforcá-la aqui tiraria a exportação
 * de todo mundo que não é master (é a dívida Baixa registrada no CLAUDE.md §14).
 */
const exportRoutes: FastifyPluginAsync = async (app) => {
  // GET /export/despesas.pdf?empresaId=&status=&categoria=
  app.get('/despesas.pdf', { onRequest: [app.authenticate], preHandler: [requireModulo('financeiro')] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const { empresaId, status, categoria, busca } = request.query as Record<string, string>;
    if (empresaId && !podeAcessarEmpresa(user, empresaId)) {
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
  app.get('/receitas.pdf', { onRequest: [app.authenticate], preHandler: [requireModulo('financeiro')] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const { empresaId, status, busca } = request.query as Record<string, string>;
    if (empresaId && !podeAcessarEmpresa(user, empresaId)) {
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
  app.get('/pedidos.pdf', { onRequest: [app.authenticate], preHandler: [requireModulo('pedidos')] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const { empresaId, status } = request.query as Record<string, string>;
    if (empresaId && !podeAcessarEmpresa(user, empresaId)) {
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
  app.get('/relatorios.pdf', { onRequest: [app.authenticate], preHandler: [requireModulo('financeiro')] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const { empresaId, periodo = 'mes' } = request.query as Record<string, string>;
    if (empresaId && !podeAcessarEmpresa(user, empresaId)) {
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

  /* ── Cadastros e estoque ──────────────────────────────────────────────────
   * Existiam botões "Exportar" em Clientes, Fornecedores, RH e Inventário sem
   * rota por trás — pareciam clicáveis e não faziam nada. Estas são as rotas.
   */

  // GET /export/clientes.pdf?empresaId=&busca=
  app.get('/clientes.pdf', { onRequest: [app.authenticate], preHandler: [requireModulo('crm')] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const { empresaId, busca } = request.query as Record<string, string>;
    if (empresaId && !podeAcessarEmpresa(user, empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }
    const empresa = empresaId ? await prisma.empresa.findUnique({ where: { id: empresaId }, select: { nome: true } }) : null;
    const clientes = await prisma.cliente.findMany({
      where: {
        deletedAt: null,
        empresaId: escopoEmpresa(user, empresaId),
        ...(busca && busca.length >= 2 && { nome: { contains: busca, mode: 'insensitive' as const } }),
      },
      orderBy: { nome: 'asc' },
      take: 1000,
    });
    const usuario = await prisma.usuario.findUnique({ where: { id: user.sub }, select: { nome: true } });

    const stream = gerarPdfTabela(
      { titulo: 'Clientes', modulo: 'CRM › Clientes', empresa: empresa?.nome, geradoPor: usuario?.nome ?? user.email, filtros: { busca } },
      {
        headers: ['Nome', 'Segmento', 'CPF/CNPJ', 'Telefone', 'E-mail'],
        alignment: ['left', 'left', 'left', 'left', 'left'],
        rows: clientes.map((c) => ({ cols: [c.nome, c.segmento ?? '—', c.cpfCnpj ?? '—', c.telefone ?? '—', c.email ?? '—'] })),
      },
    );
    return reply
      .header('content-type', 'application/pdf')
      .header('content-disposition', `attachment; filename="clientes-${Date.now()}.pdf"`)
      .send(stream);
  });

  // GET /export/fornecedores.pdf?empresaId=&busca=
  app.get('/fornecedores.pdf', { onRequest: [app.authenticate], preHandler: [requireModulo('crm')] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const { empresaId, busca } = request.query as Record<string, string>;
    if (empresaId && !podeAcessarEmpresa(user, empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }
    const empresa = empresaId ? await prisma.empresa.findUnique({ where: { id: empresaId }, select: { nome: true } }) : null;
    const fornecedores = await prisma.fornecedor.findMany({
      where: {
        deletedAt: null,
        empresaId: escopoEmpresa(user, empresaId),
        ...(busca && busca.length >= 2 && { nome: { contains: busca, mode: 'insensitive' as const } }),
      },
      orderBy: { nome: 'asc' },
      take: 1000,
    });
    const usuario = await prisma.usuario.findUnique({ where: { id: user.sub }, select: { nome: true } });

    const stream = gerarPdfTabela(
      { titulo: 'Fornecedores', modulo: 'CRM › Fornecedores', empresa: empresa?.nome, geradoPor: usuario?.nome ?? user.email, filtros: { busca } },
      {
        headers: ['Nome', 'Categoria', 'CNPJ', 'Telefone', 'E-mail'],
        alignment: ['left', 'left', 'left', 'left', 'left'],
        rows: fornecedores.map((f) => ({ cols: [f.nome, f.categoria ?? '—', f.cnpj ?? '—', f.telefone ?? '—', f.email ?? '—'] })),
      },
    );
    return reply
      .header('content-type', 'application/pdf')
      .header('content-disposition', `attachment; filename="fornecedores-${Date.now()}.pdf"`)
      .send(stream);
  });

  // GET /export/rh.pdf?empresaId= — folha (salários são dado sensível: só quem
  // já pode ver RH chega aqui, garantido pelo comModulo('rh') no server.ts).
  app.get('/rh.pdf', { onRequest: [app.authenticate], preHandler: [requireModulo('rh')] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const { empresaId } = request.query as Record<string, string>;
    if (empresaId && !podeAcessarEmpresa(user, empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }
    const empresa = empresaId ? await prisma.empresa.findUnique({ where: { id: empresaId }, select: { nome: true } }) : null;
    const funcionarios = await prisma.funcionario.findMany({
      where: { deletedAt: null, empresaId: escopoEmpresa(user, empresaId) },
      orderBy: { nome: 'asc' },
      take: 1000,
    });
    const usuario = await prisma.usuario.findUnique({ where: { id: user.sub }, select: { nome: true } });
    const total = funcionarios.filter((f) => f.status === 'Ativo').reduce((s, f) => s + Number(f.salario), 0);

    const stream = gerarPdfTabela(
      { titulo: 'Folha de pagamento', modulo: 'RH › Equipe', empresa: empresa?.nome, geradoPor: usuario?.nome ?? user.email },
      {
        headers: ['Nome', 'Cargo', 'Status', 'Admissão', 'Salário'],
        alignment: ['left', 'left', 'left', 'left', 'right'],
        rows: [
          ...funcionarios.map((f) => ({
            cols: [
              f.nome, f.cargo, f.status,
              f.dataAdmissao.toISOString().slice(0, 10).split('-').reverse().join('/'),
              brl(Number(f.salario)),
            ],
          })),
          { cols: ['TOTAL (ativos)', '', '', '', brl(total)] },
        ],
      },
    );
    return reply
      .header('content-type', 'application/pdf')
      .header('content-disposition', `attachment; filename="folha-${Date.now()}.pdf"`)
      .send(stream);
  });

  // GET /export/inventario.pdf?empresaId= — saldo por item, com o mínimo ao lado.
  app.get('/inventario.pdf', { onRequest: [app.authenticate], preHandler: [requireModulo('estoque')] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const { empresaId } = request.query as Record<string, string>;
    if (empresaId && !podeAcessarEmpresa(user, empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }
    const empresa = empresaId ? await prisma.empresa.findUnique({ where: { id: empresaId }, select: { nome: true } }) : null;
    const itens = await prisma.itemEstoque.findMany({
      where: { deletedAt: null, empresaId: escopoEmpresa(user, empresaId) },
      orderBy: [{ tipoEstoque: 'asc' }, { nome: 'asc' }],
      take: 2000,
    });
    const usuario = await prisma.usuario.findUnique({ where: { id: user.sub }, select: { nome: true } });
    const valorTotal = itens.reduce((s, i) => s + Number(i.quantidadeAtual) * Number(i.custoUnitario), 0);

    const stream = gerarPdfTabela(
      { titulo: 'Inventário', modulo: 'Estoque › Inventário', empresa: empresa?.nome, geradoPor: usuario?.nome ?? user.email },
      {
        headers: ['Item', 'Tipo', 'Un.', 'Saldo', 'Mínimo', 'Custo méd.', 'Total'],
        alignment: ['left', 'left', 'left', 'right', 'right', 'right', 'right'],
        rows: [
          ...itens.map((i) => ({
            cols: [
              i.nome, i.tipoEstoque, i.unidadeMedida ?? '—',
              String(Number(i.quantidadeAtual)),
              String(Number(i.quantidadeMinima)),
              brl(Number(i.custoUnitario)),
              brl(Number(i.quantidadeAtual) * Number(i.custoUnitario)),
            ],
          })),
          { cols: ['TOTAL', '', '', '', '', '', brl(valorTotal)] },
        ],
      },
    );
    return reply
      .header('content-type', 'application/pdf')
      .header('content-disposition', `attachment; filename="inventario-${Date.now()}.pdf"`)
      .send(stream);
  });
};

export default exportRoutes;
