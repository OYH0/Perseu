/**
 * Centro de custo HIERÁRQUICO — lógica pura, testável.
 *
 * Monta a árvore a partir de uma lista plana (id/paiId), resolve o conjunto de um
 * nó + descendentes (para filtrar lançamentos com rollup) e agrega valores por nó
 * acumulando nos pais (DRE/Dashboard por centro).
 */

export interface CentroBase {
  id: string;
  paiId?: string | null;
  nome: string;
  codigo?: string | null;
  ativo?: boolean;
  ordem?: number;
}

export interface CentroArvore<T extends CentroBase = CentroBase> {
  centro: T;
  filhos: CentroArvore<T>[];
  nivel: number;
}

/** Monta a floresta (raízes = paiId null/ausente ou pai inexistente). Ordena por ordem→nome. */
export function montarArvoreCentros<T extends CentroBase>(centros: T[]): CentroArvore<T>[] {
  const porPai = new Map<string | null, T[]>();
  const ids = new Set(centros.map((c) => c.id));
  for (const c of centros) {
    // pai inexistente vira raiz (defensivo contra dados órfãos)
    const chave = c.paiId && ids.has(c.paiId) ? c.paiId : null;
    const arr = porPai.get(chave) ?? [];
    arr.push(c);
    porPai.set(chave, arr);
  }
  const ordenar = (a: T, b: T) => (a.ordem ?? 0) - (b.ordem ?? 0) || a.nome.localeCompare(b.nome);
  const construir = (paiId: string | null, nivel: number): CentroArvore<T>[] =>
    (porPai.get(paiId) ?? []).sort(ordenar).map((centro) => ({
      centro,
      nivel,
      filhos: construir(centro.id, nivel + 1),
    }));
  return construir(null, 0);
}

/** Conjunto { id ∪ descendentes } — usado para filtrar lançamentos de um centro com rollup. */
export function idsComDescendentes(raizId: string, centros: CentroBase[]): string[] {
  const filhosPorPai = new Map<string, string[]>();
  for (const c of centros) {
    if (!c.paiId) continue;
    const arr = filhosPorPai.get(c.paiId) ?? [];
    arr.push(c.id);
    filhosPorPai.set(c.paiId, arr);
  }
  const out: string[] = [];
  const visitar = (id: string) => {
    out.push(id);
    for (const f of filhosPorPai.get(id) ?? []) visitar(f);
  };
  visitar(raizId);
  return out;
}

export interface RollupCentro<T extends CentroBase = CentroBase> {
  centro: T;
  nivel: number;
  proprio: { despesas: number; receitas: number }; // só os lançamentos do próprio nó
  total: { despesas: number; receitas: number }; // próprio + descendentes (rollup)
  saldo: number; // total.receitas − total.despesas
  filhos: RollupCentro<T>[];
}

const r2 = (n: number): number => Math.round(n * 100) / 100;

/**
 * Agrega valores por centro acumulando nos pais. `valores` mapeia centroId →
 * { despesas, receitas } (apenas o próprio nó). Retorna a árvore com totais rolados.
 * Lançamentos sem centro (id não presente na árvore) ficam fora — trate-os à parte.
 */
export function rollupCentros<T extends CentroBase>(
  centros: T[],
  valores: Map<string, { despesas: number; receitas: number }>,
): RollupCentro<T>[] {
  const arvore = montarArvoreCentros(centros);
  const construir = (no: CentroArvore<T>): RollupCentro<T> => {
    const proprioRaw = valores.get(no.centro.id) ?? { despesas: 0, receitas: 0 };
    const filhos = no.filhos.map(construir);
    const total = filhos.reduce(
      (acc, f) => ({ despesas: acc.despesas + f.total.despesas, receitas: acc.receitas + f.total.receitas }),
      { despesas: proprioRaw.despesas, receitas: proprioRaw.receitas },
    );
    return {
      centro: no.centro,
      nivel: no.nivel,
      proprio: { despesas: r2(proprioRaw.despesas), receitas: r2(proprioRaw.receitas) },
      total: { despesas: r2(total.despesas), receitas: r2(total.receitas) },
      saldo: r2(total.receitas - total.despesas),
      filhos,
    };
  };
  return arvore.map(construir);
}

/**
 * Valida que mover `id` para baixo de `novoPaiId` não cria ciclo (o novo pai não pode
 * ser o próprio nó nem um de seus descendentes). Retorna true se o movimento é seguro.
 */
export function movimentoValido(id: string, novoPaiId: string | null, centros: CentroBase[]): boolean {
  if (!novoPaiId) return true; // virar raiz é sempre seguro
  if (novoPaiId === id) return false;
  return !idsComDescendentes(id, centros).includes(novoPaiId);
}
