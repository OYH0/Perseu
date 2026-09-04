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

// O rótulo sai do intervalo RESOLVIDO, não de `new Date()`: usar o relógio aqui fazia
// o texto e os números discordarem (rótulo do mês novo sobre dados do mês anterior).
function rotular(state: PeriodoState, inicio: Date, fim: Date): string {
  switch (state.modo) {
    case 'hoje': return `Hoje, ${dm(inicio)}`;
    case 'mes': return `${MESES[inicio.getMonth()]} ${inicio.getFullYear()}`;
    case 'semestre': return `${Math.floor(inicio.getMonth() / 6) + 1}º semestre ${inicio.getFullYear()}`;
    case 'ano': return String(inicio.getFullYear());
    case 'personalizado': return `${dm(inicio)} – ${dm(fim)}`;
  }
}

export function PeriodoProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<PeriodoState>(carregar);
  // `resolver()` chama new Date(), mas o memo dependia só de `state`: uma aba aberta
  // desde as 23h em "Hoje" continuava, às 00h20, mostrando os números de ONTEM com o
  // rótulo de hoje — e sem refazer request nenhum, porque inicioISO/fimISO entram nas
  // queryKeys e não mudavam. Este marcador vira na meia-noite e invalida tudo junto.
  const [diaAtual, setDiaAtual] = useState(() => new Date().toDateString());

  useEffect(() => {
    const agendar = (): ReturnType<typeof setTimeout> => {
      const agora = new Date();
      const meiaNoite = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + 1, 0, 0, 1, 0);
      return setTimeout(() => {
        setDiaAtual(new Date().toDateString());
        timer = agendar();
      }, meiaNoite.getTime() - agora.getTime());
    };
    let timer = agendar();
    // A aba pode ter dormido: ao voltar o foco, confere se o dia virou.
    const aoVoltar = () => setDiaAtual(new Date().toDateString());
    window.addEventListener('focus', aoVoltar);
    document.addEventListener('visibilitychange', aoVoltar);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('focus', aoVoltar);
      document.removeEventListener('visibilitychange', aoVoltar);
    };
  }, []);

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
  }, [state, diaAtual]);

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
