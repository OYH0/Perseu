import Fastify from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import { ZodError } from 'zod';

import jwtPlugin from './plugins/jwt.js';
import uploadsPlugin from './plugins/uploads.js';
import { iniciarJobs, encerrarJobs, getJobsStatus } from './jobs/index.js';
import authRoutes from './modules/auth/auth.routes.js';
import dashboardRoutes from './modules/dashboard/dashboard.routes.js';
import despesasRoutes from './modules/financeiro/despesas.routes.js';
import receitasRoutes from './modules/financeiro/receitas.routes.js';
import recorrenciasRoutes from './modules/financeiro/recorrencias.routes.js';
import fluxoRoutes from './modules/financeiro/fluxo.routes.js';
import conciliacaoRoutes from './modules/financeiro/conciliacao.routes.js';
import centroCustoRoutes from './modules/financeiro/centro-custo.routes.js';
import backupRoutes from './modules/admin/backup.routes.js';
import estoqueRoutes from './modules/estoque/estoque.routes.js';
import pedidosRoutes from './modules/pedidos/pedidos.routes.js';
import operadoresRoutes from './modules/admin/operadores.routes.js';
import alertasRoutes from './modules/alertas/alertas.routes.js';
import clientesRoutes from './modules/crm/clientes.routes.js';
import fornecedoresRoutes from './modules/crm/fornecedores.routes.js';
import leadsRoutes from './modules/crm/leads.routes.js';
import oportunidadesRoutes from './modules/crm/oportunidades.routes.js';
import rhRoutes from './modules/rh/rh.routes.js';
import relatoriosRoutes from './modules/relatorios/relatorios.routes.js';
import conviteRoutes from './modules/admin/convites.routes.js';
import exportRoutes from './modules/export/export.routes.js';
import settingsRoutes from './modules/settings/settings.routes.js';
import adminRoutes from './modules/admin/admin.routes.js';
import configRoutes from './modules/admin/config.routes.js';
import empresasRoutes from './modules/empresas/empresas.routes.js';
import publicRoutes from './modules/public/public.routes.js';
import comprasRoutes from './modules/compras/compras.routes.js';
import { requireModulo, type RecursoEscopado } from './middleware/auth.js';
import type { FastifyPluginAsync } from 'fastify';

/**
 * Envolve um grupo de rotas com a guarda de RBAC por módulo (#auditoria-permissoes).
 * `recurso` (ADR-020) diz de onde tirar o `empresaId` nas rotas `/:id` — sem ele, a
 * permissão de módulo vale se o usuário a tiver em QUALQUER empresa do token.
 */
const comModulo = (rotas: FastifyPluginAsync, modulo: string, recurso?: RecursoEscopado): FastifyPluginAsync => async (inst) => {
  inst.addHook('preHandler', requireModulo(modulo, recurso ? { recurso } : undefined));
  await inst.register(rotas);
};

const PORT = parseInt(process.env['PORT'] ?? '3001');
const HOST = process.env['HOST'] ?? '0.0.0.0';
const NODE_ENV = process.env['NODE_ENV'] ?? 'development';
const FRONTEND_URL = process.env['FRONTEND_URL'] ?? 'http://localhost:5173';

