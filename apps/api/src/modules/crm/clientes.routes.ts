import type { FastifyPluginAsync } from 'fastify';
import { clienteSchema } from '@perseu/shared';
import { prisma } from '../../db/prisma.js';
import { type JwtPayload, podeAcessarEmpresa } from '../../middleware/auth.js';
import { escopoEmpresa } from '../../middleware/auth.js';
import { publicarClienteUpsert, clienteUpsertDe } from '../../eventos/publisher.js';

const ATIVOS_DIAS = 90;

const clientesRoutes: FastifyPluginAsync = async (app) => {
  // GET /clientes/kpis?empresaId=
  app.get('/kpis', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { empresaId } = request.query as { empresaId: string };
    const user = request.user as JwtPayload;
    if (!podeAcessarEmpresa(user, empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }

    const noventaDiasAtras = new Date(Date.now() - ATIVOS_DIAS * 86_400_000);

    const clientes = await prisma.cliente.findMany({
      where: { empresaId, deletedAt: null },
      include: {
        pedidos: {
          where: {
            tipo: 'Venda',
            deletedAt: null,
            status: { in: ['Aprovado', 'Processando', 'Enviado', 'Entregue'] },
          },
          select: { valorTotal: true, createdAt: true },
        },
      },
    });

    let pf = 0,
      pj = 0,
      ativos = 0,
      somaTickets = 0,
      qtdComCompra = 0;

    for (const c of clientes) {
      if (c.segmento === 'PF') pf++;
      else pj++;
      if (c.pedidos.some((p) => p.createdAt >= noventaDiasAtras)) ativos++;
      if (c.pedidos.length > 0) {
        const soma = c.pedidos.reduce((s, p) => s + Number(p.valorTotal), 0);
        somaTickets += soma / c.pedidos.length;
        qtdComCompra++;
      }
    }

    return reply.send({
      total: clientes.length,
      ativos,
      pf,
      pj,
      ticketMedio: qtdComCompra > 0 ? Math.round((somaTickets / qtdComCompra) * 100) / 100 : 0,
    });
  });

  // GET /clientes?empresaId=&busca=&segmento=
  app.get('/', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const { empresaId, busca, segmento, page = '1', pageSize = '50' } = request.query as Record<string, string>;

    if (empresaId && !podeAcessarEmpresa(user, empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }

    const p = parseInt(page);
    const ps = parseInt(pageSize);
    const where: NonNullable<Parameters<typeof prisma.cliente.findMany>[0]>['where'] = {
      deletedAt: null,
      empresaId: escopoEmpresa(user, empresaId),
      ...(segmento && segmento !== 'Todos' && { segmento }),
      ...(busca && busca.length >= 2 && {
        OR: [
          { nome: { contains: busca, mode: 'insensitive' as const } },
          { email: { contains: busca, mode: 'insensitive' as const } },
        ],
      }),
    };

    const [total, clientes] = await Promise.all([
      prisma.cliente.count({ where }),
      prisma.cliente.findMany({
        where,
        orderBy: { nome: 'asc' },
        skip: (p - 1) * ps,
        take: ps,
        include: {
          pedidos: {
            where: { tipo: 'Venda', deletedAt: null, status: { in: ['Aprovado', 'Processando', 'Enviado', 'Entregue'] } },
            orderBy: { createdAt: 'desc' },
            select: { valorTotal: true, createdAt: true },
          },
        },
      }),
    ]);

    const data = clientes.map((c) => {
      const compras = c.pedidos;
      const totalCompras = compras.reduce((s, p) => s + Number(p.valorTotal), 0);
      const ticketMedio = compras.length > 0 ? Math.round((totalCompras / compras.length) * 100) / 100 : 0;
      const ultimaCompra = compras[0]?.createdAt?.toISOString().slice(0, 10) ?? null;
      const { pedidos, ...resto } = c;
      void pedidos;
      return { ...resto, ticketMedio, ultimaCompra, totalCompras: Math.round(totalCompras * 100) / 100 };
    });

    return reply.send({ data, total, page: p, pageSize: ps, totalPages: Math.ceil(total / ps) });
  });

  // POST /clientes
  app.post('/', { onRequest: [app.authenticate] }, async (request, reply) => {
    const input = clienteSchema.parse(request.body);
    const user = request.user as JwtPayload;
    if (!podeAcessarEmpresa(user, input.empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }
    const cliente = await prisma.cliente.create({ data: { ...input, cpfCnpj: input.cpfCnpj ? (input.cpfCnpj.replace(/\D/g, '') || null) : input.cpfCnpj } });
    void publicarClienteUpsert(clienteUpsertDe(cliente));
    return reply.code(201).send(cliente);
  });

  // PUT /clientes/:id
  app.put('/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
        // ADR-009: `empresaId` é IMUTÁVEL no update. Os schemas aceitam o campo (o POST
    // precisa dele) e o `...input` derramava no Prisma, que reatribui o escalar — um
    // master movia despesa/cliente/item para a empresa de OUTRO tenant com status 200.
    // Mesmo padrão que oportunidades.routes.ts já aplicava.
    const { empresaId: _imutavel, ...input } = clienteSchema.partial().parse(request.body);
    void _imutavel;
    const cliente = await prisma.cliente.findUnique({ where: { id } });
    if (!cliente || cliente.deletedAt) return reply.code(404).send({ error: 'Cliente não encontrado' });
    const user = request.user as JwtPayload;
    if (!podeAcessarEmpresa(user, cliente.empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }
    const updated = await prisma.cliente.update({ where: { id }, data: { ...input, ...(input.cpfCnpj !== undefined && { cpfCnpj: input.cpfCnpj ? (input.cpfCnpj.replace(/\D/g, '') || null) : input.cpfCnpj }) } });
    void publicarClienteUpsert(clienteUpsertDe(updated));
    return reply.send(updated);
  });

  // DELETE /clientes/:id
  app.delete('/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const user = request.user as JwtPayload;
    if (user.papel === 'staff') return reply.code(403).send({ error: 'Ação requer papel Admin ou Master' });
    const cliente = await prisma.cliente.findUnique({ where: { id } });
    if (!cliente || cliente.deletedAt) return reply.code(404).send({ error: 'Cliente não encontrado' });
    if (!podeAcessarEmpresa(user, cliente.empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }
    await prisma.cliente.update({ where: { id }, data: { deletedAt: new Date() } });
    return reply.send({ ok: true });
  });
};

export default clientesRoutes;
