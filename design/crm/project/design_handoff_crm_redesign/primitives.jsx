/* Shared primitives — Card, Badge, KPI, Button, Input, Tabs */
const { useState, useEffect, useRef, useMemo } = React;

const cls = (...args) => args.filter(Boolean).join(' ');

/* ============ Button ============ */
const btnStyles = {
  base: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 30,
    padding: '0 12px',
    borderRadius: 6,
    border: '1px solid transparent',
    fontSize: 12.5,
    fontWeight: 500,
    letterSpacing: '-0.005em',
    transition: 'all 0.12s ease',
    whiteSpace: 'nowrap',
  },
};

const Button = (props) => {
  const { variant = 'default', size = 'md', icon, suffix, children, className = '', style, ...rest } = props;
  const variants = {
    primary: { background: 'var(--accent)', color: 'var(--accent-fg)', borderColor: 'var(--accent)' },
    default: { background: 'var(--bg-2)', color: 'var(--fg-0)', borderColor: 'var(--bd-1)' },
    ghost: { background: 'transparent', color: 'var(--fg-1)', borderColor: 'transparent' },
    outline: { background: 'transparent', color: 'var(--fg-0)', borderColor: 'var(--bd-2)' },
    danger: { background: 'var(--danger-soft)', color: 'var(--danger)', borderColor: 'transparent' },
    success: { background: 'var(--success-soft)', color: 'var(--success)', borderColor: 'transparent' },
  };
  const sizes = {
    sm: { height: 26, padding: '0 9px', fontSize: 12 },
    md: { height: 30, padding: '0 12px', fontSize: 12.5 },
    lg: { height: 36, padding: '0 16px', fontSize: 13 },
    icon: { height: 30, width: 30, padding: 0 },
    iconSm: { height: 26, width: 26, padding: 0 },
  };
  return (
    <button
      className={cls('btn-' + variant, className)}
      style={{ ...btnStyles.base, ...variants[variant], ...sizes[size], ...(style || {}) }}
      onMouseEnter={(e) => {
        if (variant === 'primary') e.currentTarget.style.background = 'var(--accent-hover)';
        else if (variant === 'default' || variant === 'outline') e.currentTarget.style.background = 'var(--bg-3)';
        else if (variant === 'ghost') e.currentTarget.style.background = 'var(--bg-2)';
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.background = variants[variant].background;
      }}
      {...rest}
    >
      {icon}
      {children}
      {suffix}
    </button>
  );
};

/* ============ Badge ============ */
const Badge = ({ tone = 'neutral', dot, soft = true, children, className = '', style }) => {
  const tones = {
    neutral: { bg: 'var(--bg-3)', fg: 'var(--fg-1)', dotC: 'var(--fg-2)' },
    success: { bg: 'var(--success-soft)', fg: 'var(--success)', dotC: 'var(--success)' },
    warning: { bg: 'var(--warning-soft)', fg: 'var(--warning)', dotC: 'var(--warning)' },
    danger: { bg: 'var(--danger-soft)', fg: 'var(--danger)', dotC: 'var(--danger)' },
    info: { bg: 'var(--info-soft)', fg: 'var(--info)', dotC: 'var(--info)' },
    accent: { bg: 'var(--accent-soft)', fg: 'var(--accent)', dotC: 'var(--accent)' },
    violet: { bg: 'var(--violet-soft)', fg: 'var(--violet)', dotC: 'var(--violet)' },
  };
  const t = tones[tone] || tones.neutral;
  return (
    <span className={className} style={{
      display: 'inline-flex', alignItems: 'center', gap: 5,
      padding: '2px 7px', borderRadius: 4,
      background: soft ? t.bg : 'transparent',
      color: t.fg,
      fontSize: 11, fontWeight: 500, lineHeight: 1.4,
      border: soft ? '1px solid transparent' : `1px solid ${t.fg}30`,
      ...style,
    }}>
      {dot && <span style={{ width: 5, height: 5, borderRadius: 5, background: t.dotC, flexShrink: 0 }} />}
      {children}
    </span>
  );
};

/* ============ Card ============ */
const Card = ({ children, className = '', style, interactive, ...rest }) => (
  <div className={className} style={{
    background: 'var(--bg-1)',
    border: '1px solid var(--bd-1)',
    borderRadius: 8,
    transition: 'border-color 0.12s, background 0.12s',
    ...(style || {}),
  }} {...rest}>
    {children}
  </div>
);

