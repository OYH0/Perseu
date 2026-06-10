import { Queue, Worker } from 'bullmq';
import { rodarJobAlertas } from '../modules/alertas/alertas.service.js';

const QUEUE_NAME = 'alertas';

const connection = {
  host: process.env['REDIS_HOST'] ?? 'localhost',
  port: parseInt(process.env['REDIS_PORT'] ?? '6379'),
};

export const alertasQueue = new Queue(QUEUE_NAME, { connection });

export function startAlertasWorker(): Worker {
  const worker = new Worker(
    QUEUE_NAME,
    async (job) => {
      if (job.name === 'rodar') {
        const diario = (job.data as { tipo?: string } | undefined)?.tipo === 'diario';
        return rodarJobAlertas({ diario });
      }
      return null;
    },
    { connection },
  );

  worker.on('failed', (job, err) => {
    console.error(`[alertas] job ${job?.id} falhou:`, err);
  });

  return worker;
}

// Agenda job diário às 00:30 (spec 5.1 — inadimplência) e a cada hora para validades/atrasos
export async function agendarAlertas(): Promise<void> {
  await alertasQueue.add(
    'rodar',
    {},
    {
      jobId: 'alertas-horario',
      repeat: { pattern: '0 * * * *' }, // a cada hora
    },
  );
  await alertasQueue.add(
    'rodar',
    { tipo: 'diario' },
    {
      jobId: 'alertas-diario',
      repeat: { pattern: '30 0 * * *' }, // 00:30 diariamente
    },
  );
}
