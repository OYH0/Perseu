import type { FastifyPluginAsync } from 'fastify';
import bcrypt from 'bcryptjs';
import { loginSchema, alterarSenhaSchema, perfilSchema, validarSenhaForte } from '@perseu/shared';
import { enfileirarEmail } from '../notify/email.queue.js';
import type { EmailInput } from '../notify/notify.service.js';
import {
  autenticarUsuario,
  verificarTotp,
  gerarQrCode2FA,
  ativar2FA,
  hashSenha,
  invalidarSessao,
  buildTokenPayload,
  gerarBackupCodes,
  consumirBackupCode,
} from './auth.service.js';
import { prisma } from '../../db/prisma.js';
import { registrarAuditoria } from '../audit/audit.service.js';

// Rate limit estrito p/ rotas de credencial (#63). Frouxo em testes (suíte loga muito).
/**
 * Rotas de credencial: 5 tentativas/min por IP (anti brute force); 1000 sob
 * NODE_ENV=test. `LOGIN_RATE_LIMIT_MAX` afrouxa o limite onde há muitos logins
 * legítimos em sequência — é o caso do E2E, em que cada teste loga de novo e a
 * suíte estoura os 5/min, derrubando testes que nada têm a ver com auth.
 * O override é IGNORADO em produção: lá o limite é sempre 5.
 */
const OVERRIDE_CREDENCIAL = Number(process.env['LOGIN_RATE_LIMIT_MAX']);
const MAX_CREDENCIAL =
  process.env['NODE_ENV'] !== 'production' && Number.isFinite(OVERRIDE_CREDENCIAL) && OVERRIDE_CREDENCIAL > 0
    ? OVERRIDE_CREDENCIAL
    : process.env['NODE_ENV'] === 'test'
      ? 1000
      : 5;
const LIMITE_CREDENCIAL = { rateLimit: { max: MAX_CREDENCIAL, timeWindow: '1 minute' } };

const HORAS_RESET = 1;

/** Template do e-mail de recuperação de senha (#auditoria Fase 2). */
function emailResetSenha(para: string, nome: string, link: string): EmailInput {
  const html = `<!doctype html><html><body style="margin:0;background:#f4f4f5;font-family:Arial,Helvetica,sans-serif;color:#18181b">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 0"><tr><td align="center">
    <table role="presentation" width="480" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:12px;border:1px solid #e4e4e7">
      <tr><td style="padding:32px 32px 8px">
        <h1 style="margin:0;font-size:20px">Recuperação de senha</h1>
        <p style="margin:16px 0 0;font-size:14px;line-height:1.6;color:#3f3f46">Olá, ${nome}. Recebemos um pedido para redefinir sua senha. O link expira em ${HORAS_RESET} hora. Se não foi você, ignore este e-mail.</p>
      </td></tr>
      <tr><td style="padding:24px 32px 32px">
        <a href="${link}" style="display:inline-block;background:#18181b;color:#fff;text-decoration:none;padding:12px 24px;border-radius:8px;font-size:14px;font-weight:600">Redefinir senha</a>
        <p style="margin:20px 0 0;font-size:12px;color:#71717a;word-break:break-all">Ou copie o link: ${link}</p>
      </td></tr>
    </table>
  </td></tr></table></body></html>`;
  const texto = `Recuperação de senha. Redefina em: ${link} (expira em ${HORAS_RESET}h). Se não foi você, ignore.`;
  return { para, assunto: 'Recuperação de senha', html, texto };
}

