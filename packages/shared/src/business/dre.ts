/**
 * DRE gerencial (Demonstração do Resultado) — lógica pura, testável.
 *
 * Estrutura (regime de COMPETÊNCIA):
 *   Receita Bruta
 *   (-) Devoluções
 *   (-) Impostos
 *   = Receita Líquida
 *   (-) CMV  (custo médio das SAÍDAS de estoque — não "Compras do período")
 *   = Lucro Bruto
 *   (-) Despesas Operacionais
 *   = EBITDA Operacional
 *   (-) Despesas Financeiras
 *   = Resultado Líquido
 *
 * Princípio do CMV: o custo da mercadoria é reconhecido quando ela SAI do estoque
 * (venda), pelo custo médio (snapshot da movimentação), e NÃO quando é comprada.
 * Por isso despesas de COMPRA de mercadoria (que viram entrada de estoque) são
 * EXCLUÍDAS das linhas de despesa do DRE — seu custo entra via CMV ao vender.
 * Sem isso haveria distorção: comprar agora e vender depois jogaria o custo no
 * período errado (ou dupla contagem quando se compra e vende no mesmo mês).
 */

export type GrupoDespesaDRE = 'compra' | 'imposto' | 'financeira' | 'operacional';

/** minúsculas + sem acentos, p/ casar palavra-chave de categoria white-label. */
function norm(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

// Aquisição de mercadoria/insumo → custo via CMV (fora das linhas de despesa).
const PALAVRAS_COMPRA = ['mercadoria', 'revenda', 'materia prima', 'materia-prima', 'insumo'];
const PALAVRAS_IMPOSTO = ['imposto', 'tributo', 'icms', 'iss', 'pis', 'cofins', 'irpj', 'csll', 'simples nacional', 'darf'];
const PALAVRAS_FINANCEIRA = ['juros', 'multa', 'iof', 'tarifa', 'bancari', 'emprestimo', 'financiamento', 'antecipa', 'encargo financ', 'agio'];

/**
 * Classifica uma despesa em um grupo do DRE.
 * - `temDocumentoCompra` (despesa nascida de NF de compra) → sempre 'compra'.
 * - categoria exatamente "Compras" (constante da compra-motor) → 'compra'.
 * - senão, por palavra-chave em categoria/subcategoria; default = 'operacional'.
 */
export function classificarDespesaDRE(
  categoria: string,
  subcategoria?: string | null,
  temDocumentoCompra = false,
): GrupoDespesaDRE {
  if (temDocumentoCompra) return 'compra';
  const cat = norm(categoria);
  if (cat === 'compras' || cat === 'compra') return 'compra';
  const alvo = `${cat} ${subcategoria ? norm(subcategoria) : ''}`;
  if (PALAVRAS_COMPRA.some((p) => alvo.includes(p))) return 'compra';
  if (PALAVRAS_IMPOSTO.some((p) => alvo.includes(p))) return 'imposto';
  if (PALAVRAS_FINANCEIRA.some((p) => alvo.includes(p))) return 'financeira';
  return 'operacional';
}

export interface InsumosDRE {
  receitaBruta: number; // Σ receitas com valor > 0
  devolucoes: number; // Σ |receitas com valor < 0| (positivo)
  impostos: number; // Σ despesas do grupo 'imposto'
  cmv: number; // saídas de venda − entradas de devolução (custo médio)
  despesasOperacionais: number; // Σ despesas do grupo 'operacional'
  despesasFinanceiras: number; // Σ despesas do grupo 'financeira'
}

export interface LinhaDRE {
  chave: string;
  label: string;
  valor: number; // já com sinal: deduções vêm negativas
  tipo: 'receita' | 'deducao' | 'subtotal' | 'resultado';
  margemPct?: number; // % sobre Receita Líquida (apenas subtotais/resultado)
}

export interface ResultadoDRE {
  receitaBruta: number;
  devolucoes: number;
  impostos: number;
  receitaLiquida: number;
  cmv: number;
  lucroBruto: number;
  despesasOperacionais: number;
  ebitda: number;
  despesasFinanceiras: number;
  resultadoLiquido: number;
  margemBrutaPct: number;
  margemEbitdaPct: number;
  margemLiquidaPct: number;
  linhas: LinhaDRE[];
}

const r2 = (n: number): number => Math.round(n * 100) / 100;
/** % com 1 casa; base 0 → 0. */
const pct = (parte: number, base: number): number => (base === 0 ? 0 : Math.round((parte / base) * 1000) / 10);

/** Monta o cascateamento do DRE a partir dos insumos agregados. */
export function montarDRE(i: InsumosDRE): ResultadoDRE {
  const receitaBruta = r2(i.receitaBruta);
  const devolucoes = r2(i.devolucoes);
  const impostos = r2(i.impostos);
  const receitaLiquida = r2(receitaBruta - devolucoes - impostos);
  const cmv = r2(i.cmv);
  const lucroBruto = r2(receitaLiquida - cmv);
  const despesasOperacionais = r2(i.despesasOperacionais);
  const ebitda = r2(lucroBruto - despesasOperacionais);
  const despesasFinanceiras = r2(i.despesasFinanceiras);
  const resultadoLiquido = r2(ebitda - despesasFinanceiras);

  const margemBrutaPct = pct(lucroBruto, receitaLiquida);
  const margemEbitdaPct = pct(ebitda, receitaLiquida);
  const margemLiquidaPct = pct(resultadoLiquido, receitaLiquida);

  const linhas: LinhaDRE[] = [
    { chave: 'receitaBruta', label: 'Receita Bruta', valor: receitaBruta, tipo: 'receita' },
    { chave: 'devolucoes', label: '(-) Devoluções', valor: -devolucoes, tipo: 'deducao' },
    { chave: 'impostos', label: '(-) Impostos', valor: -impostos, tipo: 'deducao' },
    { chave: 'receitaLiquida', label: '= Receita Líquida', valor: receitaLiquida, tipo: 'subtotal' },
    { chave: 'cmv', label: '(-) CMV (custo médio das saídas)', valor: -cmv, tipo: 'deducao' },
    { chave: 'lucroBruto', label: '= Lucro Bruto', valor: lucroBruto, tipo: 'subtotal', margemPct: margemBrutaPct },
    { chave: 'despesasOperacionais', label: '(-) Despesas Operacionais', valor: -despesasOperacionais, tipo: 'deducao' },
    { chave: 'ebitda', label: '= EBITDA Operacional', valor: ebitda, tipo: 'subtotal', margemPct: margemEbitdaPct },
    { chave: 'despesasFinanceiras', label: '(-) Despesas Financeiras', valor: -despesasFinanceiras, tipo: 'deducao' },
    { chave: 'resultadoLiquido', label: '= Resultado Líquido', valor: resultadoLiquido, tipo: 'resultado', margemPct: margemLiquidaPct },
  ];

  return {
    receitaBruta, devolucoes, impostos, receitaLiquida, cmv, lucroBruto,
    despesasOperacionais, ebitda, despesasFinanceiras, resultadoLiquido,
    margemBrutaPct, margemEbitdaPct, margemLiquidaPct, linhas,
  };
}
