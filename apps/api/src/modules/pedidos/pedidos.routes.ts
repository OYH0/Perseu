import type { FastifyPluginAsync } from 'fastify';
import { pedidoSchema, pedidoItensSchema, cancelarPedidoSchema, parseDataLocal } from '@perseu/shared';
import type { StatusPedido } from '@perseu/shared';
import { prisma } from '../../db/prisma.js';
import { type JwtPayload, podeAcessarEmpresa } from '../../middleware/auth.js';
import { escopoEmpresa, ehDev } from '../../middleware/auth.js';
import { proximoNumeroPedido, mudarStatus, editarItensPedido, cancelarPedido, PedidoError } from './pedidos.service.js';
import { registrarAuditoria } from '../audit/audit.service.js';

const pedidosRoutes: FastifyPluginAsync = async (app) => {
  // GET /pedidos/kpis?empresaId=
  app.get('/kpis', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { empresaId } = request.query as { empresaId: string };
    const user = request.user as JwtPayload;
    if (!podeAcessarEmpresa(user, empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }

    const hoje = new Date();
    hoje.setHours(0, 0, 0, 0);

    const [pendentes, processando, enviados, entregues, receitaAprovados, receitaHoje] = await Promise.all([
      prisma.pedido.count({ where: { empresaId, status: 'Pendente', deletedAt: null } }),
      prisma.pedido.count({ where: { empresaId, status: 'Processando', deletedAt: null } }),
      prisma.pedido.count({ where: { empresaId, status: 'Enviado', deletedAt: null } }),
      prisma.pedido.count({ where: { empresaId, status: 'Entregue', deletedAt: null } }),
      prisma.pedido.aggregate({
        where: { empresaId, status: { in: ['Aprovado', 'Processando', 'Enviado', 'Entregue'] }, deletedAt: null },
        _sum: { valorTotal: true },
      }),
      prisma.pedido.aggregate({
        where: { empresaId, data: { gte: hoje }, status: { in: ['Aprovado', 'Processando', 'Enviado', 'Entregue'] }, deletedAt: null },
        _sum: { valorTotal: true },
      }),
    ]);

    return reply.send({
      pendentes,
      processando,
      enviados,
      entregues,
      receitaTotalAprovados: r2(Number(receitaAprovados._sum.valorTotal ?? 0)),
      receitaHoje: r2(Number(receitaHoje._sum.valorTotal ?? 0)),
    });
  });

  // GET /pedidos?empresaId=&status=
  app.get('/', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const { empresaId, status, page = '1', pageSize = '50' } = request.query as Record<string, string>;

    if (empresaId && !podeAcessarEmpresa(user, empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }

    const p = parseInt(page);
    const ps = parseInt(pageSize);
    const where: NonNullable<Parameters<typeof prisma.pedido.findMany>[0]>['where'] = {
      deletedAt: null,
      empresaId: escopoEmpresa(user, empresaId),
      ...(status && status !== 'Todos' && { status }),
    };

    const [total, data] = await Promise.all([
      prisma.pedido.count({ where }),
      prisma.pedido.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (p - 1) * ps,
        take: ps,
        include: {
          itens: true,
          cliente: { select: { nome: true } },
          fornecedor: { select: { nome: true } },
        },
      }),
    ]);

    return reply.send({ data, total, page: p, pageSize: ps, totalPages: Math.ceil(total / ps) });
  });

  // GET /pedidos/:id
  app.get('/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const user = request.user as JwtPayload;
    const pedido = await prisma.pedido.findUnique({
      where: { id },
      include: { itens: true, cliente: true, fornecedor: true },
    });
    if (!pedido || pedido.deletedAt) return reply.code(404).send({ error: 'Pedido não encontrado' });
    if (!podeAcessarEmpresa(user, pedido.empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }
    return reply.send(pedido);
  });

  // POST /pedidos
  app.post('/', { onRequest: [app.authenticate] }, async (request, reply) => {
    const input = pedidoSchema.parse(request.body);
    const user = request.user as JwtPayload;

    if (!podeAcessarEmpresa(user, input.empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }

    const valorTotal = input.itens.reduce((s, it) => s + it.quantidade * it.precoUnitario, 0);
    const dataPedido = parseDataLocal(input.data);
    const numero = await proximoNumeroPedido(dataPedido);

    // Snapshot do nome do produto em cada item (para histórico/exibição).
    const produtos = await prisma.itemEstoque.findMany({
      where: { id: { in: input.itens.map((i) => i.produtoId) } },
      select: { id: true, nome: true },
    });
    const nomePorId = new Map(produtos.map((p) => [p.id, p.nome]));

    const pedido = await prisma.pedido.create({
      data: {
        empresaId: input.empresaId,
        numero,
        tipo: input.tipo,
        clienteId: input.clienteId ?? null,
        fornecedorId: input.fornecedorId ?? null,
        data: dataPedido,
        status: 'Rascunho',
        valorTotal,
        observacoes: input.observacoes,
        createdById: user.sub,
        itens: {
          create: input.itens.map((it) => ({
            produtoId: it.produtoId,
            produtoNome: nomePorId.get(it.produtoId) ?? '?',
            quantidade: it.quantidade,
            precoUnitario: it.precoUnitario,
            subtotal: it.quantidade * it.precoUnitario,
          })),
        },
        historico: {
          create: {
            evento: 'criado',
            descricao: `Pedido ${numero} criado (${input.tipo}, ${input.itens.length} item(ns))`,
            usuarioId: user.sub,
            usuarioEmail: user.email,
          },
        },
      },
      include: { itens: true },
    });

    await registrarAuditoria({
      req: request, acao: 'create', modulo: 'pedido', entidadeId: pedido.id,
      empresaId: input.empresaId, descricao: `Criou pedido ${numero}`, depois: { numero, tipo: input.tipo, valorTotal },
    });

    return reply.code(201).send(pedido);
  });

  // PATCH /pedidos/:id/status
  app.patch('/:id/status', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { status } = request.body as { status: StatusPedido };

    const pedido = await prisma.pedido.findUnique({ where: { id } });
    if (!pedido || pedido.deletedAt) return reply.code(404).send({ error: 'Pedido não encontrado' });

    const user = request.user as JwtPayload;
    if (!podeAcessarEmpresa(user, pedido.empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }

    try {
      await mudarStatus(id, status, { id: user.sub, email: user.email });
      const atualizado = await prisma.pedido.findUnique({ where: { id }, include: { itens: true } });
      return reply.send(atualizado);
    } catch (err) {
      if (err instanceof PedidoError) {
        return reply.code(err.statusCode).send({ error: err.message });
      }
      throw err;
    }
  });

  // PUT /pedidos/:id/itens — editar itens (só Rascunho/Pendente)
  app.put('/:id/itens', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const input = pedidoItensSchema.parse(request.body);
    const user = request.user as JwtPayload;

    const pedido = await prisma.pedido.findUnique({ where: { id } });
    if (!pedido || pedido.deletedAt) return reply.code(404).send({ error: 'Pedido não encontrado' });
    if (!podeAcessarEmpresa(user, pedido.empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }

    try {
      await editarItensPedido(id, input.itens, { id: user.sub, email: user.email });
      const atualizado = await prisma.pedido.findUnique({ where: { id }, include: { itens: true } });
      await registrarAuditoria({
        req: request, acao: 'update', modulo: 'pedido', entidadeId: id,
        empresaId: pedido.empresaId, descricao: `Editou itens do pedido ${pedido.numero}`,
      });
      return reply.send(atualizado);
    } catch (err) {
      if (err instanceof PedidoError) return reply.code(err.statusCode).send({ error: err.message });
      throw err;
    }
  });

  // POST /pedidos/:id/cancelar — cancela e estorna estoque se entregue
  app.post('/:id/cancelar', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { motivo } = cancelarPedidoSchema.parse(request.body ?? {});
    const user = request.user as JwtPayload;
    if (user.papel === 'staff') return reply.code(403).send({ error: 'Ação requer papel Admin ou Master' });

    const pedido = await prisma.pedido.findUnique({ where: { id } });
    if (!pedido || pedido.deletedAt) return reply.code(404).send({ error: 'Pedido não encontrado' });
    if (!podeAcessarEmpresa(user, pedido.empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }

    try {
      await cancelarPedido(id, motivo, { id: user.sub, email: user.email });
      const atualizado = await prisma.pedido.findUnique({ where: { id }, include: { itens: true } });
      await registrarAuditoria({
        req: request, acao: 'delete', modulo: 'pedido', entidadeId: id,
        empresaId: pedido.empresaId, descricao: `Cancelou pedido ${pedido.numero}${motivo ? ` — ${motivo}` : ''}`,
      });
      return reply.send(atualizado);
    } catch (err) {
      if (err instanceof PedidoError) return reply.code(err.statusCode).send({ error: err.message });
      throw err;
    }
  });

  // GET /pedidos/:id/historico — linha do tempo do pedido
  app.get('/:id/historico', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const pedido = await prisma.pedido.findUnique({ where: { id }, select: { empresaId: true } });
    if (!pedido) return reply.code(404).send({ error: 'Pedido não encontrado' });
    if (!podeAcessarEmpresa(request.user as JwtPayload, pedido.empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }
    const historico = await prisma.pedidoHistorico.findMany({
      where: { pedidoId: id },
      orderBy: { createdAt: 'desc' },
    });
    return reply.send(historico);
  });

  // GET /pedidos/:id/rastreabilidade — Documento Único de Origem da VENDA:
  // Venda(PDV) → Pedido → Estoque (baixa) → Receita → Recebimento → Fluxo.
  app.get('/:id/rastreabilidade', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const user = request.user as JwtPayload;
    const pedido = await prisma.pedido.findUnique({ where: { id } });
    if (!pedido || pedido.deletedAt) return reply.code(404).send({ error: 'Pedido não encontrado' });
    if (!ehDev(user) && !user.empresaIds.includes(pedido.empresaId)) return reply.code(403).send({ error: 'Acesso não autorizado' });

    const movimentacoes = await prisma.movimentacaoEstoque.findMany({
      where: { pedidoId: pedido.id, motivo: 'venda' },
      orderBy: { data: 'asc' },
      select: { id: true, quantidade: true, custoUnitario: true, data: true, item: { select: { nome: true } } },
    });
    const receitas = pedido.origemVendaId
      ? await prisma.receita.findMany({
          where: { origemVendaId: pedido.origemVendaId, empresaId: pedido.empresaId, deletedAt: null },
          select: { id: true, descricao: true, valor: true, status: true, data: true, dataRecebimento: true, dataPrevistaRecebimento: true },
        })
      : [];

    const ehVendaPdv = !!pedido.origemVendaId;
    const noFluxo = receitas.filter((r) => r.dataRecebimento != null || r.dataPrevistaRecebimento != null).length;

    const etapas = [
      { etapa: ehVendaPdv ? 'Venda (PDV)' : 'Origem', ok: true, detalhe: ehVendaPdv ? `Venda #${pedido.origemVendaId!.slice(0, 8)}` : `Pedido ${pedido.numero}` },
      { etapa: 'Pedido', ok: true, detalhe: `${pedido.numero} (${pedido.status})` },
      { etapa: 'Estoque', ok: movimentacoes.length > 0, detalhe: `${movimentacoes.length} baixa(s) de estoque` },
      { etapa: 'Financeiro', ok: receitas.length > 0, detalhe: `${receitas.length} receita(s)` },
      { etapa: 'Fluxo de Caixa', ok: noFluxo > 0, detalhe: noFluxo > 0 ? `${noFluxo} no fluxo` : 'Sem data no fluxo' },
    ];

    return reply.send({
      origem: { tipo: ehVendaPdv ? 'VendaPDV' : 'Pedido', pedidoId: pedido.id, numero: pedido.numero, origemVendaId: pedido.origemVendaId, status: pedido.status, valorTotal: Number(pedido.valorTotal) },
      etapas,
      movimentacoes: movimentacoes.map((m) => ({ id: m.id, produto: m.item?.nome ?? '', quantidade: Number(m.quantidade), custoUnitario: Number(m.custoUnitario), data: m.data })),
      receitas: receitas.map((r) => ({ ...r, valor: Number(r.valor) })),
      totais: { receitas: receitas.reduce((s, r) => s + Number(r.valor), 0), noFluxo },
    });
  });

  // DELETE /pedidos/:id
  app.delete('/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const user = request.user as JwtPayload;
    if (user.papel === 'staff') return reply.code(403).send({ error: 'Ação requer papel Admin ou Master' });
    const pedido = await prisma.pedido.findUnique({ where: { id } });
    if (!pedido || pedido.deletedAt) return reply.code(404).send({ error: 'Pedido não encontrado' });
    if (!podeAcessarEmpresa(user, pedido.empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }
    // Pedido ENTREGUE já mexeu em estoque e financeiro: some das listas e dos KPIs sem
    // estornar nada — o estoque baixado e a conta a pagar continuam. Quem cancela é
    // POST /pedidos/:id/cancelar, que faz o estorno pelo ledger.
    if (pedido.status === 'Entregue') {
      return reply.code(409).send({
        error: 'Pedido entregue não se exclui: use o cancelamento, que estorna estoque e financeiro.',
        code: 'use_cancelamento',
      });
    }
    await prisma.pedido.update({ where: { id }, data: { deletedAt: new Date() } });
    return reply.send({ ok: true });
  });
};

function r2(n: number) {
  return Math.round(n * 100) / 100;
}

export default pedidosRoutes;
