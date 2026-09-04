import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { prisma } from '../../db/prisma.js';
import { type JwtPayload, ehDev } from '../../middleware/auth.js';
import { publicarOperadorUpsert, publicarOperadorRemovido } from '../../eventos/publisher.js';
import { registrarAuditoria } from '../audit/audit.service.js';

const ROUNDS = parseInt(process.env['BCRYPT_ROUNDS'] ?? '10');

const criarSchema = z.object({
  nome: z.string().min(2).max(80),
  codigo: z.string().min(2).max(20).regex(/^[A-Za-z0-9._-]+$/, 'Use letras, números, . _ -'),
  pin: z.string().min(4, 'PIN de 4 a 12 dígitos').max(12),
  empresaIds: z.array(z.string().uuid()).min(1, 'Selecione ao menos uma loja'),
  ativo: z.boolean().optional(),
  papel: z.enum(['operador', 'supervisor', 'gerente', 'administrador']).optional(),
});
const editarSchema = z.object({
  nome: z.string().min(2).max(80).optional(),
  codigo: z.string().min(2).max(20).regex(/^[A-Za-z0-9._-]+$/).optional(),
  pin: z.string().min(4).max(12).optional(),
  empresaIds: z.array(z.string().uuid()).min(1).optional(),
  ativo: z.boolean().optional(),
  papel: z.enum(['operador', 'supervisor', 'gerente', 'administrador']).optional(),
});

// supervisor é derivado do papel (qualquer papel acima de operador pode autorizar).
const ehSupervisor = (papel: string) => papel !== 'operador';

async function grupoIdDoUser(user: JwtPayload): Promise<string | null> {
  const emp = await prisma.empresa.findFirst({ where: { id: { in: user.empresaIds }, grupoId: { not: null } }, select: { grupoId: true } });
  return emp?.grupoId ?? null;
}

async function publicarOp(op: { id: string; grupoId: string; nome: string; codigo: string; pinHash: string; ativo: boolean; papel: string; supervisor: boolean; empresasAutorizadas: string[] }) {
  const empresas = await prisma.empresa.findMany({ where: { id: { in: op.empresasAutorizadas } }, select: { id: true, nome: true } });
  await publicarOperadorUpsert({ id: op.id, grupoId: op.grupoId, nome: op.nome, codigo: op.codigo, pinHash: op.pinHash, ativo: op.ativo, papel: op.papel as 'operador', supervisor: op.supervisor, empresas });
}

async function validarEmpresas(grupoId: string, empresaIds: string[]): Promise<boolean> {
  const n = await prisma.empresa.count({ where: { id: { in: empresaIds }, grupoId } });
  return n === empresaIds.length;
}

