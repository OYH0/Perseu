import { severidadeValidade, severidadeAtraso, calcularDiasAtraso, formatarMoeda } from '@churrascaria/shared';
import type { SeveridadeAlerta } from '@churrascaria/shared';
import { prisma } from '../../db/prisma.js';
import { rodarReposicaoEstoque } from '../estoque/reposicao.service.js';
import { notificarAlertasCriticos, enviarResumoDiario } from '../notify/notificacoes.service.js';

function chaveDia(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

function chaveUnica(empresaId: string, fonte: string, referenciaId: string, dia: string): string {
  return `${empresaId}:${fonte}:${referenciaId}:${dia}`;
}

async function upsertAlerta(input: {
  empresaId: string;
  severidade: SeveridadeAlerta;
  fonte: 'estoque' | 'financeiro';
  titulo: string;
  descricao: string;
  referenciaId: string;
}) {
  const dia = chaveDia();
  const chave = chaveUnica(input.empresaId, input.fonte, input.referenciaId, dia);

  // ERRO_COMUM #14.2: não gerar alertas duplicados no mesmo dia
  await prisma.alerta.upsert({
    where: { chaveUnica: chave },
    create: {
      empresaId: input.empresaId,
      severidade: input.severidade,
      fonte: input.fonte,
      titulo: input.titulo,
      descricao: input.descricao,
      referenciaId: input.referenciaId,
      chaveUnica: chave,
    },
    update: {
      // mantém lido=lido para não desfazer "marcar como lido"
      severidade: input.severidade,
      titulo: input.titulo,
      descricao: input.descricao,
    },
  });
}

export async function gerarAlertasEstoque(): Promise<number> {
  const itens = await prisma.itemEstoque.findMany({
    where: { deletedAt: null },
  });

  let gerados = 0;

  for (const item of itens) {
    const qtd = Number(item.quantidadeAtual);
    const min = Number(item.quantidadeMinima);

    // Ruptura: quantidade = 0
    if (qtd === 0 && min > 0) {
      await upsertAlerta({
        empresaId: item.empresaId,
        severidade: 'critico',
        fonte: 'estoque',
        titulo: `${item.nome} em ruptura`,
        descricao: `${item.nome} está com estoque zerado.`,
        referenciaId: item.id,
      });
      gerados++;
      continue;
    }

    // Validade: gera alerta apenas se há data de validade — erro #14.2
    if (item.dataValidade) {
      const dataIso = item.dataValidade.toISOString().slice(0, 10);
      const sev = severidadeValidade(dataIso);
      if (sev) {
        await upsertAlerta({
          empresaId: item.empresaId,
          severidade: sev,
          fonte: 'estoque',
          titulo: `${item.nome} — vence ${sev === 'critico' ? 'hoje/vencido' : 'em breve'}`,
          descricao: `Validade em ${dataIso}.`,
          referenciaId: item.id,
        });
        gerados++;
      }
    }
  }

  return gerados;
}

export async function gerarAlertasFinanceiro(): Promise<number> {
  const despesas = await prisma.despesa.findMany({
    where: {
      deletedAt: null,
      status: { notIn: ['Pago', 'Cancelado'] },
    },
  });

  let gerados = 0;

  for (const d of despesas) {
    const dataIso = d.dataVencimento.toISOString().slice(0, 10);
    const dias = calcularDiasAtraso(dataIso);
    const sev = severidadeAtraso(dias);
    if (!sev) continue;

    await upsertAlerta({
      empresaId: d.empresaId,
      severidade: sev,
      fonte: 'financeiro',
      titulo: `${d.descricao} — fatura vencida — ${formatarMoeda(Number(d.valor))}`,
      descricao: `Vencimento ${dataIso}, ${dias} dia(s) de atraso.`,
      referenciaId: d.id,
    });
    gerados++;
  }

  // Marcar despesas atrasadas com status correto se ainda pendente
  await prisma.despesa.updateMany({
    where: {
      deletedAt: null,
      status: 'Pendente',
      dataVencimento: { lt: new Date() },
    },
    data: { status: 'Atrasado' },
  });

  return gerados;
}

export interface ResultadoJobAlertas {
  estoque: number;
  financeiro: number;
  reposicao: number;
  notificados: number;
  resumosEnviados: number;
}

export async function rodarJobAlertas(opts: { diario?: boolean } = {}): Promise<ResultadoJobAlertas> {
  const [estoque, financeiro] = await Promise.all([
    gerarAlertasEstoque(),
    gerarAlertasFinanceiro(),
  ]);

  // Reposição automática (best-effort: falha não derruba os alertas)
  let reposicao = 0;
  try {
    const r = await rodarReposicaoEstoque();
    reposicao = r.pedidosCriados;
  } catch (e) {
    console.error('[reposicao] falha:', (e as Error).message);
  }

  // Notifica donos sobre alertas críticos (push/e-mail conforme flags). Best-effort.
  let notificados = 0;
  try {
    const n = await notificarAlertasCriticos();
    notificados = n.alertasNotificados;
  } catch (e) {
    console.error('[notify] falha ao notificar alertas:', (e as Error).message);
  }

  // Uma vez por dia: resumo por e-mail (flag emailResumo). Best-effort.
  let resumosEnviados = 0;
  if (opts.diario) {
    try {
      const r = await enviarResumoDiario();
      resumosEnviados = r.emailsEnviados;
    } catch (e) {
      console.error('[notify] falha ao enviar resumo diário:', (e as Error).message);
    }
  }

  return { estoque, financeiro, reposicao, notificados, resumosEnviados };
}