/* ============ KPI Card ============ */
const KPI = ({ label, value, sub, icon, tone = 'neutral', trend, footer, accent }) => {
  const toneFg = {
    neutral: 'var(--fg-0)',
    success: 'var(--success)',
    warning: 'var(--warning)',
    danger: 'var(--danger)',
    info: 'var(--info)',
    accent: 'var(--accent)',
  }[tone];
  const toneBg = {
    neutral: 'var(--bg-3)',
    success: 'var(--success-soft)',
    warning: 'var(--warning-soft)',
    danger: 'var(--danger-soft)',
    info: 'var(--info-soft)',
    accent: 'var(--accent-soft)',
  }[tone];

  return (
    <Card style={{ padding: '14px 16px', minHeight: 96, position: 'relative', overflow: 'hidden' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
        <span style={{
          fontSize: 11, fontWeight: 500, color: 'var(--fg-2)',
          textTransform: 'uppercase', letterSpacing: '0.04em',
        }}>{label}</span>
        {icon && (
          <span style={{
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
            width: 26, height: 26, borderRadius: 6,
            background: toneBg, color: toneFg,
          }}>{icon}</span>
        )}
      </div>
      <div style={{
        fontFamily: "'Geist Mono', monospace",
        fontVariantNumeric: 'tabular-nums',
        fontSize: 24, fontWeight: 600,
        color: toneFg,
        lineHeight: 1.1,
        letterSpacing: '-0.02em',
      }}>{value}</div>
      {(sub || trend) && (
        <div style={{ marginTop: 6, display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: 'var(--fg-2)' }}>
          {trend && (
            <span style={{
              display: 'inline-flex', alignItems: 'center', gap: 2,
              color: trend.dir === 'up' ? 'var(--success)' : trend.dir === 'down' ? 'var(--danger)' : 'var(--fg-2)',
              fontWeight: 500,
            }}>
              {trend.dir === 'up' && <Icons.arrowUp size={11} />}
              {trend.dir === 'down' && <Icons.arrowDown size={11} />}
              {trend.value}
            </span>
          )}
          {sub && <span>{sub}</span>}
        </div>
      )}
      {footer && <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid var(--bd-1)' }}>{footer}</div>}
    </Card>
  );
};

/* ============ Input ============ */
const Input = ({ icon, suffix, className = '', style, ...rest }) => (
  <div style={{
    display: 'flex', alignItems: 'center',
    background: 'var(--bg-1)',
    border: '1px solid var(--bd-1)',
    borderRadius: 6,
    height: 30,
    paddingLeft: icon ? 9 : 11,
    paddingRight: suffix ? 9 : 11,
    transition: 'border-color 0.12s, background 0.12s',
    ...(style || {}),
  }}
  onFocus={(e) => e.currentTarget.style.borderColor = 'var(--bd-strong)'}
  >
    {icon && <span style={{ display: 'inline-flex', color: 'var(--fg-3)', marginRight: 7 }}>{icon}</span>}
    <input
      className={className}
      style={{
        flex: 1, background: 'transparent', border: 'none',
        outline: 'none', color: 'var(--fg-0)',
        fontSize: 12.5, height: '100%',
        fontFamily: 'inherit',
      }}
      {...rest}
    />
    {suffix && <span style={{ display: 'inline-flex', color: 'var(--fg-3)', marginLeft: 7 }}>{suffix}</span>}
  </div>
);

/* ============ Select (visual only) ============ */
const Select = ({ value, options, onChange, icon, style }) => (
  <div style={{ position: 'relative', ...style }}>
    {icon && <span style={{ position: 'absolute', left: 9, top: '50%', transform: 'translateY(-50%)', color: 'var(--fg-3)', pointerEvents: 'none' }}>{icon}</span>}
    <select
      value={value}
      onChange={(e) => onChange && onChange(e.target.value)}
      style={{
        width: '100%', height: 30,
        background: 'var(--bg-1)',
        border: '1px solid var(--bd-1)',
        borderRadius: 6,
        color: 'var(--fg-0)',
        fontSize: 12.5,
        paddingLeft: icon ? 30 : 10,
        paddingRight: 26,
        appearance: 'none',
        cursor: 'pointer',
        fontFamily: 'inherit',
      }}
    >
      {options.map(o => typeof o === 'string'
        ? <option key={o} value={o}>{o}</option>
        : <option key={o.value} value={o.value}>{o.label}</option>
      )}
    </select>
    <span style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', color: 'var(--fg-3)', pointerEvents: 'none' }}>
      <Icons.chevDown size={14} />
    </span>
  </div>
);

/* ============ Tabs ============ */
const Tabs = ({ tabs, active, onChange, variant = 'segmented' }) => {
  if (variant === 'segmented') {
    return (
      <div style={{
        display: 'inline-flex',
        padding: 3,
        background: 'var(--bg-1)',
        border: '1px solid var(--bd-1)',
        borderRadius: 8,
        gap: 2,
      }}>
        {tabs.map(t => {
          const isActive = t.id === active;
          return (
            <button
              key={t.id}
              onClick={() => onChange(t.id)}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 6,
                height: 26, padding: '0 12px',
                background: isActive ? 'var(--bg-3)' : 'transparent',
                border: 'none',
                borderRadius: 5,
                color: isActive ? 'var(--fg-0)' : 'var(--fg-2)',
                fontSize: 12, fontWeight: 500,
                transition: 'all 0.12s',
                cursor: 'pointer',
              }}
            >
              {t.icon}
              {t.label}
              {t.count !== undefined && (
                <span style={{
                  fontSize: 10.5, padding: '0 5px', height: 16, lineHeight: '16px',
                  background: isActive ? 'var(--accent-soft)' : 'var(--bg-2)',
                  color: isActive ? 'var(--accent)' : 'var(--fg-2)',
                  borderRadius: 4, fontWeight: 600,
                  fontFamily: "'Geist Mono', monospace",
                }}>{t.count}</span>
              )}
            </button>
          );
        })}
      </div>
    );
  }
  // underline variant
  return (
    <div style={{ display: 'flex', gap: 4, borderBottom: '1px solid var(--bd-1)' }}>
      {tabs.map(t => {
        const isActive = t.id === active;
        return (
          <button
            key={t.id}
            onClick={() => onChange(t.id)}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 6,
              height: 36, padding: '0 14px',
              background: 'transparent',
              border: 'none',
              borderBottom: '2px solid ' + (isActive ? 'var(--accent)' : 'transparent'),
              color: isActive ? 'var(--fg-0)' : 'var(--fg-2)',
              fontSize: 12.5, fontWeight: 500,
              transition: 'all 0.12s',
              cursor: 'pointer',
              marginBottom: -1,
            }}
          >
            {t.icon}
            {t.label}
            {t.count !== undefined && (
              <span style={{
                fontSize: 10.5, padding: '0 5px', height: 16, lineHeight: '16px',
                background: 'var(--bg-2)', color: 'var(--fg-2)',
                borderRadius: 4, fontWeight: 600,
                fontFamily: "'Geist Mono', monospace",
              }}>{t.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
};

/* ============ Section header for screens ============ */
const PageHeader = ({ icon, title, subtitle, accent, actions }) => (
  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20, gap: 16 }}>
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
      {icon && (
        <div style={{
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          width: 38, height: 38, borderRadius: 9,
          background: accent ? `${accent}25` : 'var(--accent-soft)',
          color: accent || 'var(--accent)',
          flexShrink: 0,
        }}>
          {icon}
        </div>
      )}
      <div>
        <h1 style={{
          margin: 0, fontSize: 19, fontWeight: 600,
          color: 'var(--fg-0)', letterSpacing: '-0.015em',
        }}>{title}</h1>
        {subtitle && <p style={{ margin: '2px 0 0', fontSize: 12.5, color: 'var(--fg-2)' }}>{subtitle}</p>}
      </div>
    </div>
    {actions && <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>{actions}</div>}
  </div>
);

/* ============ Toggle ============ */
const Toggle = ({ checked, onChange, size = 'md' }) => {
  const sizes = { sm: { w: 26, h: 14, k: 10 }, md: { w: 32, h: 18, k: 14 } };
  const s = sizes[size];
  return (
    <button
      onClick={() => onChange && onChange(!checked)}
      style={{
        width: s.w, height: s.h, borderRadius: s.h,
        background: checked ? 'var(--accent)' : 'var(--bg-3)',
        border: 'none', position: 'relative',
        transition: 'background 0.15s',
        cursor: 'pointer', padding: 0,
      }}
    >
      <span style={{
        position: 'absolute',
        top: 2, left: checked ? s.w - s.k - 2 : 2,
        width: s.k, height: s.k, borderRadius: s.k,
        background: '#fff',
        transition: 'left 0.15s',
      }} />
    </button>
  );
};

/* ============ Avatar ============ */
const Avatar = ({ name, src, size = 28, tone, role }) => {
  const initials = (name || '?').split(' ').filter(Boolean).slice(0, 2).map(s => s[0]).join('').toUpperCase();
  const hash = (name || '').split('').reduce((a, c) => a + c.charCodeAt(0), 0);
  const colors = [
    ['var(--accent-soft)', 'var(--accent)'],
    ['var(--info-soft)', 'var(--info)'],
    ['var(--success-soft)', 'var(--success)'],
    ['var(--violet-soft)', 'var(--violet)'],
    ['var(--warning-soft)', 'var(--warning)'],
  ];
  const [bg, fg] = colors[hash % colors.length];
  return (
    <div style={{
      width: size, height: size, borderRadius: size,
      background: bg, color: fg,
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
      fontSize: size * 0.38, fontWeight: 600,
      flexShrink: 0,
      position: 'relative',
    }}>
      {initials}
      {role === 'master' && (
        <span style={{
          position: 'absolute', bottom: -2, right: -2,
          width: 12, height: 12, borderRadius: 12,
          background: 'var(--warning)', color: 'var(--bg-0)',
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          border: '2px solid var(--bg-1)',
        }}>
          <Icons.crown size={7} strokeWidth={3} />
        </span>
      )}
    </div>
  );
};

/* ============ Empty State ============ */
const Empty = ({ icon, title, hint, action }) => (
  <div style={{
    display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
    padding: '48px 24px', gap: 10, textAlign: 'center',
  }}>
    {icon && (
      <div style={{
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        width: 44, height: 44, borderRadius: 11,
        background: 'var(--bg-2)', color: 'var(--fg-3)',
        marginBottom: 4,
      }}>{icon}</div>
    )}
    <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--fg-1)' }}>{title}</div>
    {hint && <div style={{ fontSize: 12, color: 'var(--fg-3)', maxWidth: 320 }}>{hint}</div>}
    {action && <div style={{ marginTop: 8 }}>{action}</div>}
  </div>
);

/* ============ Spark line ============ */
const Spark = ({ data, color = 'var(--accent)', height = 28, width = 80, fill = true }) => {
  if (!data || data.length === 0) return null;
  const max = Math.max(...data);
  const min = Math.min(...data);
  const range = max - min || 1;
  const stepX = width / (data.length - 1);
  const pts = data.map((v, i) => [i * stepX, height - ((v - min) / range) * (height - 2) - 1]);
  const d = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
  const dFill = `${d} L ${width} ${height} L 0 ${height} Z`;
  return (
    <svg width={width} height={height} style={{ display: 'block' }}>
      {fill && <path d={dFill} fill={color} opacity="0.15" />}
      <path d={d} fill="none" stroke={color} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
};

/* ============ Progress bar ============ */
const Progress = ({ value, max = 100, color = 'var(--accent)', height = 4, bg = 'var(--bg-3)' }) => (
  <div style={{ width: '100%', height, background: bg, borderRadius: height, overflow: 'hidden' }}>
    <div style={{
      width: `${Math.min(100, (value / max) * 100)}%`, height: '100%',
      background: color, borderRadius: height,
      transition: 'width 0.3s ease',
    }} />
  </div>
);

/* ============ Modal ============ */
const Modal = ({ open, onClose, title, children, footer, width = 480 }) => {
  if (!open) return null;
  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0, zIndex: 100,
        background: 'rgba(0,0,0,0.5)',
        backdropFilter: 'blur(4px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        animation: 'fade-in 0.15s ease-out',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width, maxWidth: 'calc(100vw - 32px)', maxHeight: 'calc(100vh - 64px)',
          background: 'var(--bg-1)',
          border: '1px solid var(--bd-2)',
          borderRadius: 12,
          boxShadow: '0 20px 60px rgba(0,0,0,0.5)',
          display: 'flex', flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        <div style={{
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          padding: '14px 18px', borderBottom: '1px solid var(--bd-1)',
        }}>
          <h3 style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>{title}</h3>
          <button onClick={onClose} style={{
            background: 'transparent', border: 'none', color: 'var(--fg-2)',
            padding: 4, borderRadius: 4, display: 'inline-flex',
          }}><Icons.x size={16} /></button>
        </div>
        <div style={{ padding: 18, overflowY: 'auto', flex: 1 }}>{children}</div>
        {footer && (
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, padding: '12px 18px', borderTop: '1px solid var(--bd-1)' }}>
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};

Object.assign(window, {
  cls, Button, Badge, Card, KPI, Input, Select, Tabs, PageHeader,
  Toggle, Avatar, Empty, Spark, Progress, Modal,
});
