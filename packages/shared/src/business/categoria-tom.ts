/**
 * Cores para categorias que o produto não conhece de antemão.
 *
 * O sistema é white-label: as categorias são cadastradas pelo CLIENTE, ou vêm do
 * template de setor (`provisioning.service.ts`). Nenhuma tela pode ter a lista
 * escrita dentro dela — e era exatamente o que acontecia. Os mapas de cor da web
 * conheciam 'Fixas', 'Insumos', 'Variáveis' e 'Retiradas': o vocabulário da
 * churrascaria de origem. O provisionador cria 'Fixas', 'Fornecedores',
 * 'Impostos', 'Folha', 'Marketing'. Num grupo novo, portanto, QUATRO das cinco
 * categorias caíam no mesmo fallback — e o donut de despesas saía com fatias da
 * mesma cor, impossível de ler.
 *
 * ── Por que por lista e não por nome ──
 *
 * A primeira tentativa foi hash do nome. Não serve: com 6 tons e 5 categorias a
 * colisão é a regra, não a exceção — um vocabulário de ótica ('Armações',
 * 'Lentes', 'Aluguel', 'Comissões') caiu inteiro na MESMA cor, reproduzindo o
 * bug que o helper existia para corrigir. O que precisa ser distinto não é a cor
 * de um nome isolado: são as categorias mostradas JUNTAS. Isso é propriedade do
 * conjunto, então a atribuição recebe o conjunto.
 *
 * A ordem alfabética (e não a ordem de chegada) é o que mantém a cor estável: a
 * lista costuma vir ordenada por valor, que muda a cada período — sem o sort, a
 * mesma categoria trocaria de cor de um mês para o outro.
 *
 * Não substitui `corHex` cadastrada pelo grupo: se o cliente escolheu uma cor,
 * ela vence. Isto é o padrão para quem não escolheu.
 */

/** Tons semânticos que existem nos dois fronts (`tokens.css` e `theme.ts`). */
export const TONS_CATEGORIA = ['violet', 'success', 'info', 'warning', 'danger', 'accent'] as const;
export type TomCategoria = (typeof TONS_CATEGORIA)[number];

const chaveDe = (nome: string) => nome.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/**
 * Distribui os tons entre as categorias exibidas juntas.
 *
 * Estável para o mesmo conjunto, independente da ordem em que ele chega. Acima
 * de 6 categorias os tons se repetem — inevitável com uma paleta semântica, e
 * ainda assim melhor que hoje, porque a repetição fica espalhada em vez de
 * concentrada num único fallback.
 */
export function tonsPorCategoria(nomes: readonly string[]): Map<string, TomCategoria> {
  const vistos = new Set<string>();
  const unicos: string[] = [];
  for (const n of nomes) {
    const k = chaveDe(n);
    if (k && !vistos.has(k)) { vistos.add(k); unicos.push(k); }
  }
  unicos.sort();

  const mapa = new Map<string, TomCategoria>();
  unicos.forEach((k, i) => mapa.set(k, TONS_CATEGORIA[i % TONS_CATEGORIA.length]!));
  return mapa;
}

/** Lê o mapa de `tonsPorCategoria` tolerando caixa/acento. Fora do conjunto → 'accent'. */
export function tomDe(mapa: Map<string, TomCategoria>, nome: string): TomCategoria {
  return mapa.get(chaveDe(nome)) ?? 'accent';
}
