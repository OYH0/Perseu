/**
 * Custo médio ponderado (#68 / ADR-016).
 *
 * Quando entra estoque por compra, o custo unitário do item passa a ser a média
 * PONDERADA pela quantidade — não o último preço. Isso mantém a margem real:
 *
 *   custoNovo = (qtdAtual·custoAtual + qtdEntrada·custoEntrada) / (qtdAtual + qtdEntrada)
 *
 * Função pura (sem I/O) — fácil de testar e de auditar.
 */
export function custoMedioPonderado(
  qtdAtual: number,
  custoAtual: number,
  qtdEntrada: number,
  custoEntrada: number,
): number {
  const qEntrada = Math.max(0, qtdEntrada);
  // entrada nula não muda nada
  if (qEntrada === 0) return arredondar(custoAtual);
  const qAtual = Math.max(0, qtdAtual);
  // sem saldo anterior (ou saldo negativo): o custo passa a ser o da entrada
  if (qAtual <= 0) return arredondar(custoEntrada);
  const total = qAtual + qEntrada;
  const medio = (qAtual * custoAtual + qEntrada * custoEntrada) / total;
  return arredondar(medio);
}

/** Arredonda para 2 casas (centavos), evitando ruído de ponto flutuante. */
function arredondar(v: number): number {
  return Math.round((v + Number.EPSILON) * 100) / 100;
}
