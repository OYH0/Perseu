// Margem de lucro — arredondada para 1 casa decimal
export function calcularMargem(lucroLiquido: number, totalReceitas: number): number {
  if (totalReceitas === 0) return 0;
  return Math.round((lucroLiquido / totalReceitas) * 1000) / 10;
}

// ROI: (lucro / total_pago) * 100
export function calcularROI(lucroLiquido: number, totalPago: number): number {
  if (totalPago === 0) return 0;
  return Math.round((lucroLiquido / totalPago) * 1000) / 10;
}

// Percentuais por empresa — garantir que somam 100%
export function calcularPercentuaisEmpresa(valores: number[]): number[] {
  const total = valores.reduce((a, b) => a + b, 0);
  if (total === 0) return valores.map(() => 0);
  return valores.map((v) => Math.round((v / total) * 1000) / 10);
}
