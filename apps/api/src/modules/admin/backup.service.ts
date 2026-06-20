import { randomUUID, createHash } from 'node:crypto';
import { prisma } from '../../db/prisma.js';
import { VERSAO_BACKUP, ENTIDADES_BACKUP, type BackupEnvelope, type EntidadeBackup } from '@churrascaria/shared';

export function checksum(conteudo: string): string {
  return createHash('sha256').update(conteudo).digest('hex');
}

/**
 * Coleta TODAS as entidades operacionais de uma empresa em um envelope portável.
 * findMany sem include → só campos escalares (createMany aceita direto no restore).
 */
export async function coletarBackup(empresaId: string): Promise<BackupEnvelope> {
  const empresa = await prisma.empresa.findUniqueOrThrow({ where: { id: empresaId }, select: { nome: true, cnpj: true } });
  const [
    unidades, centrosCusto, itensEstoque, fornecedores, clientes, funcionarios,
    despesas, pagamentosDespesa, receitas, recebimentosReceita,
    pedidos, itensPedido, pedidoHistorico, movimentacoes,
    contasBancarias, extratosBancarios, transacoesBancarias,
    recorrencias, leads, oportunidades,
  ] = await Promise.all([
    prisma.unidade.findMany({ where: { empresaId } }),
    prisma.centroCusto.findMany({ where: { empresaId } }),
    prisma.itemEstoque.findMany({ where: { empresaId, deletedAt: null } }),
    prisma.fornecedor.findMany({ where: { empresaId, deletedAt: null } }),
    prisma.cliente.findMany({ where: { empresaId, deletedAt: null } }),
    prisma.funcionario.findMany({ where: { empresaId, deletedAt: null } }),
    prisma.despesa.findMany({ where: { empresaId, deletedAt: null } }),
    prisma.pagamentoDespesa.findMany({ where: { despesa: { empresaId } } }),
    prisma.receita.findMany({ where: { empresaId, deletedAt: null } }),
    prisma.recebimentoReceita.findMany({ where: { receita: { empresaId } } }),
    prisma.pedido.findMany({ where: { empresaId, deletedAt: null } }),
    prisma.itemPedido.findMany({ where: { pedido: { empresaId } } }),
    prisma.pedidoHistorico.findMany({ where: { pedido: { empresaId } } }),
    prisma.movimentacaoEstoque.findMany({ where: { item: { empresaId } } }),
    prisma.contaBancaria.findMany({ where: { empresaId } }),
    prisma.extratoBancario.findMany({ where: { empresaId } }),
    prisma.transacaoBancaria.findMany({ where: { empresaId } }),
    prisma.recorrenciaFinanceira.findMany({ where: { empresaId } }),
    prisma.lead.findMany({ where: { empresaId, deletedAt: null } }),
    prisma.oportunidade.findMany({ where: { empresaId, deletedAt: null } }),
  ]);

  return {
    versao: VERSAO_BACKUP,
    geradoEm: new Date().toISOString(),
    empresa: { nome: empresa.nome, cnpj: empresa.cnpj },
    entidades: {
      unidades, centrosCusto, itensEstoque, fornecedores, clientes, funcionarios,
      despesas, pagamentosDespesa, receitas, recebimentosReceita,
      pedidos, itensPedido, pedidoHistorico, movimentacoes,
      contasBancarias, extratosBancarios, transacoesBancarias,
      recorrencias, leads, oportunidades,
    },
  };
}

type Linha = Record<string, unknown>;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/;

/**
 * Remapeia uma linha: todo valor string que seja um id conhecido vira o novo id
 * (FKs de entidades do backup); strings ISO viram Date. Referências a entidades
 * NÃO incluídas (usuário, tipo de estoque, documento de compra) ficam intactas —
 * válidas no mesmo sistema. Demais valores passam direto.
 */
function remapear(row: Linha, idMap: Map<string, string>): Linha {
  const out: Linha = {};
  for (const [k, v] of Object.entries(row)) {
    if (typeof v === 'string') {
      if (idMap.has(v)) out[k] = idMap.get(v);
      else if (ISO.test(v)) out[k] = new Date(v);
      else out[k] = v;
    } else {
      out[k] = v;
    }
  }
  return out;
}

