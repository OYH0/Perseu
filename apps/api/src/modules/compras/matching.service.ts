/**
 * Motor de matching de produtos (#68 / ADR-016) — GENÉRICO, multissegmento.
 *
 * NÃO conhece "carne", "roupa" ou "celular": casa o item da nota com o produto
 * cadastrado por IDENTIFICADORES, na ordem de precisão (igual p/ qualquer ramo):
 *   1) Aprendizado por código do fornecedor (cProd já confirmado) ......... 100
 *   2) Aprendizado por descrição (já confirmado antes) ................... 100
 *   3) GTIN / código de barras (EAN) — autoridade do fabricante .......... 99
 *   4) SKU interno == código do fornecedor ............................... 96
 *   5) Nome igual normalizado ............................................ 95
 *   6) Similaridade de nome por tokens ................................... 0..~90
 *   7) abaixo do limiar → pendente (confirmação humana)
 * Toda confirmação humana vira aprendizado (descrição + código do fornecedor) —
 * a próxima nota daquele fornecedor reconhece sozinha.
 */
import { normalizarDescricaoProduto, similaridadeDescricao } from '@churrascaria/shared';
import { prisma } from '../../db/prisma.js';

export const LIMIAR_AUTO = 0.85;     // ≥ → vincula automaticamente
export const LIMIAR_SUGESTAO = 0.45; // ≥ → sugere (mas pede confirmação)

export interface ResultadoMatch {
  produtoId: string | null;
  produtoNome: string | null;
  confianca: number; // 0..100
  statusVinculo: 'vinculado' | 'sugerido' | 'pendente';
  base: 'aprendizado_codigo' | 'aprendizado_descricao' | 'gtin' | 'sku' | 'nome' | 'similaridade' | 'nenhum';
}

export interface ItemParaMatch {
  descricaoNota: string;
  gtin?: string | null;
  codigoFornecedor?: string | null;
}

export type ProdutoMin = { id: string; nome: string; gtin?: string | null; sku?: string | null };

function ok(p: ProdutoMin, confianca: number, base: ResultadoMatch['base']): ResultadoMatch {
  return { produtoId: p.id, produtoNome: p.nome, confianca, statusVinculo: confianca >= LIMIAR_AUTO * 100 ? 'vinculado' : 'sugerido', base };
}

/** Resolve o melhor produto para um item da nota — identificadores primeiro, nome por último. */
export async function sugerirVinculo(
  empresaId: string,
  item: ItemParaMatch,
  produtos?: ProdutoMin[],
  fornecedorCnpj?: string | null,
): Promise<ResultadoMatch> {
  const norm = normalizarDescricaoProduto(item.descricaoNota);
  const lista = produtos ?? (await prisma.itemEstoque.findMany({
    where: { empresaId, deletedAt: null },
    select: { id: true, nome: true, gtin: true, sku: true },
  }));
  const vivos = new Set(lista.map((p) => p.id));
  const porId = new Map(lista.map((p) => [p.id, p]));

  // 1) Aprendizado por CÓDIGO do fornecedor (mais estável que descrição).
  if (item.codigoFornecedor && fornecedorCnpj) {
    const v = await prisma.vinculoProdutoFornecedor.findFirst({
      where: { empresaId, fornecedorCnpj, codigoFornecedor: item.codigoFornecedor },
    });
    if (v && vivos.has(v.produtoId)) { const p = porId.get(v.produtoId)!; return ok(p, 100, 'aprendizado_codigo'); }
  }

  // 2) Aprendizado por DESCRIÇÃO (confirmação humana anterior).
  if (norm) {
    const v = await prisma.vinculoProdutoFornecedor.findUnique({
      where: { empresaId_descricaoNorm: { empresaId, descricaoNorm: norm } },
    });
    if (v && vivos.has(v.produtoId)) { const p = porId.get(v.produtoId)!; return ok(p, 100, 'aprendizado_descricao'); }
  }

  // 3) GTIN / código de barras — identificador do fabricante (qualquer segmento).
  if (item.gtin) {
    const p = lista.find((x) => x.gtin && x.gtin === item.gtin);
    if (p) return ok(p, 99, 'gtin');
  }

  // 4) SKU interno == código do fornecedor (lojas que usam o código do fornecedor como SKU).
  if (item.codigoFornecedor) {
    const p = lista.find((x) => x.sku && x.sku === item.codigoFornecedor);
    if (p) return ok(p, 96, 'sku');
  }

  if (lista.length === 0) return { produtoId: null, produtoNome: null, confianca: 0, statusVinculo: 'pendente', base: 'nenhum' };

  // 5/6) Nome: igual normalizado (95) ou melhor similaridade por tokens.
  let melhor: ProdutoMin | null = null;
  let melhorScore = 0;
  let igualNome = false;
  for (const p of lista) {
    if (normalizarDescricaoProduto(p.nome) === norm) { melhor = p; melhorScore = 0.95; igualNome = true; break; }
    const score = similaridadeDescricao(item.descricaoNota, p.nome);
    if (score > melhorScore) { melhorScore = score; melhor = p; }
  }
  if (melhor) {
    const confianca = Math.round(melhorScore * 100);
    if (melhorScore >= LIMIAR_AUTO) return ok(melhor, confianca, igualNome ? 'nome' : 'similaridade');
    if (melhorScore >= LIMIAR_SUGESTAO) return { produtoId: melhor.id, produtoNome: melhor.nome, confianca, statusVinculo: 'sugerido', base: 'similaridade' };
  }
  return { produtoId: null, produtoNome: null, confianca: 0, statusVinculo: 'pendente', base: 'nenhum' };
}

/** Registra/reforça o aprendizado: descrição E código do fornecedor → produto. */
export async function registrarAprendizado(
  empresaId: string,
  descricaoNota: string,
  produtoId: string,
  fornecedorCnpj?: string | null,
  codigoFornecedor?: string | null,
): Promise<void> {
  const descricaoNorm = normalizarDescricaoProduto(descricaoNota);
  if (!descricaoNorm) return;
  await prisma.vinculoProdutoFornecedor.upsert({
    where: { empresaId_descricaoNorm: { empresaId, descricaoNorm } },
    create: { empresaId, descricaoNorm, produtoId, fornecedorCnpj: fornecedorCnpj ?? null, codigoFornecedor: codigoFornecedor ?? null },
    update: { produtoId, acertos: { increment: 1 }, fornecedorCnpj: fornecedorCnpj ?? undefined, codigoFornecedor: codigoFornecedor ?? undefined },
  });
}
