import { ButtonHTMLAttributes, CSSProperties, InputHTMLAttributes, ReactNode } from 'react';

type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'accent' | 'violet';

const TONE_COLORS: Record<Tone, { fg: string; bg: string }> = {
  neutral: { fg: 'var(--fg-1)', bg: 'var(--bg-3)' },
  success: { fg: 'var(--success)', bg: 'var(--success-soft)' },
  warning: { fg: 'var(--warning)', bg: 'var(--warning-soft)' },
  danger: { fg: 'var(--danger)', bg: 'var(--danger-soft)' },
  info: { fg: 'var(--info)', bg: 'var(--info-soft)' },
  accent: { fg: 'var(--accent)', bg: 'var(--accent-soft)' },
  violet: { fg: 'var(--violet)', bg: 'var(--violet-soft)' },
};

/* ─── Button ─────────────────────────────────────────────────── */

type ButtonVariant = 'primary' | 'default' | 'ghost' | 'outline' | 'danger' | 'success';
type ButtonSize = 'sm' | 'md' | 'lg' | 'icon' | 'iconSm';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: ReactNode;
  suffix?: ReactNode;
}

const BTN_HEIGHTS: Record<ButtonSize, number> = { sm: 26, md: 30, lg: 36, icon: 30, iconSm: 26 };
const BTN_FONT: Record<ButtonSize, number> = { sm: 12, md: 12.5, lg: 13, icon: 12.5, iconSm: 12 };

export function Button({
  variant = 'default',
  size = 'md',
  icon,
  suffix,
  children,
  style,
  ...rest
}: ButtonProps) {
  const isIcon = size === 'icon' || size === 'iconSm';
  const h = BTN_HEIGHTS[size];
  const w = isIcon ? h : undefined;
  const base: CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: h,
    width: w,
    padding: isIcon ? 0 : '0 12px',
    fontSize: BTN_FONT[size],
    fontWeight: 500,
    border: '1px solid transparent',
    borderRadius: 6,
    transition: 'all 0.12s ease',
    whiteSpace: 'nowrap',
  };
  const variantStyle: CSSProperties =
    variant === 'primary'
      ? { background: 'var(--accent)', color: 'var(--accent-fg)' }
      : variant === 'ghost'
        ? { background: 'transparent', color: 'var(--fg-1)' }
        : variant === 'outline'
          ? { background: 'transparent', color: 'var(--fg-1)', borderColor: 'var(--bd-2)' }
          : variant === 'danger'
            ? { background: 'var(--danger-soft)', color: 'var(--danger)' }
            : variant === 'success'
              ? { background: 'var(--success-soft)', color: 'var(--success)' }
              : { background: 'var(--bg-2)', color: 'var(--fg-0)', borderColor: 'var(--bd-1)' };

  return (
    <button
      {...rest}
      style={{ ...base, ...variantStyle, ...style }}
      onMouseEnter={(e) => {
        const t = e.currentTarget;
        if (variant === 'primary') t.style.background = 'var(--accent-hover)';
        else if (variant === 'ghost') t.style.background = 'var(--bg-2)';
        else if (variant === 'default' || variant === 'outline') t.style.background = 'var(--bg-3)';
        rest.onMouseEnter?.(e);
      }}
      onMouseLeave={(e) => {
        const t = e.currentTarget;
        if (variant === 'primary') t.style.background = 'var(--accent)';
        else if (variant === 'ghost') t.style.background = 'transparent';
        else if (variant === 'default') t.style.background = 'var(--bg-2)';
        else if (variant === 'outline') t.style.background = 'transparent';
        rest.onMouseLeave?.(e);
      }}
    >
      {icon}
      {children}
      {suffix}
    </button>
  );
}

/* ─── Badge ──────────────────────────────────────────────────── */

interface BadgeProps {
  tone?: Tone;
  dot?: boolean;
  children: ReactNode;
  style?: CSSProperties;
}

export function Badge({ tone = 'neutral', dot, children, style }: BadgeProps) {
  const c = TONE_COLORS[tone];
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        padding: '2px 7px',
        borderRadius: 4,
        background: c.bg,
        color: c.fg,
        fontSize: 13,
        fontWeight: 500,
        whiteSpace: 'nowrap',
        ...style,
      }}
    >
      {dot && (
        <span
          style={{
            width: 5,
            height: 5,
            borderRadius: 5,
            background: c.fg,
            flexShrink: 0,
          }}
        />
      )}
      {children}
    </span>
  );
}

/* ─── Card ───────────────────────────────────────────────────── */

interface CardProps {
  children: ReactNode;
  style?: CSSProperties;
  padding?: number | string;
}

