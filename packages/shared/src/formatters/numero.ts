// Variação percentual: "+12.4%", "-3.1%"
export function formatarVariacao(atual: number, anterior: number): string {
  if (anterior === 0) return '—';
  const pct = ((atual - anterior) / anterior) * 100;
  const sinal = pct >= 0 ? '+' : '';
  return `${sinal}${pct.toFixed(1)}%`;
}

export function calcularVariacaoPct(atual: number, anterior: number): number | null {
  if (anterior === 0) return null;
  return ((atual - anterior) / anterior) * 100;
}

// Limita percentual de barra entre 0 e 100
export function calcularPercentualBarra(quantidade: number, minimo: number): number {
  if (minimo <= 0) return 100;
  return Math.min(Math.round((quantidade / minimo) * 100), 100);
}
