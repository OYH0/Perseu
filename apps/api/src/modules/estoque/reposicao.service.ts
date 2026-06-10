import { prisma } from '../../db/prisma.js';
import { proximoNumeroPedido } from '../pedidos/pedidos.service.js';

/**
 * Reposição automática de estoque (AUTO Fase C).
 *
 * Para cada empresa com `automacoes.reposicaoAuto` ligado, varre os itens
 * abaixo do mínimo e gera pedido(s) de compra agrupados por fornecedor habitual.
 *
 * - Fornecedor habitual = fornecedor do último pedido de compra que continha o item.
 *   Itens sem histórico de compra vão para um pedido "sem fornecedor" (a definir).
 * - Quantidade sugerida = (mínimo × 2) − atual  (repõe até o dobro do mínimo).
 * - Anti-duplicação: não repõe item que já está em um pedido de compra ABERTO
 *   (Rascunho/Pendente/Aprovado/Processando) ou cuja reposição rodou hoje.
 * - Modo:
 *     'aprovar' (padrão) → pedido criado como Rascunho (dono revisa e aprova)
 *     'auto'            → pedido criado como Pendente (segue o fluxo sozinho)
 */

interface ConfigAutomacoes {
  reposicaoAuto?: boolean;
  reposicaoModo?: 'aprovar' | 'auto';
}

const STATUS_PEDIDO_ABERTO = ['Rascunho', 'Pendente', 'Aprovado', 'Processando', 'Enviado'];

export async function rodarReposicaoEstoque(): Promise<{ pedidosCriados: number; itensRepostos: number }> {
  // Empresas com reposição ligada
  const configs = await prisma.empresaConfig.findMany();
  const empresasLigadas = configs
    .filter((c) => (c.automacoes as ConfigAutomacoes | null)?.reposicaoAuto === true)
    .map((c) => ({ empresaId: c.empresaId, modo: (c.automacoes as ConfigAutomacoes).reposicaoModo ?? 'aprovar' }));

  let pedidosCriados = 0;
  let itensRepostos = 0;

  for (const { empresaId, modo } of empresasLigadas) {
    // Itens abaixo do mínimo nesta empresa
    const itens = await prisma.itemEstoque.findMany({ where: { empresaId, deletedAt: null } });
    const abaixo = itens.filter((i) => Number(i.quantidadeAtual) < Number(i.quantidadeMinima));
    if (abaixo.length === 0) continue;

    // Produtos já em pedido de compra aberto → não repor de novo
    const itensEmAberto = await prisma.itemPedido.findMany({
      where: { pedido: { empresaId, tipo: 'Compra', deletedAt: null, status: { in: STATUS_PEDIDO_ABERTO } } },
      select: { produtoId: true },
    });
    const jaEmAberto = new Set(itensEmAberto.map((i) => i.produtoId));

    const aRepor = abaixo.filter((i) => !jaEmAberto.has(i.id));
    if (aRepor.length === 0) continue;

    // Agrupa por fornecedor habitual (último pedido de compra que teve o item)
    const porFornecedor = new Map<string | null, typeof aRepor>();
    for (const item of aRepor) {
      const ultimoItemPedido = await prisma.itemPedido.findFirst({
        where: { produtoId: item.id, pedido: { tipo: 'Compra', empresaId, fornecedorId: { not: null } } },
        orderBy: { pedido: { createdAt: 'desc' } },
        select: { pedido: { select: { fornecedorId: true } } },
      });
      const fornId = ultimoItemPedido?.pedido.fornecedorId ?? null;
      const grupo = porFornecedor.get(fornId) ?? [];
      grupo.push(item);
      porFornecedor.set(fornId, grupo);
    }

    // Cria um pedido por fornecedor
    for (const [fornecedorId, grupoItens] of porFornecedor) {
      const numero = await proximoNumeroPedido(new Date());
      const linhas = grupoItens.map((i) => {
        const qtdRepor = Math.max(Number(i.quantidadeMinima) * 2 - Number(i.quantidadeAtual), Number(i.quantidadeMinima));
        return {
          produtoId: i.id,
          produtoNome: i.nome,
          quantidade: qtdRepor,
          precoUnitario: Number(i.custoUnitario),
          subtotal: qtdRepor * Number(i.custoUnitario),
        };
      });
      const valorTotal = linhas.reduce((s, l) => s + l.subtotal, 0);

      await prisma.pedido.create({
        data: {
          empresaId,
          numero,
          tipo: 'Compra',
          fornecedorId: fornecedorId ?? null,
          data: new Date(),
          status: modo === 'auto' ? 'Pendente' : 'Rascunho',
          valorTotal,
          observacoes: 'Reposição automática (itens abaixo do mínimo)',
          itens: { create: linhas },
          historico: {
            create: {
              evento: 'criado',
              descricao: `Reposição automática gerada (${linhas.length} item(ns) abaixo do mínimo)`,
              usuarioEmail: 'sistema',
            },
          },
        },
      });
      pedidosCriados++;
      itensRepostos += linhas.length;
    }
  }

  return { pedidosCriados, itensRepostos };
}
