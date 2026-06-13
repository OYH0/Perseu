import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

/**
 * Período financeiro GLOBAL (#70). Um único estado compartilhado por todas as telas
 * que dependem de período (Dashboard, Despesas, Receitas, Relatórios…). Default Mês,
 * persiste em localStorage e ENTRE telas — o usuário troca uma vez e vale em tudo.
 */
export type PeriodoModo = 'hoje' | 'mes' | 'semestre' | 'ano' | 'personalizado';

interface PeriodoState {
  modo: PeriodoModo;
  /** Para 'personalizado' — yyyy-mm-dd escolhidos pelo usuário. */
  customInicio: string;
  customFim: string;
}

interface PeriodoCtx extends PeriodoState {
  /** Intervalo resolvido (ISO) do período atual — enviado às APIs. */
  inicioISO: string;
  fimISO: string;
  /** Rótulo legível ("Junho 2026", "2º semestre 2026", "01/06 – 30/06"…). */
  label: string;
  setModo: (m: PeriodoModo) => void;
  setPersonalizado: (inicio: string, fim: string) => void;
}

const KEY = 'periodo_financeiro';
const Ctx = createContext<PeriodoCtx | null>(null);

function carregar(): PeriodoState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<PeriodoState>;
      if (p.modo) return { modo: p.modo, customInicio: p.customInicio ?? '', customFim: p.customFim ?? '' };
    }
  } catch { /* ignora */ }
  return { modo: 'mes', customInicio: '', customFim: '' };
}

/** Calcula [inicio, fim] (Date local) do modo — espelha o helper do backend. */
function resolver(state: PeriodoState): { inicio: Date; fim: Date } {
  const agora = new Date();
  const y = agora.getFullYear();
  const m = agora.getMonth();

  switch (state.modo) {
    case 'hoje': {
      return { inicio: new Date(y, m, agora.getDate(), 0, 0, 0, 0), fim: new Date(y, m, agora.getDate(), 23, 59, 59, 999) };
    }
    case 'semestre': {
      const sem = Math.floor(m / 6); // 0 = jan-jun, 1 = jul-dez
      return { inicio: new Date(y, sem * 6, 1, 0, 0, 0, 0), fim: new Date(y, sem * 6 + 6, 0, 23, 59, 59, 999) };
    }
    case 'ano': {
      return { inicio: new Date(y, 0, 1, 0, 0, 0, 0), fim: new Date(y, 11, 31, 23, 59, 59, 999) };
    }
    case 'personalizado': {
      const ini = state.customInicio ? new Date(`${state.customInicio}T00:00:00`) : new Date(y, m, 1);
      const fim = state.customFim ? new Date(`${state.customFim}T23:59:59.999`) : new Date(y, m + 1, 0, 23, 59, 59, 999);
      return { inicio: ini, fim };
    }
    case 'mes':
    default:
      return { inicio: new Date(y, m, 1, 0, 0, 0, 0), fim: new Date(y, m + 1, 0, 23, 59, 59, 999) };
  }
}

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const dm = (d: Date) => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;

function rotular(state: PeriodoState, inicio: Date, fim: Date): string {
  const agora = new Date();
  switch (state.modo) {
    case 'hoje': return `Hoje, ${dm(agora)}`;
    case 'mes': return `${MESES[agora.getMonth()]} ${agora.getFullYear()}`;
    case 'semestre': return `${Math.floor(agora.getMonth() / 6) + 1}º semestre ${agora.getFullYear()}`;
    case 'ano': return String(agora.getFullYear());
    case 'personalizado': return `${dm(inicio)} – ${dm(fim)}`;
  }
}

export function PeriodoProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<PeriodoState>(carregar);

  useEffect(() => { localStorage.setItem(KEY, JSON.stringify(state)); }, [state]);

  const value = useMemo<PeriodoCtx>(() => {
    const { inicio, fim } = resolver(state);
    return {
      ...state,
      inicioISO: inicio.toISOString(),
      fimISO: fim.toISOString(),
      label: rotular(state, inicio, fim),
      setModo: (modo) => setState((s) => ({ ...s, modo })),
      setPersonalizado: (customInicio, customFim) => setState((s) => ({ ...s, modo: 'personalizado', customInicio, customFim })),
    };
  }, [state]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePeriodo(): PeriodoCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('usePeriodo deve ser usado dentro de PeriodoProvider');
  return ctx;
}

/** Params para a API: `periodo` (modo) + `inicio`/`fim` (ISO) — KPIs usam o modo; listas usam o intervalo. */
export function periodoParams(p: PeriodoCtx): Record<string, string> {
  return { periodo: p.modo, inicio: p.inicioISO, fim: p.fimISO };
}