export function Card({ children, style, padding = 16 }: CardProps) {
  return (
    <div
      style={{
        background: 'var(--bg-1)',
        border: '1px solid var(--bd-1)',
        borderRadius: 8,
        padding,
        transition: 'border-color 0.12s, background 0.12s',
        ...style,
      }}
    >
      {children}
    </div>
  );
}

/* ─── KPI ────────────────────────────────────────────────────── */

interface KPIProps {
  label: string;
  value: ReactNode;
  sub?: string;
  icon?: ReactNode;
  tone?: Tone;
  trend?: { dir: 'up' | 'down'; value: string };
  /** Contagem à direita do rótulo (ex.: "2" contas vencidas). */
  contagem?: number;
  /** Torna o card um filtro clicável — mesma anatomia, comportamento diferente. */
  onClick?: () => void;
  /** Filtro selecionado (só faz sentido com onClick). */
  ativo?: boolean;
}

export function KPI({ label, value, sub, icon, tone = 'neutral', trend, contagem, onClick, ativo }: KPIProps) {
  const c = TONE_COLORS[tone];
  const corpo = (
    <Card
      padding={14}
      style={
        onClick
          ? { borderColor: ativo ? c.fg : 'var(--bd-1)', background: ativo ? c.bg : undefined, height: '100%' }
          : undefined
      }
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 8 }}>
        <span
          style={{
            fontSize: 12,
            color: 'var(--fg-3)',
            textTransform: 'uppercase',
            letterSpacing: '0.05em',
            fontWeight: 500,
          }}
        >
          {label}
        </span>
        {contagem !== undefined && !icon && (
          <span className="mono tabular" style={{ fontSize: 14, fontWeight: 700, color: c.fg }}>{contagem}</span>
        )}
        {icon && (
          <span
            style={{
              width: 26,
              height: 26,
              borderRadius: 6,
              background: c.bg,
              color: c.fg,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {icon}
          </span>
        )}
      </div>
      <div
        className="mono tabular"
        style={{
          fontSize: 24,
          fontWeight: 600,
          color: c.fg,
          letterSpacing: '-0.02em',
          lineHeight: 1.05,
        }}
      >
        {value}
      </div>
      {(sub || trend) && (
        <div style={{ marginTop: 6, display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
          {trend && (
            <span style={{ color: trend.dir === 'up' ? 'var(--success)' : 'var(--danger)', fontWeight: 500 }}>
              {trend.dir === 'up' ? '↑' : '↓'} {trend.value}
            </span>
          )}
          {sub && <span style={{ color: 'var(--fg-3)' }}>{sub}</span>}
        </div>
      )}
    </Card>
  );

  if (!onClick) return corpo;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={ativo}
      style={{ display: 'block', width: '100%', textAlign: 'left', padding: 0, background: 'none', border: 'none', cursor: 'pointer', font: 'inherit' }}
    >
      {corpo}
    </button>
  );
}

/* ─── Input ──────────────────────────────────────────────────── */

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  icon?: ReactNode;
}

export function Input({ icon, style, ...rest }: InputProps) {
  return (
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 7,
        height: 30,
        padding: '0 10px',
        background: 'var(--bg-1)',
        border: '1px solid var(--bd-1)',
        borderRadius: 6,
        color: 'var(--fg-1)',
        fontSize: 14,
        transition: 'border-color 0.12s, background 0.12s',
        ...style,
      }}
    >
      {icon && <span style={{ color: 'var(--fg-3)', display: 'inline-flex' }}>{icon}</span>}
      <input
        {...rest}
        style={{
          flex: 1,
          minWidth: 0,
          background: 'transparent',
          border: 'none',
          color: 'var(--fg-0)',
        }}
      />
    </div>
  );
}

/* ─── Select ─────────────────────────────────────────────────── */

interface SelectProps {
  value: string;
  options: string[];
  onChange: (v: string) => void;
  style?: CSSProperties;
}

export function Select({ value, options, onChange, style }: SelectProps) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      style={{
        height: 30,
        padding: '0 28px 0 10px',
        background: 'var(--bg-1)',
        border: '1px solid var(--bd-1)',
        borderRadius: 6,
        color: 'var(--fg-0)',
        fontSize: 14,
        appearance: 'none',
        backgroundImage:
          "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%23888' stroke-width='2'><path d='m6 9 6 6 6-6'/></svg>\")",
        backgroundRepeat: 'no-repeat',
        backgroundPosition: 'right 8px center',
        ...style,
      }}
    >
      {options.map((o) => (
        <option key={o} value={o}>
          {o}
        </option>
      ))}
    </select>
  );
}

/* ─── Avatar ─────────────────────────────────────────────────── */

