import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { validarBackup, contarTotais, totalRegistros, type BackupEnvelope } from '@churrascaria/shared';
import { prisma } from '../../db/prisma.js';
import { ehDev, type JwtPayload } from '../../middleware/auth.js';
import { registrarAuditoria } from '../audit/audit.service.js';
import { coletarBackup, restaurarBackup, checksum } from './backup.service.js';
import { criarZip } from '../../lib/zip.js';

/** Backup é ação de governança: só master/admin (e DEV). Staff bloqueado. */
function podeBackup(user: JwtPayload): boolean {
  return ehDev(user) || user.papel === 'master' || user.papel === 'admin';
}
function podeEmpresa(user: JwtPayload, empresaId: string): boolean {
  return ehDev(user) || user.empresaIds.includes(empresaId);
}

const backupRoutes: FastifyPluginAsync = async (app) => {
  // POST /backups — gera e arquiva um backup da empresa
  app.post('/', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const { empresaId } = (request.body ?? {}) as { empresaId?: string };
    if (!empresaId) return reply.code(400).send({ error: 'empresaId é obrigatório' });
    if (!podeBackup(user)) return reply.code(403).send({ error: 'Apenas master/admin podem gerar backups' });
    if (!podeEmpresa(user, empresaId)) return reply.code(403).send({ error: 'Acesso não autorizado' });

    const env = await coletarBackup(empresaId);
    const conteudo = JSON.stringify(env);
    const totais = contarTotais(env.entidades);
    const backup = await prisma.backup.create({
      data: {
        empresaId, empresaNome: env.empresa.nome, versao: env.versao,
        tamanhoBytes: Buffer.byteLength(conteudo, 'utf8'), checksum: checksum(conteudo),
        totais, conteudo, criadoPorId: user.sub, criadoPorNome: user.email,
      },
      select: { id: true, createdAt: true, tamanhoBytes: true, totais: true, versao: true },
    });
    await registrarAuditoria({ req: request, acao: 'create', modulo: 'backup', entidadeId: backup.id, empresaId, descricao: `Gerou backup (${totalRegistros(totais)} registros)` });
    return reply.code(201).send({ ...backup, totalRegistros: totalRegistros(totais) });
  });

  // GET /backups?empresaId= — histórico (sem o conteúdo)
  app.get('/', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const { empresaId } = request.query as { empresaId?: string };
    if (!empresaId) return reply.code(400).send({ error: 'empresaId é obrigatório' });
    if (!podeBackup(user)) return reply.code(403).send({ error: 'Apenas master/admin' });
    if (!podeEmpresa(user, empresaId)) return reply.code(403).send({ error: 'Acesso não autorizado' });
    const backups = await prisma.backup.findMany({
      where: { empresaId },
      orderBy: { createdAt: 'desc' },
      select: { id: true, createdAt: true, tamanhoBytes: true, totais: true, versao: true, criadoPorNome: true, checksum: true },
    });
    return reply.send(backups.map((b) => ({ ...b, totalRegistros: totalRegistros(b.totais as Record<string, number>) })));
  });

  // GET /backups/:id/download?formato=json|zip
  app.get('/:id/download', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const { id } = request.params as { id: string };
    const { formato = 'json' } = request.query as { formato?: string };
    if (!podeBackup(user)) return reply.code(403).send({ error: 'Apenas master/admin' });
    const backup = await prisma.backup.findUnique({ where: { id }, select: { empresaId: true, empresaNome: true, conteudo: true, checksum: true, createdAt: true } });
    if (!backup) return reply.code(404).send({ error: 'Backup não encontrado' });
    if (!podeEmpresa(user, backup.empresaId)) return reply.code(403).send({ error: 'Acesso não autorizado' });

    // Integridade: o conteúdo armazenado bate com o checksum?
    if (checksum(backup.conteudo) !== backup.checksum) {
      return reply.code(500).send({ error: 'Backup corrompido (checksum não confere)' });
    }
    const slug = backup.empresaNome.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'empresa';
    const dia = backup.createdAt.toISOString().slice(0, 10);
    const baseNome = `backup-${slug}-${dia}`;

    if (formato === 'zip') {
      const zip = criarZip(`${baseNome}.json`, backup.conteudo);
      reply.header('content-type', 'application/zip');
      reply.header('content-disposition', `attachment; filename="${baseNome}.zip"`);
      return reply.send(zip);
    }
    reply.header('content-type', 'application/json; charset=utf-8');
    reply.header('content-disposition', `attachment; filename="${baseNome}.json"`);
    return reply.send(backup.conteudo);
  });

  // POST /backups/importar — restaura para uma NOVA empresa (master apenas)
  const importarSchema = z.object({
    conteudo: z.string().min(2).optional(),
    backupId: z.string().uuid().optional(),
  }).refine((d) => d.conteudo || d.backupId, { message: 'Informe conteudo ou backupId' });
  app.post('/importar', { onRequest: [app.authenticate], bodyLimit: 64 * 1024 * 1024 }, async (request, reply) => {
    const user = request.user as JwtPayload;
    if (!ehDev(user) && user.papel !== 'master') return reply.code(403).send({ error: 'Apenas master pode importar/restaurar (cria uma nova empresa)' });
    const parsed = importarSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Dados inválidos', detalhes: parsed.error.flatten() });

    // Origem: backup arquivado (verifica escopo + checksum) ou arquivo enviado.
    let conteudo = parsed.data.conteudo;
    if (parsed.data.backupId) {
      const b = await prisma.backup.findUnique({ where: { id: parsed.data.backupId }, select: { empresaId: true, conteudo: true, checksum: true } });
      if (!b) return reply.code(404).send({ error: 'Backup não encontrado' });
      if (!podeEmpresa(user, b.empresaId)) return reply.code(403).send({ error: 'Acesso não autorizado' });
      if (checksum(b.conteudo) !== b.checksum) return reply.code(422).send({ error: 'Backup corrompido (checksum não confere)' });
      conteudo = b.conteudo;
    }

    let env: BackupEnvelope;
    try { env = JSON.parse(conteudo!) as BackupEnvelope; }
    catch { return reply.code(422).send({ error: 'JSON inválido' }); }
    const val = validarBackup(env);
    if (!val.ok) return reply.code(422).send({ error: 'Backup inválido', erros: val.erros });

    // Nova empresa no grupo do usuário (master).
    const minha = await prisma.empresa.findFirst({ where: { id: { in: user.empresaIds } }, select: { grupoId: true } });
    const { empresaId, totais } = await restaurarBackup(env, minha?.grupoId ?? null, { id: user.sub });
    await registrarAuditoria({ req: request, acao: 'create', modulo: 'backup', entidadeId: empresaId, empresaId, descricao: `Restaurou backup → nova empresa (${totalRegistros(totais)} registros)` });
    return reply.code(201).send({ empresaId, totais, totalRegistros: totalRegistros(totais) });
  });

  // DELETE /backups/:id — remove do histórico
  app.delete('/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const { id } = request.params as { id: string };
    if (!podeBackup(user)) return reply.code(403).send({ error: 'Apenas master/admin' });
    const backup = await prisma.backup.findUnique({ where: { id }, select: { empresaId: true } });
    if (!backup) return reply.code(404).send({ error: 'Backup não encontrado' });
    if (!podeEmpresa(user, backup.empresaId)) return reply.code(403).send({ error: 'Acesso não autorizado' });
    await prisma.backup.delete({ where: { id } });
    return reply.send({ ok: true });
  });
};

export default backupRoutes;
