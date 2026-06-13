/**
 * Período financeiro unificado (#70). Fonte ÚNICA de cálculo de intervalo para
 * todas as telas que dependem de período (dashboard, despesas, receitas, relatórios,
 * fluxo de caixa, compras…). Antes cada rota tinha sua própria cópia divergente.
 *
 * Sempre devolve o intervalo atual E o anterior (mesma duração imediatamente antes),
 * para os cards mostrarem "vs período anterior".
 */
export type PeriodoModo =
  | 'hoje' | 'semana' | 'mes' | 'trimestre' | 'semestre' | 'ano' | 'personalizado';

export interface PeriodoBounds {
  inicio: Date;
  fim: Date;
  inicioAnterior: Date;
  fimAnterior: Date;
}

/**
 * Calcula o intervalo (local) do período + o anterior comparável.
 * Para 'personalizado', `inicioParam`/`fimParam` são ISO (yyyy-mm-dd ou ISO completo).
 */
export function getPeriodoBounds(modo: PeriodoModo, inicioParam?: string, fimParam?: string): PeriodoBounds {
  const agora = new Date();
  const inicio = new Date();
  const fim = new Date();
  const inicioAnterior = new Date();
  const fimAnterior = new Date();

  if (modo === 'personalizado') {
    if (!inicioParam || !fimParam) throw { statusCode: 400, message: 'Período personalizado exige início e fim.' };
    // Data "crua" (yyyy-mm-dd) seria lida como UTC e deslocaria 1 dia em fusos negativos;
    // força interpretação LOCAL adicionando a hora.
    const soData = /^\d{4}-\d{2}-\d{2}$/;
    const ini = new Date(soData.test(inicioParam) ? `${inicioParam}T00:00:00` : inicioParam);
    const f = new Date(soData.test(fimParam) ? `${fimParam}T23:59:59.999` : fimParam);
    if (Number.isNaN(ini.getTime()) || Number.isNaN(f.getTime())) throw { statusCode: 400, message: 'Datas inválidas.' };
    if (ini > f) throw { statusCode: 400, message: 'A data inicial deve ser anterior à final.' };
    ini.setHours(0, 0, 0, 0);
    f.setHours(23, 59, 59, 999);
    const duracaoMs = f.getTime() - ini.getTime();
    return {
      inicio: ini,
      fim: f,
      inicioAnterior: new Date(ini.getTime() - duracaoMs - 1),
      fimAnterior: new Date(ini.getTime() - 1),
    };
  }

  // fim = ÚLTIMO dia do período (não "até hoje") — conforme a spec do filtro.
  switch (modo) {
    case 'hoje':
      inicio.setHours(0, 0, 0, 0);
      fim.setHours(23, 59, 59, 999);
      inicioAnterior.setDate(agora.getDate() - 1); inicioAnterior.setHours(0, 0, 0, 0);
      fimAnterior.setDate(agora.getDate() - 1); fimAnterior.setHours(23, 59, 59, 999);
      break;
    case 'semana':
      inicio.setDate(agora.getDate() - agora.getDay()); inicio.setHours(0, 0, 0, 0);
      fim.setDate(inicio.getDate() + 6); fim.setHours(23, 59, 59, 999);
      inicioAnterior.setDate(inicio.getDate() - 7); inicioAnterior.setHours(0, 0, 0, 0);
      fimAnterior.setDate(inicio.getDate() - 1); fimAnterior.setHours(23, 59, 59, 999);
      break;
    case 'trimestre': {
      const tri = Math.floor(agora.getMonth() / 3);
      inicio.setMonth(tri * 3, 1); inicio.setHours(0, 0, 0, 0);
      fim.setMonth(tri * 3 + 3, 0); fim.setHours(23, 59, 59, 999);
      inicioAnterior.setMonth((tri - 1) * 3, 1); inicioAnterior.setHours(0, 0, 0, 0);
      fimAnterior.setMonth(tri * 3, 0); fimAnterior.setHours(23, 59, 59, 999);
      break;
    }
    case 'semestre': {
      const sem = Math.floor(agora.getMonth() / 6);
      inicio.setMonth(sem * 6, 1); inicio.setHours(0, 0, 0, 0);
      fim.setMonth(sem * 6 + 6, 0); fim.setHours(23, 59, 59, 999);
      inicioAnterior.setMonth((sem - 1) * 6, 1); inicioAnterior.setHours(0, 0, 0, 0);
      fimAnterior.setMonth(sem * 6, 0); fimAnterior.setHours(23, 59, 59, 999);
      break;
    }
    case 'ano':
      inicio.setMonth(0, 1); inicio.setHours(0, 0, 0, 0);
      fim.setMonth(11, 31); fim.setHours(23, 59, 59, 999);
      inicioAnterior.setFullYear(agora.getFullYear() - 1, 0, 1); inicioAnterior.setHours(0, 0, 0, 0);
      fimAnterior.setFullYear(agora.getFullYear() - 1, 11, 31); fimAnterior.setHours(23, 59, 59, 999);
      break;
    case 'mes':
    default:
      inicio.setDate(1); inicio.setHours(0, 0, 0, 0);
      fim.setMonth(agora.getMonth() + 1, 0); fim.setHours(23, 59, 59, 999);
      inicioAnterior.setMonth(agora.getMonth() - 1, 1); inicioAnterior.setHours(0, 0, 0, 0);
      fimAnterior.setMonth(agora.getMonth(), 0); fimAnterior.setHours(23, 59, 59, 999);
      break;
  }

  return { inicio, fim, inicioAnterior, fimAnterior };
}

/** Variação percentual atual vs anterior (null quando não há base de comparação). */
export function variacaoPct(atual: number, anterior: number): number | null {
  if (!anterior || anterior === 0) return null;
  return Math.round(((atual - anterior) / anterior) * 1000) / 10; // 1 casa decimal
}