const operadoresRoutes: FastifyPluginAsync = async (app) => {
  // GET /admin/operadores
  app.get('/operadores', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    if (user.papel !== 'master') return reply.code(403).send({ error: 'Acesso restrito ao Master' });
    const grupoId = await grupoIdDoUser(user);
    const [ops, empresas] = await Promise.all([
      prisma.operadorCaixa.findMany({ where: grupoId ? { grupoId } : undefined, orderBy: { nome: 'asc' } }),
      prisma.empresa.findMany({ where: grupoId ? { grupoId } : undefined, select: { id: true, nome: true } }),
    ]);
    const nomeEmp = new Map(empresas.map((e) => [e.id, e.nome]));
    return reply.send({
      operadores: ops.map((o) => ({ id: o.id, nome: o.nome, codigo: o.codigo, ativo: o.ativo, papel: o.papel, supervisor: o.supervisor, empresas: o.empresasAutorizadas.map((id) => ({ id, nome: nomeEmp.get(id) ?? id })) })),
      empresas,
    });
  });

  // POST /admin/operadores
  app.post('/operadores', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    if (user.papel !== 'master') return reply.code(403).send({ error: 'Acesso restrito ao Master' });
    const grupoId = await grupoIdDoUser(user);
    if (!grupoId) return reply.code(400).send({ error: 'Seu usuário não está vinculado a um grupo.' });
    const input = criarSchema.parse(request.body);
    if (!(await validarEmpresas(grupoId, input.empresaIds))) return reply.code(400).send({ error: 'Loja inválida para este grupo.' });
    const jaExiste = await prisma.operadorCaixa.findUnique({ where: { codigo: input.codigo } });
    if (jaExiste) return reply.code(409).send({ error: 'Já existe um operador com esse código.' });

    // #66/ADR-014: limite de operadores PDV do plano do grupo (plano Base limita).
    const { verificarLimite, LimitePlanoError } = await import('../plataforma/assinatura.service.js');
    try { await verificarLimite(grupoId, 'operadoresPdv'); }
    catch (e) { if (e instanceof LimitePlanoError) return reply.code(e.statusCode).send({ error: e.message, code: e.code }); throw e; }

    const pinHash = await bcrypt.hash(input.pin, ROUNDS);
    const papel = input.papel ?? 'operador';
    const op = await prisma.operadorCaixa.create({
      data: { grupoId, nome: input.nome, codigo: input.codigo, pinHash, ativo: input.ativo ?? true, papel, supervisor: ehSupervisor(papel), empresasAutorizadas: input.empresaIds },
    });
    await publicarOp(op);
    await registrarAuditoria({ req: request, acao: 'create', modulo: 'operador-caixa', entidadeId: op.id, descricao: `Criou operador de caixa ${op.nome} (${op.codigo})` });
    return reply.code(201).send({ id: op.id, nome: op.nome, codigo: op.codigo });
  });

  // PUT /admin/operadores/:id
  app.put('/operadores/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    if (user.papel !== 'master') return reply.code(403).send({ error: 'Acesso restrito ao Master' });
    const { id } = request.params as { id: string };
    const input = editarSchema.parse(request.body);
    const op = await prisma.operadorCaixa.findUnique({ where: { id } });
    if (!op) return reply.code(404).send({ error: 'Operador não encontrado' });
    // OperadorCaixa pertence ao GRUPO: o escopo é o grupo do token — mesmo guard que
    // o DELETE logo abaixo já fazia. Sem ele, qualquer master trocava o PIN e promovia
    // a `administrador` um operador de OUTRO tenant (e o validarEmpresas abaixo ainda
    // legitimava a operação, por validar contra o grupo da vítima).
    if (!ehDev(user) && op.grupoId !== user.grupoId) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }
    if (input.empresaIds && !(await validarEmpresas(op.grupoId, input.empresaIds))) return reply.code(400).send({ error: 'Loja inválida para este grupo.' });
    if (input.codigo && input.codigo !== op.codigo) {
      const dup = await prisma.operadorCaixa.findUnique({ where: { codigo: input.codigo } });
      if (dup) return reply.code(409).send({ error: 'Código já em uso.' });
    }

    const atualizado = await prisma.operadorCaixa.update({
      where: { id },
      data: {
        ...(input.nome && { nome: input.nome }),
        ...(input.codigo && { codigo: input.codigo }),
        ...(input.pin && { pinHash: await bcrypt.hash(input.pin, ROUNDS) }),
        ...(input.empresaIds && { empresasAutorizadas: input.empresaIds }),
        ...(input.ativo !== undefined && { ativo: input.ativo }),
        ...(input.papel && { papel: input.papel, supervisor: ehSupervisor(input.papel) }),
      },
    });
    await publicarOp(atualizado);
    await registrarAuditoria({ req: request, acao: 'update', modulo: 'operador-caixa', entidadeId: id, descricao: `Editou operador ${atualizado.nome} (${atualizado.codigo})` });
    return reply.send({ ok: true });
  });

  // DELETE /admin/operadores/:id
  app.delete('/operadores/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    if (user.papel !== 'master') return reply.code(403).send({ error: 'Acesso restrito ao Master' });
    const { id } = request.params as { id: string };
    const op = await prisma.operadorCaixa.findUnique({ where: { id } });
    if (!op) return reply.code(404).send({ error: 'Operador não encontrado' });
    // OperadorCaixa pertence ao GRUPO (não tem empresaId): o escopo é o grupo do token.
    if (!ehDev(user) && op.grupoId !== user.grupoId) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }
    await prisma.operadorCaixa.delete({ where: { id } });
    await publicarOperadorRemovido(id);
    await registrarAuditoria({ req: request, acao: 'delete', modulo: 'operador-caixa', entidadeId: id, descricao: `Removeu operador ${op.nome} (${op.codigo})` });
    return reply.send({ ok: true });
  });
};

export default operadoresRoutes;
