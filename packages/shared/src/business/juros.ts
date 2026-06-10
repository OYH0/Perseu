import { diferencaEmDias } from '../formatters/data';

const TAXA_JUROS_DIARIA_PADRAO = 0.00033; // 0.033% ao dia = 1% ao mês

// Juros simples: valor * taxa_diaria * dias_atraso
export function calcularJuros(
  valor: number,
  dataVencimento: string,
  dataReferencia: Date = new Date(),
  taxa: number = TAXA_JUROS_DIARIA_PADRAO,
): number {
  const diasAtraso = diferencaEmDias(dataReferencia, dataVencimento);
  if (diasAtraso <= 0) return 0;
  return valor * taxa * diasAtraso;
}

export function calcularDiasAtraso(dataVencimento: string, dataReferencia: Date = new Date()): number {
  return Math.max(0, diferencaEmDias(dataReferencia, dataVencimento));
}
