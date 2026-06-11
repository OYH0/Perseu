import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../db/prisma.js';
import { type JwtPayload, requirePlataforma } from '../../middleware/auth.js';
import { provisionarGrupo, listarGrupos, SETORES, ProvisioningError } from './provisioning.service.js';
import { registrarAuditoria } from '../audit/audit.service.js';
import { publicarProdutoUpsert, publicarClienteUpsert, publicarEmpresaUpsert, publicarOperadorUpsert, produtoDeItem, clienteUpsertDe, empresaUpsertDe } from '../../eventos/publisher.js';

const provisionarSchema = z.object({
  nomeGrupo: z.string().min(2, 'Nome do grupo muito curto').max(80),
  setor: z.string().min(1),
  corAccent: z.string().max(40).optional(),
  slogan: z.string().max(120).optional(),
  empresaNome: z.string().min(2, 'Nome da empresa muito curto').max(80),
  masterNome: z.string().min(2, 'Nome do responsável muito curto').max(80),
  masterEmail: z.string().email('E-mail inválido'),
  masterSenha: z.string().min(8, 'Senha deve ter ao menos 8 caracteres'),
});

const adminRoutes: FastifyPluginAsync = async (app) => {
  // GET /admin/plataforma/resumo — KPIs globais do SaaS (só DEV).
  app.get('/plataforma/resumo', { onRequest: [app.authenticate] }, async (request, reply) => {
    if (!requirePlataforma(request, reply)) return;
    const [grupos, empresas, usuarios, operadores] = await Promise.all([
      prisma.grupo.count(),
      prisma.empresa.count(),
      prisma.usuario.count({ where: { papelSistema: null } }), // só usuários de cliente
      prisma.operadorCaixa.count(),
    ]);
    return reply.send({ grupos, empresas, usuarios, operadores });
  });

  // GET /admin/plataforma/assinaturas — plano/status/uso por grupo (#66). Só DEV.
  app.get('/plataforma/assinaturas', { onRequest: [app.authenticate] }, async (request, reply) => {
    if (!requirePlataforma(request, reply)) return;
    const { visaoAssinaturas } = await import('../plataforma/assinatura.service.js');
    const { PLANOS } = await import('../plataforma/planos.js');
    return reply.send({ assinaturas: await visaoAssinaturas(), planos: Object.values(PLANOS) });
  });

  // PUT /admin/plataforma/assinaturas/:grupoId — alterar plano / cortesia / suspender. Só DEV.
  app.put('/plataforma/assinaturas/:grupoId', { onRequest: [app.authenticate] }, async (request, reply) => {
    if (!requirePlataforma(request, reply)) return;
    const { grupoId } = request.params as { grupoId: string };
    const schema = z.object({
      plano: z.enum(['base', 'pro', 'enterprise', 'custom']).optional(),
      status: z.enum(['trial', 'ativo', 'inadimplente', 'suspenso', 'cortesia']).optional(),
      trialAte: z.string().datetime().nullable().optional(),
      expiraEm: z.string().datetime().nullable().optional(), // null = nunca expira
    });
    const input = schema.parse(request.body);
    const grupo = await prisma.grupo.findUnique({ where: { id: grupoId } });
    if (!grupo) return reply.code(404).send({ error: 'Grupo não encontrado.' });

    const { assinaturaDoGrupo } = await import('../plataforma/assinatura.service.js');
    await assinaturaDoGrupo(grupoId); // garante existência
    const user = request.user as JwtPayload;
    const a = await prisma.assinatura.update({
      where: { grupoId },
      data: {
        ...(input.plano && { plano: input.plano }),
        ...(input.status && { status: input.status }),
        ...(input.trialAte !== undefined && { trialAte: input.trialAte ? new Date(input.trialAte) : null }),
        ...(input.expiraEm !== undefined && { expiraEm: input.expiraEm ? new Date(input.expiraEm) : null }),
        liberadoPor: user.email,
      },
    });
    await registrarAuditoria({
      req: request, acao: 'update', modulo: 'assinatura', entidadeId: grupoId,
      descricao: `Assinatura do grupo "${grupo.nome}": plano=${a.plano} status=${a.status}${a.expiraEm ? ` expira=${a.expiraEm.toISOString().slice(0, 10)}` : ''}`,
      depois: { plano: a.plano, status: a.status, expiraEm: a.expiraEm, trialAte: a.trialAte },
    });
    return reply.send(a);
  });

  // GET /admin/plataforma/dlq — eventos que esgotaram retentativas (#63). Só DEV.
  app.get('/plataforma/dlq', { onRequest: [app.authenticate] }, async (request, reply) => {
    if (!requirePlataforma(request, reply)) return;
    const { Queue } = await import('bullmq');
    const { FILA_DLQ } = await import('@churrascaria/contracts');
    const dlq = new Queue(FILA_DLQ, {
      connection: { host: process.env['REDIS_HOST'] ?? 'localhost', port: parseInt(process.env['REDIS_PORT'] ?? '6379') },
    });
    try {
      const total = await dlq.count();
      const jobs = await dlq.getJobs(['waiting', 'delayed', 'failed', 'completed'], 0, 19);
      return reply.send({ total, itens: jobs.map((j) => j.data) });
    } finally {
      await dlq.close();
    }
  });

  // GET /admin/grupos — lista todos os grupos. Função de PLATAFORMA (só DEV).
  app.get('/grupos', { onRequest: [app.authenticate] }, async (request, reply) => {
    if (!requirePlataforma(request, reply)) return;
    return reply.send({ grupos: await listarGrupos(), setores: Object.entries(SETORES).map(([id, s]) => ({ id, rotulo: s.rotulo, modulos: s.modulos, tipos: s.tipos.map((t) => t.nome) })) });
  });

  // POST /admin/grupos — provisiona um grupo novo e independente (tenant). Só DEV.
  app.post('/grupos', { onRequest: [app.authenticate] }, async (request, reply) => {
    if (!requirePlataforma(request, reply)) return;
    const input = provisionarSchema.parse(request.body);
    try {
      const r = await provisionarGrupo(input);
      await registrarAuditoria({
        req: request, acao: 'create', modulo: 'grupo', entidadeId: r.grupoId,
        empresaId: r.empresaId,
        descricao: `Provisionou o grupo "${r.nomeGrupo}" (setor ${r.setor}) com empresa "${r.empresaNome}" e master ${r.masterEmail}`,
        depois: { grupoId: r.grupoId, setor: r.setor, tipos: r.tiposCriados },
      });
      return reply.code(201).send(r);
    } catch (e) {
      if (e instanceof ProvisioningError) return reply.code(e.statusCode).send({ error: e.message });
      throw e;
    }
  });

  // POST /admin/sync/pdv — backfill global p/ o PDV. Função de PLATAFORMA (só DEV).
  app.post('/sync/pdv', { onRequest: [app.authenticate] }, async (request, reply) => {
    if (!requirePlataforma(request, reply)) return;

    const empresas = await prisma.empresa.findMany({ include: { grupo: { select: { nome: true } } } });
    const configs = await prisma.empresaConfig.findMany({ select: { empresaId: true, automacoes: true } });
    const cfgPorEmpresa = new Map(configs.map((c) => [c.empresaId, c.automacoes]));
    for (const e of empresas) await publicarEmpresaUpsert(empresaUpsertDe({ id: e.id, nome: e.nome, grupoNome: e.grupo?.nome ?? null, automacoes: cfgPorEmpresa.get(e.id) }));

    const itens = await prisma.itemEstoque.findMany({ where: { deletedAt: null } });
    for (const i of itens) await publicarProdutoUpsert(produtoDeItem(i));

    const clientes = await prisma.cliente.findMany({ where: { deletedAt: null } });
    for (const c of clientes) await publicarClienteUpsert(clienteUpsertDe(c));

    const nomeEmp = new Map(empresas.map((e) => [e.id, e.nome]));
    const operadores = await prisma.operadorCaixa.findMany();
    for (const o of operadores) await publicarOperadorUpsert({ id: o.id, grupoId: o.grupoId, nome: o.nome, codigo: o.codigo, pinHash: o.pinHash, ativo: o.ativo, papel: o.papel as 'operador', supervisor: o.supervisor, empresas: o.empresasAutorizadas.map((id) => ({ id, nome: nomeEmp.get(id) ?? id })) });

    return reply.send({ empresas: empresas.length, produtos: itens.length, clientes: clientes.length, operadores: operadores.length });
  });

  // GET /admin/usuarios — lista todos os usuários do grupo (admin/master)
  app.get('/usuarios', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    if (user.papel === 'staff') return reply.code(403).send({ error: 'Acesso não autorizado' });

    const empresaIdsFiltro = user.papel === 'master' ? undefined : user.empresaIds;

    const usuarios = await prisma.usuario.findMany({
      where: empresaIdsFiltro ? { empresas: { some: { empresaId: { in: empresaIdsFiltro } } } } : undefined,
      include: {
        empresas: { include: { empresa: { select: { id: true, nome: true } } } },
      },
      orderBy: { nome: 'asc' },
    });

    return reply.send(
      usuarios.map((u) => ({
        id: u.id,
        nome: u.nome,
        email: u.email,
        ultimoLoginEm: u.ultimoLoginEm,
        twoFactorEnabled: u.twoFactorEnabled,
        empresas: u.empresas.map((ue) => ({
          id: ue.empresaId,
          nome: ue.empresa.nome,
          papel: ue.papel,
          permissoes: ue.permissoes,
        })),
      })),
    );
  });

  // GET /admin/estrutura — estrutura do grupo (empresas, unidades, módulos, totais)
  app.get('/estrutura', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    if (user.papel === 'staff') return reply.code(403).send({ error: 'Acesso não autorizado' });

    const empresaIdsFiltro = user.papel === 'master' ? undefined : user.empresaIds;

    const empresas = await prisma.empresa.findMany({
      where: empresaIdsFiltro ? { id: { in: empresaIdsFiltro } } : undefined,
      include: {
        grupo: { select: { id: true, nome: true } },
        unidades: { select: { id: true, nome: true, codigo: true, cidade: true } },
        _count: { select: { usuariosEmpresas: true } },
      },
    });
    const grupos = Array.from(
      new Map(
        empresas
          .filter((e) => e.grupo)
          .map((e) => [e.grupo!.id, { id: e.grupo!.id, nome: e.grupo!.nome }]),
      ).values(),
    );

    const MODULOS = ['Financeiro', 'Estoque', 'Pedidos', 'CRM', 'RH', 'Alertas'];

    const totalUsuarios = await prisma.usuario.count();
    const ativos30d = await prisma.usuario.count({
      where: { ultimoLoginEm: { gte: new Date(Date.now() - 30 * 86_400_000) } },
    });
    const masters = await prisma.usuarioEmpresa.count({ where: { papel: 'master' } });
    const convitesAbertos = await prisma.conviteUsuario.count({
      where: { usadoEm: null, expiresAt: { gte: new Date() } },
    });

    return reply.send({
      grupos,
      empresas: empresas.map((e) => ({
        id: e.id,
        nome: e.nome,
        cnpj: e.cnpj,
        grupoId: e.grupoId,
        grupoNome: e.grupo?.nome ?? null,
        unidades: e.unidades,
        usuariosCount: e._count.usuariosEmpresas,
      })),
      modulos: MODULOS,
      kpis: {
        totalUsuarios,
        ativos30d,
        masters,
        convitesAbertos,
      },
    });
  });
};

export default adminRoutes;
