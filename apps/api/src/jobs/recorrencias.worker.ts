import { Queue, Worker } from 'bullmq';
import { proximaGeracaoApos } from '@perseu/shared';
import { prisma } from '../db/prisma.js';
import { conexaoRedis } from '../lib/conexao-redis.js';

const QUEUE_NAME = 'recorrencias';
const connection = conexaoRedis();

export const recorrenciasQueue = new Queue(QUEUE_NAME, { connection });

/**
 * Gera despesas/receitas das recorrências ativas cuja proximaGeracao já chegou.
 * Idempotente: avança proximaGeracao para o próximo mês após gerar.
 * Pode gerar mais de um lançamento se a recorrência ficou "atrasada" (vários meses).
 */
export async function rodarRecorrencias(agora: Date = new Date()): Promise<{ gerados: number }> {
  const pendentes = await prisma.recorrenciaFinanceira.findMany({
    where: { ativa: true, proximaGeracao: { lte: agora } },
  });

  let gerados = 0;

  for (const rec of pendentes) {
    // CLAIM do slot antes de gerar. A leitura acima, a geração e o update de
    // `proximaGeracao` eram três passos soltos: dois cliques em "rodar agora" (ou o
    // clique concorrendo com o job diário) liam ambos `proximaGeracao <= agora`, ambos
    // criavam o lançamento e ambos avançavam a data — duas despesas do mesmo aluguel no
    // mesmo mês. O updateMany condicional faz a segunda execução achar 0 linhas e pular.
    const reivindicado = await prisma.recorrenciaFinanceira.updateMany({
      where: { id: rec.id, ativa: true, proximaGeracao: rec.proximaGeracao },
      data: { proximaGeracao: new Date(rec.proximaGeracao.getTime() + 1) },
    });
    if (reivindicado.count === 0) continue;

    // Loop defensivo: se a recorrência atrasou vários meses, gera todos os vencidos.
    let proxima = rec.proximaGeracao;
    let ultima = rec.ultimaGeracao;
    // limite de segurança para não entrar em loop infinito por dados ruins
    let guard = 0;

    while (proxima <= agora && guard < 24) {
      guard++;
      const dataLanc = proxima;

      await prisma.$transaction(async (trx) => {
        if (rec.tipo === 'despesa') {
          await trx.despesa.create({
            data: {
              empresaId: rec.empresaId,
              descricao: rec.descricao,
              categoria: rec.categoria,
              subcategoria: rec.subcategoria,
              valor: rec.valor,
              dataVencimento: dataLanc,
              status: 'Pendente',
              observacoes: `Gerado automaticamente (recorrência)${rec.observacoes ? ` — ${rec.observacoes}` : ''}`,
            },
          });
        } else {
          await trx.receita.create({
            data: {
              empresaId: rec.empresaId,
              descricao: rec.descricao,
              categoria: rec.categoria,
              subcategoria: rec.subcategoria,
              valor: rec.valor,
              data: dataLanc,
              status: 'Pendente',
              observacoes: `Gerado automaticamente (recorrência)${rec.observacoes ? ` — ${rec.observacoes}` : ''}`,
            },
          });
        }
      });

      gerados++;
      ultima = dataLanc;
      proxima = proximaGeracaoApos(proxima, rec.diaVencimento);
    }

    await prisma.recorrenciaFinanceira.update({
      where: { id: rec.id },
      data: { proximaGeracao: proxima, ultimaGeracao: ultima },
    });
  }

  return { gerados };
}

export function startRecorrenciasWorker(): Worker {
  const worker = new Worker(
    QUEUE_NAME,
    async (job) => {
      if (job.name === 'rodar') return rodarRecorrencias();
      return null;
    },
    { connection },
  );
  worker.on('failed', (job, err) => {
    console.error(`[recorrencias] job ${job?.id} falhou:`, err);
  });
  return worker;
}

/** Agenda diariamente às 01:00 (após inadimplência das 00:30). */
export async function agendarRecorrencias(): Promise<void> {
  await recorrenciasQueue.add('rodar', {}, { jobId: 'recorrencias-diaria', repeat: { pattern: '0 1 * * *' } });
}
