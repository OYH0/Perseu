import { createHash } from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import {
  parseOFX, parseCSV, chaveDedupe, sugerirConciliacao, planejarConciliacaoAutomatica,
  type TransacaoParseada, type LancamentoCandidato, type MapeamentoCSV, type TipoTransacao,
} from '@perseu/shared';
import { prisma } from '../../db/prisma.js';
import { podeAcessarEmpresa, type JwtPayload } from '../../middleware/auth.js';
import { registrarAuditoria } from '../audit/audit.service.js';

const MS_DIA = 86_400_000;
const r2 = (n: number) => Math.round(n * 100) / 100;

const VINCULO_LABEL: Record<string, string> = {
  despesa: 'Despesa', pagamento: 'Pagamento', receita: 'Receita', recebimento: 'Recebimento',
};

/**
 * Monta candidatos de conciliação no intervalo [gte,lte] para a empresa, sem os
 * lançamentos já vinculados (chave `tipo:id` em `usados`). Cada evento de caixa
 * aparece uma única vez: o ledger (pagamento/recebimento) quando existe; senão a
 * própria despesa/receita liquidada.
 */
async function montarCandidatos(
  empresaId: string,
  gte: Date,
  lte: Date,
  usados: Set<string>,
): Promise<LancamentoCandidato[]> {
  const [pagamentos, recebimentos, despesas, receitas] = await Promise.all([
    prisma.pagamentoDespesa.findMany({
      where: { despesa: { empresaId, deletedAt: null }, data: { gte, lte } },
      select: { id: true, data: true, valor: true, despesa: { select: { descricao: true } } },
    }),
    prisma.recebimentoReceita.findMany({
      where: { receita: { empresaId, deletedAt: null }, data: { gte, lte } },
      select: { id: true, data: true, valor: true, receita: { select: { descricao: true } } },
    }),
    prisma.despesa.findMany({
      where: { empresaId, deletedAt: null, status: 'Pago' },
      select: { id: true, descricao: true, valor: true, valorPago: true, dataPagamento: true, dataVencimento: true, pagamentos: { select: { id: true } } },
    }),
    prisma.receita.findMany({
      where: { empresaId, deletedAt: null, status: 'Recebida', valor: { gt: 0 } },
      select: { id: true, descricao: true, valor: true, dataRecebimento: true, data: true, recebimentos: { select: { id: true } } },
    }),
  ]);

  const out: LancamentoCandidato[] = [];
  const push = (c: LancamentoCandidato) => { if (!usados.has(`${c.tipo}:${c.id}`)) out.push(c); };

  for (const p of pagamentos) {
    push({ id: p.id, tipo: 'pagamento', data: p.data, valor: Number(p.valor), descricao: p.despesa.descricao });
  }
  for (const r of recebimentos) {
    push({ id: r.id, tipo: 'recebimento', data: r.data, valor: Number(r.valor), descricao: r.receita.descricao });
  }
  // despesa liquidada SEM ledger → ela própria é o evento de caixa
  for (const d of despesas) {
    if (d.pagamentos.length > 0) continue;
    const data = d.dataPagamento ?? d.dataVencimento;
    if (data < gte || data > lte) continue;
    push({ id: d.id, tipo: 'despesa', data, valor: Number(d.valorPago ?? d.valor), descricao: d.descricao });
  }
  for (const r of receitas) {
    if (r.recebimentos.length > 0) continue;
    const data = r.dataRecebimento ?? r.data;
    if (data < gte || data > lte) continue;
    push({ id: r.id, tipo: 'receita', data, valor: Number(r.valor), descricao: r.descricao });
  }
  return out;
}

/**
 * Coleta as transações PENDENTES + o pool de candidatos da empresa (mesma janela
 * ±15d e exclusão de lançamentos já usados do GET /transacoes). Base comum do
 * preview e da execução da auto-conciliação — garante preview == execução.
 */
async function coletarPendentesECandidatos(empresaId: string): Promise<{
  pendentes: { id: string; data: Date; valor: number; tipo: TipoTransacao }[];
  candidatos: LancamentoCandidato[];
}> {
  const rows = await prisma.transacaoBancaria.findMany({
    where: { empresaId, status: 'pendente' },
    select: { id: true, data: true, valor: true, tipo: true },
  });
  const pendentes = rows.map((t) => ({ id: t.id, data: t.data, valor: Number(t.valor), tipo: t.tipo as TipoTransacao }));
  if (pendentes.length === 0) return { pendentes, candidatos: [] };

  const datas = pendentes.map((t) => t.data.getTime());
  const gte = new Date(Math.min(...datas) - 15 * MS_DIA);
  const lte = new Date(Math.max(...datas) + 15 * MS_DIA);
  const conciliadas = await prisma.transacaoBancaria.findMany({
    where: { empresaId, status: 'conciliada', vinculoId: { not: null } },
    select: { vinculoTipo: true, vinculoId: true },
  });
  const usados = new Set(conciliadas.map((c) => `${c.vinculoTipo}:${c.vinculoId}`));
  const candidatos = await montarCandidatos(empresaId, gte, lte, usados);
  return { pendentes, candidatos };
}

