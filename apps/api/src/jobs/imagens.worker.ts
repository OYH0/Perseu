/**
 * Worker da busca automática de foto de produto.
 *
 * Cadência de 20 minutos, e não de hora em hora, por um motivo prático: quando o
 * lojista lança uma nota de compra, os produtos nascem ali — e ele está OLHANDO
 * a tela nesse momento. Vinte minutos é curto o bastante para a foto aparecer
 * ainda na mesma sessão de trabalho, e longo o bastante para não martelar um
 * catálogo aberto que nos atende de graça.
 */
import { Queue, Worker } from 'bullmq';
import { buscarImagensAutomaticamente } from '../modules/estoque/imagem-auto.service.js';
import { conexaoRedis } from '../lib/conexao-redis.js';

const QUEUE_NAME = 'imagens-produto';
const connection = conexaoRedis();

export const imagensQueue = new Queue(QUEUE_NAME, { connection });

export function startImagensWorker(): Worker {
  const worker = new Worker(
    QUEUE_NAME,
    async (job) => (job.name === 'rodar' ? buscarImagensAutomaticamente() : null),
    { connection },
  );
  worker.on('failed', (job, err) => {
    console.error(`[imagens] job ${job?.id} falhou:`, err.message);
  });
  return worker;
}

export async function agendarImagens(): Promise<void> {
  await imagensQueue.add(
    'rodar',
    {},
    { jobId: 'imagens-produto', repeat: { pattern: '*/20 * * * *' } },
  );
}
