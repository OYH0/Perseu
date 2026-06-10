/**
 * Cadastro de cliente no PDV (durante a venda). Offline-first:
 * cria a réplica local + enfileira cliente.criado (outbox). O CRM (dono) concilia
 * por CPF e republica cliente.upsert. Dedup local evita duplicar quando o CPF já
 * existe na réplica.
 */
import { randomUUID } from 'node:crypto';
import { prisma } from '../../db/prisma.js';
import { enfileirar, drenarOutbox } from '../../eventos/outbox.js';

export interface NovoClienteInput {
  empresaId: string;
  nome: string;
  documento?: string | null;
  telefone?: string | null;
  email?: string | null;
  nascimento?: string | null; // ISO date
  observacoes?: string | null;
}

function out(c: { id: string; nome: string; telefone: string | null; documento: string | null; email: string | null; pontos: number; cashback: unknown; nivel: string }) {
  return { id: c.id, nome: c.nome, telefone: c.telefone, documento: c.documento, email: c.email, pontos: c.pontos, cashback: Number(c.cashback), nivel: c.nivel };
}

/** Normaliza CPF/CNPJ para apenas dígitos (a formatação fica só na tela). */
export const soDigitos = (s?: string | null): string | null => {
  const d = (s ?? '').replace(/\D/g, '');
  return d.length > 0 ? d : null;
};

export async function criarClientePdv(input: NovoClienteInput) {
  const doc = soDigitos(input.documento);
  // Dedup local por documento — se já existe na réplica, associa ao existente.
  if (doc) {
    const existente = await prisma.clientePdv.findFirst({ where: { empresaId: input.empresaId, documento: doc } });
    if (existente) return { cliente: out(existente), criado: false };
  }

  const tel = soDigitos(input.telefone);
  const id = randomUUID();
  const cliente = await prisma.$transaction(async (trx) => {
    const c = await trx.clientePdv.create({
      data: {
        id, empresaId: input.empresaId, nome: input.nome, documento: doc, telefone: tel,
        email: input.email ?? null, nascimento: input.nascimento ? new Date(input.nascimento) : null, observacoes: input.observacoes ?? null,
      },
    });
    await enfileirar(trx, 'cliente.criado', {
      id, empresaId: input.empresaId, nome: input.nome, documento: doc, telefone: tel,
      email: input.email ?? null, nascimento: input.nascimento ?? null, observacoes: input.observacoes ?? null,
    });
    return c;
  });

  void drenarOutbox().catch(() => undefined);
  return { cliente: out(cliente), criado: true };
}

/**
 * Cliente + histórico para o atendimento: métricas (replicadas do CRM, autoritativas)
 * + últimas compras (da base local do PDV — funciona offline).
 */
export async function clienteComHistorico(empresaId: string, clienteId: string) {
  const c = await prisma.clientePdv.findUnique({ where: { id: clienteId } });
  if (!c || c.empresaId !== empresaId) return null;
  const ultimas = await prisma.venda.findMany({
    where: { empresaId, clienteId, status: 'concluida' },
    orderBy: { ocorridaEm: 'desc' }, take: 5,
    select: { id: true, total: true, formaPagamento: true, ocorridaEm: true },
  });
  return {
    id: c.id, nome: c.nome, documento: c.documento, telefone: c.telefone, email: c.email,
    nivel: c.nivel, pontos: c.pontos, progressoNivel: c.progressoNivel, cashback: Number(c.cashback),
    totalCompras: c.totalCompras, valorTotalComprado: Number(c.valorTotalComprado),
    ticketMedio: Number(c.ticketMedio), ultimaCompraEm: c.ultimaCompraEm,
    ultimasCompras: ultimas.map((v) => ({ id: v.id, total: Number(v.total), formaPagamento: v.formaPagamento, ocorridaEm: v.ocorridaEm })),
  };
}
