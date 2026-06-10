import { Queue, Worker } from 'bullmq';
import { prisma } from '../db/prisma.js';

const QUEUE_NAME = 'inadimplencia';
const connection = {
  host: process.env['REDIS_HOST'] ?? 'localhost',
  port: parseInt(process.env['REDIS_PORT'] ?? '6379'),
};

export const inadimplenciaQueue = new Queue(QUEUE_NAME, { connection });

/**
 * Spec §5.1: receitas Pendente com dataVencimento passada → Inadimplente.
 * Gera alerta financeiro vinculado.
 */
export async function rodarInadimplencia(): Promise<{ marcadas: number; alertas: number }> {
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);

  const receitasParaMarcar = await prisma.receita.findMany({
    where: {
      deletedAt: null,
      status: 'Pendente',
      data: { lt: hoje },
    },
  });

  let alertas = 0;

  for (const r of receitasParaMarcar) {
    await prisma.$transaction(async (trx) => {
      await trx.receita.update({
        where: { id: r.id },
        data: { status: 'Inadimplente' },
      });

      const chave = `${r.empresaId}:financeiro:receita-${r.id}:${hoje.toISOString().slice(0, 10)}`;
      await trx.alerta.upsert({
        where: { chaveUnica: chave },
        create: {
          empresaId: r.empresaId,
          severidade: 'critico',
          fonte: 'financeiro',
          titulo: `${r.descricao} — receita inadimplente`,
          descricao: `Vencimento em ${r.data.toISOString().slice(0, 10)} — R$ ${Number(r.valor).toFixed(2)}`,
          referenciaId: r.id,
          chaveUnica: chave,
        },
        update: {
          severidade: 'critico',
        },
      });
      alertas++;
    });
  }

  return { marcadas: receitasParaMarcar.length, alertas };
}

export function startInadimplenciaWorker(): Worker {
  const worker = new Worker(
    QUEUE_NAME,
    async (job) => {
      if (job.name === 'rodar') return rodarInadimplencia();
      return null;
    },
    { connection },
  );
  worker.on('failed', (job, err) => {
    console.error(`[inadimplencia] job ${job?.id} falhou:`, err);
  });
  return worker;
}

/** Agenda diariamente às 00:30 (spec §5.1) */
export async function agendarInadimplencia(): Promise<void> {
  await inadimplenciaQueue.add(
    'rodar',
    {},
    {
      jobId: 'inadimplencia-diaria',
      repeat: { pattern: '30 0 * * *' },
    },
  );
}
