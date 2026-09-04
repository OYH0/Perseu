import type { FastifyPluginAsync } from 'fastify';
import { funcionarioSchema, parseDataLocal } from '@perseu/shared';
import { prisma } from '../../db/prisma.js';
import { type JwtPayload, podeAcessarEmpresa } from '../../middleware/auth.js';
import { escopoEmpresa } from '../../middleware/auth.js';

const rhRoutes: FastifyPluginAsync = async (app) => {
  // GET /rh/kpis?empresaId=
  app.get('/kpis', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { empresaId } = request.query as { empresaId: string };
    const user = request.user as JwtPayload;
    if (!podeAcessarEmpresa(user, empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }

    const funcionarios = await prisma.funcionario.findMany({
      where: { empresaId, deletedAt: null, status: { not: 'Desligado' } },
    });

    const ativos = funcionarios.filter((f) => f.status === 'Ativo' || f.status === 'Em férias');
    const folhaMensal = ativos.reduce((s, f) => s + Number(f.salario), 0);
    const emFerias = funcionarios.filter((f) => f.status === 'Em férias').length;

    // Turnover 12m: demissões / média do quadro
    const umAnoAtras = new Date();
    umAnoAtras.setFullYear(umAnoAtras.getFullYear() - 1);
    const demitidos12m = await prisma.funcionario.count({
      where: {
        empresaId,
        status: 'Desligado',
        dataDesligamento: { gte: umAnoAtras },
      },
    });
    const totalAtivos = ativos.length;
    const turnover12m = totalAtivos > 0 ? Math.round((demitidos12m / totalAtivos) * 1000) / 10 : 0;

    return reply.send({
      total: ativos.length,
      folhaMensal: Math.round(folhaMensal * 100) / 100,
      emFerias,
      turnover12m,
    });
  });

  // GET /rh/funcionarios?empresaId=&busca=&status=
  app.get('/funcionarios', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const { empresaId, busca, status, page = '1', pageSize = '50' } = request.query as Record<string, string>;

    if (empresaId && !podeAcessarEmpresa(user, empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }

    const p = parseInt(page);
    const ps = parseInt(pageSize);
    const where: NonNullable<Parameters<typeof prisma.funcionario.findMany>[0]>['where'] = {
      deletedAt: null,
      empresaId: escopoEmpresa(user, empresaId),
      ...(status && status !== 'Todos' && { status }),
      ...(busca && busca.length >= 2 && { nome: { contains: busca, mode: 'insensitive' as const } }),
    };

    const [total, funcionarios] = await Promise.all([
      prisma.funcionario.count({ where }),
      prisma.funcionario.findMany({
        where,
        orderBy: [{ status: 'asc' }, { nome: 'asc' }],
        skip: (p - 1) * ps,
        take: ps,
      }),
    ]);

    // ERRO_COMUM 17.2: nunca expor salário para papel Staff
    const data = funcionarios.map((f) => {
      if (user.papel === 'staff') {
        const { salario, ...resto } = f;
        void salario;
        return resto;
      }
      return f;
    });

    return reply.send({ data, total, page: p, pageSize: ps, totalPages: Math.ceil(total / ps) });
  });

  // POST /rh/funcionarios
  app.post('/funcionarios', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    if (user.papel === 'staff') return reply.code(403).send({ error: 'Acesso não autorizado' });

    const input = funcionarioSchema.parse(request.body);
    if (!podeAcessarEmpresa(user, input.empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }

    const funcionario = await prisma.funcionario.create({
      data: {
        ...input,
        dataAdmissao: parseDataLocal(input.dataAdmissao),
        ...(input.dataDesligamento && { dataDesligamento: parseDataLocal(input.dataDesligamento) }),
      },
    });
    return reply.code(201).send(funcionario);
  });

  // PUT /rh/funcionarios/:id
  app.put('/funcionarios/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const user = request.user as JwtPayload;
    if (user.papel === 'staff') return reply.code(403).send({ error: 'Acesso não autorizado' });

        // ADR-009: `empresaId` é IMUTÁVEL no update. Os schemas aceitam o campo (o POST
    // precisa dele) e o `...input` derramava no Prisma, que reatribui o escalar — um
    // master movia despesa/cliente/item para a empresa de OUTRO tenant com status 200.
    // Mesmo padrão que oportunidades.routes.ts já aplicava.
    const { empresaId: _imutavel, ...input } = funcionarioSchema.partial().parse(request.body);
    void _imutavel;
    const funcionario = await prisma.funcionario.findUnique({ where: { id } });
    if (!funcionario || funcionario.deletedAt) return reply.code(404).send({ error: 'Funcionário não encontrado' });
    if (!podeAcessarEmpresa(user, funcionario.empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }

    const updated = await prisma.funcionario.update({
      where: { id },
      data: {
        ...input,
        ...(input.dataAdmissao && { dataAdmissao: parseDataLocal(input.dataAdmissao) }),
        ...(input.dataDesligamento && { dataDesligamento: parseDataLocal(input.dataDesligamento) }),
      },
    });
    return reply.send(updated);
  });

  // DELETE /rh/funcionarios/:id (desligamento)
  app.delete('/funcionarios/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const user = request.user as JwtPayload;
    if (user.papel === 'staff') return reply.code(403).send({ error: 'Acesso não autorizado' });
    const funcionario = await prisma.funcionario.findUnique({ where: { id } });
    if (!funcionario || funcionario.deletedAt) return reply.code(404).send({ error: 'Funcionário não encontrado' });
    if (!podeAcessarEmpresa(user, funcionario.empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }
    await prisma.funcionario.update({
      where: { id },
      data: { status: 'Desligado', dataDesligamento: new Date(), deletedAt: new Date() },
    });
    return reply.send({ ok: true });
  });
};

export default rhRoutes;
