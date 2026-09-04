/** CRM consome eventos do PDV (FILA_PDV_PARA_CRM): venda, cancelamento, caixa. */
import { Worker, Queue } from 'bullmq';
import { FILA_PDV_PARA_CRM, FILA_DLQ, type Evento } from '@perseu/contracts';
import { prisma } from '../db/prisma.js';
import { aplicarVendaRealizada } from './aplicar-venda.js';
import { aplicarVendaCancelada } from './aplicar-venda-cancelada.js';
import { aplicarVendaDevolvida } from './aplicar-venda-devolvida.js';
import { aplicarClienteCriado } from './aplicar-cliente.js';
import { conexaoRedis } from '../lib/conexao-redis.js';

const connection = conexaoRedis();

export function startConsumidorPdv(): Worker {
  const worker = new Worker(
    FILA_PDV_PARA_CRM,
    async (job) => {
      const ev = job.data as Evento;
      switch (ev.tipo) {
        case 'venda.realizada':
          await aplicarVendaRealizada(ev);
          break;
        case 'cliente.criado':
          await aplicarClienteCriado(ev);
          break;
        case 'venda.cancelada':
          await aplicarVendaCancelada(ev);
          break;
        case 'venda.devolvida':
          await aplicarVendaDevolvida(ev);
          break;
        case 'caixa.aberto':
        case 'caixa.fechado':
          // Eventos operacionais do caixa — auditoria/relatório futuro.
          break;
        default:
          break;
      }
    },
    { connection },
  );
  // DLQ (#63): esgotou as retentativas → guarda o evento + erro p/ inspeção na Plataforma.
  const dlq = new Queue(FILA_DLQ, { connection });
  worker.on('failed', (job, err) => {
    console.error('[crm consumer pdv] falhou', job?.id, err.message);
    if (job && job.attemptsMade >= (job.opts.attempts ?? 1)) {
      void dlq
        .add('dlq', { filaOrigem: FILA_PDV_PARA_CRM, evento: job.data, erro: err.message.slice(0, 500), em: new Date().toISOString() }, { removeOnComplete: false, removeOnFail: false })
        .catch(() => undefined);
      console.error('[crm consumer pdv] evento movido para a DLQ:', (job.data as Evento)?.tipo, (job.data as Evento)?.id);
      // Alerta visível (auditoria 2026-09-03): o evento morto ia só para console e para
      // GET /admin/plataforma/dlq — rota manual e restrita ao DEV. Ninguém era avisado,
      // enquanto /sync/status do PDV seguia dizendo "0 pendentes" (o outbox marca
      // enviadoEm assim que o broker aceita). Uma venda podia sumir do CRM em silêncio.
      void alertarDlq(job.data as Evento, err.message).catch(() => undefined);
    }
  });
  worker.on('ready', () => console.log('[crm] consumidor de eventos do PDV pronto'));
  return worker;
}

/**
 * Registra um Alerta crítico para a empresa do evento morto na DLQ. Best-effort: nunca
 * derruba o worker. A `chaveUnica` do Alerta impede repetir o mesmo evento; se o payload
 * não tiver empresaId (contrato inesperado), não há a quem alertar e ficamos no log.
 */
async function alertarDlq(evento: Evento | undefined, erro: string): Promise<void> {
  const payload = evento?.payload as { empresaId?: string } | undefined;
  const empresaId = payload?.empresaId;
  if (!empresaId || !evento) return;
  const existe = await prisma.empresa.findUnique({ where: { id: empresaId }, select: { id: true } });
  if (!existe) return; // FK inválida é justamente uma das causas de o evento morrer
  await prisma.alerta.create({
    data: {
      empresaId,
      severidade: 'critico',
      fonte: 'integracao',
      titulo: 'Evento do PDV não pôde ser aplicado',
      descricao: `O evento ${evento.tipo} (${evento.id.slice(0, 8)}) esgotou as tentativas e foi para a fila de erros. O dado correspondente NÃO está no CRM. Erro: ${erro.slice(0, 300)}`,
      referenciaId: evento.id,
      chaveUnica: `dlq:${evento.id}`,
    },
  });
}
