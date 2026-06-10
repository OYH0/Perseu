/**
 * Tokens de design — paleta `M` do Claude Design (CRM-mobile.html, tema dark).
 * Fonte canônica compartilhada com a web (apps/web/src/styles/tokens.css).
 */
export const C = {
  // Cinzas NEUTROS (R=G=B) — sem o azul/roxo que a paleta zinc puxava na tela
  bg0: '#131314',
  bg1: '#1A1A1B',
  bg2: '#202021',
  bg3: '#272728',
  bd1: '#2C2C2D',
  bd2: '#39393A',
  fg0: '#FAFAFA',
  fg1: '#D6D6D6',
  fg2: '#9A9A9A',
  fg3: '#6A6A6A',
  fg4: '#4D4D4D',
  accent: '#F97316',
  accentSoft: 'rgba(249, 115, 22, 0.16)',
  success: '#34D399',
  successSoft: 'rgba(52, 211, 153, 0.14)',
  warning: '#FBBF24',
  warningSoft: 'rgba(251, 191, 36, 0.14)',
  danger: '#F05252',
  dangerSoft: 'rgba(240, 82, 82, 0.14)',
  info: '#60A5FA',
  infoSoft: 'rgba(96, 165, 250, 0.14)',
  violet: '#A78BFA',
  violetSoft: 'rgba(167, 139, 250, 0.14)',
} as const;

export type Tone =
  | 'neutral'
  | 'success'
  | 'warning'
  | 'danger'
  | 'info'
  | 'accent'
  | 'violet';

/** [background, foreground] de cada tom (igual ao toneColor do mockup). */
export function toneColor(tone: Tone): [string, string] {
  switch (tone) {
    case 'success':
      return [C.successSoft, C.success];
    case 'warning':
      return [C.warningSoft, C.warning];
    case 'danger':
      return [C.dangerSoft, C.danger];
    case 'info':
      return [C.infoSoft, C.info];
    case 'accent':
      return [C.accentSoft, C.accent];
    case 'violet':
      return [C.violetSoft, C.violet];
    default:
      return [C.bg3, C.fg2];
  }
}

/** Converte var(--token) usadas em dados do design para hex. */
export function cv(color?: string): string {
  if (!color) return C.fg2;
  return color
    .replace('var(--accent)', C.accent)
    .replace('var(--violet)', C.violet)
    .replace('var(--info)', C.info)
    .replace('var(--success)', C.success)
    .replace('var(--warning)', C.warning)
    .replace('var(--fg-3)', C.fg3)
    .replace('var(--danger)', C.danger);
}

/** Fonte monoespaçada para números (fallback nativo). */
export const MONO = 'monospace';
