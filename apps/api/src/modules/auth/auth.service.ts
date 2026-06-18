import bcrypt from 'bcryptjs';
import { authenticator } from 'otplib';
import * as qrcode from 'qrcode';
import { prisma } from '../../db/prisma.js';
import { redis } from '../../db/redis.js';

const BCRYPT_ROUNDS = parseInt(process.env['BCRYPT_ROUNDS'] ?? '12');
const MAX_TENTATIVAS = 5;
const BLOQUEIO_MINUTOS = 15;
const RATE_KEY = (email: string) => `login:tentativas:${email}`;

export async function autenticarUsuario(email: string, senha: string) {
  // Sempre retornar a mesma mensagem — evitar enumeração de usuários
  const ERRO_CREDENCIAIS = 'Credenciais inválidas';

  const rateKey = RATE_KEY(email);
  const tentativas = parseInt((await redis.get(rateKey)) ?? '0');

  if (tentativas >= MAX_TENTATIVAS) {
    throw { statusCode: 429, message: 'Conta temporariamente bloqueada. Tente em 15 minutos.' };
  }

  const usuario = await prisma.usuario.findUnique({
    where: { email },
    include: {
      empresas: true,
    },
  });

  if (!usuario) {
    await redis.incr(rateKey);
    await redis.expire(rateKey, BLOQUEIO_MINUTOS * 60);
    throw { statusCode: 401, message: ERRO_CREDENCIAIS };
  }

  const senhaValida = await bcrypt.compare(senha, usuario.senhaHash);
  if (!senhaValida) {
    await redis.incr(rateKey);
    await redis.expire(rateKey, BLOQUEIO_MINUTOS * 60);
    throw { statusCode: 401, message: ERRO_CREDENCIAIS };
  }

  // Limpar contador após sucesso
  await redis.del(rateKey);

  return usuario;
}

export async function verificarTotp(usuarioId: string, code: string): Promise<boolean> {
  const usuario = await prisma.usuario.findUnique({ where: { id: usuarioId } });
  if (!usuario?.twoFactorSecret) return false;
  return authenticator.verify({ token: code, secret: usuario.twoFactorSecret });
}

export async function gerarQrCode2FA(usuarioId: string, email: string) {
  const secret = authenticator.generateSecret();
  const otpauth = authenticator.keyuri(email, 'Churrascaria System', secret);
  const qr = await qrcode.toDataURL(otpauth);

  await prisma.usuario.update({
    where: { id: usuarioId },
    data: { twoFactorSecret: secret },
  });

  return { secret, qr };
}

export async function ativar2FA(usuarioId: string, code: string): Promise<boolean> {
  const usuario = await prisma.usuario.findUnique({ where: { id: usuarioId } });
  if (!usuario?.twoFactorSecret) return false;

  const valido = authenticator.verify({ token: code, secret: usuario.twoFactorSecret });
  if (!valido) return false;

  await prisma.usuario.update({
    where: { id: usuarioId },
    data: { twoFactorEnabled: true },
  });

  return true;
}

export async function hashSenha(senha: string): Promise<string> {
  return bcrypt.hash(senha, BCRYPT_ROUNDS);
}

export async function invalidarSessao(token: string) {
  await prisma.sessao.deleteMany({ where: { token } });
}

const ORDEM_PAPEL: Record<string, number> = { staff: 0, admin: 1, master: 2 };

/** Normaliza UsuarioEmpresa.permissoes (Json [{modulo,acoes}]) → { modulo: acoes[] }. */
function mapaPermissoes(perm: unknown): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  if (Array.isArray(perm)) {
    for (const p of perm as { modulo?: string; acoes?: string[] }[]) {
      if (p && typeof p.modulo === 'string') out[p.modulo] = Array.isArray(p.acoes) ? p.acoes : [];
    }
  }
  return out;
}

export async function buildTokenPayload(usuario: { id: string; email: string; papelSistema?: string | null; twoFactorEnabled?: boolean; empresas: { papel: string; empresaId: string; permissoes?: unknown }[] }) {
  const tfa = usuario.twoFactorEnabled === true; // claim: 2FA ativo (gate de plataforma, #63)
  // Usuário de PLATAFORMA (dev/suporte/auditoria): existe FORA dos grupos.
  // empresaIds sempre vazio — mesmo que alguém vincule empresas por engano, o token ignora.
  if (usuario.papelSistema) {
    return { sub: usuario.id, email: usuario.email, papel: 'master' as const, papelSistema: usuario.papelSistema, tfa, empresaIds: [] as string[], grupoId: null, permissoes: {} as Record<string, Record<string, string[]>> };
  }

  // Papel = o mais alto entre as empresas do usuário (master > admin > staff).
  let papel: 'master' | 'admin' | 'staff' = 'staff';
  for (const e of usuario.empresas) {
    if ((ORDEM_PAPEL[e.papel] ?? 0) > ORDEM_PAPEL[papel]!) papel = e.papel as 'master' | 'admin' | 'staff';
  }

  // Permissões por módulo, por empresa (RBAC granular). Master bypassa (acesso total
  // ao grupo) → mapa vazio mantém o token enxuto; o guard libera master por papel.
  const permissoes: Record<string, Record<string, string[]>> = {};
  if (papel !== 'master') {
    for (const e of usuario.empresas) permissoes[e.empresaId] = mapaPermissoes(e.permissoes);
  }

  // Descobre os grupos do usuário a partir das empresas atribuídas.
  const assigned = usuario.empresas.map((e) => e.empresaId);
  const empresasAtribuidas = await prisma.empresa.findMany({ where: { id: { in: assigned } }, select: { grupoId: true } });
  const grupoIds = [...new Set(empresasAtribuidas.map((e) => e.grupoId).filter((g): g is string => !!g))];

  // Master vê TODAS as empresas do(s) seu(s) grupo(s) — mas só do grupo (isolamento multi-tenant).
  // Admin/staff continuam restritos às empresas explicitamente atribuídas.
  let empresaIds = assigned;
  if (papel === 'master' && grupoIds.length > 0) {
    const doGrupo = await prisma.empresa.findMany({ where: { grupoId: { in: grupoIds } }, select: { id: true } });
    empresaIds = doGrupo.map((e) => e.id);
  }

  return { sub: usuario.id, email: usuario.email, papel, papelSistema: null, tfa, empresaIds, grupoId: grupoIds[0] ?? null, permissoes };
}

/* ── Backup codes do 2FA (#63) — gerados na ativação, consumidos no uso ───── */

import { createHash, randomBytes } from 'node:crypto';

const hashCode = (c: string) => createHash('sha256').update(c).digest('hex');

/** Gera 10 códigos de recuperação; guarda os hashes e devolve o texto UMA vez. */
export async function gerarBackupCodes(usuarioId: string): Promise<string[]> {
  const codes = Array.from({ length: 10 }, () => randomBytes(4).toString('hex')); // 8 chars
  await prisma.usuario.update({ where: { id: usuarioId }, data: { backupCodes: codes.map(hashCode) } });
  return codes;
}

/** Tenta consumir um backup code (fallback quando o TOTP não está disponível). */
export async function consumirBackupCode(usuarioId: string, code: string): Promise<boolean> {
  const u = await prisma.usuario.findUnique({ where: { id: usuarioId }, select: { backupCodes: true } });
  const hashes = (u?.backupCodes as string[] | null) ?? [];
  const h = hashCode(code.trim().toLowerCase());
  if (!hashes.includes(h)) return false;
  await prisma.usuario.update({ where: { id: usuarioId }, data: { backupCodes: hashes.filter((x) => x !== h) } });
  return true;
}
