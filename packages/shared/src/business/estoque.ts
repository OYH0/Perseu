import type { StatusItem } from '../types/estoque';
import { calcularPercentualBarra } from '../formatters/numero';

export function calcularStatusItem(quantidade: number, minimo: number): StatusItem {
  return quantidade >= minimo ? 'OK' : 'Baixo';
}

export function calcularCorBarra(percentual: number): 'verde' | 'amarelo' | 'vermelho' | 'vazio' {
  if (percentual === 0) return 'vazio';
  if (percentual >= 100) return 'verde';
  if (percentual >= 50) return 'amarelo';
  return 'vermelho';
}

export function calcularInfoItem(quantidade: number, minimo: number) {
  const percentual = calcularPercentualBarra(quantidade, minimo);
  const status = calcularStatusItem(quantidade, minimo);
  const cor = calcularCorBarra(percentual);
  return { status, percentual, cor };
}
