import type { Worker } from 'bullmq';
import { startAlertasWorker, agendarAlertas, alertasQueue } from './alertas.worker.js';
import { startInadimplenciaWorker, agendarInadimplencia, inadimplenciaQueue } from './inadimplencia.worker.js';
import { startRecorrenciasWorker, agendarRecorrencias, recorrenciasQueue } from './recorrencias.worker.js';
import { startConsumidorPdv } from '../eventos/consumer.js';

/**
 * Orquestra os workers BullMQ: inicia os processadores, agenda os jobs repetidos
 * e expõe encerramento gracioso. Deve ser chamado SOMENTE no boot real do servidor
 * (start()), nunca em buildServer() — senão cada teste abriria conexões com o Redis.
 */

let workers: Worker[] = [];

export interface JobsStatus {
  iniciado: boolean;
  workers: string[];
  iniciadoEm: string | null;
}

const status: JobsStatus = { iniciado: false, workers: [], iniciadoEm: null };

export function getJobsStatus(): JobsStatus {
  return status;
}

export async function iniciarJobs(log?: { info: (msg: string) => void; error: (msg: string) => void }): Promise<void> {
  const info = (m: string) => (log ? log.info(m) : console.log(m));
  const error = (m: string) => (log ? log.error(m) : console.error(m));

  try {
    const alertas = startAlertasWorker();
    const inadimplencia = startInadimplenciaWorker();
    const recorrencias = startRecorrenciasWorker();
    const eventosPdv = startConsumidorPdv(); // consome vendas/caixa do PDV
    workers = [alertas, inadimplencia, recorrencias, eventosPdv];

    // Agenda os jobs repetidos (idempotente: jobId fixo evita duplicação)
    await agendarAlertas();
    await agendarInadimplencia();
    await agendarRecorrencias();

    status.iniciado = true;
    status.workers = ['alertas', 'inadimplencia', 'recorrencias', 'eventos-pdv'];
    status.iniciadoEm = new Date().toISOString();
    info('[jobs] workers iniciados: alertas+reposição+notificações (horário; resumo diário 00:30), inadimplencia (00:30), recorrencias (01:00)');
  } catch (e) {
    error(`[jobs] falha ao iniciar workers: ${(e as Error).message}`);
    // Não derruba a API se o Redis estiver indisponível — endpoints seguem funcionando.
  }
}

export async function encerrarJobs(): Promise<void> {
  await Promise.allSettled([
    ...workers.map((w) => w.close()),
    alertasQueue.close(),
    inadimplenciaQueue.close(),
    recorrenciasQueue.close(),
  ]);
  workers = [];
  status.iniciado = false;
}
