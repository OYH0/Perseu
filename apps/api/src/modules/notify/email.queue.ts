/**
 * Fila assíncrona de e-mail (#auditoria Fase 2).
 *
 * E-mails transacionais (convite, recuperação de senha, aprovações) são
 * enfileirados no BullMQ e processados pelo worker (jobs/email.worker.ts) com
 * retry e backoff — desacoplando o request do envio. O envio em si continua no
 * `notify.service` (Resend, no-op seguro sem credencial).
 *
 * Fallback: em ambiente de teste (sem worker rodando) ou se o Redis estiver
 * indisponível, cai para envio direto best-effort — nunca derruba o chamador.
 */
import { Queue } from 'bullmq';
import { enviarEmail, type EmailInput } from './notify.service.js';

export const EMAIL_QUEUE = 'emails';

export const emailConnection = {
  host: process.env['REDIS_HOST'] ?? 'localhost',
  port: parseInt(process.env['REDIS_PORT'] ?? '6379'),
};

export const emailsQueue = new Queue(EMAIL_QUEUE, { connection: emailConnection });

export async function enfileirarEmail(input: EmailInput): Promise<void> {
  // Em teste não há worker consumindo a fila → envia direto (no-op sem credencial).
  if (process.env['NODE_ENV'] === 'test') {
    await enviarEmail(input);
    return;
  }
  try {
    await emailsQueue.add('enviar', input, {
      attempts: 3,
      backoff: { type: 'exponential', delay: 5000 },
      removeOnComplete: true,
      removeOnFail: 200,
    });
  } catch (e) {
    console.error('[notify:queue] falha ao enfileirar, enviando direto:', (e as Error).message);
    await enviarEmail(input);
  }
}
