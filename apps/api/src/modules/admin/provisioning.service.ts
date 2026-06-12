/**
 * Provisionamento de novos GRUPOS (tenants) — white-label.
 * Cria um grupo independente do zero: módulos, tipos de estoque e categorias
 * do setor, primeira empresa e usuário master. Cada grupo é isolado dos demais.
 */
import { prisma } from '../../db/prisma.js';
import { hashSenha } from '../auth/auth.service.js';

const PERMISSOES_MASTER = [{ modulo: '*', acoes: ['visualizar', 'criar', 'editar', 'excluir', 'exportar'] }];

interface TipoTemplate { slug: string; nome: string; plural?: string; icone: string; exigirValidade?: boolean }
interface SetorTemplate {
  rotulo: string;
  modulos: string[];
  tipos: TipoTemplate[];
  catEstoque: string[];
  catDespesa: string[];
  catReceita: string[];
}

/** Catálogo de setores prontos. O front oferece estes; 'generico' serve a qualquer ramo. */
export const SETORES: Record<string, SetorTemplate> = {
  smartphones: {
    rotulo: 'Smartphones & Acessórios',
    modulos: ['estoque', 'pedidos', 'financeiro', 'crm', 'alertas'],
    tipos: [
      { slug: 'smartphones', nome: 'Smartphones', plural: 'Smartphones', icone: 'package' },
      { slug: 'acessorios', nome: 'Acessórios', icone: 'layers' },
      { slug: 'audio', nome: 'Áudio & Fones', icone: 'star' },
      { slug: 'carregadores', nome: 'Carregadores & Cabos', icone: 'zap' },
      { slug: 'pecas', nome: 'Peças & Assistência', icone: 'box' },
    ],
    catEstoque: ['Apple', 'Samsung', 'Xiaomi', 'Motorola', 'Realme', 'Capas', 'Películas', 'Fones', 'Cabos', 'Power bank'],
    catDespesa: ['Fixas', 'Fornecedores', 'Impostos', 'Folha', 'Marketing'],
    catReceita: ['Vendas', 'Assistência técnica', 'Acessórios', 'Outros'],
  },
  roupas: {
    rotulo: 'Loja de Roupas',
    modulos: ['estoque', 'pedidos', 'financeiro', 'crm', 'alertas'],
    tipos: [
      { slug: 'masculino', nome: 'Masculino', icone: 'package' },
      { slug: 'feminino', nome: 'Feminino', icone: 'package' },
      { slug: 'infantil', nome: 'Infantil', icone: 'package' },
      { slug: 'calcados', nome: 'Calçados', icone: 'box' },
      { slug: 'acessorios', nome: 'Acessórios', icone: 'layers' },
    ],
    catEstoque: ['Camisetas', 'Calças', 'Vestidos', 'Tênis', 'Bolsas', 'Bonés'],
    catDespesa: ['Fixas', 'Fornecedores', 'Impostos', 'Folha', 'Marketing'],
    catReceita: ['Vendas', 'Outros'],
  },
  mercado: {
    rotulo: 'Mercado / Conveniência',
    modulos: ['estoque', 'pedidos', 'financeiro', 'crm', 'alertas'],
    tipos: [
      { slug: 'mercearia', nome: 'Mercearia', icone: 'package' },
      { slug: 'bebidas', nome: 'Bebidas', icone: 'bottle' },
      { slug: 'frios', nome: 'Frios & Laticínios', icone: 'snowflake', exigirValidade: true },
      { slug: 'limpeza', nome: 'Limpeza', icone: 'box' },
      { slug: 'higiene', nome: 'Higiene', icone: 'layers' },
    ],
    catEstoque: ['Grãos', 'Enlatados', 'Refrigerantes', 'Cervejas', 'Laticínios', 'Limpeza'],
    catDespesa: ['Fixas', 'Fornecedores', 'Impostos', 'Folha'],
    catReceita: ['Vendas', 'Outros'],
  },
  generico: {
    rotulo: 'Genérico (qualquer ramo)',
    modulos: ['estoque', 'pedidos', 'financeiro', 'crm', 'alertas'],
    tipos: [
      { slug: 'produtos', nome: 'Produtos', icone: 'package' },
      { slug: 'insumos', nome: 'Insumos', icone: 'box' },
    ],
    catEstoque: ['Geral'],
    catDespesa: ['Fixas', 'Variáveis', 'Fornecedores'],
    catReceita: ['Vendas', 'Serviços', 'Outros'],
  },
};

