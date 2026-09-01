import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { abrirCaixa, movimentarCaixa, fecharCaixa, resumoCaixa, caixaAbertoDe, registrarBloqueio, assumirCaixa, logDoCaixa, ultimoCaixaFechado, reabrirCaixa, CaixaError } from './caixa.service.js';
import { autorizadoNaEmpresa, verificarAprovacao, pode } from '../../auth/auth.js';
import { prisma } from '../../db/prisma.js';

const abrirSchema = z.object({ empresaId: z.string().uuid(), valorAbertura: z.number().nonnegative().optional() });
const movSchema = z.object({ tipo: z.enum(['suprimento', 'sangria']), valor: z.number().positive(), motivo: z.string().max(200).optional() });
const fecharSchema = z.object({
  valorContado: z.number().nonnegative().optional(),
  justificativa: z.string().max(300).optional(),
  aprovacaoSupervisor: z.string().optional(), // token de POST /auth/supervisor (diferença grande)
});

function trata(reply: import('fastify').FastifyReply, e: unknown): never | void {
  if (e instanceof CaixaError) return void reply.code(e.statusCode).send({ error: e.message, code: e.code });
  throw e;
}

const caixaRoutes: FastifyPluginAsync = async (app) => {
  app.addHook('onRequest', app.authenticate); // caixa só por operador autenticado

  app.post('/abrir', async (request, reply) => {
    const input = abrirSchema.parse(request.body);
    const op = request.user;
    if (!autorizadoNaEmpresa(request, input.empresaId)) return reply.code(403).send({ error: 'Loja não autorizada para este operador.' });
    try { return reply.code(201).send(await abrirCaixa({ ...input, operador: op.nome, operadorId: op.sub })); } catch (e) { return trata(reply, e); }
  });

  app.get('/aberto', async (request, reply) => {
    const { empresaId } = request.query as { empresaId?: string };
    if (!empresaId) return reply.code(400).send({ error: 'empresaId obrigatório' });
    if (!autorizadoNaEmpresa(request, empresaId)) return reply.code(403).send({ error: 'Loja não autorizada.' });
    const caixa = await caixaAbertoDe(empresaId);
    if (!caixa) return reply.send({ aberto: false });
    return reply.send({ aberto: true, ...(await resumoCaixa(caixa.id)) });
  });

  app.post('/:id/movimento', async (request, reply) => {
    const { id } = request.params as { id: string };
    const input = movSchema.parse(request.body);
    // ADR-019: o id do caixa NÃO é autorização. Sem esta checagem, um operador
    // de outra loja registrava sangria/suprimento no caixa alheio — escrita
    // financeira cruzando tenant, afetando o fechamento de quem nem sabia.
    // Provado por exploração em 2026-09-01 antes da correção. Todas as outras
    // rotas de caixa já faziam esta verificação; só esta estava sem.
    const caixa = await prisma.caixa.findUnique({ where: { id }, select: { empresaId: true } });
    if (!caixa) return reply.code(404).send({ error: 'Caixa não encontrado.' });
    if (!autorizadoNaEmpresa(request, caixa.empresaId)) return reply.code(403).send({ error: 'Loja não autorizada.' });
    try { return reply.code(201).send(await movimentarCaixa(id, { ...input, operador: request.user.nome })); } catch (e) { return trata(reply, e); }
  });

  app.post('/:id/fechar', async (request, reply) => {
    const { id } = request.params as { id: string };
    const input = fecharSchema.parse(request.body);
    const caixa = await prisma.caixa.findUnique({ where: { id }, select: { empresaId: true } });
    if (!caixa) return reply.code(404).send({ error: 'Caixa não encontrado.' });
    if (!autorizadoNaEmpresa(request, caixa.empresaId)) return reply.code(403).send({ error: 'Loja não autorizada.' });
    // Diferença grande exige token de supervisor (ação 'fechar_caixa').
    let aprovadoPor: { id: string; nome: string } | null = null;
    if (input.aprovacaoSupervisor) {
      const ap = verificarAprovacao(app, input.aprovacaoSupervisor, 'fechar_caixa', caixa.empresaId);
      if (!ap) return reply.code(403).send({ error: 'Autorização de supervisor inválida ou expirada.', code: 'supervisor_invalido' });
      aprovadoPor = { id: ap.supervisorId, nome: ap.supervisorNome };
    }
    const diferencaAutorizada = pode(request, 'pdv.diferenca_caixa'); // RBAC: papel próprio dispensa supervisor
    try { return reply.send(await fecharCaixa(id, { valorContado: input.valorContado, justificativa: input.justificativa, operador: request.user.nome, aprovadoPor, diferencaAutorizada })); } catch (e) { return trata(reply, e); }
  });

  // Bloqueio (operador se ausenta) — caixa permanece aberto.
  app.post('/:id/bloquear', async (request, reply) => {
    const { id } = request.params as { id: string };
    const caixa = await prisma.caixa.findUnique({ where: { id }, select: { empresaId: true } });
    if (!caixa) return reply.code(404).send({ error: 'Caixa não encontrado.' });
    if (!autorizadoNaEmpresa(request, caixa.empresaId)) return reply.code(403).send({ error: 'Loja não autorizada.' });
    try { return reply.send(await registrarBloqueio(id, request.user.nome, request.user.sub)); } catch (e) { return trata(reply, e); }
  });

  // Assumir (desbloqueio / troca de operador) — operador vem do token (já autenticado).
  app.post('/:id/assumir', async (request, reply) => {
    const { id } = request.params as { id: string };
    const caixa = await prisma.caixa.findUnique({ where: { id }, select: { empresaId: true } });
    if (!caixa) return reply.code(404).send({ error: 'Caixa não encontrado.' });
    if (!autorizadoNaEmpresa(request, caixa.empresaId)) return reply.code(403).send({ error: 'Loja não autorizada.' });
    try { return reply.send(await assumirCaixa(id, request.user.nome, request.user.sub)); } catch (e) { return trata(reply, e); }
  });

  // Último caixa fechado da loja (p/ oferecer reabertura).
  app.get('/ultimo-fechado', async (request, reply) => {
    const { empresaId } = request.query as { empresaId?: string };
    if (!empresaId) return reply.code(400).send({ error: 'empresaId obrigatório' });
    if (!autorizadoNaEmpresa(request, empresaId)) return reply.code(403).send({ error: 'Loja não autorizada.' });
    const c = await ultimoCaixaFechado(empresaId);
    if (!c) return reply.send({ caixa: null });
    return reply.send({ caixa: { caixaId: c.id, fechadoEm: c.fechadoEm, valorFechamento: Number(c.valorFechamento ?? 0) } });
  });

  // Reabrir caixa fechado (exige supervisor — fechou por engano).
  app.post('/:id/reabrir', async (request, reply) => {
    const { id } = request.params as { id: string };
    const caixa = await prisma.caixa.findUnique({ where: { id }, select: { empresaId: true } });
    if (!caixa) return reply.code(404).send({ error: 'Caixa não encontrado.' });
    if (!autorizadoNaEmpresa(request, caixa.empresaId)) return reply.code(403).send({ error: 'Loja não autorizada.' });
    const body = z.object({ aprovacaoSupervisor: z.string().optional() }).safeParse(request.body);
    // Papel próprio com pdv.reabrir_caixa dispensa token; senão exige supervisor.
    let supervisorNome = request.user.nome;
    if (!pode(request, 'pdv.reabrir_caixa')) {
      const ap = body.success && body.data.aprovacaoSupervisor ? verificarAprovacao(app, body.data.aprovacaoSupervisor, 'reabrir_caixa', caixa.empresaId) : null;
      if (!ap) return reply.code(403).send({ error: 'Reabertura exige autorização de supervisor.', code: 'supervisor_requerido' });
      supervisorNome = ap.supervisorNome;
    }
    try { return reply.send(await reabrirCaixa(id, request.user.nome, request.user.sub, supervisorNome)); } catch (e) { return trata(reply, e); }
  });

  // Trilha de operação (auditoria de troca/bloqueio).
  app.get('/:id/log', async (request, reply) => {
    const { id } = request.params as { id: string };
    const caixa = await prisma.caixa.findUnique({ where: { id }, select: { empresaId: true } });
    if (!caixa) return reply.code(404).send({ error: 'Caixa não encontrado.' });
    if (!autorizadoNaEmpresa(request, caixa.empresaId)) return reply.code(403).send({ error: 'Loja não autorizada.' });
    const logs = await logDoCaixa(id);
    return { data: logs.map((l) => ({ id: l.id, tipo: l.tipo, operadorNome: l.operadorNome, detalhe: l.detalhe, criadoEm: l.criadoEm })) };
  });
};

export default caixaRoutes;
