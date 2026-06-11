/**
 * Assinaturas (#66 / ADR-014): status efetivo, bloqueio de grupo e limites de plano.
 * O DEV pode colocar qualquer grupo em CORTESIA (pagamentoManual) — crescimento
 * gratuito agora, gateway (Asaas) depois sem refatorar.
 */
import { prisma } from '../../db/prisma.js';
import { planoDe, type Plano, type StatusAssinatura } from './planos.js';

export class LimitePlanoError extends Error {
  constructor(public statusCode: number, message: string, public code: string) { super(message); }
}

/** Assinatura do grupo (cria trial padrão se não existir — grupos legados). */
export async function assinaturaDoGrupo(grupoId: string) {
  const existente = await prisma.assinatura.findUnique({ where: { grupoId } });
  if (existente) return existente;
  return prisma.assinatura.create({
    data: { grupoId, plano: 'pro', status: 'trial', trialAte: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) },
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

function limiteDoPlano(p: Plano, r: Recurso): number | null {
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
 * Lança 402 (limite_plano) se criar +1 do recurso estourar o limite do plano.
 * Chamar ANTES de criar empresa / tipo de estoque / convite / operador.
 */
export async function verificarLimite(grupoId: string | null | undefined, recurso: Recurso): Promise<void> {
  if (!grupoId) return; // legado sem grupo — não limita
  const a = await assinaturaDoGrupo(grupoId);
  const plano = planoDe(a.plano);
  const limite = limiteDoPlano(plano, recurso);
  if (limite == null) return; // ilimitado
  const uso = await usoAtual(grupoId, recurso);
  if (uso + 1 > limite) {
    throw new LimitePlanoError(
      402,
      `Limite do plano ${plano.nome} atingido: ${uso}/${limite} ${ROTULO[recurso]}. Fale com o suporte para upgrade.`,
      'limite_plano',
    );
  }
}

/** Visão da plataforma: assinatura + uso vs limites (tela do DEV). */
export async function visaoAssinaturas() {
  const grupos = await prisma.grupo.findMany({
    orderBy: { createdAt: 'asc' },
    include: { empresas: { select: { id: true } } },
  });
  const out = [];
  for (const g of grupos) {
    if (g.empresas.length === 0) continue; // órfãos fora
    const a = await assinaturaDoGrupo(g.id);
    const plano = planoDe(a.plano);
    const [tipos, usuarios, operadores] = await Promise.all([
      usoAtual(g.id, 'tiposEstoque'), usoAtual(g.id, 'usuariosCrm'), usoAtual(g.id, 'operadoresPdv'),
    ]);
    out.push({
      grupoId: g.id, grupoNome: g.nome,
      plano: plano.id, planoNome: plano.nome, precoMensal: plano.precoMensal,
      status: a.status, statusEfetivo: statusEfetivo(a),
      trialAte: a.trialAte, expiraEm: a.expiraEm, pagamentoManual: a.pagamentoManual, liberadoPor: a.liberadoPor,
      uso: {
        empresas: { atual: g.empresas.length, max: plano.maxEmpresas },
        tiposEstoque: { atual: tipos, max: plano.maxTiposEstoque },
        usuariosCrm: { atual: usuarios, max: plano.maxUsuariosCrm },
        operadoresPdv: { atual: operadores, max: plano.maxOperadoresPdv },
      },
    });
  }
  return out;
}