export class ProvisioningError extends Error {
  constructor(public statusCode: number, message: string) { super(message); }
}

export interface ProvisionarInput {
  nomeGrupo: string;
  setor: string;
  corAccent?: string;
  slogan?: string;
  empresaNome: string;
  masterNome: string;
  masterEmail: string;
  masterSenha: string;
}

export interface ProvisionarResultado {
  grupoId: string;
  empresaId: string;
  masterId: string;
  nomeGrupo: string;
  empresaNome: string;
  masterEmail: string;
  setor: string;
  tiposCriados: number;
}

export async function provisionarGrupo(input: ProvisionarInput): Promise<ProvisionarResultado> {
  const tmpl = SETORES[input.setor] ?? SETORES['generico']!;

  const email = input.masterEmail.trim().toLowerCase();
  const existe = await prisma.usuario.findUnique({ where: { email } });
  if (existe) throw new ProvisioningError(409, 'Já existe um usuário com esse e-mail.');

  const senhaHash = await hashSenha(input.masterSenha);

  const res = await prisma.$transaction(async (trx) => {
    const grupo = await trx.grupo.create({
      data: {
        nome: input.nomeGrupo.trim(),
        slogan: input.slogan?.trim() || tmpl.rotulo,
        corAccent: input.corAccent?.trim() || null,
        modulosAtivos: tmpl.modulos,
      },
    });

    // Tipos de estoque do setor
    await trx.tipoEstoque.createMany({
      data: tmpl.tipos.map((t, i) => ({
        grupoId: grupo.id,
        slug: t.slug,
        nome: t.nome,
        plural: t.plural ?? null,
        icone: t.icone,
        exigirValidade: t.exigirValidade ?? false,
        ordem: i,
        ativo: true,
      })),
    });

    // Categorias (raiz) — estoque + financeiro
    const cats = [
      ...tmpl.catEstoque.map((nome, i) => ({ grupoId: grupo.id, escopo: 'estoque', nome, ordem: i })),
      ...tmpl.catDespesa.map((nome, i) => ({ grupoId: grupo.id, escopo: 'despesa', nome, ordem: i })),
      ...tmpl.catReceita.map((nome, i) => ({ grupoId: grupo.id, escopo: 'receita', nome, ordem: i })),
    ];
    await trx.categoria.createMany({ data: cats });

    // Assinatura padrão (#66/ADR-014): trial Pro de 30 dias; o DEV ajusta na Plataforma.
    await trx.assinatura.create({
      data: { grupoId: grupo.id, planoId: 'pro', status: 'trial', trialAte: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) },
    });

    const empresa = await trx.empresa.create({ data: { nome: input.empresaNome.trim(), grupoId: grupo.id } });

    const master = await trx.usuario.create({
      data: {
        nome: input.masterNome.trim(),
        email,
        senhaHash,
        empresas: { create: [{ empresaId: empresa.id, papel: 'master', permissoes: PERMISSOES_MASTER }] },
      },
    });

    return { grupoId: grupo.id, empresaId: empresa.id, masterId: master.id, tiposCriados: tmpl.tipos.length };
  });

  return {
    ...res,
    nomeGrupo: input.nomeGrupo.trim(),
    empresaNome: input.empresaNome.trim(),
    masterEmail: email,
    setor: input.setor in SETORES ? input.setor : 'generico',
  };
}

/** Lista todos os grupos (visão de plataforma) com contagens. */
export async function listarGrupos() {
  const grupos = await prisma.grupo.findMany({
    orderBy: { createdAt: 'asc' },
    include: {
      empresas: { select: { id: true, nome: true, _count: { select: { usuariosEmpresas: true } } } },
      _count: { select: { tiposEstoque: true } },
    },
  });
  return grupos
    // Ignora grupos órfãos (sem nenhuma empresa) — lixo de onboarding antigo não polui a lista.
    .filter((g) => g.empresas.length > 0)
    .map((g) => ({
      id: g.id,
      nome: g.nome,
      slogan: g.slogan,
      modulosAtivos: g.modulosAtivos,
      empresas: g.empresas.map((e) => ({ id: e.id, nome: e.nome })),
      totalEmpresas: g.empresas.length,
      totalUsuarios: g.empresas.reduce((s, e) => s + e._count.usuariosEmpresas, 0),
      tiposEstoque: g._count.tiposEstoque,
      createdAt: g.createdAt,
    }));
}