export async function buildServer() {
  const app = Fastify({
    logger: NODE_ENV === 'development' ? { level: 'info' } : { level: 'warn' },
    trustProxy: true,
  });

  // CSP endurecida (#auditoria Fase 1). A API serve JSON + /uploads + Swagger UI (só em dev).
  // Os SPAs (web/pdv-web/landing) têm CSP própria nos seus hosts; esta protege o conteúdo servido pela API.
  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        baseUri: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'self'"],
        imgSrc: ["'self'", 'data:', 'blob:'],
        fontSrc: ["'self'", 'https:', 'data:'],
        styleSrc: ["'self'", 'https:', "'unsafe-inline'"],
        // Swagger UI (dev) injeta scripts inline; em produção o Swagger é desligado → script-src 'self'.
        scriptSrc: NODE_ENV === 'production' ? ["'self'"] : ["'self'", "'unsafe-inline'"],
        scriptSrcAttr: ["'none'"],
        ...(NODE_ENV === 'production' ? { upgradeInsecureRequests: [] } : {}),
      },
    },
    // Permite que o front (outra origem) carregue os logos servidos em /uploads.
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    crossOriginEmbedderPolicy: false,
  });
  // LANDING_URL (#67): a landing consome /public/* de outra origem em produção.
  const origensProd = [FRONTEND_URL, ...(process.env['LANDING_URL'] ? [process.env['LANDING_URL']] : [])];
  await app.register(cors, {
    origin: NODE_ENV === 'development' ? true : origensProd,
    credentials: true,
  });
  await app.register(rateLimit, {
    max: 100,
    timeWindow: '1 minute',
    allowList: (req) => req.url === '/health',
  });

  await app.register(jwtPlugin);
  await app.register(uploadsPlugin);

  if (NODE_ENV !== 'production') {
    await app.register(swagger, {
      openapi: {
        info: { title: 'Perseu API', version: '1.0.0' },
        components: {
          securitySchemes: {
            bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
          },
        },
      },
    });
    await app.register(swaggerUi, { routePrefix: '/docs' });
  }

  app.setErrorHandler((error, request, reply) => {
    request.log.error(error);

    if (error instanceof ZodError) {
      return reply.code(400).send({
        error: 'Dados inválidos',
        detalhes: error.flatten().fieldErrors,
      });
    }

    const statusCode = (error as { statusCode?: number }).statusCode ?? 500;

    if (statusCode === 500 && NODE_ENV === 'production') {
      // ERRO_COMUM #21.3: nunca vazar stack/mensagem interna em produção
      return reply.code(500).send({ error: 'Erro interno. Tente novamente ou contate o suporte.' });
    }

    return reply.code(statusCode).send({
      error: error.message ?? 'Erro interno',
    });
  });

  app.setNotFoundHandler((_request, reply) => {
    reply.code(404).send({ error: 'Recurso não encontrado' });
  });

  app.get('/health', async () => ({
    status: 'ok',
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
    jobs: getJobsStatus(),
  }));

  // #63: liveness (processo vivo) e readiness (dependências ok) — p/ orquestrador/monitor.
  app.get('/health/live', async () => ({ status: 'ok' }));
  app.get('/health/ready', async (_req, reply) => {
    const deps: Record<string, 'ok' | 'down'> = { postgres: 'down', redis: 'down' };
    try { const { prisma } = await import('./db/prisma.js'); await prisma.$queryRaw`SELECT 1`; deps['postgres'] = 'ok'; } catch { /* down */ }
    try { const { redis } = await import('./db/redis.js'); await redis.ping(); deps['redis'] = 'ok'; } catch { /* down */ }
    const pronto = Object.values(deps).every((v) => v === 'ok');
    return reply.code(pronto ? 200 : 503).send({ status: pronto ? 'ok' : 'degraded', deps });
  });

  await app.register(authRoutes, { prefix: '/auth' });
  await app.register(comModulo(dashboardRoutes, 'financeiro'), { prefix: '/dashboard' });
  await app.register(comModulo(despesasRoutes, 'financeiro', 'despesa'), { prefix: '/despesas' });
  await app.register(comModulo(receitasRoutes, 'financeiro', 'receita'), { prefix: '/receitas' });
  await app.register(comModulo(recorrenciasRoutes, 'financeiro'), { prefix: '/recorrencias' });
  await app.register(comModulo(fluxoRoutes, 'financeiro'), { prefix: '/financeiro' });
  await app.register(comModulo(conciliacaoRoutes, 'financeiro'), { prefix: '/financeiro/conciliacao' });
  await app.register(comModulo(centroCustoRoutes, 'financeiro'), { prefix: '/financeiro/centros-custo' });
  await app.register(backupRoutes, { prefix: '/backups' });
  await app.register(comModulo(estoqueRoutes, 'estoque', 'itemEstoque'), { prefix: '/estoque' });
  await app.register(comModulo(pedidosRoutes, 'pedidos', 'pedido'), { prefix: '/pedidos' });
  await app.register(comModulo(alertasRoutes, 'alertas', 'alerta'), { prefix: '/alertas' });
  await app.register(comModulo(clientesRoutes, 'crm', 'cliente'), { prefix: '/clientes' });
  await app.register(comModulo(fornecedoresRoutes, 'crm', 'fornecedor'), { prefix: '/fornecedores' });
  await app.register(comModulo(leadsRoutes, 'crm', 'lead'), { prefix: '/leads' });
  await app.register(comModulo(oportunidadesRoutes, 'crm'), { prefix: '/oportunidades' });
  await app.register(comModulo(rhRoutes, 'rh'), { prefix: '/rh' });
  await app.register(comModulo(relatoriosRoutes, 'financeiro'), { prefix: '/relatorios' });
  await app.register(conviteRoutes, { prefix: '/convites' });
  await app.register(exportRoutes, { prefix: '/export' });
  await app.register(settingsRoutes, { prefix: '/settings' });
  await app.register(adminRoutes, { prefix: '/admin' });
  await app.register(configRoutes, { prefix: '/admin' });
  await app.register(operadoresRoutes, { prefix: '/admin' });
  await app.register(empresasRoutes, { prefix: '/empresas' });
  await app.register(publicRoutes, { prefix: '/public' });
  await app.register(comModulo(comprasRoutes, 'estoque'), { prefix: '/compras' });

  return app;
}

