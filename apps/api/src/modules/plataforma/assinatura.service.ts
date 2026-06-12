/**
 * Assinaturas (#66 / ADR-014): status efetivo, bloqueio de grupo e limites de plano.
 * Limites vêm da tabela Plano (banco). O DEV pode colocar qualquer grupo em
 * CORTESIA (pagamentoManual) — crescimento gratuito agora, gateway depois.
 */
import { prisma } from '../../db/prisma.js';
import type { StatusAssinatura } from './planos.js';

export class LimitePlanoError extends Error {
  constructor(public statusCode: number, message: string, public code: string) { super(message); }
}

type PlanoRow = {
  id: string; nome: string;
  maxEmpresas: number | null; maxTiposEstoque: number | null;
  maxUsuariosCrm: number | null; maxOperadoresPdv: number | null;
};

/** Assinatura do grupo com o plano (cria trial padrão se não existir — grupos legados). */
export async function assinaturaDoGrupo(grupoId: string) {
  const existente = await prisma.assinatura.findUnique({ where: { grupoId }, include: { plano: true } });
  if (existente) return existente;
  return prisma.assinatura.create({
    data: { grupoId, planoId: 'pro', status: 'trial', trialAte: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) },
    include: { plano: true },
  });
}

/** Status EFETIVO: trial vencido / cortesia expirada contam como suspenso. */
export function statusEfetivo(a: { status: string; trialAte: Date | null; expiraEm: Date | null }): StatusAssinatura {
  const agora = new Date();
  if (a.status === 'trial' && a.trialAte && a.trialAte < agora) return 'suspenso';
  if ((a.status === 'cortesia' || a.status === 'ativo') && a.expiraEm && a.expiraEm < agora) return 'suspenso';
  return a.status as StatusAssinatura;
}

/** Grupo pode operar? (login de usuários do grupo é bloqueado quando não). */
export async function grupoOperante(grupoId: string | null | undefined): Promise<boolean> {
  if (!grupoId) return true; // sem grupo (legado) — não bloqueia
  const a = await assinaturaDoGrupo(grupoId);
  const st = statusEfetivo(a);
  return st !== 'suspenso' && st !== 'inadimplente';
}

export type Recurso = 'empresas' | 'tiposEstoque' | 'usuariosCrm' | 'operadoresPdv';

const ROTULO: Record<Recurso, string> = {
  empresas: 'empresas', tiposEstoque: 'tipos de estoque', usuariosCrm: 'usuários', operadoresPdv: 'operadores de PDV',
};

/** Código de erro específico por recurso (contrato com o front). */
export const CODIGO_LIMITE: Record<Recurso, string> = {
  empresas: 'limite_empresas_atingido',
  tiposEstoque: 'limite_tipos_estoque_atingido',
  usuariosCrm: 'limite_usuarios_crm_atingido',
  operadoresPdv: 'limite_operadores_pdv_atingido',
};

function limiteDoPlano(p: PlanoRow, r: Recurso): number | null {
  switch (r) {
    case 'empresas': return p.maxEmpresas;
    case 'tiposEstoque': return p.maxTiposEstoque;
    case 'usuariosCrm': return p.maxUsuariosCrm;
    case 'operadoresPdv': return p.maxOperadoresPdv;
  }
}

async function usoAtual(grupoId: string, r: Recurso): Promise<number> {
  switch (r) {
    case 'empresas': return prisma.empresa.count({ where: { grupoId } });
    case 'tiposEstoque': return prisma.tipoEstoque.count({ where: { grupoId } });
    case 'usuariosCrm': return prisma.usuario.count({ where: { papelSistema: null, empresas: { some: { empresa: { grupoId } } } } });
    case 'operadoresPdv': return prisma.operadorCaixa.count({ where: { grupoId } });
  }
}

/**
 * Lança 403 (limite_*_atingido) se criar +1 do recurso estourar o limite do plano.
 * Chamar ANTES de criar empresa / tipo de estoque / convite / operador.
 */
export async function verificarLimite(grupoId: string | null | undefined, recurso: Recurso): Promise<void> {
  if (!grupoId) return; // legado sem grupo — não limita
  const a = await assinaturaDoGrupo(grupoId);
  const limite = limiteDoPlano(a.plano, recurso);
  if (limite == null) return; // ilimitado
  const uso = await usoAtual(grupoId, recurso);
  if (uso + 1 > limite) {
    throw new LimitePlanoError(
      403,
      `Limite do plano ${a.plano.nome} atingido: ${uso}/${limite} ${ROTULO[recurso]}. Faça upgrade do plano para continuar.`,
      CODIGO_LIMITE[recurso],
    );
  }
}

/** Visão da plataforma: assinatura + uso vs limites (telas do DEV). */
export async function visaoAssinaturas() {
  const grupos = await prisma.grupo.findMany({
    orderBy: { createdAt: 'asc' },
    include: { empresas: { select: { id: true } } },
  });
  const out = [];
  for (const g of grupos) {
    if (g.empresas.length === 0) continue; // órfãos fora
    const a = await assinaturaDoGrupo(g.id);
    const [tipos, usuarios, operadores] = await Promise.all([
      usoAtual(g.id, 'tiposEstoque'), usoAtual(g.id, 'usuariosCrm'), usoAtual(g.id, 'operadoresPdv'),
    ]);
    out.push({
      grupoId: g.id, grupoNome: g.nome, grupoSlogan: g.slogan,
      planoId: a.planoId, planoNome: a.plano.nome, precoMensal: a.plano.precoMensal,
      status: a.status, statusEfetivo: statusEfetivo(a),
      trialAte: a.trialAte, proximaCobranca: a.proximaCobranca, expiraEm: a.expiraEm,
      pagamentoManual: a.pagamentoManual, liberadoPor: a.liberadoPor, observacoes: a.observacoes,
      provedorPagamento: a.provedorPagamento,
      uso: {
        empresas: { atual: g.empresas.length, max: a.plano.maxEmpresas },
        tiposEstoque: { atual: tipos, max: a.plano.maxTiposEstoque },
        usuariosCrm: { atual: usuarios, max: a.plano.maxUsuariosCrm },
        operadoresPdv: { atual: operadores, max: a.plano.maxOperadoresPdv },
      },
    });
  }
  return out;
}

/** Resumo p/ o Dashboard da Plataforma: grupos por status + receita estimada + distribuição. */
export async function resumoBilling() {
  const assinaturas = await prisma.assinatura.findMany({
    include: { plano: { select: { id: true, nome: true, precoMensal: true } }, grupo: { select: { empresas: { select: { id: true }, take: 1 } } } },
  });
  const ativas = assinaturas.filter((a) => a.grupo.empresas.length > 0); // grupos órfãos fora
  const porStatus = { total: ativas.length, ativos: 0, trial: 0, cortesia: 0, suspensos: 0, inadimplentes: 0 };
  const distribuicaoPorPlano: Record<string, number> = {};
  let receitaMensalEstimada = 0;
  for (const a of ativas) {
    const st = statusEfetivo(a);
    if (st === 'ativo') { porStatus.ativos++; receitaMensalEstimada += a.plano.precoMensal ?? 0; }
    else if (st === 'trial') porStatus.trial++;
    else if (st === 'cortesia') porStatus.cortesia++;
    else if (st === 'inadimplente') porStatus.inadimplentes++;
    else porStatus.suspensos++;
    distribuicaoPorPlano[a.plano.nome] = (distribuicaoPorPlano[a.plano.nome] ?? 0) + 1;
  }
  return { grupos: porStatus, receitaMensalEstimada, distribuicaoPorPlano };
}
