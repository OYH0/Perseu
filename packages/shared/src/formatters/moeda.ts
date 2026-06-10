// Formata valor em BRL: R$ 1.234,56
// Intl.NumberFormat usa NBSP ( ) entre R$ e o número; padronizamos para espaço comum.
export function formatarMoeda(valor: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
    .format(valor)
    .replace(/ /g, ' ');
}

// Formata em notação abreviada: 183k, 1.2M
export function formatarMoedaAbreviada(valor: number): string {
  if (Math.abs(valor) >= 1_000_000) {
    return `R$ ${(valor / 1_000_000).toFixed(2).replace('.', ',')}M`;
  }
  if (Math.abs(valor) >= 1_000) {
    return `R$ ${(valor / 1_000).toFixed(0)}k`;
  }
  return formatarMoeda(valor);
}

// Formata para eixo Y de gráfico: 183k, 365k
export function formatarEixoY(valor: number): string {
  if (Math.abs(valor) >= 1_000_000) {
    return `${(valor / 1_000_000).toFixed(1).replace('.', ',')}M`;
  }
  if (Math.abs(valor) >= 1_000) {
    return `${Math.round(valor / 1_000)}k`;
  }
  return String(valor);
}
