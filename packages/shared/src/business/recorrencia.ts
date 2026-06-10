/**
 * Lógica de datas de recorrência financeira (funções puras, testáveis).
 */

/** Último dia de um mês (0-indexed). Ex: fev/2026 → 28. */
function ultimoDiaDoMes(ano: number, mes: number): number {
  return new Date(ano, mes + 1, 0).getDate();
}

/**
 * Data de vencimento num mês específico, respeitando meses curtos.
 * Ex: dia 31 em fevereiro → 28 (ou 29 em bissexto).
 */
export function dataVencimentoNoMes(ano: number, mes: number, diaVencimento: number): Date {
  const dia = Math.min(diaVencimento, ultimoDiaDoMes(ano, mes));
  return new Date(ano, mes, dia);
}

/**
 * Primeira data de geração a partir de hoje: se o dia deste mês ainda não passou,
 * usa este mês; senão, o próximo mês. Comparação por dia (meia-noite local).
 */
export function primeiraGeracao(diaVencimento: number, hoje: Date = new Date()): Date {
  const ano = hoje.getFullYear();
  const mes = hoje.getMonth();
  const candidato = dataVencimentoNoMes(ano, mes, diaVencimento);
  const hojeMeiaNoite = new Date(ano, mes, hoje.getDate());
  if (candidato >= hojeMeiaNoite) return candidato;
  return dataVencimentoNoMes(ano, mes + 1, diaVencimento);
}

/** Avança a geração para o mês seguinte ao da data atual. */
export function proximaGeracaoApos(atual: Date, diaVencimento: number): Date {
  return dataVencimentoNoMes(atual.getFullYear(), atual.getMonth() + 1, diaVencimento);
}
