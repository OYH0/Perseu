import { formatarMoeda } from '../formatters/moeda';

/** Formas de pagamento aceitas no lançamento financeiro. */
export const FORMAS_PAGAMENTO = ['PIX', 'Dinheiro', 'Cartão débito', 'Cartão crédito', 'Boleto', 'Transferência'] as const;
export type FormaPagamento = (typeof FORMAS_PAGAMENTO)[number];

/**
 * Sugestões de subcategoria para o lançamento manual.
 *
 * Só entram itens que valem para QUALQUER ramo. A lista de Insumos era o
 * mercado de uma churrascaria — 'Carnes', 'Frangos', 'Carvão', 'Hortifruti' —
 * oferecida a todo tenant do produto white-label, inclusive a uma loja de
 * celulares. Vocabulário de segmento é do CLIENTE: quem quiser 'Carnes' cadastra
 * como categoria do grupo, que é onde essa informação pertence.
 */
export const SUBCATEGORIAS_PADRAO: Record<string, string[]> = {
  Fixas: ['Aluguel', 'Energia', 'Água', 'Internet', 'Contabilidade', 'Sistema', 'Salários'],
  Variáveis: ['Frete', 'Manutenção', 'Combustível', 'Comissões', 'Eventos'],
  Fornecedores: ['Mercadoria para revenda', 'Matéria-prima', 'Embalagens', 'Serviços de terceiros'],
  Impostos: ['Simples Nacional', 'ICMS', 'ISS', 'INSS', 'FGTS'],
};

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Valor efetivamente pago = original + juros + multa − desconto (nunca negativo). */
export function calcularValorPago(valor: number, juros = 0, multa = 0, desconto = 0): number {
  return Math.max(0, r2(valor + juros + multa - desconto));
}

/**
 * Situação de uma conta a partir do principal já pago/recebido (pagamentos parciais).
 * Pendente (nada) → Parcial (parte) → Pago (>= valor original). Tolerância p/ centavos.
 */
export function statusPorPagamento(valorOriginal: number, totalPrincipalPago: number): 'Pendente' | 'Parcial' | 'Pago' {
  if (totalPrincipalPago <= 0.0049) return 'Pendente';
  if (totalPrincipalPago + 0.0049 >= valorOriginal) return 'Pago';
  return 'Parcial';
}

/** Saldo ainda em aberto (nunca negativo). */
export function saldoPendente(valorOriginal: number, totalPrincipalPago: number): number {
  return Math.max(0, r2(valorOriginal - totalPrincipalPago));
}

export interface ParcelaGerada {
  numero: number;
  total: number;
  valor: number;
  dataVencimento: string; // 'YYYY-MM-DD'
}

/**
 * Gera N parcelas de um valor total, com vencimento mensal a partir de `dataBase`
 * (preservando o dia). O resíduo de arredondamento vai na ÚLTIMA parcela, de modo
 * que a soma das parcelas seja exatamente o valor total.
 */
export function gerarParcelas(valorTotal: number, n: number, dataBase: string): ParcelaGerada[] {
  if (n < 1) throw new Error('Número de parcelas inválido');
  const [ano, mes, dia] = dataBase.split('-').map(Number);
  const base = Math.floor((valorTotal / n) * 100) / 100;
  const parcelas: ParcelaGerada[] = [];
  let acumulado = 0;
  for (let i = 1; i <= n; i++) {
    const valor = i === n ? r2(valorTotal - acumulado) : base;
    acumulado = r2(acumulado + valor);
    const d = new Date(ano!, mes! - 1 + (i - 1), dia!); // overflow de mês é tratado pelo Date
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    parcelas.push({ numero: i, total: n, valor, dataVencimento: iso });
  }
  return parcelas;
}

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