const authRoutes: FastifyPluginAsync = async (app) => {
  // POST /auth/login
  app.post('/login', { config: LIMITE_CREDENCIAL }, async (request, reply) => {
    const { email, senha, totpCode } = loginSchema.parse(request.body);

    const usuario = await autenticarUsuario(email, senha);

    // #63: senha de seed/reset — bloqueia até trocar (sem emitir token).
    if (usuario.forcarTrocaSenha) {
      return reply.code(428).send({ code: 'troca_senha_requerida', error: 'Troque a senha para continuar.' });
    }

    if (usuario.twoFactorEnabled && !totpCode) {
      return reply.code(200).send({ requires2FA: true, usuarioId: usuario.id });
    }

    if (usuario.twoFactorEnabled && totpCode) {
      // TOTP do app autenticador; se falhar, tenta backup code (consumido no uso).
      const valido = (await verificarTotp(usuario.id, totpCode)) || (await consumirBackupCode(usuario.id, totpCode));
      if (!valido) {
        return reply.code(401).send({ error: 'Credenciais inválidas' });
      }
    }

    const payload = await buildTokenPayload(usuario);

    // #66/ADR-014: grupo suspenso (ou trial/cortesia expirados) não opera.
    // Usuários de plataforma (DEV) nunca são bloqueados por assinatura.
    if (!payload.papelSistema && payload.grupoId) {
      const { grupoOperante } = await import('../plataforma/assinatura.service.js');
      if (!(await grupoOperante(payload.grupoId))) {
        return reply.code(403).send({
          code: 'grupo_suspenso',
          error: 'O acesso do seu grupo está suspenso. Fale com o suporte da plataforma.',
        });
      }
    }

    const accessToken = app.jwt.sign(payload);
    // jti garante refresh tokens únicos mesmo em logins simultâneos (constraint Sessao.token @unique)
    const { randomBytes } = await import('node:crypto');
    const refreshToken = app.jwt.sign(
      { ...payload, jti: randomBytes(16).toString('hex') },
      { expiresIn: process.env['JWT_REFRESH_EXPIRES_IN'] ?? '30d' },
    );

    await prisma.sessao.create({
      data: {
        usuarioId: usuario.id,
        token: refreshToken,
        dispositivo: request.headers['user-agent'] ?? null,
        ip: request.ip,
        expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      },
    });

    await prisma.usuario.update({
      where: { id: usuario.id },
      data: { ultimoLoginEm: new Date() },
    });

    const empresas = await prisma.usuarioEmpresa.findMany({
      where: { usuarioId: usuario.id },
      include: { empresa: { select: { id: true, nome: true } } },
    });

    await registrarAuditoria({
      req: request,
      acao: 'login',
      modulo: 'auth',
      entidadeId: usuario.id,
      empresaId: empresas[0]?.empresaId,
      descricao: `Login de ${usuario.email}`,
      usuarioOverride: { id: usuario.id, email: usuario.email },
    });

    return reply.send({
      accessToken,
      refreshToken,
      usuario: {
        id: usuario.id,
        nome: usuario.nome,
        email: usuario.email,
        papel: payload.papel,
        papelSistema: payload.papelSistema ?? null,
        empresas: empresas.map((ue) => ({
          id: ue.empresaId,
          nome: ue.empresa.nome,
          papel: ue.papel,
        })),
      },
    });
  });

  // POST /auth/refresh
  app.post('/refresh', async (request, reply) => {
    const { refreshToken } = request.body as { refreshToken: string };
    try {
      const payload = app.jwt.verify(refreshToken) as { sub: string; email: string };
      const sessao = await prisma.sessao.findUnique({ where: { token: refreshToken } });
      if (!sessao || sessao.expiresAt < new Date()) {
        return reply.code(401).send({ error: 'Sessão expirada' });
      }

      const usuario = await prisma.usuario.findUnique({
        where: { id: payload.sub },
        include: { empresas: true },
      });
      if (!usuario) return reply.code(401).send({ error: 'Sessão expirada' });

      // O /refresh reconstrói as claims do banco, mas não repetia os dois gates do
      // /login — então um grupo suspenso por inadimplência (ADR-014) seguia emitindo
      // access token de 8h por até 30 dias (a vida do refresh), bastando não deslogar.
      if (usuario.forcarTrocaSenha) {
        return reply.code(428).send({ code: 'troca_senha_requerida', error: 'Troque a senha para continuar.' });
      }

      const newPayload = await buildTokenPayload(usuario);

      if (!newPayload.papelSistema && newPayload.grupoId) {
        const { grupoOperante } = await import('../plataforma/assinatura.service.js');
        if (!(await grupoOperante(newPayload.grupoId))) {
          return reply.code(403).send({
            code: 'grupo_suspenso',
            error: 'O acesso do seu grupo está suspenso. Fale com o suporte da plataforma.',
          });
        }
      }

      const accessToken = app.jwt.sign(newPayload);
      return reply.send({ accessToken });
    } catch {
      return reply.code(401).send({ error: 'Sessão expirada' });
    }
  });

  // POST /auth/logout
  app.post('/logout', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { refreshToken } = request.body as { refreshToken?: string };
    if (refreshToken) await invalidarSessao(refreshToken);
    await registrarAuditoria({ req: request, acao: 'logout', modulo: 'auth', descricao: 'Logout' });
    return reply.send({ ok: true });
  });

  // POST /auth/push-token — registra/atualiza o token de push do app (Expo).
  // Enviar { token: null } remove (ex.: usuário desativou notificações no device).
  app.post('/push-token', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { token } = (request.body ?? {}) as { token?: string | null };
    const valido = typeof token === 'string' && /^Expo(nent)?PushToken\[.+\]$/.test(token.trim());
    await prisma.usuario.update({
      where: { id: request.user.sub },
      data: { expoPushToken: valido ? token!.trim() : null },
    });
    return reply.send({ ok: true, registrado: valido });
  });

  // GET /auth/sessoes
  app.get('/sessoes', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user;
    const sessoes = await prisma.sessao.findMany({
      where: { usuarioId: user.sub, expiresAt: { gt: new Date() } },
      select: { id: true, dispositivo: true, ip: true, createdAt: true },
    });
    return reply.send(sessoes);
  });

  // DELETE /auth/sessoes/:id
  app.delete('/sessoes/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    await prisma.sessao.deleteMany({ where: { id, usuarioId: request.user.sub } });
    return reply.send({ ok: true });
  });

  // POST /auth/trocar-senha-inicial — fluxo do 1º login (#63): a conta nasce com
  // forcarTrocaSenha=true (seed do Root, convites futuros) e só destrava aqui.
  // Não exige token (o login está bloqueado); valida a senha atual.
  app.post('/trocar-senha-inicial', { config: LIMITE_CREDENCIAL }, async (request, reply) => {
    const { email, senhaAtual, novaSenha } = (request.body ?? {}) as { email?: string; senhaAtual?: string; novaSenha?: string };
    if (!email || !senhaAtual || !novaSenha) return reply.code(400).send({ error: 'Dados incompletos.' });
    if (novaSenha.length < 10) return reply.code(400).send({ error: 'A nova senha deve ter ao menos 10 caracteres.' });
    if (novaSenha === senhaAtual) return reply.code(400).send({ error: 'A nova senha deve ser diferente da atual.' });

    const usuario = await autenticarUsuario(email.trim().toLowerCase(), senhaAtual); // reusa lockout/rate
    if (!usuario.forcarTrocaSenha) return reply.code(409).send({ error: 'Esta conta não exige troca de senha.' });

    await prisma.usuario.update({
      where: { id: usuario.id },
      data: { senhaHash: await hashSenha(novaSenha), forcarTrocaSenha: false },
    });
    await prisma.sessao.deleteMany({ where: { usuarioId: usuario.id } }); // mata sessões antigas
    await registrarAuditoria({
      req: request, acao: 'update', modulo: 'auth', entidadeId: usuario.id,
      descricao: `Troca de senha inicial concluída (${usuario.email})`,
      usuarioOverride: { id: usuario.id, email: usuario.email },
    });
    return reply.send({ ok: true });
  });

  // POST /auth/esqueci-senha — solicita recuperação (#auditoria Fase 2).
  // Resposta SEMPRE 200 (anti-enumeração): não revela se o e-mail existe.
  app.post('/esqueci-senha', { config: LIMITE_CREDENCIAL }, async (request, reply) => {
    const { email } = (request.body ?? {}) as { email?: string };
    const emailNorm = (email ?? '').trim().toLowerCase();
    if (emailNorm) {
      const usuario = await prisma.usuario.findUnique({ where: { email: emailNorm } });
      if (usuario) {
        const { randomBytes, createHash } = await import('node:crypto');
        const tokenRaw = randomBytes(32).toString('hex');
        const tokenHash = createHash('sha256').update(tokenRaw).digest('hex');
        await prisma.usuario.update({
          where: { id: usuario.id },
          data: { resetToken: tokenHash, resetTokenExpires: new Date(Date.now() + HORAS_RESET * 60 * 60 * 1000) },
        });
        const link = `${process.env['FRONTEND_URL'] ?? 'http://localhost:5173'}/redefinir-senha?token=${tokenRaw}`;
        await enfileirarEmail(emailResetSenha(usuario.email, usuario.nome, link));
        request.log.info(`🔑 reset de senha solicitado para ${usuario.email}`);
      }
    }
    return reply.send({ ok: true, mensagem: 'Se o e-mail existir, enviaremos as instruções de recuperação.' });
  });

  // POST /auth/redefinir-senha — conclui a recuperação com o token do e-mail.
  app.post('/redefinir-senha', { config: LIMITE_CREDENCIAL }, async (request, reply) => {
    const { token, novaSenha } = (request.body ?? {}) as { token?: string; novaSenha?: string };
    if (!token || !novaSenha) return reply.code(400).send({ error: 'Dados incompletos.' });

    const check = validarSenhaForte(novaSenha);
    if (!check.valida) return reply.code(400).send({ error: check.erros[0] });

    const { createHash } = await import('node:crypto');
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const usuario = await prisma.usuario.findFirst({
      where: { resetToken: tokenHash, resetTokenExpires: { gt: new Date() } },
    });
    if (!usuario) return reply.code(400).send({ error: 'Link inválido ou expirado. Solicite um novo.' });

    await prisma.usuario.update({
      where: { id: usuario.id },
      data: {
        senhaHash: await hashSenha(novaSenha),
        resetToken: null,
        resetTokenExpires: null,
        forcarTrocaSenha: false,
        tentativasFalhas: 0,
        bloqueadoAte: null,
      },
    });
    await prisma.sessao.deleteMany({ where: { usuarioId: usuario.id } }); // mata sessões antigas
    await registrarAuditoria({
      req: request, acao: 'update', modulo: 'auth', entidadeId: usuario.id,
      descricao: `Senha redefinida via recuperação (${usuario.email})`,
      usuarioOverride: { id: usuario.id, email: usuario.email },
    });
    return reply.send({ ok: true });
  });

  // POST /auth/2fa/setup
  app.post('/2fa/setup', { onRequest: [app.authenticate], config: LIMITE_CREDENCIAL }, async (request, reply) => {
    // Reconfigurar 2FA JÁ ATIVO exige a senha atual. Sem isso, quem estivesse de posse
    // apenas de um access token roubado (sem a senha) chamava setup+activate e trocava
    // o segredo TOTP da vítima pelo próprio — tomando o segundo fator no exato momento
    // em que ele deveria proteger. Para conta `dev`, é o gate de plataforma inteiro.
    const atual = await prisma.usuario.findUnique({ where: { id: request.user.sub } });
    if (atual?.twoFactorEnabled) {
      const { senhaAtual } = (request.body ?? {}) as { senhaAtual?: string };
      const ok = senhaAtual ? await bcrypt.compare(senhaAtual, atual.senhaHash) : false;
      if (!ok) {
        return reply.code(403).send({ code: 'senha_requerida', error: 'Confirme sua senha para reconfigurar o 2FA.' });
      }
      await registrarAuditoria({
        req: request, acao: 'update', modulo: 'auth', entidadeId: request.user.sub,
        descricao: 'Reconfigurou o 2FA (segredo TOTP substituído)',
      });
    }
    const { secret, qr } = await gerarQrCode2FA(request.user.sub, request.user.email);
    return reply.send({ secret, qr });
  });

  // POST /auth/2fa/activate — devolve os BACKUP CODES uma única vez (#63).
  app.post('/2fa/activate', { onRequest: [app.authenticate], config: LIMITE_CREDENCIAL }, async (request, reply) => {
    const { code } = request.body as { code: string };
    const ok = await ativar2FA(request.user.sub, code);
    if (!ok) return reply.code(400).send({ error: 'Código inválido' });
    const backupCodes = await gerarBackupCodes(request.user.sub);
    await registrarAuditoria({
      req: request, acao: 'update', modulo: 'auth', entidadeId: request.user.sub,
      descricao: `2FA ativado (${request.user.email})`,
    });
    return reply.send({ ok: true, backupCodes, aviso: 'Guarde estes códigos — não serão exibidos novamente.' });
  });

  // POST /auth/senha
  app.post('/senha', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { senhaAtual, novaSenha } = alterarSenhaSchema.parse(request.body);

    const usuario = await prisma.usuario.findUnique({ where: { id: request.user.sub } });
    if (!usuario) return reply.code(404).send({ error: 'Usuário não encontrado' });

    const { default: bcrypt } = await import('bcryptjs');
    const valida = await bcrypt.compare(senhaAtual, usuario.senhaHash);
    if (!valida) return reply.code(400).send({ error: 'Senha atual incorreta' });

    const hash = await hashSenha(novaSenha);
    await prisma.usuario.update({ where: { id: request.user.sub }, data: { senhaHash: hash } });

    // Invalidar todas as sessões após troca de senha
    await prisma.sessao.deleteMany({ where: { usuarioId: request.user.sub } });

    return reply.send({ ok: true });
  });

  // GET /auth/me
  app.get('/me', { onRequest: [app.authenticate] }, async (request, reply) => {
    const usuario = await prisma.usuario.findUnique({
      where: { id: request.user.sub },
      include: { empresas: { include: { empresa: true } } },
      omit: { senhaHash: true, twoFactorSecret: true },
    });
    return reply.send(usuario);
  });

  // PUT /auth/perfil
  app.put('/perfil', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { nome, email } = perfilSchema.parse(request.body);

    const usuarioAtual = await prisma.usuario.findUnique({ where: { id: request.user.sub } });
    if (!usuarioAtual) return reply.code(404).send({ error: 'Usuário não encontrado' });

    const updates: Record<string, string> = { nome };

    // Email mudou: manter email antigo até confirmação (não implementado aqui — apenas atualiza)
    if (email !== usuarioAtual.email) {
      const existe = await prisma.usuario.findUnique({ where: { email } });
      if (existe) return reply.code(400).send({ error: 'E-mail já em uso' });
      updates['email'] = email;
    }

    await prisma.usuario.update({ where: { id: request.user.sub }, data: updates });
    return reply.send({ ok: true });
  });
};

export default authRoutes;
