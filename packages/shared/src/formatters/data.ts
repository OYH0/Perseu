const MESES_ABREV = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

// DD/MM/AAAA
export function formatarData(isoDate: string): string {
  const [ano, mes, dia] = isoDate.split('-');
  return `${dia}/${mes}/${ano}`;
}

// DD/MM HH:MM
export function formatarDataHora(isoDatetime: string): string {
  const d = new Date(isoDatetime);
  const dia = String(d.getDate()).padStart(2, '0');
  const mes = String(d.getMonth() + 1).padStart(2, '0');
  const hora = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dia}/${mes} ${hora}:${min}`;
}

// MM/AAAA
export function formatarMesAno(isoDate: string): string {
  const [ano, mes] = isoDate.split('-');
  return `${mes}/${ano}`;
}

// "agora", "2h", "3d", "1 sem"
export function formatarRelativo(isoDatetime: string): string {
  const diff = Date.now() - new Date(isoDatetime).getTime();
  const min = Math.floor(diff / 60_000);
  if (min < 2) return 'agora';
  if (min < 60) return `${min}min`;
  const horas = Math.floor(min / 60);
  if (horas < 24) return `${horas}h`;
  const dias = Math.floor(horas / 24);
  if (dias < 7) return `${dias}d`;
  const semanas = Math.floor(dias / 7);
  return `${semanas} sem`;
}

// Jan, Fev, Mar...
export function formatarMesAbrev(mesIndex: number): string {
  return MESES_ABREV[mesIndex] ?? '';
}

// Normaliza para meia-noite local — para comparar datas sem timezone bug.
// CUIDADO: 'yyyy-mm-dd' é parseado por Date como UTC; aqui forçamos LOCAL.
export function normalizarData(data: Date | string): Date {
  if (typeof data === 'string') {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(data);
    if (match) {
      const [, ano, mes, dia] = match;
      return new Date(Number(ano), Number(mes) - 1, Number(dia));
    }
  }
  const d = new Date(data);
  d.setHours(0, 0, 0, 0);
  return d;
}

/**
 * Converte uma data de entrada para Date PRESERVANDO o dia no fuso local.
 *
 * Use SEMPRE ao gravar datas no banco a partir de input do tipo 'YYYY-MM-DD'.
 * `new Date('2026-06-01')` é interpretado como meia-noite UTC; num servidor em
 * UTC-3 isso vira 31/05 21h local, jogando o lançamento para o dia/mês errado
 * (some do KPI "hoje" e cai no mês anterior nos gráficos).
 *
 * - 'YYYY-MM-DD'        → meia-noite LOCAL desse dia
 * - ISO com hora/'Z'    → repassado a new Date() (mantém o instante exato)
 * - Date                → devolvido intacto
 */
export function parseDataLocal(data: Date | string): Date {
  if (data instanceof Date) return data;
  const soDia = /^(\d{4})-(\d{2})-(\d{2})$/.exec(data);
  if (soDia) {
    const [, ano, mes, dia] = soDia;
    return new Date(Number(ano), Number(mes) - 1, Number(dia));
  }
  return new Date(data);
}

// Retorna true se a data de vencimento já passou (comparando apenas datas)
export function estaAtrasado(dataVencimento: string): boolean {
  const hoje = normalizarData(new Date());
  const venc = normalizarData(dataVencimento);
  return venc < hoje;
}

// Diferença em dias inteiros entre duas datas (a - b), insensível a DST.
// Usa Date.UTC dos componentes locais para evitar saltos de 1h em mudanças de fuso.
export function diferencaEmDias(a: Date | string, b: Date | string): number {
  const da = normalizarData(a);
  const db = normalizarData(b);
  const msA = Date.UTC(da.getFullYear(), da.getMonth(), da.getDate());
  const msB = Date.UTC(db.getFullYear(), db.getMonth(), db.getDate());
  return Math.round((msA - msB) / 86_400_000);
}

export { MESES_ABREV };