/**
 * Seed do DONO DA PLATAFORMA (ADR-013) via env — nunca hardcoded.
 * Defina PLATFORM_OWNER_EMAIL e PLATFORM_OWNER_PASSWORD no primeiro boot de um
 * ambiente novo; se já existir um usuário 'dev', não faz nada (idempotente).
 * Em produção: troque a senha no primeiro login, ative 2FA e remova a env.
 */
async function seedPlatformOwner(log: { warn: (m: string) => void }) {
  const email = process.env['PLATFORM_OWNER_EMAIL']?.trim().toLowerCase();
  const senha = process.env['PLATFORM_OWNER_PASSWORD'];
  if (!email || !senha) return;
  const { prisma } = await import('./db/prisma.js');
  const jaTemDev = await prisma.usuario.findFirst({ where: { papelSistema: 'dev' } });
  if (jaTemDev) return;
  const { hashSenha } = await import('./modules/auth/auth.service.js');
  await prisma.usuario.create({
    // forcarTrocaSenha: o 1º login EXIGE trocar a senha da env; depois o painel exige 2FA.
    data: { nome: 'Root', email, senhaHash: await hashSenha(senha), papelSistema: 'dev', forcarTrocaSenha: true },
  });
  log.warn(`[plataforma] Root criado via env (${email}). 1º login: troca de senha obrigatória + 2FA.`);
}

async function start() {
  try {
    const app = await buildServer();
    await app.listen({ port: PORT, host: HOST });
    app.log.info(`API rodando em http://${HOST}:${PORT}`);
    await seedPlatformOwner(app.log);
    // #66: garante o catálogo de planos no banco (create-if-missing; não sobrescreve edições).
    const { seedPlanos } = await import('./modules/plataforma/planos.js');
    await seedPlanos();
    if (NODE_ENV !== 'production') {
      app.log.info(`Swagger em http://${HOST}:${PORT}/docs`);
    }

    // Workers BullMQ (alertas + inadimplência) — só no boot real, nunca nos testes.
    // SKIP_JOBS=1 permite subir a API sem Redis (ex.: dev offline).
    if (process.env['SKIP_JOBS'] !== '1') {
      await iniciarJobs(app.log);
    } else {
      app.log.warn('[jobs] SKIP_JOBS=1 — workers não iniciados');
    }

    // Graceful shutdown: encerra workers e a fila antes de sair.
    const shutdown = async (sinal: string) => {
      app.log.info(`[shutdown] recebido ${sinal} — encerrando...`);
      try {
        await encerrarJobs();
        await app.close();
        process.exit(0);
      } catch (e) {
        app.log.error(`[shutdown] erro: ${(e as Error).message}`);
        process.exit(1);
      }
    };
    process.on('SIGTERM', () => void shutdown('SIGTERM'));
    process.on('SIGINT', () => void shutdown('SIGINT'));
  } catch (err) {
    console.error(err);
    process.exit(1);
  }
}

const isMainModule = import.meta.url === `file://${process.argv[1]?.replace(/\\/g, '/')}`;
if (isMainModule || process.argv[1]?.endsWith('server.ts') || process.argv[1]?.endsWith('server.js')) {
  start();
}
