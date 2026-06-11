import type { FastifyPluginAsync } from 'fastify';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { conviteSchema, aceitarConviteSchema, validarSenhaForte } from '@churrascaria/shared';
import { prisma } from '../../db/prisma.js';
import type { JwtPayload } from '../../middleware/auth.js';

const HORAS_VALIDADE = 48;

const conviteRoutes: FastifyPluginAsync = async (app) => {
  // POST /convites — admin/master cria convite
  app.post('/', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    if (user.papel === 'staff') {
      return reply.code(403).send({ error: 'Apenas Admin/Master podem convidar usuários' });
    }
    const input = conviteSchema.parse(request.body);

    if (user.papel !== 'master' && !user.empresaIds.includes(input.empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado à empresa' });
    }

    // não permitir conceder master se quem convida não é master
    if (input.papel === 'master' && user.papel !== 'master') {
      return reply.code(403).send({ error: 'Apenas Master pode conceder papel Master' });
    }

    // #66/ADR-014: limite de usuários CRM do plano do grupo (plano Base limita).
    const empresaConvite = await prisma.empresa.findUnique({ where: { id: input.empresaId }, select: { grupoId: true } });
    const { verificarLimite, LimitePlanoError } = await import('../plataforma/assinatura.service.js');
    try { await verificarLimite(empresaConvite?.grupoId, 'usuariosCrm'); }
    catch (e) { if (e instanceof LimitePlanoError) return reply.code(e.statusCode).send({ error: e.message, code: e.code }); throw e; }

    const token = crypto.randomBytes(24).toString('hex');
    const expiresAt = new Date(Date.now() + HORAS_VALIDADE * 60 * 60 * 1000);

    const convite = await prisma.conviteUsuario.create({
      data: {
        email: input.email.toLowerCase(),
        token,
        papel: input.papel,
        empresaId: input.empresaId,
        permissoes: input.permissoes,
        criadoPorId: user.sub,
        expiresAt,
      },
    });

    const link = `${process.env['FRONTEND_URL'] ?? 'http://localhost:5173'}/aceitar-convite?token=${token}`;
    // TODO: enviar email real (Resend/Sendgrid). Em dev, logamos.
    request.log.info(`📩 convite gerado para ${input.email}: ${link}`);

    return reply.code(201).send({
      id: convite.id,
      email: convite.email,
      expiresAt: convite.expiresAt,
      link,
    });
  });

  // GET /convites?empresaId=
  app.get('/', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    if (user.papel === 'staff') return reply.code(403).send({ error: 'Acesso não autorizado' });
    const { empresaId } = request.query as { empresaId?: string };

    const where: NonNullable<Parameters<typeof prisma.conviteUsuario.findMany>[0]>['where'] = {
      usadoEm: null,
      ...(empresaId && user.papel !== 'master' && user.empresaIds.includes(empresaId)
        ? { empresaId }
        : empresaId
          ? { empresaId }
          : user.papel === 'master'
            ? {}
            : { empresaId: { in: user.empresaIds } }),
    };

    const convites = await prisma.conviteUsuario.findMany({
      where,
      orderBy: { createdAt: 'desc' },
    });

    return reply.send(convites);
  });

  // GET /convites/info/:token — público (precisa antes de aceitar)
  app.get('/info/:token', async (request, reply) => {
    const { token } = request.params as { token: string };
    const convite = await prisma.conviteUsuario.findUnique({
      where: { token },
      include: { empresa: { select: { nome: true } } },
    });
    if (!convite) return reply.code(404).send({ error: 'Convite inválido' });
    if (convite.usadoEm) return reply.code(410).send({ error: 'Convite já utilizado' });
    if (convite.expiresAt < new Date()) {
      return reply.code(410).send({ error: 'Link expirado. Solicite um novo convite ao administrador.' });
    }
    return reply.send({
      email: convite.email,
      empresa: convite.empresa.nome,
      papel: convite.papel,
      expiresAt: convite.expiresAt,
    });
  });

  // POST /convites/aceitar — público
  app.post('/aceitar', async (request, reply) => {
    const input = aceitarConviteSchema.parse(request.body);

    const senhaCheck = validarSenhaForte(input.senha);
    if (!senhaCheck.valida) {
      return reply.code(400).send({ error: senhaCheck.erros[0] });
    }

    const convite = await prisma.conviteUsuario.findUnique({ where: { token: input.token } });
    if (!convite) return reply.code(404).send({ error: 'Convite inválido' });
    if (convite.usadoEm) return reply.code(410).send({ error: 'Convite já utilizado' });
    if (convite.expiresAt < new Date()) {
      return reply.code(410).send({ error: 'Link expirado. Solicite um novo convite ao administrador.' });
    }

    const senhaHash = await bcrypt.hash(input.senha, parseInt(process.env['BCRYPT_ROUNDS'] ?? '12'));

    const usuario = await prisma.$transaction(async (trx) => {
      const existente = await trx.usuario.findUnique({ where: { email: convite.email } });

      const u = existente
        ? existente
        : await trx.usuario.create({
            data: {
              nome: input.nome,
              email: convite.email,
              senhaHash,
            },
          });

      await trx.usuarioEmpresa.upsert({
        where: { usuarioId_empresaId: { usuarioId: u.id, empresaId: convite.empresaId } },
        create: {
          usuarioId: u.id,
          empresaId: convite.empresaId,
          papel: convite.papel,
          permissoes: convite.permissoes as object,
        },
        update: {
          papel: convite.papel,
          permissoes: convite.permissoes as object,
        },
      });

      await trx.conviteUsuario.update({
        where: { id: convite.id },
        data: { usadoEm: new Date() },
      });

      return u;
    });

    return reply.send({ ok: true, usuarioId: usuario.id });
  });
};

export default conviteRoutes;
