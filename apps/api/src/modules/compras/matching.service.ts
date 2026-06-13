/**
 * Motor de matching de produtos (#68 / ADR-016).
 *
 * Para cada item extraído da nota, tenta achar o produto interno:
 *   1) Aprendizado: vínculo já confirmado antes (descrição normalizada → produto) = 100%.
 *   2) Nome igual normalizado = 98%.
 *   3) Similaridade por tokens (Picanha ⊂ "PICANHA BOV RESF").
 * Acima do limiar de auto-vínculo, vincula sozinho; abaixo, fica "sugerido"/"pendente".
 * Toda confirmação do usuário VIRA aprendizado — a próxima nota reconhece sozinha.
 */
import { normalizarDescricaoProduto, similaridadeDescricao } from '@churrascaria/shared';
import { prisma } from '../../db/prisma.js';

export const LIMIAR_AUTO = 0.85;   // ≥ → vincula automaticamente
export const LIMIAR_SUGESTAO = 0.45; // ≥ → sugere (mas pede confirmação)

export interface ResultadoMatch {
  produtoId: string | null;
  produtoNome: string | null;
  confianca: number; // 0..100
  statusVinculo: 'vinculado' | 'sugerido' | 'pendente';
}

type ProdutoMin = { id: string; nome: string };

/** Resolve o melhor produto para uma descrição de nota, usando aprendizado + similaridade. */
export async function sugerirVinculo(
  empresaId: string,
  descricaoNota: string,
  produtos?: ProdutoMin[],
): Promise<ResultadoMatch> {
  const norm = normalizarDescricaoProduto(descricaoNota);

  // 1) Aprendizado — vínculo já confirmado para esta descrição.
  const aprendido = await prisma.vinculoProdutoFornecedor.findUnique({
    where: { empresaId_descricaoNorm: { empresaId, descricaoNorm: norm } },
    include: { produto: { select: { id: true, nome: true, deletedAt: true } } },
  });
  if (aprendido && !aprendido.produto.deletedAt) {
    return { produtoId: aprendido.produto.id, produtoNome: aprendido.produto.nome, confianca: 100, statusVinculo: 'vinculado' };
  }

  // Lista de produtos da empresa (passada por quem chama em lote, ou buscada aqui).
  const lista = produtos ?? (await prisma.itemEstoque.findMany({
    where: { empresaId, deletedAt: null },
    select: { id: true, nome: true },
  }));
  if (lista.length === 0) return { produtoId: null, produtoNome: null, confianca: 0, statusVinculo: 'pendente' };

  // 2/3) Melhor similaridade (nome igual normalizado conta como ~1).
  let melhor: ProdutoMin | null = null;
  let melhorScore = 0;
  for (const p of lista) {
    const score = normalizarDescricaoProduto(p.nome) === norm ? 0.98 : similaridadeDescricao(descricaoNota, p.nome);
    if (score > melhorScore) { melhorScore = score; melhor = p; }
  }

  const confianca = Math.round(melhorScore * 100);
  if (melhor && melhorScore >= LIMIAR_AUTO) {
    return { produtoId: melhor.id, produtoNome: melhor.nome, confianca, statusVinculo: 'vinculado' };
  }
  if (melhor && melhorScore >= LIMIAR_SUGESTAO) {
    return { produtoId: melhor.id, produtoNome: melhor.nome, confianca, statusVinculo: 'sugerido' };
  }
  return { produtoId: null, produtoNome: null, confianca: 0, statusVinculo: 'pendente' };
}

/** Registra/reforça o aprendizado: a partir de agora, esta descrição → este produto. */
export async function registrarAprendizado(
  empresaId: string,
  descricaoNota: string,
  produtoId: string,
  fornecedorCnpj?: string | null,
): Promise<void> {
  const descricaoNorm = normalizarDescricaoProduto(descricaoNota);
  if (!descricaoNorm) return;
  await prisma.vinculoProdutoFornecedor.upsert({
    where: { empresaId_descricaoNorm: { empresaId, descricaoNorm } },
    create: { empresaId, descricaoNorm, produtoId, fornecedorCnpj: fornecedorCnpj ?? null },
    update: { produtoId, acertos: { increment: 1 }, fornecedorCnpj: fornecedorCnpj ?? undefined },
  });
}
