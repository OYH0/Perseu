import { Worker } from 'bullmq';
import { EMAIL_QUEUE, emailConnection, emailsQueue } from '../modules/notify/email.queue.js';
import { enviarEmail, type EmailInput } from '../modules/notify/notify.service.js';

/**
 * Worker da fila de e-mail (#auditoria Fase 2). Processa os e-mails transacionais
 * com retry: só RETENTA falhas transitórias (rede / HTTP 5xx). "Sem credencial" é
 * no-op intencional (não é erro) e 4xx é configuração — ambos NÃO retentam.
 */
export function startEmailWorker(): Worker {
  const worker = new Worker(
    EMAIL_QUEUE,
    async (job) => {
      const r = await enviarEmail(job.data as EmailInput);
      if (!r.enviado && (r.motivo === 'erro-rede' || (r.motivo ?? '').startsWith('http-5'))) {
        throw new Error(`falha transitória no e-mail: ${r.motivo}`);
      }
      return r;
    },
    { connection: emailConnection },
  );

  worker.on('failed', (job, err) => {
    console.error(`[emails] job ${job?.id} (tentativa ${job?.attemptsMade}) falhou:`, err.message);
  });

  return worker;
}

export { emailsQueue };
