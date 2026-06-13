/**
 * Normalização e similaridade de descrições de produto (#68 / ADR-016).
 * Usado pelo motor de matching de Compras: a descrição da nota do fornecedor
 * ("PICANHA BOV RESF") precisa ser comparada com o produto interno ("Picanha").
 */

const STOPWORDS = new Set([
  'de', 'da', 'do', 'das', 'dos', 'e', 'com', 'sem', 'para', 'por',
  'kg', 'g', 'un', 'und', 'unid', 'cx', 'pct', 'pc', 'fardo', 'pacote',
]);

/**
 * Normaliza para comparação/aprendizado: minúsculas, sem acento, sem pontuação,
 * espaços colapsados. NÃO remove stopwords (preserva a chave de aprendizado exata).
 */
export function normalizarDescricaoProduto(s: string): string {
  return (s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // remove acentos (combining marks)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')    // pontuação → espaço
    .replace(/\s+/g, ' ')
    .trim();
}

/** Tokens significativos (sem stopwords/unidades, sem números soltos). */
function tokensSignificativos(s: string): string[] {
  return normalizarDescricaoProduto(s)
    .split(' ')
    .filter((t) => t.length >= 3 && !STOPWORDS.has(t) && !/^\d+$/.test(t));
}

/**
 * Similaridade 0..1 entre duas descrições, por sobreposição de tokens
 * (Jaccard ponderado pelo lado do produto interno — favorece "o produto está
 * contido na descrição da nota", caso clássico: "Picanha" ⊂ "PICANHA BOV RESF").
 */
export function similaridadeDescricao(notaDesc: string, produtoNome: string): number {
  const a = new Set(tokensSignificativos(notaDesc));
  const b = tokensSignificativos(produtoNome);
  if (a.size === 0 || b.length === 0) return 0;
  const intersec = b.filter((t) => a.has(t)).length;
  // proporção dos tokens do produto presentes na nota
  const cobertura = intersec / b.length;
  // pequena penalização se a nota tiver MUITO mais tokens que o produto (ruído)
  const uniao = new Set([...a, ...b]).size;
  const jaccard = intersec / uniao;
  return Math.min(1, cobertura * 0.8 + jaccard * 0.2);
}
