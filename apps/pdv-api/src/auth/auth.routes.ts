import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { prisma } from '../db/prisma.js';
import { autorizadoNaEmpresa, assinarAprovacao } from './auth.js';
import { temPermissao, permissoesDoPapel, ACAO_PERMISSAO, type Papel } from '@churrascaria/contracts';

const loginSchema = z.object({ codigo: z.string().min(1), pin: z.string().min(1) });
const supervisorSchema = z.object({
  codigo: z.string().min(1),
  pin: z.string().min(1),
  empresaId: z.string().uuid(),
  acao: z.enum(['desconto', 'cancelar_venda', 'devolver_venda', 'reabrir_caixa', 'fechar_caixa']).default('desconto'),
});

const authRoutes: FastifyPluginAsync = async (app) => {
  // POST /auth/login — operador entra com código + PIN. Funciona OFFLINE (réplica local).
  // Rate-limit: trava tentativas de adivinhação de PIN (10/min por IP).
  app.post('/login', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (request, reply) => {
    const { codigo, pin } = loginSchema.parse(request.body);
    const op = await prisma.operadorPdv.findUnique({ where: { codigo } });
    // Mensagem genérica (não revela se o código existe).
    if (!op || !op.ativo) return reply.code(401).send({ error: 'Código ou PIN inválido.' });
    const ok = await bcrypt.compare(pin, op.pinHash);
    if (!ok) return reply.code(401).send({ error: 'Código ou PIN inválido.' });

    const empresas = (op.empresas as { id: string; nome: string }[]) ?? [];
    const papel = (op.papel ?? 'operador') as Papel;
    const token = app.jwt.sign({ sub: op.id, nome: op.nome, tenantId: op.grupoId, papel, empresas }, { expiresIn: '12h' });
    // Frontend usa permissoes p/ mostrar/esconder; o backend SEMPRE revalida (ADR-011).
    return reply.send({ token, operador: { id: op.id, nome: op.nome, papel }, permissoes: permissoesDoPapel(papel), empresas });
  });

  // POST /auth/supervisor — autoriza uma ação crítica com PIN de um SUPERVISOR.
  // Exige operador logado (a sessão do caixa), rate-limit e supervisor autorizado na loja.
  // Devolve um token curto, amarrado a (ação + loja + supervisor), consumido pela ação.
  app.post('/supervisor', { onRequest: [app.authenticate], config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (request, reply) => {
    const { codigo, pin, empresaId, acao } = supervisorSchema.parse(request.body);
    if (!autorizadoNaEmpresa(request, empresaId)) return reply.code(403).send({ error: 'Loja não autorizada.' });
    const sup = await prisma.operadorPdv.findUnique({ where: { codigo } });
    // O aprovador precisa ter a PERMISSÃO da ação (RBAC), não um flag genérico.
    const permissaoExigida = ACAO_PERMISSAO[acao];
    if (!sup || !sup.ativo || !permissaoExigida || !temPermissao(sup.papel as Papel, permissaoExigida)) {
      return reply.code(401).send({ error: 'Supervisor inválido ou sem permissão para esta ação.' });
    }
    const empresasSup = (sup.empresas as { id: string }[]) ?? [];
    if (!empresasSup.some((e) => e.id === empresaId)) return reply.code(403).send({ error: 'Supervisor não autorizado nesta loja.' });
    const ok = await bcrypt.compare(pin, sup.pinHash);
    if (!ok) return reply.code(401).send({ error: 'PIN do supervisor inválido.' });
    const token = assinarAprovacao(app, { acao, empresaId, supervisorId: sup.id, supervisorNome: sup.nome });
    return reply.send({ token, supervisor: { id: sup.id, nome: sup.nome }, acao });
  });
};

export default authRoutes;
