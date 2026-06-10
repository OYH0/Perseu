import type { SeveridadeAlerta } from '../types/alerta';
import { diferencaEmDias } from '../formatters/data';

// Determina severidade de alerta por validade de item
export function severidadeValidade(dataValidade: string, hoje: Date = new Date()): SeveridadeAlerta | null {
  const dias = diferencaEmDias(dataValidade, hoje);
  if (dias <= 0) return 'critico';
  if (dias <= 3) return 'atencao';
  if (dias <= 7) return 'info';
  return null;
}

// Determina severidade por dias de atraso em despesa
export function severidadeAtraso(diasAtraso: number): SeveridadeAlerta | null {
  if (diasAtraso <= 0) return null;
  if (diasAtraso > 30) return 'critico';
  return 'atencao';
}
