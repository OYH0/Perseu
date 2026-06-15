import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { writeFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { prisma } from '../../db/prisma.js';
import type { JwtPayload } from '../../middleware/auth.js';
import { UPLOADS_DIR } from '../../plugins/uploads.js';
import { publicarEmpresaUpsert, empresaUpsertDe } from '../../eventos/publisher.js';

/**
 * Validação de conteúdo de upload (#auditoria Fase 1): confere os magic bytes
 * contra o mimetype declarado (spoofável pelo cliente) e bloqueia SVG com
 * script/handlers de evento (vetor de XSS armazenado).
 */
function uploadSeguro(buf: Buffer, mimetype: string): boolean {
  if (buf.length < 12) return false;
  switch (mimetype) {
    case 'image/png':
      return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
    case 'image/jpeg':
      return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    case 'image/webp':
      return buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP';
    case 'image/svg+xml': {
      const txt = buf.toString('utf8').toLowerCase();
      if (!txt.includes('<svg')) return false;
      return !/<script|javascript:|on\w+\s*=|<foreignobject|<!entity|<iframe/.test(txt);
    }
    default:
      return false;
  }
}

/* ─── Schemas ──────────────────────────────────────────────────────────── */

const tipoEstoqueSchema = z.object({
  slug: z
    .string()
    .min(1)
    .regex(/^[a-z0-9-]+$/, 'Slug usa apenas letras minúsculas, números e hífens'),
  nome: z.string().min(1).max(60),
  plural: z.string().max(80).optional().nullable(),
  icone: z.string().max(40).optional().nullable(),
  corHex: z.string().max(20).optional().nullable(),
  exibirLocal: z.boolean().default(true),
  destacarZero: z.boolean().default(false),
  exigirValidade: z.boolean().default(false),
  layout: z.enum(['tabela', 'grid']).default('tabela'),
  ordem: z.number().int().min(0).default(0),
  ativo: z.boolean().default(true),
  // null = visível em todas as empresas do grupo; preenchido = exclusivo
  empresaId: z.string().uuid().optional().nullable(),
});

const categoriaSchema = z.object({
  escopo: z.enum(['estoque', 'despesa', 'receita', 'fornecedor', 'outro']),
  tipoEstoqueId: z.string().uuid().optional().nullable(),
  categoriaPaiId: z.string().uuid().optional().nullable(),
  nome: z.string().min(1).max(60),
  corHex: z.string().max(20).optional().nullable(),
  ordem: z.number().int().min(0).default(0),
  ativo: z.boolean().default(true),
});

const grupoConfigSchema = z.object({
  nome: z.string().min(1).max(80).optional(),
  corAccent: z.string().max(40).optional().nullable(),
  slogan: z.string().max(120).optional().nullable(),
  logoUrl: z.string().max(500).optional().nullable(),
  modulosAtivos: z.array(z.string().min(1)).optional(),
});

/* ─── Helpers ──────────────────────────────────────────────────────────── */

/** Resolve o grupoId ativo do usuário a partir das empresas */
async function getGrupoId(user: JwtPayload): Promise<string | null> {
  if (user.empresaIds.length === 0) return null;
  const emp = await prisma.empresa.findFirst({
    where: { id: { in: user.empresaIds }, grupoId: { not: null } },
    select: { grupoId: true },
  });
  return emp?.grupoId ?? null;
}

function requireMaster(user: JwtPayload, reply: import('fastify').FastifyReply): boolean {
  if (user.papel !== 'master') {
    reply.code(403).send({ error: 'Acesso restrito ao Master do grupo' });
    return false;
  }
  return true;
}
// Alias para mutations de personalização — semanticamente claro nos sites de chamada.
const requireAdmin = requireMaster;

/* ─── Rotas ────────────────────────────────────────────────────────────── */

const configRoutes: FastifyPluginAsync = async (app) => {
  // ── GRUPO / BRANDING ──────────────────────────────────────────────────

  // POST /admin/grupo — cria grupo e vincula empresas órfãs do master (onboarding)
  app.post('/grupo', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    if (!requireMaster(user, reply)) return;

    const jaTem = await getGrupoId(user);
    if (jaTem) return reply.code(409).send({ error: 'Você já pertence a um grupo' });

    const { nome } = z.object({ nome: z.string().min(1).max(80) }).parse(request.body);

    const grupo = await prisma.$transaction(async (trx) => {
      const g = await trx.grupo.create({ data: { nome } });
      // vincula empresas do master que ainda não têm grupo
      if (user.empresaIds.length > 0) {
        await trx.empresa.updateMany({
          where: { id: { in: user.empresaIds }, grupoId: null },
          data: { grupoId: g.id },
        });
      }
      return g;
    });
    return reply.code(201).send(grupo);
  });

  // GET /admin/grupo  — config do grupo do usuário
  app.get('/grupo', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const grupoId = await getGrupoId(user);
    if (!grupoId) return reply.code(404).send({ error: 'Grupo não encontrado' });

    const { empresaId } = request.query as { empresaId?: string };

    const grupo = await prisma.grupo.findUnique({
      where: { id: grupoId },
      include: {
        empresas: { select: { id: true, nome: true, cnpj: true } },
        // Tipos visíveis = compartilhados (empresaId null) + exclusivos da empresa ativa
        tiposEstoque: {
          where: {
            ativo: true,
            OR: [{ empresaId: null }, ...(empresaId ? [{ empresaId }] : [])],
          },
          orderBy: { ordem: 'asc' },
        },
      },
    });

    // Merge de modulosAtivos: EmpresaConfig sobrepõe Grupo quando preenchido
    let modulosEfetivos = grupo?.modulosAtivos ?? [];
    if (grupo && empresaId) {
      const cfg = await prisma.empresaConfig.findUnique({ where: { empresaId } });
      if (cfg && cfg.modulosAtivos.length > 0) modulosEfetivos = cfg.modulosAtivos;
    }

    return reply.send(grupo ? { ...grupo, modulosAtivos: modulosEfetivos } : null);
  });

  // PATCH /admin/grupo
  app.patch('/grupo', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    if (!requireAdmin(user, reply)) return;
    const grupoId = await getGrupoId(user);
    if (!grupoId) return reply.code(404).send({ error: 'Grupo não encontrado' });

    const input = grupoConfigSchema.parse(request.body);
    const updated = await prisma.grupo.update({
      where: { id: grupoId },
      data: input,
    });
    return reply.send(updated);
  });

  // POST /admin/grupo/logo — upload do logo (multipart/form-data, campo "file")
  app.post('/grupo/logo', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    if (!requireAdmin(user, reply)) return;
    const grupoId = await getGrupoId(user);
    if (!grupoId) return reply.code(404).send({ error: 'Grupo não encontrado' });

    const file = await request.file();
    if (!file) return reply.code(400).send({ error: 'Arquivo é obrigatório' });

    const allowed = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'];
    if (!allowed.includes(file.mimetype)) {
      return reply.code(415).send({ error: 'Formato inválido (use PNG, JPG, WEBP ou SVG)' });
    }

    const ext = file.mimetype === 'image/svg+xml' ? 'svg' : file.mimetype.split('/')[1];
    const fileName = `grupo-${grupoId}.${ext}`;
    const fullPath = path.join(UPLOADS_DIR, fileName);
    const buf = await file.toBuffer();
    if (!uploadSeguro(buf, file.mimetype)) {
      return reply.code(415).send({ error: 'Conteúdo do arquivo não corresponde a uma imagem válida' });
    }
    await writeFile(fullPath, buf);

    // Remove logo anterior se mudou de extensão
    const grupoAtual = await prisma.grupo.findUnique({ where: { id: grupoId } });
    if (grupoAtual?.logoUrl && !grupoAtual.logoUrl.endsWith(`.${ext}`)) {
      const oldName = grupoAtual.logoUrl.replace('/uploads/', '');
      if (oldName.startsWith(`grupo-${grupoId}.`)) {
        await unlink(path.join(UPLOADS_DIR, oldName)).catch(() => {});
      }
    }

    const url = `/uploads/${fileName}?v=${Date.now()}`;
    const grupo = await prisma.grupo.update({
      where: { id: grupoId },
      data: { logoUrl: url },
    });
    return reply.send({ logoUrl: grupo.logoUrl });
  });

  // DELETE /admin/grupo/logo
  app.delete('/grupo/logo', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    if (!requireAdmin(user, reply)) return;
    const grupoId = await getGrupoId(user);
    if (!grupoId) return reply.code(404).send({ error: 'Grupo não encontrado' });

    const grupo = await prisma.grupo.findUnique({ where: { id: grupoId } });
    if (grupo?.logoUrl) {
      const fname = grupo.logoUrl.split('?')[0]!.replace('/uploads/', '');
      if (fname.startsWith(`grupo-${grupoId}.`)) {
        await unlink(path.join(UPLOADS_DIR, fname)).catch(() => {});
      }
    }
    await prisma.grupo.update({ where: { id: grupoId }, data: { logoUrl: null } });
    return reply.send({ ok: true });
  });

  // GET /admin/grupo/export — JSON com tipos + categorias + branding
  app.get('/grupo/export', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    if (!requireAdmin(user, reply)) return;
    const grupoId = await getGrupoId(user);
    if (!grupoId) return reply.code(404).send({ error: 'Grupo não encontrado' });

    const [grupo, tipos, cats] = await Promise.all([
      prisma.grupo.findUnique({ where: { id: grupoId } }),
      prisma.tipoEstoque.findMany({ where: { grupoId }, orderBy: { ordem: 'asc' } }),
      prisma.categoria.findMany({ where: { grupoId }, orderBy: [{ escopo: 'asc' }, { ordem: 'asc' }] }),
    ]);

    const slugsToIndex = new Map(tipos.map((t, i) => [t.id, i]));
    const catIndexById = new Map(cats.map((c, i) => [c.id, i]));

    return reply
      .header('content-type', 'application/json')
      .header('content-disposition', `attachment; filename="config-${grupo!.nome.replace(/\s+/g, '-').toLowerCase()}.json"`)
      .send({
        versao: 1,
        exportadoEm: new Date().toISOString(),
        grupo: {
          nome: grupo!.nome,
          corAccent: grupo!.corAccent,
          slogan: grupo!.slogan,
          // logoUrl não exportamos — apontaria pro server original
          modulosAtivos: grupo!.modulosAtivos,
        },
        tiposEstoque: tipos.map((t) => ({
          slug: t.slug,
          nome: t.nome,
          plural: t.plural,
          icone: t.icone,
          corHex: t.corHex,
          exibirLocal: t.exibirLocal,
          destacarZero: t.destacarZero,
          exigirValidade: t.exigirValidade,
          layout: t.layout,
          ordem: t.ordem,
          ativo: t.ativo,
        })),
        categorias: cats.map((c) => ({
          escopo: c.escopo,
          tipoEstoqueIndex: c.tipoEstoqueId ? slugsToIndex.get(c.tipoEstoqueId) ?? null : null,
          categoriaPaiIndex: c.categoriaPaiId ? catIndexById.get(c.categoriaPaiId) ?? null : null,
          nome: c.nome,
          corHex: c.corHex,
          ordem: c.ordem,
          ativo: c.ativo,
        })),
      });
  });

  // POST /admin/grupo/import — repõe tipos + categorias + branding
  const importSchema = z.object({
    versao: z.number().int().optional(),
    grupo: z.object({
      nome: z.string().optional(),
      corAccent: z.string().nullable().optional(),
      slogan: z.string().nullable().optional(),
      modulosAtivos: z.array(z.string()).optional(),
    }),
    tiposEstoque: z.array(
      z.object({
        slug: z.string().regex(/^[a-z0-9-]+$/),
        nome: z.string(),
        plural: z.string().nullable().optional(),
        icone: z.string().nullable().optional(),
        corHex: z.string().nullable().optional(),
        exibirLocal: z.boolean().default(true),
        destacarZero: z.boolean().default(false),
        exigirValidade: z.boolean().default(false),
        layout: z.enum(['tabela', 'grid']).default('tabela'),
        ordem: z.number().int().default(0),
        ativo: z.boolean().default(true),
      }),
    ),
    categorias: z.array(
      z.object({
        escopo: z.enum(['estoque', 'despesa', 'receita', 'fornecedor', 'outro']),
        tipoEstoqueIndex: z.number().int().nullable().optional(),
        categoriaPaiIndex: z.number().int().nullable().optional(),
        nome: z.string(),
        corHex: z.string().nullable().optional(),
        ordem: z.number().int().default(0),
        ativo: z.boolean().default(true),
      }),
    ),
  });

  app.post('/grupo/import', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    if (!requireAdmin(user, reply)) return;
    const grupoId = await getGrupoId(user);
    if (!grupoId) return reply.code(404).send({ error: 'Grupo não encontrado' });

    const input = importSchema.parse(request.body);

    // Transação: apaga tipos+categorias existentes do grupo e recria
    await prisma.$transaction(async (trx) => {
      // checa se existem itens vinculados — bloqueia import destrutivo
      const itensCount = await trx.itemEstoque.count({ where: { empresa: { grupoId } } });
      if (itensCount > 0) {
        throw { statusCode: 409, message: `Importação bloqueada: há ${itensCount} itens em estoque. Apague-os antes ou faça um merge manual.` };
      }

      await trx.categoria.deleteMany({ where: { grupoId } });
      await trx.tipoEstoque.deleteMany({ where: { grupoId } });

      const tiposCriados: { id: string }[] = [];
      for (const t of input.tiposEstoque) {
        const novo = await trx.tipoEstoque.create({ data: { ...t, grupoId } });
        tiposCriados.push(novo);
      }

      // Dois passos para preservar hierarquia: cria raízes, depois subcategorias.
      const catIdPorIndice = new Map<number, string>();
      const criarCat = async (c: (typeof input.categorias)[number], paiId: string | null) => {
        const tipoId =
          c.tipoEstoqueIndex != null && c.tipoEstoqueIndex < tiposCriados.length
            ? tiposCriados[c.tipoEstoqueIndex]!.id
            : null;
        return trx.categoria.create({
          data: {
            grupoId,
            escopo: c.escopo,
            tipoEstoqueId: tipoId,
            categoriaPaiId: paiId,
            nome: c.nome,
            corHex: c.corHex ?? null,
            ordem: c.ordem,
            ativo: c.ativo,
          },
        });
      };

      // Passo 1: categorias raiz (sem pai)
      for (let i = 0; i < input.categorias.length; i++) {
        const c = input.categorias[i]!;
        if (c.categoriaPaiIndex == null) {
          const nova = await criarCat(c, null);
          catIdPorIndice.set(i, nova.id);
        }
      }
      // Passo 2: subcategorias (referenciam o id já criado do pai)
      for (let i = 0; i < input.categorias.length; i++) {
        const c = input.categorias[i]!;
        if (c.categoriaPaiIndex != null) {
          const paiId = catIdPorIndice.get(c.categoriaPaiIndex) ?? null;
          await criarCat(c, paiId);
        }
      }

      // Branding (não sobrescreve nome se não vier)
      await trx.grupo.update({
        where: { id: grupoId },
        data: {
          ...(input.grupo.nome && { nome: input.grupo.nome }),
          ...(input.grupo.corAccent !== undefined && { corAccent: input.grupo.corAccent }),
          ...(input.grupo.slogan !== undefined && { slogan: input.grupo.slogan }),
          ...(input.grupo.modulosAtivos && { modulosAtivos: input.grupo.modulosAtivos }),
        },
      });
    });

    return reply.send({
      ok: true,
      tiposImportados: input.tiposEstoque.length,
      categoriasImportadas: input.categorias.length,
    });
  });

  // ── CONFIG POR EMPRESA (override do grupo) ──────────────────────────

  const empresaConfigSchema = z.object({
    modulosAtivos: z.array(z.string().min(1)).optional(),
    corAccent: z.string().max(40).nullable().optional(),
    slogan: z.string().max(120).nullable().optional(),
    automacoes: z
      .object({
        reposicaoAuto: z.boolean().optional(),
        reposicaoModo: z.enum(['aprovar', 'auto']).optional(),
        emailAlertas: z.boolean().optional(),
        emailResumo: z.boolean().optional(),
        pushAlertas: z.boolean().optional(),
        // Jornada do cliente no PDV.
        pdvExigirCliente: z.boolean().optional(),
        pdvExigirCpf: z.boolean().optional(),
      })
      .nullable()
      .optional(),
  });

  // GET /admin/empresas/:id/config
  app.get('/empresas/:id/config', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    if (!requireAdmin(user, reply)) return;
    const grupoId = await getGrupoId(user);
    const { id: empresaId } = request.params as { id: string };
    const empresa = await prisma.empresa.findUnique({ where: { id: empresaId } });
    if (!empresa || empresa.grupoId !== grupoId) return reply.code(404).send({ error: 'Empresa não encontrada' });
    const cfg = await prisma.empresaConfig.upsert({
      where: { empresaId },
      create: { empresaId },
      update: {},
    });
    return reply.send(cfg);
  });

  // PATCH /admin/empresas/:id/config
  app.patch('/empresas/:id/config', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    if (!requireAdmin(user, reply)) return;
    const grupoId = await getGrupoId(user);
    const { id: empresaId } = request.params as { id: string };
    const empresa = await prisma.empresa.findUnique({ where: { id: empresaId } });
    if (!empresa || empresa.grupoId !== grupoId) return reply.code(404).send({ error: 'Empresa não encontrada' });

    const input = empresaConfigSchema.parse(request.body);
    // Json null no Prisma exige Prisma.JsonNull; undefined = não mexe no campo.
    const { automacoes, ...resto } = input;
    const automacoesData =
      automacoes === undefined ? undefined : automacoes === null ? Prisma.JsonNull : (automacoes as Prisma.InputJsonValue);
    const cfg = await prisma.empresaConfig.upsert({
      where: { empresaId },
      create: { empresaId, ...resto, modulosAtivos: resto.modulosAtivos ?? [], ...(automacoesData !== undefined && { automacoes: automacoesData }) },
      update: { ...resto, ...(automacoesData !== undefined && { automacoes: automacoesData }) },
    });
    // Propaga a config da jornada do cliente ao PDV (empresa.upsert).
    const grupo = await prisma.grupo.findUnique({ where: { id: grupoId ?? '' }, select: { nome: true } });
    void publicarEmpresaUpsert(empresaUpsertDe({ id: empresaId, nome: empresa.nome, grupoNome: grupo?.nome ?? null, automacoes: cfg.automacoes }));
    return reply.send(cfg);
  });

  // ── EMPRESAS DO GRUPO ────────────────────────────────────────────────

  const empresaSchema = z.object({
    nome: z.string().min(1).max(120),
    cnpj: z.string().max(20).optional().nullable(),
  });

  const unidadeSchema = z.object({
    nome: z.string().min(1).max(80),
    codigo: z.string().min(1).max(8).regex(/^[A-Z0-9]+$/i, 'Use letras/números (sem espaços)'),
    cidade: z.string().min(1).max(80),
  });

  // GET /admin/empresas — lista empresas do grupo do usuário com unidades
  app.get('/empresas', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    if (!requireAdmin(user, reply)) return;
    const grupoId = await getGrupoId(user);
    if (!grupoId) return reply.send([]);
    const empresas = await prisma.empresa.findMany({
      where: { grupoId },
      include: {
        unidades: { orderBy: { codigo: 'asc' } },
        _count: { select: { usuariosEmpresas: true, itensEstoque: true, despesas: true, receitas: true, pedidos: true } },
      },
      orderBy: { nome: 'asc' },
    });
    return reply.send(empresas);
  });

  // POST /admin/empresas
  app.post('/empresas', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    if (!requireAdmin(user, reply)) return;
    const grupoId = await getGrupoId(user);
    if (!grupoId) return reply.code(400).send({ error: 'Grupo não definido' });

    const input = empresaSchema.parse(request.body);
    try {
      // #66/ADR-014: limite de empresas do plano do grupo.
      const { verificarLimite, LimitePlanoError } = await import('../plataforma/assinatura.service.js');
      try { await verificarLimite(grupoId, 'empresas'); }
      catch (e) { if (e instanceof LimitePlanoError) return reply.code(e.statusCode).send({ error: e.message, code: e.code }); throw e; }
      const empresa = await prisma.empresa.create({
        data: { ...input, grupoId },
      });
      // Master ganha papel master nessa empresa nova automaticamente
      await prisma.usuarioEmpresa.create({
        data: {
          usuarioId: user.sub,
          empresaId: empresa.id,
          papel: 'master',
          permissoes: [{ modulo: '*', acoes: ['visualizar', 'criar', 'editar', 'excluir', 'exportar'] }],
        },
      });
      return reply.code(201).send(empresa);
    } catch (e) {
      const err = e as { code?: string };
      if (err.code === 'P2002') return reply.code(409).send({ error: 'CNPJ já cadastrado em outra empresa' });
      throw e;
    }
  });

  // PUT /admin/empresas/:id
  app.put('/empresas/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    if (!requireAdmin(user, reply)) return;
    const grupoId = await getGrupoId(user);
    const { id } = request.params as { id: string };
    const empresa = await prisma.empresa.findUnique({ where: { id } });
    if (!empresa || empresa.grupoId !== grupoId) return reply.code(404).send({ error: 'Empresa não encontrada' });
    const input = empresaSchema.partial().parse(request.body);
    const updated = await prisma.empresa.update({ where: { id }, data: input });
    return reply.send(updated);
  });

  // DELETE /admin/empresas/:id — bloqueia se há dados vinculados
  app.delete('/empresas/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    if (!requireAdmin(user, reply)) return;
    const grupoId = await getGrupoId(user);
    const { id } = request.params as { id: string };
    const empresa = await prisma.empresa.findUnique({
      where: { id },
      include: { _count: { select: { itensEstoque: true, despesas: true, receitas: true, pedidos: true, funcionarios: true, clientes: true, fornecedores: true } } },
    });
    if (!empresa || empresa.grupoId !== grupoId) return reply.code(404).send({ error: 'Empresa não encontrada' });

    const c = empresa._count;
    const total = c.itensEstoque + c.despesas + c.receitas + c.pedidos + c.funcionarios + c.clientes + c.fornecedores;
    if (total > 0) {
      return reply.code(409).send({
        error: `Empresa tem ${total} registros vinculados (itens, despesas, etc). Apague-os antes de excluir a empresa.`,
      });
    }

    // remove unidades, vínculos de usuários, depois empresa
    await prisma.$transaction([
      prisma.unidade.deleteMany({ where: { empresaId: id } }),
      prisma.usuarioEmpresa.deleteMany({ where: { empresaId: id } }),
      prisma.conviteUsuario.deleteMany({ where: { empresaId: id } }),
      prisma.empresa.delete({ where: { id } }),
    ]);
    return reply.send({ ok: true });
  });

  // POST /admin/empresas/:id/unidades
  app.post('/empresas/:id/unidades', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    if (!requireAdmin(user, reply)) return;
    const grupoId = await getGrupoId(user);
    const { id: empresaId } = request.params as { id: string };
    const empresa = await prisma.empresa.findUnique({ where: { id: empresaId } });
    if (!empresa || empresa.grupoId !== grupoId) return reply.code(404).send({ error: 'Empresa não encontrada' });

    const input = unidadeSchema.parse(request.body);
    try {
      const unidade = await prisma.unidade.create({
        data: { ...input, codigo: input.codigo.toUpperCase(), empresaId },
      });
      return reply.code(201).send(unidade);
    } catch (e) {
      const err = e as { code?: string };
      if (err.code === 'P2002') return reply.code(409).send({ error: 'Já existe unidade com esse código nesta empresa' });
      throw e;
    }
  });

  // PUT /admin/unidades/:id
  app.put('/unidades/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    if (!requireAdmin(user, reply)) return;
    const grupoId = await getGrupoId(user);
    const { id } = request.params as { id: string };
    const unidade = await prisma.unidade.findUnique({
      where: { id },
      include: { empresa: { select: { grupoId: true } } },
    });
    if (!unidade || unidade.empresa.grupoId !== grupoId) return reply.code(404).send({ error: 'Unidade não encontrada' });
    const input = unidadeSchema.partial().parse(request.body);
    const updated = await prisma.unidade.update({
      where: { id },
      data: { ...input, ...(input.codigo && { codigo: input.codigo.toUpperCase() }) },
    });
    return reply.send(updated);
  });

  // DELETE /admin/unidades/:id
  app.delete('/unidades/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    if (!requireAdmin(user, reply)) return;
    const grupoId = await getGrupoId(user);
    const { id } = request.params as { id: string };
    const unidade = await prisma.unidade.findUnique({
      where: { id },
      include: { empresa: { select: { grupoId: true } } },
    });
    if (!unidade || unidade.empresa.grupoId !== grupoId) return reply.code(404).send({ error: 'Unidade não encontrada' });

    const usados = await prisma.itemEstoque.count({ where: { unidadeId: id, deletedAt: null } });
    if (usados > 0) {
      return reply.code(409).send({ error: `Unidade tem ${usados} itens vinculados. Migre-os antes de excluir.` });
    }
    await prisma.unidade.delete({ where: { id } });
    return reply.send({ ok: true });
  });

  // ── TIPOS DE ESTOQUE ───────────────────────────────────────────────────

  // GET /admin/tipos-estoque?empresaId=&somenteExclusivos=
  // - sem empresaId: todos os tipos do grupo
  // - empresaId=X: exclusivos da empresa X + compartilhados do grupo (empresaId null)
  // - empresaId=X&somenteExclusivos=true: só os exclusivos da empresa X
  app.get('/tipos-estoque', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const grupoId = await getGrupoId(user);
    if (!grupoId) return reply.send([]);
    const { empresaId, somenteExclusivos } = request.query as { empresaId?: string; somenteExclusivos?: string };

    let where: NonNullable<Parameters<typeof prisma.tipoEstoque.findMany>[0]>['where'] = { grupoId };
    if (empresaId) {
      where =
        somenteExclusivos === 'true'
          ? { grupoId, empresaId }
          : { grupoId, OR: [{ empresaId: null }, { empresaId }] };
    }

    const tipos = await prisma.tipoEstoque.findMany({ where, orderBy: { ordem: 'asc' } });
    return reply.send(tipos);
  });

  // POST /admin/tipos-estoque
  app.post('/tipos-estoque', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    if (!requireAdmin(user, reply)) return;
    const grupoId = await getGrupoId(user);
    if (!grupoId) return reply.code(400).send({ error: 'Grupo não definido' });

    const input = tipoEstoqueSchema.parse(request.body);
    // Se vier empresaId, validar que pertence ao mesmo grupo
    if (input.empresaId) {
      const e = await prisma.empresa.findUnique({ where: { id: input.empresaId } });
      if (!e || e.grupoId !== grupoId) return reply.code(400).send({ error: 'Empresa inválida para este grupo' });
    }
    try {
      // #66/ADR-014: limite de tipos de estoque do plano do grupo.
      const { verificarLimite, LimitePlanoError } = await import('../plataforma/assinatura.service.js');
      try { await verificarLimite(grupoId, 'tiposEstoque'); }
      catch (e) { if (e instanceof LimitePlanoError) return reply.code(e.statusCode).send({ error: e.message, code: e.code }); throw e; }
      const tipo = await prisma.tipoEstoque.create({ data: { ...input, grupoId } });
      return reply.code(201).send(tipo);
    } catch (e) {
      const err = e as { code?: string };
      if (err.code === 'P2002') return reply.code(409).send({ error: 'Slug já em uso (mesmo grupo + empresa)' });
      throw e;
    }
  });

  // PUT /admin/tipos-estoque/:id
  app.put('/tipos-estoque/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    if (!requireAdmin(user, reply)) return;
    const grupoId = await getGrupoId(user);
    const { id } = request.params as { id: string };
    const tipo = await prisma.tipoEstoque.findUnique({ where: { id } });
    if (!tipo || tipo.grupoId !== grupoId) return reply.code(404).send({ error: 'Tipo não encontrado' });

    const input = tipoEstoqueSchema.partial().parse(request.body);
    const updated = await prisma.tipoEstoque.update({ where: { id }, data: input });
    return reply.send(updated);
  });

  // DELETE /admin/tipos-estoque/:id — soft via ativo=false (preserva itens existentes)
  app.delete('/tipos-estoque/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    if (!requireAdmin(user, reply)) return;
    const grupoId = await getGrupoId(user);
    const { id } = request.params as { id: string };
    const tipo = await prisma.tipoEstoque.findUnique({ where: { id } });
    if (!tipo || tipo.grupoId !== grupoId) return reply.code(404).send({ error: 'Tipo não encontrado' });

    const usados = await prisma.itemEstoque.count({ where: { tipoEstoqueId: id, deletedAt: null } });
    if (usados > 0) {
      // tem itens — desativa em vez de excluir
      await prisma.tipoEstoque.update({ where: { id }, data: { ativo: false } });
      return reply.send({ ok: true, modo: 'desativado', itensAtivos: usados });
    }
    await prisma.tipoEstoque.delete({ where: { id } });
    return reply.send({ ok: true, modo: 'excluido' });
  });

  // ── CATEGORIAS ────────────────────────────────────────────────────────

  // GET /admin/categorias?escopo=&tipoEstoqueId=
  app.get('/categorias', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const grupoId = await getGrupoId(user);
    if (!grupoId) return reply.send([]);
    const { escopo, tipoEstoqueId } = request.query as { escopo?: string; tipoEstoqueId?: string };

    const cats = await prisma.categoria.findMany({
      where: {
        grupoId,
        ...(escopo && { escopo }),
        ...(tipoEstoqueId && { tipoEstoqueId }),
      },
      orderBy: [{ escopo: 'asc' }, { ordem: 'asc' }, { nome: 'asc' }],
    });
    return reply.send(cats);
  });

  // POST /admin/categorias
  app.post('/categorias', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    if (!requireAdmin(user, reply)) return;
    const grupoId = await getGrupoId(user);
    if (!grupoId) return reply.code(400).send({ error: 'Grupo não definido' });

    const input = categoriaSchema.parse(request.body);
    if (input.escopo === 'estoque' && !input.tipoEstoqueId) {
      return reply.code(400).send({ error: 'tipoEstoqueId é obrigatório para escopo "estoque"' });
    }
    // Subcategoria: o pai precisa existir, ser do mesmo grupo/escopo e ser raiz (1 nível só)
    if (input.categoriaPaiId) {
      const pai = await prisma.categoria.findUnique({ where: { id: input.categoriaPaiId } });
      if (!pai || pai.grupoId !== grupoId) {
        return reply.code(400).send({ error: 'Categoria pai inválida' });
      }
      if (pai.escopo !== input.escopo) {
        return reply.code(400).send({ error: 'A subcategoria deve ter o mesmo escopo da categoria pai' });
      }
      if (pai.categoriaPaiId) {
        return reply.code(400).send({ error: 'Não é permitido aninhar subcategorias (apenas 1 nível)' });
      }
    }
    try {
      const cat = await prisma.categoria.create({ data: { ...input, grupoId } });
      return reply.code(201).send(cat);
    } catch (e) {
      const err = e as { code?: string };
      if (err.code === 'P2002') return reply.code(409).send({ error: 'Categoria já existe' });
      throw e;
    }
  });

  // PUT /admin/categorias/:id
  app.put('/categorias/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    if (!requireAdmin(user, reply)) return;
    const grupoId = await getGrupoId(user);
    const { id } = request.params as { id: string };
    const cat = await prisma.categoria.findUnique({ where: { id } });
    if (!cat || cat.grupoId !== grupoId) return reply.code(404).send({ error: 'Categoria não encontrada' });

    const input = categoriaSchema.partial().parse(request.body);
    const updated = await prisma.categoria.update({ where: { id }, data: input });
    return reply.send(updated);
  });

  // DELETE /admin/categorias/:id
  app.delete('/categorias/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    if (!requireAdmin(user, reply)) return;
    const grupoId = await getGrupoId(user);
    const { id } = request.params as { id: string };
    const cat = await prisma.categoria.findUnique({ where: { id } });
    if (!cat || cat.grupoId !== grupoId) return reply.code(404).send({ error: 'Categoria não encontrada' });
    await prisma.categoria.delete({ where: { id } });
    return reply.send({ ok: true });
  });

  // ── AUDITORIA (Fase 6) — trilha de ações sensíveis, master-only ─────────
  // GET /admin/auditoria?empresaId=&modulo=&acao=&page=&pageSize=
  app.get('/auditoria', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    if (!requireMaster(user, reply)) return;
    const grupoId = await getGrupoId(user);
    if (!grupoId) return reply.send({ data: [], total: 0, page: 1, pageSize: 50, totalPages: 0 });

    const { empresaId, modulo, acao, page = '1', pageSize = '50' } = request.query as Record<string, string>;
    const p = parseInt(page), ps = Math.min(parseInt(pageSize), 200);

    // Limita o escopo às empresas do grupo do master (isolamento multiempresa).
    const empresasDoGrupo = await prisma.empresa.findMany({ where: { grupoId }, select: { id: true } });
    const idsGrupo = empresasDoGrupo.map((e) => e.id);

    const where: NonNullable<Parameters<typeof prisma.auditLog.findMany>[0]>['where'] = {
      empresaId: empresaId && idsGrupo.includes(empresaId) ? empresaId : { in: idsGrupo },
      ...(modulo && { modulo }),
      ...(acao && { acao }),
    };

    const [total, data] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (p - 1) * ps,
        take: ps,
      }),
    ]);
    return reply.send({ data, total, page: p, pageSize: ps, totalPages: Math.ceil(total / ps) });
  });
};

export default configRoutes;
