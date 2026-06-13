/**
 * Rotas PÚBLICAS (#67) — consumidas pela landing page, SEM autenticação.
 * Superfície mínima: catálogo de planos ativos + captura de lead.
 * Rate limit apertado: é a única porta sem token da API.
 */
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../db/prisma.js';

const EM_TESTE = process.env['NODE_ENV'] === 'test';
const LIMITE_PUBLICO = { rateLimit: { max: EM_TESTE ? 1000 : 10, timeWindow: '1 minute' } };

const leadSchema = z.object({
  nome: z.string().trim().min(2, 'Informe seu nome').max(80),
  empresa: z.string().trim().min(2, 'Informe a empresa').max(80),
  telefone: z.string().trim().min(8, 'Telefone inválido').max(20),
  email: z.string().trim().email('E-mail inválido').max(120),
  // Honeypot anti-spam: campo invisível no form; humano não preenche.
  // Aceita qualquer valor de propósito — bot preenchido recebe 201 falso e nada é salvo.
  website: z.string().max(200).optional(),
});

const publicRoutes: FastifyPluginAsync = async (app) => {
  // GET /public/planos — catálogo p/ a seção Planos da landing (só ativos, sem Custom oculto).
  app.get('/planos', { config: LIMITE_PUBLICO }, async (_request, reply) => {
    const planos = await prisma.plano.findMany({
      where: { ativo: true },
      orderBy: { precoMensal: { sort: 'asc', nulls: 'last' } },
      select: {
        id: true, nome: true, descricao: true, precoMensal: true,
        maxEmpresas: true, maxTiposEstoque: true, maxUsuariosCrm: true, maxOperadoresPdv: true,
        apiLiberada: true, relatoriosAvancados: true, multiUnidade: true, suportePrioritario: true, whiteLabel: true,
      },
    });
    return reply.send({ planos });
  });

  // POST /public/leads — formulário "Solicitar demonstração" da landing.
  app.post('/leads', { config: LIMITE_PUBLICO }, async (request, reply) => {
    const input = leadSchema.parse(request.body);
    // Honeypot preenchido = bot. Responde ok (não dá pista) e não salva nada.
    if (input.website) return reply.code(201).send({ ok: true });

    const lead = await prisma.leadPlataforma.create({
      data: { nome: input.nome, empresa: input.empresa, telefone: input.telefone, email: input.email.toLowerCase() },
    });
    request.log.info(`📩 lead da landing: ${lead.nome} <${lead.email}> (${lead.empresa})`);
    return reply.code(201).send({ ok: true });
  });
};

export default publicRoutes;
