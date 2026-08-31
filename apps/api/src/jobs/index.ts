import type { Worker } from 'bullmq';
import { startAlertasWorker, agendarAlertas, alertasQueue } from './alertas.worker.js';
import { startInadimplenciaWorker, agendarInadimplencia, inadimplenciaQueue } from './inadimplencia.worker.js';
import { startRecorrenciasWorker, agendarRecorrencias, recorrenciasQueue } from './recorrencias.worker.js';
import { startEmailWorker, emailsQueue } from './email.worker.js';
import { startConsumidorPdv } from '../eventos/consumer.js';
import { startImagensWorker, agendarImagens } from './imagens.worker.js';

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
    const emails = startEmailWorker(); // e-mails transacionais com retry (#auditoria Fase 2)
    const eventosPdv = startConsumidorPdv(); // consome vendas/caixa do PDV
    const imagens = startImagensWorker(); // foto de produto pelo código de barras
    workers = [alertas, inadimplencia, recorrencias, emails, eventosPdv, imagens];

    // Agenda os jobs repetidos (idempotente: jobId fixo evita duplicação)
    await agendarAlertas();
    await agendarInadimplencia();
    await agendarRecorrencias();
    await agendarImagens();

    status.iniciado = true;
    status.workers = ['alertas', 'inadimplencia', 'recorrencias', 'emails', 'eventos-pdv', 'imagens'];
    status.iniciadoEm = new Date().toISOString();
    info('[jobs] workers iniciados: alertas+reposição+notificações (horário; resumo diário 00:30), inadimplencia (00:30), recorrencias (01:00), e-mail (fila com retry), imagens de produto (20min)');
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
    emailsQueue.close(),
  ]);
  workers = [];
  status.iniciado = false;
}
