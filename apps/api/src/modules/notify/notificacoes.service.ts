/**
 * AUTO Fase D — Notificações (orquestração por empresa).
 *
 * Decide *quem* recebe e *por qual canal*, respeitando as flags de cada empresa
 * (EmpresaConfig.automacoes): `pushAlertas`, `emailAlertas`, `emailResumo`.
 * Os donos da empresa (papel admin/master) são os destinatários.
 *
 * Tudo é best-effort: chamadas individuais não lançam (os senders já tratam erro),
 * e a função nunca derruba o job que a invoca.
 */
import { prisma } from '../../db/prisma.js';
import { formatarMoeda } from '@churrascaria/shared';
import { enviarEmail, enviarPush } from './notify.service.js';

interface ConfigAutomacoes {
  pushAlertas?: boolean;
  emailAlertas?: boolean;
  emailResumo?: boolean;
}

export interface Dono {
  nome: string;
  email: string;
  expoPushToken: string | null;
}

/** Donos da empresa (admin/master) — destinatários das notificações. */
export async function donosDaEmpresa(empresaId: string): Promise<Dono[]> {
  const vinculos = await prisma.usuarioEmpresa.findMany({
    where: { empresaId, papel: { in: ['admin', 'master'] } },
    include: { usuario: { select: { nome: true, email: true, expoPushToken: true } } },
  });
  return vinculos.map((v) => ({
    nome: v.usuario.nome,
    email: v.usuario.email,
    expoPushToken: v.usuario.expoPushToken,
  }));
}

/** Mapa empresaId → flags de automação (apenas as relevantes a notificações). */
async function flagsPorEmpresa(empresaIds: string[]): Promise<Map<string, ConfigAutomacoes>> {
  const configs = await prisma.empresaConfig.findMany({ where: { empresaId: { in: empresaIds } } });
  const mapa = new Map<string, ConfigAutomacoes>();
  for (const c of configs) mapa.set(c.empresaId, (c.automacoes as ConfigAutomacoes | null) ?? {});
  return mapa;
}

export interface ResultadoNotificacaoAlertas {
  empresasNotificadas: number;
  alertasNotificados: number;
  pushEnviados: number;
  emailsEnviados: number;
}

/**
 * Notifica os donos sobre alertas CRÍTICOS ainda não notificados.
 *
 * Idempotente: cada alerta é notificado uma única vez (marca `notificadoEm`),
 * mesmo com o job de alertas rodando de hora em hora. Alertas gerados enquanto a
 * empresa tinha os canais desligados ficam marcados como tratados (não viram
 * "backlog" ao ligar o canal — só alertas novos serão enviados).
 */
export async function notificarAlertasCriticos(agora: Date = new Date()): Promise<ResultadoNotificacaoAlertas> {
  const pendentes = await prisma.alerta.findMany({
    where: { severidade: 'critico', notificadoEm: null },
    orderBy: { geradoEm: 'asc' },
  });

  const res: ResultadoNotificacaoAlertas = { empresasNotificadas: 0, alertasNotificados: 0, pushEnviados: 0, emailsEnviados: 0 };
  if (pendentes.length === 0) return res;

  // Agrupa por empresa
  const porEmpresa = new Map<string, typeof pendentes>();
  for (const a of pendentes) {
    const lista = porEmpresa.get(a.empresaId) ?? [];
    lista.push(a);
    porEmpresa.set(a.empresaId, lista);
  }

  const flags = await flagsPorEmpresa([...porEmpresa.keys()]);
  const idsTratados: string[] = [];

  for (const [empresaId, alertas] of porEmpresa) {
    const cfg = flags.get(empresaId) ?? {};
    // Marca todos como tratados nesta passada (independente dos canais).
    for (const a of alertas) idsTratados.push(a.id);

    const querPush = cfg.pushAlertas === true;
    const querEmail = cfg.emailAlertas === true;
    if (!querPush && !querEmail) continue; // canais desligados → nada a enviar

    const donos = await donosDaEmpresa(empresaId);
    if (donos.length === 0) continue;

    const titulos = alertas.slice(0, 3).map((a) => a.titulo);
    const resumo = titulos.join(' · ') + (alertas.length > 3 ? ` … (+${alertas.length - 3})` : '');
    const tituloMsg = alertas.length === 1 ? '🔴 Alerta crítico' : `🔴 ${alertas.length} alertas críticos`;

    let algumEnviado = false;

    if (querPush) {
      const tokens = donos.map((d) => d.expoPushToken);
      const r = await enviarPush({ tokens, titulo: tituloMsg, corpo: resumo, data: { tipo: 'alerta-critico', empresaId } });
      if (r.enviado) { res.pushEnviados += r.enviados ?? 0; algumEnviado = true; }
    }

    if (querEmail) {
      const linhas = alertas.map((a) => `<li><strong>${a.titulo}</strong> — ${a.descricao}</li>`).join('');
      const html = `<h2>${tituloMsg}</h2><ul>${linhas}</ul><p>Acesse o sistema para resolver.</p>`;
      const r = await enviarEmail({
        para: donos.map((d) => d.email),
        assunto: `${tituloMsg} no seu negócio`,
        html,
        texto: `${tituloMsg}: ${resumo}`,
      });
      if (r.enviado) { res.emailsEnviados += r.enviados ?? 0; algumEnviado = true; }
    }

    if (algumEnviado) res.empresasNotificadas++;
  }

  if (idsTratados.length > 0) {
    await prisma.alerta.updateMany({ where: { id: { in: idsTratados } }, data: { notificadoEm: agora } });
    res.alertasNotificados = idsTratados.length;
  }

  return res;
}

