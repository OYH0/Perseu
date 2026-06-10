import { formatarMoeda } from '../formatters/moeda';

export interface BannerAtrasadas {
  visivel: boolean;
  titulo: string;
  fornecedoresTexto: string;
  valorFormatado: string;
}

/**
 * Spec §4.2: banner amarelo/laranja quando existem despesas atrasadas
 * Lista os 3 primeiros fornecedores e agrupa o restante como "e mais N".
 */
export function formatarBannerAtrasadas(
  fornecedores: string[],
  totalDespesas: number,
  valorTotal: number,
): BannerAtrasadas {
  if (totalDespesas <= 0) {
    return { visivel: false, titulo: '', fornecedoresTexto: '', valorFormatado: '' };
  }

  const titulo =
    totalDespesas === 1
      ? '1 despesa atrasada de meses anteriores'
      : `${totalDespesas} despesas atrasadas de meses anteriores`;

  const PRIMEIROS = 3;
  const visiveis = fornecedores.slice(0, PRIMEIROS);
  const restante = fornecedores.length - visiveis.length;

  const fornecedoresTexto =
    restante > 0 ? `${visiveis.join(', ')}, e mais ${restante}` : visiveis.join(', ');

  return {
    visivel: true,
    titulo,
    fornecedoresTexto,
    valorFormatado: formatarMoeda(valorTotal),
  };
}
