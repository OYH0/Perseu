import type { FastifyPluginAsync } from 'fastify';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { conviteSchema, aceitarConviteSchema, validarSenhaForte } from '@perseu/shared';
import { prisma } from '../../db/prisma.js';
import { type JwtPayload, podeAcessarEmpresa, escopoEmpresa } from '../../middleware/auth.js';
import { type EmailInput } from '../notify/notify.service.js';
import { enfileirarEmail } from '../notify/email.queue.js';
import { registrarAuditoria } from '../audit/audit.service.js';

const HORAS_VALIDADE = 48;

/** Template do e-mail de convite (#auditoria Fase 2). HTML responsivo simples. */
function emailConvite(para: string, empresa: string, papel: string, link: string, horas: number): EmailInput {
  const html = `<!doctype html><html><body style="margin:0;background:#f4f4f5;font-family:Arial,Helvetica,sans-serif;color:#18181b">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 0"><tr><td align="center">
    <table role="presentation" width="480" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:12px;border:1px solid #e4e4e7">
      <tr><td style="padding:32px 32px 8px">
        <h1 style="margin:0;font-size:20px">Você foi convidado(a) para ${empresa}</h1>
        <p style="margin:16px 0 0;font-size:14px;line-height:1.6;color:#3f3f46">Crie sua senha e acesse o sistema com o papel <strong>${papel}</strong>. Este convite expira em ${horas} horas.</p>
      </td></tr>
      <tr><td style="padding:24px 32px 32px">
        <a href="${link}" style="display:inline-block;background:#18181b;color:#fff;text-decoration:none;padding:12px 24px;border-radius:8px;font-size:14px;font-weight:600">Aceitar convite</a>
        <p style="margin:20px 0 0;font-size:12px;color:#71717a;word-break:break-all">Ou copie o link: ${link}</p>
      </td></tr>
    </table>
  </td></tr></table></body></html>`;
  const texto = `Você foi convidado(a) para ${empresa} (papel ${papel}). Aceite em: ${link} (expira em ${horas}h).`;
  return { para, assunto: `Convite para acessar ${empresa}`, html, texto };
}

const conviteRoutes: FastifyPluginAsync = async (app) => {
  // POST /convites — admin/master cria convite
  app.post('/', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    if (user.papel === 'staff') {
      return reply.code(403).send({ error: 'Apenas Admin/Master podem convidar usuários' });
    }
    const input = conviteSchema.parse(request.body);

    if (!podeAcessarEmpresa(user, input.empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado à empresa' });
    }

    // não permitir conceder master se quem convida não é master
    if (input.papel === 'master' && user.papel !== 'master') {
      return reply.code(403).send({ error: 'Apenas Master pode conceder papel Master' });
    }

    // #66/ADR-014: limite de usuários CRM do plano do grupo (plano Base limita).
    const empresaConvite = await prisma.empresa.findUnique({ where: { id: input.empresaId }, select: { grupoId: true, nome: true } });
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

    // #auditoria Fase 2: enfileira o convite por e-mail (fila com retry; Resend no-op sem credencial).
    const empresaNome = empresaConvite?.nome ?? 'sua equipe';
    await enfileirarEmail(emailConvite(input.email.toLowerCase(), empresaNome, input.papel, link, HORAS_VALIDADE));
    request.log.info(`📩 convite enfileirado para ${input.email}: ${link}`);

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

    // ADR-019: escopo vem do token. `master` é dono do GRUPO, nunca da plataforma —
    // o ramo antigo (`master ? {}`) e o fallback que aceitava qualquer empresaId
    // entregavam os convites pendentes de todos os tenants.
    if (empresaId && !podeAcessarEmpresa(user, empresaId)) {
      return reply.code(403).send({ error: 'Empresa fora do seu escopo' });
    }

    const convites = await prisma.conviteUsuario.findMany({
      where: { usadoEm: null, empresaId: escopoEmpresa(user, empresaId) },
      orderBy: { createdAt: 'desc' },
      // `token` é credencial de aceite (cria usuário + vínculo): não sai em listagem.
      // O único lugar que o expõe é o POST, que devolve o link para quem convidou.
      select: {
        id: true, email: true, papel: true, empresaId: true,
        permissoes: true, expiresAt: true, createdAt: true,
      },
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

  // DELETE /convites/:id — cancela um convite PENDENTE (RBAC-03). Admin/master,
  // respeita o escopo. Não apaga histórico de usuários; a auditoria registra o
  // cancelamento. Idempotente: cancelar um convite inexistente → 404 (nunca 500).
  app.delete('/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    if (user.papel === 'staff') return reply.code(403).send({ error: 'Acesso não autorizado' });
    const { id } = request.params as { id: string };

    const convite = await prisma.conviteUsuario.findUnique({ where: { id } });
    if (!convite) return reply.code(404).send({ error: 'Convite não encontrado' });
    if (!podeAcessarEmpresa(user, convite.empresaId)) {
      return reply.code(403).send({ error: 'Empresa fora do seu escopo' });
    }
    if (convite.usadoEm) return reply.code(409).send({ error: 'Convite já utilizado não pode ser cancelado.', code: 'convite_usado' });

    await prisma.conviteUsuario.delete({ where: { id } });
    await registrarAuditoria({
      req: request, acao: 'delete', modulo: 'convite', entidadeId: id, empresaId: convite.empresaId,
      descricao: `Cancelou convite de ${convite.email} (papel ${convite.papel})`,
    });
    return reply.send({ ok: true });
  });
};

export default conviteRoutes;
