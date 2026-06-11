import type { FastifyPluginAsync } from 'fastify';
import { loginSchema, alterarSenhaSchema, perfilSchema } from '@churrascaria/shared';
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
const LIMITE_CREDENCIAL = { rateLimit: { max: process.env['NODE_ENV'] === 'test' ? 1000 : 5, timeWindow: '1 minute' } };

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

      const newPayload = await buildTokenPayload(usuario);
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

  // POST /auth/2fa/setup
  app.post('/2fa/setup', { onRequest: [app.authenticate], config: LIMITE_CREDENCIAL }, async (request, reply) => {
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
