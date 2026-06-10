/** Publicação de eventos do PDV → CRM (fila FILA_PDV_PARA_CRM). */
import { Queue } from 'bullmq';
import { FILA_PDV_PARA_CRM, type Evento } from '@churrascaria/contracts';

const connection = {
  host: process.env['REDIS_HOST'] ?? 'localhost',
  port: parseInt(process.env['REDIS_PORT'] ?? '6379'),
};

let _fila: Queue | null = null;
function fila(): Queue {
  if (!_fila) _fila = new Queue(FILA_PDV_PARA_CRM, { connection });
  return _fila;
}

/** Publica um envelope de evento no barramento. Lança se o Redis estiver fora
 *  (o chamador — outbox — trata e mantém o evento pendente para reenvio). */
export async function publicarParaCrm(ev: Evento): Promise<void> {
  await fila().add(ev.tipo, ev, { jobId: ev.id, removeOnComplete: 1000, removeOnFail: 5000 });
}