const conciliacaoRoutes: FastifyPluginAsync = async (app) => {
  // ── Contas bancárias ──
  app.get('/contas', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const { empresaId } = request.query as { empresaId?: string };
    if (!empresaId) return reply.code(400).send({ error: 'empresaId é obrigatório' });
    if (!podeAcessarEmpresa(user, empresaId)) return reply.code(403).send({ error: 'Acesso não autorizado' });
    const contas = await prisma.contaBancaria.findMany({
      where: { empresaId, ativo: true },
      orderBy: { nome: 'asc' },
      select: { id: true, nome: true, banco: true, agencia: true, numero: true },
    });
    return reply.send(contas);
  });

  const contaSchema = z.object({
    empresaId: z.string().uuid(),
    nome: z.string().min(1).max(80),
    banco: z.string().max(60).optional().nullable(),
    agencia: z.string().max(20).optional().nullable(),
    numero: z.string().max(30).optional().nullable(),
  });
  app.post('/contas', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const parsed = contaSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Dados inválidos', detalhes: parsed.error.flatten() });
    const { empresaId, nome, banco, agencia, numero } = parsed.data;
    if (!podeAcessarEmpresa(user, empresaId)) return reply.code(403).send({ error: 'Acesso não autorizado' });
    const conta = await prisma.contaBancaria.create({
      data: { empresaId, nome, banco: banco ?? null, agencia: agencia ?? null, numero: numero ?? null, createdById: user.sub },
    });
    return reply.code(201).send(conta);
  });

  // ── Importação de extrato (OFX / CSV) ──
  const importSchema = z.object({
    empresaId: z.string().uuid(),
    contaBancariaId: z.string().uuid().optional(),
    origem: z.enum(['ofx', 'csv']),
    conteudo: z.string().min(1),
    nomeArquivo: z.string().max(200).optional(),
    mapeamento: z.object({
      data: z.string(), valor: z.string(), descricao: z.string(),
      documento: z.string().optional(), valorEntrada: z.string().optional(), valorSaida: z.string().optional(),
    }).optional(),
  });
  app.post('/importar', { onRequest: [app.authenticate], bodyLimit: 10 * 1024 * 1024 }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const parsed = importSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Dados inválidos', detalhes: parsed.error.flatten() });
    const { empresaId, origem, conteudo, nomeArquivo } = parsed.data;
    if (!podeAcessarEmpresa(user, empresaId)) return reply.code(403).send({ error: 'Acesso não autorizado' });

    // 1. parse
    let transacoes: TransacaoParseada[] = [];
    let bankId: string | undefined;
    let acctId: string | undefined;
    let periodoInicio: Date | undefined;
    let periodoFim: Date | undefined;
    if (origem === 'ofx') {
      const e = parseOFX(conteudo);
      transacoes = e.transacoes; bankId = e.bankId; acctId = e.acctId;
      periodoInicio = e.periodoInicio; periodoFim = e.periodoFim;
    } else {
      if (!parsed.data.mapeamento) return reply.code(400).send({ error: 'Mapeamento de colunas é obrigatório para CSV' });
      transacoes = parseCSV(conteudo, parsed.data.mapeamento as MapeamentoCSV);
    }
    if (transacoes.length === 0) return reply.code(422).send({ error: 'Nenhuma transação válida encontrada no arquivo' });

    // 2. resolver conta (criar a partir do OFX quando não informada)
    let contaBancariaId = parsed.data.contaBancariaId;
    if (contaBancariaId) {
      const conta = await prisma.contaBancaria.findFirst({ where: { id: contaBancariaId, empresaId } });
      if (!conta) return reply.code(404).send({ error: 'Conta bancária não encontrada' });
    } else if (origem === 'ofx' && (bankId || acctId)) {
      const existente = await prisma.contaBancaria.findFirst({ where: { empresaId, bankId: bankId ?? null, acctId: acctId ?? null } });
      contaBancariaId = existente?.id ?? (await prisma.contaBancaria.create({
        data: { empresaId, nome: `Banco ${bankId ?? '?'} · ${acctId ?? ''}`.trim(), bankId, acctId, createdById: user.sub },
      })).id;
    } else {
      return reply.code(400).send({ error: 'Informe a conta bancária (contaBancariaId)' });
    }

    // 3. idempotência por arquivo
    const hashArquivo = createHash('sha256').update(conteudo).digest('hex');
    const jaImportado = await prisma.extratoBancario.findUnique({
      where: { contaBancariaId_hashArquivo: { contaBancariaId, hashArquivo } },
      select: { id: true, qtdTransacoes: true },
    });
    if (jaImportado) {
      return reply.code(200).send({ jaImportado: true, extratoId: jaImportado.id, criadas: 0, duplicadas: jaImportado.qtdTransacoes, total: jaImportado.qtdTransacoes });
    }

    // 4. totais + datas
    const datas = transacoes.map((t) => t.data.getTime());
    const pIni = periodoInicio ?? new Date(Math.min(...datas));
    const pFim = periodoFim ?? new Date(Math.max(...datas));
    const totalCreditos = r2(transacoes.filter((t) => t.valor > 0).reduce((s, t) => s + t.valor, 0));
    const totalDebitos = r2(transacoes.filter((t) => t.valor < 0).reduce((s, t) => s + Math.abs(t.valor), 0));

    const extrato = await prisma.extratoBancario.create({
      data: {
        empresaId, contaBancariaId, origem, nomeArquivo: nomeArquivo ?? null, hashArquivo,
        periodoInicio: pIni, periodoFim: pFim, totalCreditos, totalDebitos, qtdTransacoes: transacoes.length,
        importadoPorId: user.sub,
      },
    });

    // 5. insere transações (dedup por (conta, dedupeKey) via skipDuplicates)
    const res = await prisma.transacaoBancaria.createMany({
      data: transacoes.map((t) => ({
        empresaId, contaBancariaId, extratoId: extrato.id,
        data: t.data, valor: t.valor, tipo: t.tipo, descricao: t.descricao,
        documento: t.documento ?? null, dedupeKey: chaveDedupe(t),
      })),
      skipDuplicates: true,
    });
    const criadas = res.count;
    const duplicadas = transacoes.length - criadas;
    await prisma.extratoBancario.update({ where: { id: extrato.id }, data: { qtdTransacoes: criadas } });

    await registrarAuditoria({ req: request, acao: 'create', modulo: 'conciliacao', entidadeId: extrato.id, empresaId, descricao: `Importou extrato ${origem.toUpperCase()} (${criadas} transações)` });

    return reply.code(201).send({ extratoId: extrato.id, contaBancariaId, criadas, duplicadas, total: transacoes.length });
  });

  // ── Listagem de transações + sugestões ──
  app.get('/transacoes', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const { empresaId, contaBancariaId, status } = request.query as { empresaId?: string; contaBancariaId?: string; status?: string };
    if (!empresaId) return reply.code(400).send({ error: 'empresaId é obrigatório' });
    if (!podeAcessarEmpresa(user, empresaId)) return reply.code(403).send({ error: 'Acesso não autorizado' });

    const where: { empresaId: string; contaBancariaId?: string; status?: string } = { empresaId };
    if (contaBancariaId) where.contaBancariaId = contaBancariaId;
    if (status && ['pendente', 'conciliada', 'ignorada'].includes(status)) where.status = status;

    const transacoes = await prisma.transacaoBancaria.findMany({
      where, orderBy: { data: 'desc' }, take: 500,
      select: { id: true, data: true, valor: true, tipo: true, descricao: true, documento: true, status: true, vinculoTipo: true, vinculoId: true, contaBancariaId: true },
    });

    // sugestões só para as pendentes
    const pendentes = transacoes.filter((t) => t.status === 'pendente');
    let comSugestoes = transacoes.map((t) => ({ ...t, valor: Number(t.valor), sugestoes: [] as unknown[] }));

    if (pendentes.length > 0) {
      const datas = pendentes.map((t) => t.data.getTime());
      const gte = new Date(Math.min(...datas) - 15 * MS_DIA);
      const lte = new Date(Math.max(...datas) + 15 * MS_DIA);
      // lançamentos já vinculados a outras transações conciliadas (não reaproveitar)
      const conciliadas = await prisma.transacaoBancaria.findMany({
        where: { empresaId, status: 'conciliada', vinculoId: { not: null } },
        select: { vinculoTipo: true, vinculoId: true },
      });
      const usados = new Set(conciliadas.map((c) => `${c.vinculoTipo}:${c.vinculoId}`));
      const candidatos = await montarCandidatos(empresaId, gte, lte, usados);

      comSugestoes = transacoes.map((t) => {
        const base = { ...t, valor: Number(t.valor), sugestoes: [] as unknown[] };
        if (t.status !== 'pendente') return base;
        const sugs = sugerirConciliacao({ data: t.data, valor: Number(t.valor), tipo: t.tipo as 'credito' | 'debito' }, candidatos)
          .slice(0, 3)
          .map((s) => ({
            vinculoTipo: s.candidato.tipo,
            vinculoId: s.candidato.id,
            label: VINCULO_LABEL[s.candidato.tipo],
            descricao: s.candidato.descricao,
            valor: r2(s.candidato.valor),
            data: s.candidato.data,
            score: s.score,
            valorExato: s.valorExato,
            diffDias: s.diffDias,
          }));
        return { ...base, sugestoes: sugs };
      });
    }

    // Resumo SEMPRE global (independe do filtro de status aplicado à lista).
    const contagem = await prisma.transacaoBancaria.groupBy({
      by: ['status'],
      where: contaBancariaId ? { empresaId, contaBancariaId } : { empresaId },
      _count: true,
    });
    const cont = (s: string) => contagem.find((c) => c.status === s)?._count ?? 0;
    const resumo = {
      total: contagem.reduce((a, c) => a + (c._count as number), 0),
      pendentes: cont('pendente'),
      conciliadas: cont('conciliada'),
      ignoradas: cont('ignorada'),
    };
    return reply.send({ transacoes: comSugestoes, resumo });
  });

  // ── Conciliar (vincular a um lançamento) ──
  const conciliarSchema = z.object({
    vinculoTipo: z.enum(['despesa', 'pagamento', 'receita', 'recebimento']),
    vinculoId: z.string().uuid(),
  });
  app.post('/transacoes/:id/conciliar', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const { id } = request.params as { id: string };
    const parsed = conciliarSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Dados inválidos', detalhes: parsed.error.flatten() });
    const { vinculoTipo, vinculoId } = parsed.data;

    const tx = await prisma.transacaoBancaria.findUnique({ where: { id }, select: { id: true, empresaId: true, status: true } });
    if (!tx) return reply.code(404).send({ error: 'Transação não encontrada' });
    if (!podeAcessarEmpresa(user, tx.empresaId)) return reply.code(403).send({ error: 'Acesso não autorizado' });

    // valida que o lançamento existe e pertence à mesma empresa
    const pertence = await lancamentoPertence(vinculoTipo, vinculoId, tx.empresaId);
    if (!pertence) return reply.code(404).send({ error: 'Lançamento financeiro inválido para esta empresa' });

    // impede dois links para o mesmo lançamento
    const jaUsado = await prisma.transacaoBancaria.findFirst({
      where: { empresaId: tx.empresaId, status: 'conciliada', vinculoTipo, vinculoId, NOT: { id } },
      select: { id: true },
    });
    if (jaUsado) return reply.code(409).send({ error: 'Este lançamento já está conciliado com outra transação' });

    // `jaUsado` é lido fora de transação e o update não tinha guarda: duas conciliações
    // simultâneas do MESMO lançamento passavam as duas pela checagem. O caminho
    // automático (planejarConciliacaoAutomatica) já usa updateMany com guarda de status —
    // aqui faltava. Sem efeito no dinheiro, mas suja o resumo com vínculo duplicado.
    const aplicado = await prisma.transacaoBancaria.updateMany({
      where: { id, status: { not: 'conciliada' } },
      data: { status: 'conciliada', vinculoTipo, vinculoId, conciliadoPorId: user.sub, conciliadoEm: new Date() },
    });
    if (aplicado.count === 0) {
      return reply.code(409).send({ error: 'Esta transação já foi conciliada.', code: 'ja_conciliada' });
    }
    await registrarAuditoria({ req: request, acao: 'update', modulo: 'conciliacao', entidadeId: id, empresaId: tx.empresaId, descricao: `Conciliou transação com ${VINCULO_LABEL[vinculoTipo]}` });
    return reply.send({ ok: true });
  });

  // ── Ignorar / Desfazer ──
  app.post('/transacoes/:id/ignorar', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const { id } = request.params as { id: string };
    const tx = await prisma.transacaoBancaria.findUnique({ where: { id }, select: { empresaId: true } });
    if (!tx) return reply.code(404).send({ error: 'Transação não encontrada' });
    if (!podeAcessarEmpresa(user, tx.empresaId)) return reply.code(403).send({ error: 'Acesso não autorizado' });
    await prisma.transacaoBancaria.update({ where: { id }, data: { status: 'ignorada', vinculoTipo: null, vinculoId: null } });
    await registrarAuditoria({ req: request, acao: 'update', modulo: 'conciliacao', entidadeId: id, empresaId: tx.empresaId, descricao: 'Ignorou transação bancária' });
    return reply.send({ ok: true });
  });

  app.post('/transacoes/:id/desfazer', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const { id } = request.params as { id: string };
    const tx = await prisma.transacaoBancaria.findUnique({ where: { id }, select: { empresaId: true } });
    if (!tx) return reply.code(404).send({ error: 'Transação não encontrada' });
    if (!podeAcessarEmpresa(user, tx.empresaId)) return reply.code(403).send({ error: 'Acesso não autorizado' });
    await prisma.transacaoBancaria.update({ where: { id }, data: { status: 'pendente', vinculoTipo: null, vinculoId: null, conciliadoPorId: null, conciliadoEm: null } });
    return reply.send({ ok: true });
  });

  // ── Auto-conciliação: preview (dry-run) e execução ──
  const autoSchema = z.object({ empresaId: z.string().uuid() });

  // POST /auto/preview — simula sem gravar: quantos seriam conciliados/ambíguos/sem match.
  app.post('/auto/preview', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const parsed = autoSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Dados inválidos', detalhes: parsed.error.flatten() });
    const { empresaId } = parsed.data;
    if (!podeAcessarEmpresa(user, empresaId)) return reply.code(403).send({ error: 'Acesso não autorizado' });

    const { pendentes, candidatos } = await coletarPendentesECandidatos(empresaId);
    const plano = planejarConciliacaoAutomatica(pendentes, candidatos);
    return reply.send({ conciliaveis: plano.conciliaveis, ambiguas: plano.ambiguas, semMatch: plano.semMatch, itens: plano.itens });
  });

  // POST /auto — executa: grava APENAS os casos inequívocos (1 candidato seguro).
  app.post('/auto', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const parsed = autoSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Dados inválidos', detalhes: parsed.error.flatten() });
    const { empresaId } = parsed.data;
    if (!podeAcessarEmpresa(user, empresaId)) return reply.code(403).send({ error: 'Acesso não autorizado' });

    const { pendentes, candidatos } = await coletarPendentesECandidatos(empresaId);
    const plano = planejarConciliacaoAutomatica(pendentes, candidatos);

    const previstas = plano.conciliaveis;
    let executadas = 0;
    for (const item of plano.itens) {
      if (item.resultado !== 'conciliavel' || !item.vinculo) continue;
      // updateMany com guarda de status: só age se ainda pendente (idempotente, anti-corrida).
      const res = await prisma.transacaoBancaria.updateMany({
        where: { id: item.transacaoId, empresaId, status: 'pendente' },
        data: { status: 'conciliada', vinculoTipo: item.vinculo.tipo, vinculoId: item.vinculo.id, conciliadoPorId: user.sub, conciliadoEm: new Date() },
      });
      executadas += res.count;
    }
    if (executadas > 0) {
      await registrarAuditoria({ req: request, acao: 'update', modulo: 'conciliacao', entidadeId: empresaId, empresaId, descricao: `Auto-conciliou ${executadas} transação(ões) bancária(s)` });
    }
    // previstas − executadas = ignoradas por concorrência (outro usuário conciliou no meio).
    return reply.send({ previstas, executadas, ignoradas: previstas - executadas, ambiguas: plano.ambiguas, semMatch: plano.semMatch });
  });
};

/** Confere se o lançamento (despesa/pagamento/receita/recebimento) é da empresa. */
async function lancamentoPertence(tipo: string, id: string, empresaId: string): Promise<boolean> {
  switch (tipo) {
    case 'despesa':
      return !!(await prisma.despesa.findFirst({ where: { id, empresaId, deletedAt: null }, select: { id: true } }));
    case 'receita':
      return !!(await prisma.receita.findFirst({ where: { id, empresaId, deletedAt: null }, select: { id: true } }));
    case 'pagamento':
      return !!(await prisma.pagamentoDespesa.findFirst({ where: { id, despesa: { empresaId } }, select: { id: true } }));
    case 'recebimento':
      return !!(await prisma.recebimentoReceita.findFirst({ where: { id, receita: { empresaId } }, select: { id: true } }));
    default:
      return false;
  }
}

export default conciliacaoRoutes;
