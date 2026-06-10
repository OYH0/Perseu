/**
 * Spec §20.3: "Exibindo N-M de X registros"
 * - Zero registros: "Nenhum registro"
 * - Singular para 1 registro
 */
export function formatarPaginacao(page: number, pageSize: number, total: number): string {
  if (total <= 0) return 'Nenhum registro';

  const inicio = (page - 1) * pageSize + 1;
  const fim = Math.min(page * pageSize, total);
  const palavra = total === 1 ? 'registro' : 'registros';

  return `Exibindo ${inicio}-${fim} de ${total} ${palavra}`;
}