const AVATAR_PALETTES = [
  { bg: 'var(--accent-soft)', fg: 'var(--accent)' },
  { bg: 'var(--info-soft)', fg: 'var(--info)' },
  { bg: 'var(--success-soft)', fg: 'var(--success)' },
  { bg: 'var(--violet-soft)', fg: 'var(--violet)' },
  { bg: 'var(--warning-soft)', fg: 'var(--warning)' },
];

function hashStr(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h << 5) - h + s.charCodeAt(i);
  return Math.abs(h);
}

interface AvatarProps {
  name: string;
  size?: number;
  role?: 'master' | 'admin' | 'staff';
}

export function Avatar({ name, size = 28, role }: AvatarProps) {
  const initials = name
    .split(' ')
    .map((n) => n[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
  const p = AVATAR_PALETTES[hashStr(name) % AVATAR_PALETTES.length]!;
  return (
    <span
      style={{
        position: 'relative',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: size,
        height: size,
        borderRadius: '50%',
        background: p.bg,
        color: p.fg,
        fontSize: size * 0.42,
        fontWeight: 600,
        flexShrink: 0,
      }}
    >
      {initials}
      {role === 'master' && (
        <span
          style={{
            position: 'absolute',
            bottom: -2,
            right: -2,
            width: 12,
            height: 12,
            borderRadius: 12,
            background: 'var(--warning)',
            color: 'var(--bg-0)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 12,
            border: '1.5px solid var(--bg-0)',
          }}
        >
          ★
        </span>
      )}
    </span>
  );
}

/* ─── Table helpers ──────────────────────────────────────────── */

/**
 * Tabela que ROLA em vez de cortar.
 *
 * Toda tabela do CRM era `<table style={{ width: '100%' }}>` solta dentro de um
 * Card. Em tela estreita — janela reduzida, notebook pequeno, o desktop lado a
 * lado com outra janela — as últimas colunas simplesmente sumiam: sem barra de
 * rolagem, sem indicação, sem jeito de alcançá-las. Numa tabela de auditoria o
 * IP ficava inacessível; em Compras, a coluna de status.
 *
 * O container rola na horizontal e a tabela recebe uma largura mínima, para as
 * colunas não se espremerem a ponto de ficarem ilegíveis antes de rolar.
 *
 * `minLargura` é ajustável porque uma tabela de 4 colunas não precisa do mesmo
 * espaço que uma de 9 — forçar o mesmo mínimo criaria rolagem desnecessária na
 * pequena.
 */
export function Tabela({ children, minLargura = 720, style }: { children: ReactNode; minLargura?: number; style?: CSSProperties }) {
  return (
    <div style={{ width: '100%', overflowX: 'auto' }}>
      <table style={{ width: '100%', minWidth: minLargura, borderCollapse: 'collapse', fontSize: 14, ...style }}>
        {children}
      </table>
    </div>
  );
}

export const thStyle: CSSProperties = {
  padding: '9px 14px',
  textAlign: 'left',
  fontSize: 12,
  fontWeight: 600,
  color: 'var(--fg-3)',
  textTransform: 'uppercase',
  letterSpacing: '0.05em',
};

export const tdStyle: CSSProperties = {
  padding: '10px 14px',
  fontSize: 14,
  color: 'var(--fg-1)',
};

/* ─── PageHeader ─────────────────────────────────────────────── */

interface PageHeaderProps {
  icon?: ReactNode;
  title: string;
  subtitle?: string;
  accent?: string;
  actions?: ReactNode;
  /** Dentro de um shell com título próprio: renderiza só as ações. */
  compacto?: boolean;
}

export function PageHeader({ icon, title, subtitle, accent, actions, compacto }: PageHeaderProps) {
  // `compacto`: a tela está dentro de um shell que já cravou o título (ver
  // screens/financeiro/*Shell.tsx). Some com o título repetido, mas mantém as
  // ações — esconder o cabeçalho inteiro levaria embora "Novo item"/"Exportar".
  if (compacto) {
    return actions ? (
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>{actions}</div>
    ) : null;
  }
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 18,
        gap: 12,
        flexWrap: 'wrap', // no celular o título e as ações quebram em duas linhas

      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        {icon && (
          <span
            style={{
              width: 36,
              height: 36,
              borderRadius: 8,
              background: 'var(--bg-2)',
              color: accent ?? 'var(--accent)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {icon}
          </span>
        )}
        <div>
          <h1
            style={{
              margin: 0,
              fontSize: 19,
              fontWeight: 600,
              letterSpacing: '-0.015em',
              color: 'var(--fg-0)',
            }}
          >
            {title}
          </h1>
          {subtitle && (
            <div style={{ fontSize: 14, color: 'var(--fg-3)', marginTop: 2 }}>{subtitle}</div>
          )}
        </div>
      </div>
      {actions && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{actions}</div>}
    </div>
  );
}
