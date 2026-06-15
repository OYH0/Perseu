/** CRM consome eventos do PDV (FILA_PDV_PARA_CRM): venda, cancelamento, caixa. */
import { Worker, Queue } from 'bullmq';
import { FILA_PDV_PARA_CRM, FILA_DLQ, type Evento } from '@churrascaria/contracts';
import { aplicarVendaRealizada } from './aplicar-venda.js';
import { aplicarVendaCancelada } from './aplicar-venda-cancelada.js';
import { aplicarVendaDevolvida } from './aplicar-venda-devolvida.js';
import { aplicarClienteCriado } from './aplicar-cliente.js';

const connection = {
  host: process.env['REDIS_HOST'] ?? 'localhost',
  port: parseInt(process.env['REDIS_PORT'] ?? '6379'),
};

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
    }
  });
  worker.on('ready', () => console.log('[crm] consumidor de eventos do PDV pronto'));
  return worker;
}
