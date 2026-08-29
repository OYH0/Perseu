/**
 * Onde o gráfico anual começa, e que fatia dele o celular mostra.
 *
 * O gráfico é do ano corrente (Jan→Dez). Para uma empresa cadastrada em agosto,
 * isso rendia sete barras de zero à esquerda e os dados espremidos na direita —
 * o eixo dizia "o ano inteiro", mas metade dele é um período em que a empresa
 * não existia. A primeira barra passa a ser o mês de início; quando o ano vira,
 * volta naturalmente a janeiro, sem caso especial.
 */

/**
 * Índice (0-11) do primeiro mês a exibir.
 *
 * @param ano        ano exibido no gráfico
 * @param criadaEm   criação da empresa (a mais antiga, em visão consolidada)
 * @param comDado    índices de mês que têm movimento no ano exibido
 *
 * Regras, em ordem:
 * 1. Empresa criada em ano anterior → janeiro. É o "quando virar o ano fica normal".
 * 2. Criada no ano exibido → o mês da criação.
 * 3. **Movimento antes da criação vence sempre.** Histórico importado e seed de
 *    demonstração gravam lançamentos anteriores ao cadastro da empresa; recortar
 *    por data de criação esconderia dado real, que é pior que a barra vazia que
 *    este helper existe para eliminar. Na dúvida, mostra.
 */
export function mesInicialDoGrafico(ano: number, criadaEm: Date | null | undefined, comDado: readonly number[] = []): number {
  let inicio = 0;
  if (criadaEm && criadaEm.getFullYear() === ano) inicio = criadaEm.getMonth();
  else if (criadaEm && criadaEm.getFullYear() > ano) inicio = 0; // ano anterior à empresa: nada a esconder

  const primeiroComDado = comDado.length ? Math.min(...comDado) : -1;
  if (primeiroComDado >= 0) inicio = Math.min(inicio, primeiroComDado);

  return Math.min(Math.max(inicio, 0), 11);
}

/**
 * Semestre civil que contém o mês: [0,5] de janeiro a junho, [6,11] de julho a
 * dezembro. É o recorte do celular — seis barras cabem numa tela estreita sem
 * virar risco, e o corte é o mesmo todo ano, então a leitura não muda de forma
 * conforme o mês (uma janela móvel de 6 meses trocaria de eixo a cada carga).
 */
export function limitesDoSemestre(mes: number): { inicio: number; fim: number } {
  return mes < 6 ? { inicio: 0, fim: 5 } : { inicio: 6, fim: 11 };
}
