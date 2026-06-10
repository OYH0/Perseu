import { prisma } from '../../db/prisma.js';
import { enfileirar } from '../../eventos/outbox.js';

export class CaixaError extends Error {
  constructor(public statusCode: number, message: string, public code?: string) { super(message); }
}

const num = (d: unknown) => Number(d as never);
const r2 = (n: number) => Math.round(n * 100) / 100;

// Diferença (em R$) que o operador pode fechar sozinho. Acima disso → PIN supervisor.
const DIFERENCA_LIMITE = Math.max(0, Number(process.env['PDV_DIFERENCA_LIMITE'] ?? '20'));

export async function abrirCaixa(input: { empresaId: string; operador: string; operadorId?: string | null; valorAbertura?: number }) {
  const aberto = await prisma.caixa.findFirst({ where: { empresaId: input.empresaId, status: 'aberto' } });
  if (aberto) throw new CaixaError(409, 'Já existe um caixa aberto para esta empresa.');

  return prisma.$transaction(async (trx) => {
    const c = await trx.caixa.create({
      data: { empresaId: input.empresaId, operador: input.operador, operadorId: input.operadorId ?? null, valorAbertura: input.valorAbertura ?? 0 },
    });
    await enfileirar(trx, 'caixa.aberto', { caixaId: c.id, empresaId: input.empresaId, operador: input.operador, valor: num(c.valorAbertura), em: c.abertoEm.toISOString() });
    return c;
  });
}

export async function movimentarCaixa(caixaId: string, input: { tipo: 'suprimento' | 'sangria'; valor: number; motivo?: string; operador: string }) {
  const caixa = await prisma.caixa.findUnique({ where: { id: caixaId } });
  if (!caixa) throw new CaixaError(404, 'Caixa não encontrado.');
  if (caixa.status !== 'aberto') throw new CaixaError(409, 'Caixa já está fechado.');
  return prisma.movimentoCaixa.create({
    data: { caixaId, tipo: input.tipo, valor: input.valor, motivo: input.motivo ?? null, operador: input.operador },
  });
}

/** Resumo do caixa: vendas, sangrias, suprimentos e saldo esperado em dinheiro. */
export async function resumoCaixa(caixaId: string) {
  const [caixa, vendas, movimentos] = await Promise.all([
    prisma.caixa.findUnique({ where: { id: caixaId } }),
    prisma.venda.findMany({ where: { caixaId, status: 'concluida' }, select: { total: true, formaPagamento: true } }),
    prisma.movimentoCaixa.findMany({ where: { caixaId }, select: { tipo: true, valor: true } }),
  ]);
  if (!caixa) throw new CaixaError(404, 'Caixa não encontrado.');

  const porForma = (f: string | string[]) => {
    const fs = Array.isArray(f) ? f : [f];
    return vendas.filter((v) => fs.includes(v.formaPagamento)).reduce((s, v) => s + num(v.total), 0);
  };
  const totalVendas = vendas.reduce((s, v) => s + num(v.total), 0);
  const vendasDinheiro = porForma('dinheiro');
  const vendasPix = porForma('pix');
  const vendasCartao = porForma(['cartao_credito', 'cartao_debito']);
  const vendasFiado = porForma('fiado');
  const suprimentos = movimentos.filter((m) => m.tipo === 'suprimento').reduce((s, m) => s + num(m.valor), 0);
  const sangrias = movimentos.filter((m) => m.tipo === 'sangria').reduce((s, m) => s + num(m.valor), 0);
  // Só dinheiro mexe na gaveta — PIX/cartão/fiado não entram no saldo físico.
  const saldoEsperado = num(caixa.valorAbertura) + vendasDinheiro + suprimentos - sangrias;

  return {
    caixaId: caixa.id,
    status: caixa.status,
    operador: caixa.operador,
    abertoEm: caixa.abertoEm,
    valorAbertura: num(caixa.valorAbertura),
    quantidadeVendas: vendas.length,
    totalVendas: r2(totalVendas),
    vendasDinheiro: r2(vendasDinheiro),
    vendasPix: r2(vendasPix),
    vendasCartao: r2(vendasCartao),
    vendasFiado: r2(vendasFiado),
    suprimentos: r2(suprimentos),
    sangrias: r2(sangrias),
    saldoEsperado: r2(saldoEsperado),
  };
}

