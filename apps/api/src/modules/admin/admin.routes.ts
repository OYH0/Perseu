import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../db/prisma.js';
import { type JwtPayload, requirePlataforma, ehDev, podeAcessarEmpresa } from '../../middleware/auth.js';
import { provisionarGrupo, listarGrupos, SETORES, ProvisioningError } from './provisioning.service.js';
import { registrarAuditoria } from '../audit/audit.service.js';
import { revogarAcessoEmpresa } from '../../lib/revogacao.js';
import { publicarProdutoUpsert, publicarClienteUpsert, publicarEmpresaUpsert, publicarOperadorUpsert, produtoDeItem, clienteUpsertDe, empresaUpsertDe } from '../../eventos/publisher.js';
import { conexaoRedis } from '../../lib/conexao-redis.js';

// "Último deploy" do CRM = boot do processo (até existir pipeline de deploy real).
const INICIO_PROCESSO = new Date();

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

  // GET /admin/plataforma/dashboard — visão mínima do SaaS: grupos por status,
  // receita estimada, distribuição por plano e status dos serviços (#66). Só DEV.
  app.get('/plataforma/dashboard', { onRequest: [app.authenticate] }, async (request, reply) => {
    if (!requirePlataforma(request, reply)) return;
    const { resumoBilling } = await import('../plataforma/assinatura.service.js');
    const billing = await resumoBilling();

    const servicos: Record<string, boolean> = { crmApi: true, pdvApi: false, postgres: false, redis: false, bullmq: false };
    try { await prisma.$queryRaw`SELECT 1`; servicos['postgres'] = true; } catch { /* down */ }
    try { const { redis } = await import('../../db/redis.js'); await redis.ping(); servicos['redis'] = true; } catch { /* down */ }
    if (servicos['redis']) {
      try {
        const { Queue } = await import('bullmq');
        const { FILA_CRM_PARA_PDV } = await import('@perseu/contracts');
        const q = new Queue(FILA_CRM_PARA_PDV, { connection: conexaoRedis() });
        try { await q.count(); servicos['bullmq'] = true; } finally { await q.close(); }
      } catch { /* down */ }
    }
    try {
      const base = process.env['PDV_API_URL'] ?? 'http://localhost:3002';
      const r = await fetch(`${base}/health/live`, { signal: AbortSignal.timeout(1500) });
      servicos['pdvApi'] = r.ok;
    } catch { /* down */ }

    return reply.send({ ...billing, servicos });
  });

  // GET /admin/plataforma/planos — catálogo de planos (tabela Plano). Só DEV.
  app.get('/plataforma/planos', { onRequest: [app.authenticate] }, async (request, reply) => {
    if (!requirePlataforma(request, reply)) return;
    const { listarPlanos } = await import('../plataforma/planos.js');
    return reply.send({ planos: await listarPlanos() });
  });

  // GET /admin/plataforma/assinaturas — plano/status/uso por grupo (#66). Só DEV.
  app.get('/plataforma/assinaturas', { onRequest: [app.authenticate] }, async (request, reply) => {
    if (!requirePlataforma(request, reply)) return;
    const { visaoAssinaturas } = await import('../plataforma/assinatura.service.js');
    const { listarPlanos } = await import('../plataforma/planos.js');
    return reply.send({ assinaturas: await visaoAssinaturas(), planos: await listarPlanos() });
  });

  // PUT /admin/plataforma/assinaturas/:grupoId — alterar plano/status/cortesia/datas/observações. Só DEV.
  app.put('/plataforma/assinaturas/:grupoId', { onRequest: [app.authenticate] }, async (request, reply) => {
    if (!requirePlataforma(request, reply)) return;
    const { grupoId } = request.params as { grupoId: string };
    const schema = z.object({
      planoId: z.string().min(1).optional(),
      status: z.enum(['trial', 'ativo', 'inadimplente', 'suspenso', 'cortesia']).optional(),
      trialAte: z.string().datetime().nullable().optional(),
      proximaCobranca: z.string().datetime().nullable().optional(),
      expiraEm: z.string().datetime().nullable().optional(), // null = nunca expira
      observacoes: z.string().max(2000).nullable().optional(),
    });
    const input = schema.parse(request.body);
    const grupo = await prisma.grupo.findUnique({ where: { id: grupoId } });
    if (!grupo) return reply.code(404).send({ error: 'Grupo não encontrado.' });
    if (input.planoId) {
      const planoOk = await prisma.plano.findUnique({ where: { id: input.planoId } });
      if (!planoOk) return reply.code(400).send({ error: 'Plano inexistente.' });
    }

    const { assinaturaDoGrupo } = await import('../plataforma/assinatura.service.js');
    const antes = await assinaturaDoGrupo(grupoId); // garante existência + snapshot p/ auditoria
    const user = request.user as JwtPayload;
    const a = await prisma.assinatura.update({
      where: { grupoId },
      data: {
        ...(input.planoId && { planoId: input.planoId }),
        ...(input.status && { status: input.status }),
        ...(input.trialAte !== undefined && { trialAte: input.trialAte ? new Date(input.trialAte) : null }),
        ...(input.proximaCobranca !== undefined && { proximaCobranca: input.proximaCobranca ? new Date(input.proximaCobranca) : null }),
        ...(input.expiraEm !== undefined && { expiraEm: input.expiraEm ? new Date(input.expiraEm) : null }),
        ...(input.observacoes !== undefined && { observacoes: input.observacoes }),
        liberadoPor: user.email,
      },
    });
    await registrarAuditoria({
      req: request, acao: 'update', modulo: 'assinatura', entidadeId: grupoId,
      descricao: `Assinatura do grupo "${grupo.nome}": plano=${a.planoId} status=${a.status}${a.expiraEm ? ` expira=${a.expiraEm.toISOString().slice(0, 10)}` : ''}`,
      antes: { planoId: antes.planoId, status: antes.status, expiraEm: antes.expiraEm, trialAte: antes.trialAte, proximaCobranca: antes.proximaCobranca, observacoes: antes.observacoes },
      depois: { planoId: a.planoId, status: a.status, expiraEm: a.expiraEm, trialAte: a.trialAte, proximaCobranca: a.proximaCobranca, observacoes: a.observacoes },
    });
    return reply.send(a);
  });

  // GET /admin/plataforma/assinaturas/:grupoId/historico — trilha de alterações. Só DEV.
  app.get('/plataforma/assinaturas/:grupoId/historico', { onRequest: [app.authenticate] }, async (request, reply) => {
    if (!requirePlataforma(request, reply)) return;
    const { grupoId } = request.params as { grupoId: string };
    const itens = await prisma.auditLog.findMany({
      where: { modulo: 'assinatura', entidadeId: grupoId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: { id: true, createdAt: true, usuarioEmail: true, descricao: true, antes: true, depois: true },
    });
    return reply.send({ itens });
  });

  // GET /admin/plataforma/auditoria — auditoria GLOBAL (todos os grupos). Só DEV.
  app.get('/plataforma/auditoria', { onRequest: [app.authenticate] }, async (request, reply) => {
    if (!requirePlataforma(request, reply)) return;
    const { modulo } = request.query as { modulo?: string };
    const itens = await prisma.auditLog.findMany({
      where: modulo ? { modulo } : undefined,
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: { id: true, createdAt: true, usuarioEmail: true, acao: true, modulo: true, descricao: true, empresaId: true },
    });
    return reply.send({ itens });
  });

  // GET /admin/plataforma/leads — leads capturados pela landing (#67). Só DEV.
  app.get('/plataforma/leads', { onRequest: [app.authenticate] }, async (request, reply) => {
    if (!requirePlataforma(request, reply)) return;
    const itens = await prisma.leadPlataforma.findMany({ orderBy: { criadoEm: 'desc' }, take: 100 });
    return reply.send({ itens, total: await prisma.leadPlataforma.count() });
  });

  // GET /admin/plataforma/projetos — visão arquitetural dos sistemas (CRM/PDV/Mobile). Só DEV.
  app.get('/plataforma/projetos', { onRequest: [app.authenticate] }, async (request, reply) => {
    if (!requirePlataforma(request, reply)) return;
    let pdvOk = false;
    try {
      const base = process.env['PDV_API_URL'] ?? 'http://localhost:3002';
      const r = await fetch(`${base}/health/live`, { signal: AbortSignal.timeout(1500) });
      pdvOk = r.ok;
    } catch { /* down */ }
    let versao: string | null = null;
    try {
      const { readFileSync } = await import('node:fs');
      versao = (JSON.parse(readFileSync('package.json', 'utf8')) as { version?: string }).version ?? null;
    } catch { /* sem versão */ }
    return reply.send({
      projetos: [
        { id: 'crm', nome: 'CRM', descricao: 'Sistema administrativo principal', status: 'online', versao, ultimoDeploy: INICIO_PROCESSO },
        { id: 'pdv', nome: 'PDV', descricao: 'Sistema operacional de vendas', status: pdvOk ? 'online' : 'offline', versao: null, ultimoDeploy: null },
        { id: 'mobile', nome: 'Mobile', descricao: 'Aplicativo operacional Android/iOS', status: 'desenvolvimento', versao: null, ultimoDeploy: null },
      ],
    });
  });

  // GET /admin/plataforma/dlq — eventos que esgotaram retentativas (#63). Só DEV.
  app.get('/plataforma/dlq', { onRequest: [app.authenticate] }, async (request, reply) => {
    if (!requirePlataforma(request, reply)) return;
    const { Queue } = await import('bullmq');
    const { FILA_DLQ } = await import('@perseu/contracts');
    const dlq = new Queue(FILA_DLQ, {
      connection: conexaoRedis(),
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

  // PUT /admin/grupos/:grupoId — editar nome/slogan do grupo (ação [Editar] da Plataforma). Só DEV.
  app.put('/grupos/:grupoId', { onRequest: [app.authenticate] }, async (request, reply) => {
    if (!requirePlataforma(request, reply)) return;
    const { grupoId } = request.params as { grupoId: string };
    const schema = z.object({ nome: z.string().min(2).max(80).optional(), slogan: z.string().max(120).nullable().optional() });
    const input = schema.parse(request.body);
    const grupo = await prisma.grupo.findUnique({ where: { id: grupoId } });
    if (!grupo) return reply.code(404).send({ error: 'Grupo não encontrado.' });
    const atualizado = await prisma.grupo.update({
      where: { id: grupoId },
      data: { ...(input.nome && { nome: input.nome.trim() }), ...(input.slogan !== undefined && { slogan: input.slogan?.trim() || null }) },
    });
    await registrarAuditoria({
      req: request, acao: 'update', modulo: 'grupo', entidadeId: grupoId,
      descricao: `Editou o grupo "${grupo.nome}"${input.nome ? ` → "${atualizado.nome}"` : ''}`,
      antes: { nome: grupo.nome, slogan: grupo.slogan }, depois: { nome: atualizado.nome, slogan: atualizado.slogan },
    });
    return reply.send({ id: atualizado.id, nome: atualizado.nome, slogan: atualizado.slogan });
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

    // ADR-009/013: só o DEV enxerga a plataforma inteira. O master é dono do GRUPO,
    // não da plataforma — e o token dele já traz todas as empresas do grupo.
    const empresaIdsFiltro = ehDev(user) ? undefined : user.empresaIds;

    const usuarios = await prisma.usuario.findMany({
      where: empresaIdsFiltro ? { empresas: { some: { empresaId: { in: empresaIdsFiltro } } } } : undefined,
      include: {
        // O `where` já restringe QUAIS usuários aparecem, mas o include trazia TODOS os
        // vínculos de cada um — um consultor com acesso a dois tenants expunha, para o
        // admin de um, o nome da empresa do outro, o papel dele lá e a matriz de
        // permissões. O escopo do ator também vale para o que se lê de cada usuário.
        empresas: {
          ...(empresaIdsFiltro ? { where: { empresaId: { in: empresaIdsFiltro } } } : {}),
          include: { empresa: { select: { id: true, nome: true } } },
        },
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

  // PUT /admin/usuarios/:id/permissoes — atualiza as permissões por módulo de um
  // usuário numa empresa (RBAC granular). Admin/master; respeita o escopo do ator.
  app.put('/usuarios/:id/permissoes', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    if (user.papel === 'staff') return reply.code(403).send({ error: 'Acesso não autorizado' });
    const { id } = request.params as { id: string };
    const schema = z.object({
      empresaId: z.string().uuid(),
      permissoes: z.array(z.object({
        modulo: z.string().min(1).max(40),
        acoes: z.array(z.enum(['visualizar', 'criar', 'editar', 'excluir', 'exportar'])).max(5),
      })).max(20),
    });
    const { empresaId, permissoes } = schema.parse(request.body);

    if (!podeAcessarEmpresa(user, empresaId)) {
      return reply.code(403).send({ error: 'Empresa fora do seu escopo' });
    }
    const ue = await prisma.usuarioEmpresa.findUnique({ where: { usuarioId_empresaId: { usuarioId: id, empresaId } } });
    if (!ue) return reply.code(404).send({ error: 'Vínculo usuário-empresa não encontrado' });
    if (ue.papel === 'master') return reply.code(400).send({ error: 'Master tem acesso total — não há permissões a restringir.', code: 'master_total' });

    const updated = await prisma.usuarioEmpresa.update({
      where: { usuarioId_empresaId: { usuarioId: id, empresaId } },
      data: { permissoes },
    });
    await registrarAuditoria({
      req: request, acao: 'update', modulo: 'usuario', entidadeId: id, empresaId,
      descricao: `Atualizou permissões de acesso (${empresaId.slice(0, 8)})`, antes: ue.permissoes, depois: { permissoes },
    });
    return reply.send({ ok: true, permissoes: updated.permissoes });
  });

  // DELETE /admin/usuarios/:id/empresas/:empresaId — off-boarding (RBAC-02):
  // remove o VÍNCULO com a empresa (não o usuário). Bloqueia o último master, revoga
  // o acesso na hora, cancela convites pendentes e registra auditoria. Admin/master.
  app.delete('/usuarios/:id/empresas/:empresaId', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    if (user.papel === 'staff') return reply.code(403).send({ error: 'Acesso não autorizado' });
    const { id, empresaId } = request.params as { id: string; empresaId: string };
    const { motivo } = (request.body ?? {}) as { motivo?: string };

    if (!podeAcessarEmpresa(user, empresaId)) {
      return reply.code(403).send({ error: 'Empresa fora do seu escopo' });
    }

    const alvo = await prisma.usuario.findUnique({ where: { id }, select: { id: true, nome: true, email: true } });
    if (!alvo) return reply.code(404).send({ error: 'Usuário não encontrado' });
    const ue = await prisma.usuarioEmpresa.findUnique({ where: { usuarioId_empresaId: { usuarioId: id, empresaId } } });
    if (!ue) return reply.code(404).send({ error: 'Vínculo usuário-empresa não encontrado' });

    // Anti-escalada: só master remove outro master.
    if (ue.papel === 'master' && user.papel !== 'master') {
      return reply.code(403).send({ error: 'Apenas Master pode remover outro Master.' });
    }
    // Decisão #1 + Guarda 1: não deixar a empresa órfã — bloqueia remover o ÚLTIMO
    // master (vale também para auto-remoção). Promova outro a Master antes.
    if (ue.papel === 'master') {
      const masters = await prisma.usuarioEmpresa.count({ where: { empresaId, papel: 'master' } });
      if (masters <= 1) {
        return reply.code(403).send({ error: 'Não é possível remover o último Master da empresa. Promova outro usuário a Master antes.', code: 'ULTIMO_MASTER' });
      }
    }

    // Decisão #3: remove o VÍNCULO, preserva o usuário (pode estar em outras empresas).
    // deleteMany (não delete): idempotente sob concorrência — dois admins removendo o
    // mesmo vínculo não geram erro (o 2º apenas conta 0).
    await prisma.usuarioEmpresa.deleteMany({ where: { usuarioId: id, empresaId } });
    // Guarda 2: cancela convites pendentes do usuário para esta empresa (evita retorno involuntário).
    const convitesCancelados = await prisma.conviteUsuario.deleteMany({ where: { email: alvo.email, empresaId, usadoEm: null } });
    // Decisão #2: revogação IMEDIATA e POR EMPRESA (não afeta as outras empresas do usuário).
    await revogarAcessoEmpresa(id, empresaId);
    // Decisão #4 / Guarda 3: auditoria preservada — a autoria histórica não é apagada, só o acesso some.
    await registrarAuditoria({
      req: request, acao: 'delete', modulo: 'usuario', entidadeId: id, empresaId,
      descricao: `Removeu ${alvo.nome} (${alvo.email}) da empresa${motivo ? ` — motivo: ${motivo}` : ''}`,
      antes: { papel: ue.papel, permissoes: ue.permissoes },
    });
    return reply.send({ ok: true, convitesCancelados: convitesCancelados.count });
  });

  // GET /admin/estrutura — estrutura do grupo (empresas, unidades, módulos, totais)
  app.get('/estrutura', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    if (user.papel === 'staff') return reply.code(403).send({ error: 'Acesso não autorizado' });

    // ADR-009/013: idem — master vê a estrutura do próprio grupo, não a de todos.
    const empresaIdsFiltro = ehDev(user) ? undefined : user.empresaIds;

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

    // ADR-019 (agregados): estas contagens não tinham escopo — o master de um tenant
    // via o total de usuários, masters e convites da PLATAFORMA inteira. Não expõe
    // nome, mas entrega o tamanho do negócio alheio, e é a mesma regra: só o DEV
    // conta tudo. Um count não carrega empresaId, então a varredura de listagens
    // não pegou este caso.
    const doEscopo = ehDev(user) ? undefined : { in: empresaIdsFiltro ?? [] };
    const vinculo = doEscopo ? { empresas: { some: { empresaId: doEscopo } } } : {};

    const totalUsuarios = await prisma.usuario.count({ where: vinculo });
    const ativos30d = await prisma.usuario.count({
      where: { ...vinculo, ultimoLoginEm: { gte: new Date(Date.now() - 30 * 86_400_000) } },
    });
    const masters = await prisma.usuarioEmpresa.count({
      where: { papel: 'master', ...(doEscopo && { empresaId: doEscopo }) },
    });
    const convitesAbertos = await prisma.conviteUsuario.count({
      where: { usadoEm: null, expiresAt: { gte: new Date() }, ...(doEscopo && { empresaId: doEscopo }) },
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
