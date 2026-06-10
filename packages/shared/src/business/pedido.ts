import type { StatusPedido } from '../types/pedido';
import { TRANSICOES_VALIDAS } from '../types/pedido';

export function transicaoValida(atual: StatusPedido, proximo: StatusPedido): boolean {
  return TRANSICOES_VALIDAS[atual].includes(proximo);
}

export function gerarNumeroPedido(data: Date, sequencial: number): string {
  const ano = data.getFullYear();
  const mes = String(data.getMonth() + 1).padStart(2, '0');
  const seq = String(sequencial).padStart(5, '0');
  return `ORD-${ano}${mes}-${seq}`;
}
