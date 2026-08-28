import type { ReactNode } from 'react';

export interface SegmentoDef<T extends string> {
  id: T;
  label: string;
  icon?: ReactNode;
  /** Contagem/valor opcional à direita do rótulo (ex.: 12 contas vencendo). */
  hint?: string;
}

interface SegmentedProps<T extends string> {
  segmentos: SegmentoDef<T>[];
  valor: T;
  onChange: (id: T) => void;
  /** Rótulo acessível do conjunto (ex.: "Visões de Contas"). */
  ariaLabel: string;
}

/**
 * Alternador de visões DENTRO de uma tela.
 *
 * Existe para tirar da sidebar destinos que são recortes do mesmo dado: "Contas a
 * Pagar" e "Despesas" são a mesma entidade com filtro diferente e não precisavam
 * ser dois itens de menu. Semântica de tablist (não de navegação) — a URL muda,
 * mas o usuário está na mesma tela.
 */
export function Segmented<T extends string>({ segmentos, valor, onChange, ariaLabel }: SegmentedProps<T>) {
  // Setas percorrem os segmentos como manda o padrão de tablist.
  const mover = (delta: number) => {
    const i = segmentos.findIndex((s) => s.id === valor);
    const proximo = segmentos[(i + delta + segmentos.length) % segmentos.length];
    if (proximo) onChange(proximo.id);
  };

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      style={{
        display: 'flex',
        gap: 2,
        padding: 3,
        marginBottom: 16,
        background: 'var(--bg-2)',
        border: '1px solid var(--bd-1)',
        borderRadius: 'var(--r-md)',
        width: 'fit-content',
        maxWidth: '100%',
        flexWrap: 'wrap', // celular: quebra em duas linhas em vez de sumir com o segmento
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') { e.preventDefault(); mover(1); }
        if (e.key === 'ArrowLeft') { e.preventDefault(); mover(-1); }
      }}
    >
      {segmentos.map((s) => {
        const ativo = s.id === valor;
        return (
          <button
            key={s.id}
            role="tab"
            type="button"
            aria-selected={ativo}
            tabIndex={ativo ? 0 : -1}
            onClick={() => onChange(s.id)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 7,
              padding: '7px 13px',
              border: 'none',
              borderRadius: 'var(--r-sm)',
              // O selecionado sobe uma camada; os demais ficam no plano do trilho.
              background: ativo ? 'var(--bg-0)' : 'transparent',
              boxShadow: ativo ? '0 1px 2px rgb(0 0 0 / 0.18)' : 'none',
              color: ativo ? 'var(--fg-0)' : 'var(--fg-3)',
              fontSize: 14,
              fontWeight: ativo ? 600 : 500,
              fontFamily: 'inherit',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              transition: 'background 120ms ease-out, color 120ms ease-out',
            }}
            onMouseEnter={(e) => { if (!ativo) e.currentTarget.style.color = 'var(--fg-1)'; }}
            onMouseLeave={(e) => { if (!ativo) e.currentTarget.style.color = 'var(--fg-3)'; }}
          >
            {s.icon}
            {s.label}
            {s.hint && (
              <span
                className="mono tabular"
                style={{
                  fontSize: 13,
                  fontWeight: 600,
                  color: ativo ? 'var(--fg-2)' : 'var(--fg-4)',
                }}
              >
                {s.hint}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
