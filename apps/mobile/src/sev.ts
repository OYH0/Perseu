import type { Tone } from './theme';

/** Mapeia a severidade do alerta (string variável da API) para um tom visual. */
export function sevTone(sev?: string): Tone {
  const s = (sev ?? '').toLowerCase();
  if (s.includes('crit') || s.includes('alta') || s === 'danger' || s.includes('urgen')) return 'danger';
  if (s.includes('med') || s.includes('avis') || s.includes('warn') || s.includes('atenc')) return 'warning';
  return 'info';
}

export function sevLabel(sev?: string): string {
  const t = sevTone(sev);
  return t === 'danger' ? 'Crítico' : t === 'warning' ? 'Atenção' : 'Info';
}
