/**
 * Outbox (offline-first). Toda mudança que o CRM precisa saber (venda, caixa) é
 * gravada na tabela EventoOutbox dentro da MESMA transação do dado local. Um
 * worker drena os pendentes para o barramento; se estiver offline, acumula e
 * reenvia quando a conexão voltar. Garante "ao menos uma vez" (idempotência no CRM).
 */
import type { Prisma, PrismaClient } from '../../generated/prisma/index.js';
import { criarEvento, type TipoEvento, type Evento, validarPayload } from '@perseu/contracts';
import { prisma } from '../db/prisma.js';
import { publicarParaCrm } from './bus.js';

type Trx = Prisma.TransactionClient | PrismaClient;

/** Enfileira um evento na outbox (dentro da transação do dado de origem). */
export async function enfileirar(trx: Trx, tipo: TipoEvento, payload: unknown): Promise<void> {
  // `validarPayload` existia em @perseu/contracts e não tinha NENHUM call site: a
  // validação Zod só acontecia no consumidor, ou seja, depois da venda já commitada.
  // Validando aqui, uma divergência de contrato falha na hora da venda (onde dá para
  // corrigir) em vez de virar evento morto na DLQ (ADR-002/011).
  validarPayload(tipo, payload);
  const ev = criarEvento(tipo, payload);
  await trx.eventoOutbox.create({
    data: { id: ev.id, tipo: ev.tipo, payload: ev as unknown as Prisma.InputJsonValue },
  });
}

/** Publica todos os eventos pendentes. Best-effort: o que falhar continua pendente. */
/** Depois disto, a linha deixa de bloquear a fila (segue pendente e sinalizada). */
const TETO_TENTATIVAS_OUTBOX = 10;

export async function drenarOutbox(): Promise<{ enviados: number; pendentes: number }> {
  if (process.env['NODE_ENV'] === 'test') return { enviados: 0, pendentes: 0 }; // sem barramento em testes
  const pendentes = await prisma.eventoOutbox.findMany({ where: { enviadoEm: null }, orderBy: { criadoEm: 'asc' }, take: 100 });
  let enviados = 0;
  for (const reg of pendentes) {
    try {
      await publicarParaCrm(reg.payload as unknown as Evento);
      await prisma.eventoOutbox.update({ where: { id: reg.id }, data: { enviadoEm: new Date() } });
      enviados++;
    } catch (e) {
      await prisma.eventoOutbox.update({
        where: { id: reg.id },
        data: { tentativas: { increment: 1 }, ultimoErro: (e as Error).message.slice(0, 300) },
      });
      // `tentativas` era incrementado e nunca consultado. O break é certo para queda de
      // rede (todo o resto falharia também), mas um evento que falhe por motivo PRÓPRIO
      // bloqueava todos os posteriores para sempre. Depois do teto, pula a linha
      // envenenada e segue — ela continua pendente e visível em /sync/status (comFalha).
      if (reg.tentativas + 1 < TETO_TENTATIVAS_OUTBOX) break;
      continue;
    }
  }
  const restantes = await prisma.eventoOutbox.count({ where: { enviadoEm: null } });
  return { enviados, pendentes: restantes };
}

let timer: NodeJS.Timeout | null = null;

/** Inicia o ciclo de drenagem (a cada 5s) + uma drenagem imediata. */
export function startOutboxWorker(): void {
  void drenarOutbox().catch(() => undefined);
  timer = setInterval(() => { void drenarOutbox().catch(() => undefined); }, 5000);
}

export function stopOutboxWorker(): void {
  if (timer) clearInterval(timer);
  timer = null;
}
