import type { FastifyPluginAsync } from 'fastify';
import { fornecedorSchema } from '@perseu/shared';
import { prisma } from '../../db/prisma.js';
import { type JwtPayload, podeAcessarEmpresa } from '../../middleware/auth.js';
import { escopoEmpresa } from '../../middleware/auth.js';

// Score: A = sem atrasos + volume >= 50k; B = volume 10-50k; C = histórico ruim ou < 10k
function calcularScore(volume: number, temAtrasos: boolean): 'Crédito A' | 'Crédito B' | 'Crédito C' {
  if (temAtrasos || volume < 10_000) return 'Crédito C';
  if (volume >= 50_000) return 'Crédito A';
  return 'Crédito B';
}

const fornecedoresRoutes: FastifyPluginAsync = async (app) => {
  // GET /fornecedores/kpis?empresaId=
  app.get('/kpis', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { empresaId } = request.query as { empresaId: string };
    const user = request.user as JwtPayload;
    if (!podeAcessarEmpresa(user, empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }

    const trintaDiasAtras = new Date(Date.now() - 30 * 86_400_000);

    const fornecedores = await prisma.fornecedor.findMany({
      where: { empresaId, deletedAt: null },
      include: {
        pedidos: {
          where: { tipo: 'Compra', deletedAt: null, createdAt: { gte: trintaDiasAtras } },
          select: { valorTotal: true, status: true },
        },
      },
    });

    const categorias = new Set<string>();
    let volume30dTotal = 0;
    let creditoA = 0;

    for (const f of fornecedores) {
      categorias.add(f.categoria);
      const volume = f.pedidos.reduce((s, p) => s + Number(p.valorTotal), 0);
      volume30dTotal += volume;
      const temAtrasos = f.pedidos.some((p) => p.status === 'Cancelado');
      if (calcularScore(volume, temAtrasos) === 'Crédito A') creditoA++;
    }

    return reply.send({
      total: fornecedores.length,
      volume30d: Math.round(volume30dTotal * 100) / 100,
      creditoA,
      categorias: categorias.size,
    });
  });

  // GET /fornecedores?empresaId=&busca=&categoria=
  app.get('/', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const { empresaId, busca, categoria, page = '1', pageSize = '50' } = request.query as Record<string, string>;

    if (empresaId && !podeAcessarEmpresa(user, empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }

    const p = parseInt(page);
    const ps = parseInt(pageSize);
    const trintaDiasAtras = new Date(Date.now() - 30 * 86_400_000);

    const where: NonNullable<Parameters<typeof prisma.fornecedor.findMany>[0]>['where'] = {
      deletedAt: null,
      empresaId: escopoEmpresa(user, empresaId),
      ...(categoria && categoria !== 'Todas' && { categoria }),
      ...(busca && busca.length >= 2 && { nome: { contains: busca, mode: 'insensitive' as const } }),
    };

    const [total, fornecedores] = await Promise.all([
      prisma.fornecedor.count({ where }),
      prisma.fornecedor.findMany({
        where,
        orderBy: { nome: 'asc' },
        skip: (p - 1) * ps,
        take: ps,
        include: {
          pedidos: {
            where: { tipo: 'Compra', deletedAt: null },
            orderBy: { createdAt: 'desc' },
            select: { valorTotal: true, status: true, createdAt: true },
            take: 30,
          },
        },
      }),
    ]);

    const data = fornecedores.map((f) => {
      const recentes = f.pedidos.filter((p) => p.createdAt >= trintaDiasAtras);
      const volume30d = recentes.reduce((s, p) => s + Number(p.valorTotal), 0);
      const temAtrasos = f.pedidos.some((p) => p.status === 'Cancelado');
      const ultimoPedido = f.pedidos[0]?.createdAt?.toISOString().slice(0, 10) ?? null;
      const { pedidos, ...resto } = f;
      void pedidos;
      return {
        ...resto,
        volume30d: Math.round(volume30d * 100) / 100,
        score: calcularScore(volume30d, temAtrasos),
        ultimoPedido,
      };
    });

    return reply.send({ data, total, page: p, pageSize: ps, totalPages: Math.ceil(total / ps) });
  });

  // POST /fornecedores
  app.post('/', { onRequest: [app.authenticate] }, async (request, reply) => {
    const input = fornecedorSchema.parse(request.body);
    const user = request.user as JwtPayload;
    if (!podeAcessarEmpresa(user, input.empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }
    const fornecedor = await prisma.fornecedor.create({ data: input });
    return reply.code(201).send(fornecedor);
  });

  // PUT /fornecedores/:id
  app.put('/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
        // ADR-009: `empresaId` é IMUTÁVEL no update. Os schemas aceitam o campo (o POST
    // precisa dele) e o `...input` derramava no Prisma, que reatribui o escalar — um
    // master movia despesa/cliente/item para a empresa de OUTRO tenant com status 200.
    // Mesmo padrão que oportunidades.routes.ts já aplicava.
    const { empresaId: _imutavel, ...input } = fornecedorSchema.partial().parse(request.body);
    void _imutavel;
    const fornecedor = await prisma.fornecedor.findUnique({ where: { id } });
    if (!fornecedor || fornecedor.deletedAt) return reply.code(404).send({ error: 'Fornecedor não encontrado' });
    const user = request.user as JwtPayload;
    if (!podeAcessarEmpresa(user, fornecedor.empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }
    const updated = await prisma.fornecedor.update({ where: { id }, data: input });
    return reply.send(updated);
  });

  // DELETE /fornecedores/:id
  app.delete('/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const user = request.user as JwtPayload;
    if (user.papel === 'staff') return reply.code(403).send({ error: 'Ação requer papel Admin ou Master' });
    const fornecedor = await prisma.fornecedor.findUnique({ where: { id } });
    if (!fornecedor || fornecedor.deletedAt) return reply.code(404).send({ error: 'Fornecedor não encontrado' });
    if (!podeAcessarEmpresa(user, fornecedor.empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }
    await prisma.fornecedor.update({ where: { id }, data: { deletedAt: new Date() } });
    return reply.send({ ok: true });
  });
};

export default fornecedoresRoutes;