export interface ResultadoResumoDiario {
  empresasResumo: number;
  emailsEnviados: number;
}

/**
 * Resumo diário por e-mail (flag `emailResumo`): despesas a vencer/atrasadas,
 * alertas críticos em aberto e itens abaixo do mínimo. Enviado aos donos.
 */
export async function enviarResumoDiario(agora: Date = new Date()): Promise<ResultadoResumoDiario> {
  const res: ResultadoResumoDiario = { empresasResumo: 0, emailsEnviados: 0 };

  const configs = await prisma.empresaConfig.findMany();
  const empresas = configs
    .filter((c) => (c.automacoes as ConfigAutomacoes | null)?.emailResumo === true)
    .map((c) => c.empresaId);
  if (empresas.length === 0) return res;

  for (const empresaId of empresas) {
    const donos = await donosDaEmpresa(empresaId);
    if (donos.length === 0) continue;

    const [despesasAbertas, alertasCriticos, itens] = await Promise.all([
      prisma.despesa.findMany({ where: { empresaId, deletedAt: null, status: { notIn: ['Pago', 'Cancelado'] } } }),
      prisma.alerta.count({ where: { empresaId, severidade: 'critico', lido: false } }),
      prisma.itemEstoque.findMany({ where: { empresaId, deletedAt: null } }),
    ]);

    const totalAberto = despesasAbertas.reduce((s, d) => s + Number(d.valor), 0);
    const atrasadas = despesasAbertas.filter((d) => d.dataVencimento < agora).length;
    const itensBaixos = itens.filter((i) => Number(i.quantidadeAtual) < Number(i.quantidadeMinima)).length;

    // Nada digno de resumo? Não envia (evita e-mail vazio diário).
    if (totalAberto === 0 && alertasCriticos === 0 && itensBaixos === 0) continue;

    const empresa = await prisma.empresa.findUnique({ where: { id: empresaId }, select: { nome: true } });
    const html = `
      <h2>Resumo diário — ${empresa?.nome ?? 'sua empresa'}</h2>
      <ul>
        <li>💰 Contas em aberto: <strong>${formatarMoeda(totalAberto)}</strong>${atrasadas > 0 ? ` (${atrasadas} atrasada(s))` : ''}</li>
        <li>🔴 Alertas críticos abertos: <strong>${alertasCriticos}</strong></li>
        <li>📦 Itens abaixo do mínimo: <strong>${itensBaixos}</strong></li>
      </ul>
      <p>Bom dia! Acesse o sistema para os detalhes.</p>`;

    const r = await enviarEmail({
      para: donos.map((d) => d.email),
      assunto: `Resumo diário — ${empresa?.nome ?? 'seu negócio'}`,
      html,
      texto: `Contas em aberto: ${formatarMoeda(totalAberto)} | Alertas críticos: ${alertasCriticos} | Itens no mínimo: ${itensBaixos}`,
    });
    if (r.enviado) { res.emailsEnviados += r.enviados ?? 0; res.empresasResumo++; }
  }

  return res;
}