export async function fecharCaixa(caixaId: string, input: { valorContado?: number; justificativa?: string; operador: string; aprovadoPor?: { id: string; nome: string } | null; diferencaAutorizada?: boolean }) {
  const caixa = await prisma.caixa.findUnique({ where: { id: caixaId } });
  if (!caixa) throw new CaixaError(404, 'Caixa não encontrado.');
  if (caixa.status !== 'aberto') throw new CaixaError(409, 'Caixa já está fechado.');

  const resumo = await resumoCaixa(caixaId);
  // Conferência: valor contado na gaveta (default = esperado, se não informado).
  const contado = r2(input.valorContado ?? resumo.saldoEsperado);
  const diferenca = r2(contado - resumo.saldoEsperado);
  const justificativa = input.justificativa?.trim() || null;

  // Regras de governança da diferença.
  if (diferenca !== 0 && !justificativa) {
    throw new CaixaError(400, 'Há diferença de caixa — informe a justificativa.', 'justificativa_requerida');
  }
  if (Math.abs(diferenca) > DIFERENCA_LIMITE && !input.diferencaAutorizada && !input.aprovadoPor) {
    throw new CaixaError(403, `Diferença de R$ ${Math.abs(diferenca).toFixed(2)} acima do limite de R$ ${DIFERENCA_LIMITE.toFixed(2)} — exige autorização de supervisor.`, 'supervisor_requerido');
  }

  const fechadoEm = new Date();
  const comprovante = {
    caixaId: caixa.id,
    operador: input.operador,
    abertura: resumo.valorAbertura,
    vendas: { dinheiro: resumo.vendasDinheiro, pix: resumo.vendasPix, cartao: resumo.vendasCartao, fiado: resumo.vendasFiado, total: resumo.totalVendas, quantidade: resumo.quantidadeVendas },
    suprimentos: resumo.suprimentos,
    sangrias: resumo.sangrias,
    esperado: resumo.saldoEsperado,
    contado,
    diferenca,
    justificativa,
    supervisor: input.aprovadoPor?.nome ?? null,
    fechadoEm: fechadoEm.toISOString(),
  };

  return prisma.$transaction(async (trx) => {
    const c = await trx.caixa.update({
      where: { id: caixaId },
      data: {
        status: 'fechado', fechadoEm, valorFechamento: contado, diferenca, justificativa,
        supervisorId: input.aprovadoPor?.id ?? null, supervisorNome: input.aprovadoPor?.nome ?? null,
        comprovante,
      },
    });
    await enfileirar(trx, 'caixa.fechado', { caixaId: c.id, empresaId: c.empresaId, operador: input.operador, valor: num(c.valorFechamento), em: fechadoEm.toISOString() });
    return { ...c, resumo, comprovante };
  });
}

export function caixaAbertoDe(empresaId: string) {
  return prisma.caixa.findFirst({ where: { empresaId, status: 'aberto' } });
}

/** Bloqueio do caixa (operador se ausenta) — não fecha o caixa, só registra a saída. */
export async function registrarBloqueio(caixaId: string, operador: string, operadorId?: string | null) {
  const caixa = await prisma.caixa.findUnique({ where: { id: caixaId } });
  if (!caixa) throw new CaixaError(404, 'Caixa não encontrado.');
  if (caixa.status !== 'aberto') throw new CaixaError(409, 'Caixa não está aberto.');
  await prisma.logCaixa.create({ data: { caixaId, empresaId: caixa.empresaId, tipo: 'bloqueio', operadorId: operadorId ?? null, operadorNome: operador } });
  return { ok: true };
}

/**
 * Assume o caixa aberto (desbloqueio). Se o operador é diferente do atual, é uma
 * TROCA de operador: atualiza o operador corrente e registra na trilha. Não fecha
 * nem reabre o caixa — a operação continua sem interrupção.
 */
export async function assumirCaixa(caixaId: string, operador: string, operadorId?: string | null) {
  const caixa = await prisma.caixa.findUnique({ where: { id: caixaId } });
  if (!caixa) throw new CaixaError(404, 'Caixa não encontrado.');
  if (caixa.status !== 'aberto') throw new CaixaError(409, 'Caixa não está aberto.');
  const troca = (caixa.operadorId ?? null) !== (operadorId ?? null);
  await prisma.$transaction([
    prisma.caixa.update({ where: { id: caixaId }, data: { operador, operadorId: operadorId ?? null } }),
    prisma.logCaixa.create({ data: { caixaId, empresaId: caixa.empresaId, tipo: 'assumir', operadorId: operadorId ?? null, operadorNome: operador, detalhe: troca ? 'troca de operador' : 'retomada' } }),
  ]);
  return { ok: true, troca };
}

/** Trilha recente do caixa (bloqueios/trocas) para auditoria. */
export function logDoCaixa(caixaId: string, limite = 20) {
  return prisma.logCaixa.findMany({ where: { caixaId }, orderBy: { criadoEm: 'desc' }, take: limite });
}

/** Último caixa FECHADO da loja (p/ oferecer reabertura quando fechou por engano). */
export function ultimoCaixaFechado(empresaId: string) {
  return prisma.caixa.findFirst({ where: { empresaId, status: 'fechado' }, orderBy: { fechadoEm: 'desc' } });
}

/** Reabre um caixa fechado (exige supervisor). Não pode haver outro caixa aberto. */
export async function reabrirCaixa(caixaId: string, operador: string, operadorId: string | null | undefined, supervisorNome: string) {
  const caixa = await prisma.caixa.findUnique({ where: { id: caixaId } });
  if (!caixa) throw new CaixaError(404, 'Caixa não encontrado.');
  if (caixa.status !== 'fechado') throw new CaixaError(409, 'O caixa não está fechado.');
  const outroAberto = await prisma.caixa.findFirst({ where: { empresaId: caixa.empresaId, status: 'aberto' } });
  if (outroAberto) throw new CaixaError(409, 'Já existe um caixa aberto nesta loja.');
  await prisma.$transaction([
    prisma.caixa.update({ where: { id: caixaId }, data: { status: 'aberto', fechadoEm: null } }),
    prisma.logCaixa.create({ data: { caixaId, empresaId: caixa.empresaId, tipo: 'reabertura', operadorId: operadorId ?? null, operadorNome: operador, detalhe: `autorizado por ${supervisorNome}` } }),
  ]);
  return { ok: true };
}
