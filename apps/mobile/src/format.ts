import { formatarMoeda } from '@churrascaria/shared';

/** R$ 1.234,56 — reusa a formatação canônica do pacote shared. */
export const fmtMoeda = (n: number) => formatarMoeda(n);

/** Versão compacta para KPIs: R$ 39,7 mil / R$ 1,24 mi. */
export function fmtCompact(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `R$ ${(n / 1_000_000).toFixed(2).replace('.', ',')}M`;
  if (abs >= 1_000) return `R$ ${(n / 1_000).toFixed(1).replace('.', ',')}k`;
  return formatarMoeda(n);
}

/** dd/mm a partir de ISO. Defensivo: nunca quebra a render se vier vazio/indefinido. */
export function fmtDiaMes(iso?: string | null): string {
  if (!iso) return '';
  const d = iso.slice(0, 10).split('-');
  return d.length === 3 ? `${d[2]}/${d[1]}` : iso;
}

/** Variação percentual entre atual e anterior. */
export function variacao(atual: number, anterior: number): { dir: 'up' | 'down'; value: string } | undefined {
  if (!anterior) return undefined;
  const pct = ((atual - anterior) / Math.abs(anterior)) * 100;
  return { dir: pct >= 0 ? 'up' : 'down', value: `${Math.abs(pct).toFixed(1)}%` };
}