/**
 * Restaura um backup criando uma NOVA empresa (não-destrutivo) e reinserindo tudo
 * com IDs remapeados, na ordem de dependência. Campos @unique globais que
 * colidiriam (cnpj, pedido.numero, codigoQr) são neutralizados.
 */
export async function restaurarBackup(
  env: BackupEnvelope,
  grupoId: string | null,
  criadoPor: { id?: string | null },
): Promise<{ empresaId: string; totais: Record<string, number> }> {
  const ent = env.entidades as Record<EntidadeBackup, Linha[]>;

  // 1. novos IDs para cada registro
  const idMap = new Map<string, string>();
  let origemEmpresaId: string | undefined;
  for (const chave of ENTIDADES_BACKUP) {
    for (const row of ent[chave] ?? []) {
      if (typeof row.id === 'string') idMap.set(row.id, randomUUID());
      if (!origemEmpresaId && typeof row.empresaId === 'string') origemEmpresaId = row.empresaId;
    }
  }

  // 2. nova empresa (mesmo grupo; cnpj nulo p/ não colidir no @unique)
  const nova = await prisma.empresa.create({
    data: { grupoId: grupoId ?? undefined, nome: `${env.empresa.nome} (restaurado ${new Date().toISOString().slice(0, 10)})` },
  });
  if (origemEmpresaId) idMap.set(origemEmpresaId, nova.id);
  const sufixo = nova.id.slice(0, 6);

  // 3. transforms para campos @unique globais
  const transforms: Partial<Record<EntidadeBackup, (r: Linha) => Linha>> = {
    itensEstoque: (r) => ({ ...r, codigoQr: null }),
    pedidos: (r) => ({ ...r, numero: `${r.numero}-R${sufixo}` }),
  };

  // 4. inserção na ordem de dependência (createMany por entidade)
  const criadores: Record<EntidadeBackup, (d: Linha[]) => Promise<unknown>> = {
    unidades: (d) => prisma.unidade.createMany({ data: d as never }),
    centrosCusto: (d) => prisma.centroCusto.createMany({ data: d as never }),
    itensEstoque: (d) => prisma.itemEstoque.createMany({ data: d as never }),
    fornecedores: (d) => prisma.fornecedor.createMany({ data: d as never }),
    clientes: (d) => prisma.cliente.createMany({ data: d as never }),
    funcionarios: (d) => prisma.funcionario.createMany({ data: d as never }),
    despesas: (d) => prisma.despesa.createMany({ data: d as never }),
    pagamentosDespesa: (d) => prisma.pagamentoDespesa.createMany({ data: d as never }),
    receitas: (d) => prisma.receita.createMany({ data: d as never }),
    recebimentosReceita: (d) => prisma.recebimentoReceita.createMany({ data: d as never }),
    pedidos: (d) => prisma.pedido.createMany({ data: d as never }),
    itensPedido: (d) => prisma.itemPedido.createMany({ data: d as never }),
    pedidoHistorico: (d) => prisma.pedidoHistorico.createMany({ data: d as never }),
    movimentacoes: (d) => prisma.movimentacaoEstoque.createMany({ data: d as never }),
    contasBancarias: (d) => prisma.contaBancaria.createMany({ data: d as never }),
    extratosBancarios: (d) => prisma.extratoBancario.createMany({ data: d as never }),
    transacoesBancarias: (d) => prisma.transacaoBancaria.createMany({ data: d as never }),
    recorrencias: (d) => prisma.recorrenciaFinanceira.createMany({ data: d as never }),
    leads: (d) => prisma.lead.createMany({ data: d as never }),
    oportunidades: (d) => prisma.oportunidade.createMany({ data: d as never }),
  };

  const totais: Record<string, number> = {};
  for (const chave of ENTIDADES_BACKUP) {
    const origem = ent[chave] ?? [];
    const tf = transforms[chave];
    const rows = origem.map((r) => { const m = remapear(r, idMap); return tf ? tf(m) : m; });
    totais[chave] = rows.length;
    if (rows.length) await criadores[chave](rows);
  }

  void criadoPor;
  return { empresaId: nova.id, totais };
}
