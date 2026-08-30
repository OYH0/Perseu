/**
 * Listas de texto que atravessam Postgres e SQLite.
 *
 * O PDV roda em dois bancos (ADR-020): Postgres no servidor da loja e SQLite
 * dentro do PerseuPDV Desktop. O Prisma no SQLite **não aceita lista de
 * primitivo** ("The current connector does not support lists of primitive
 * types"), então `Impressora.formasAutoImprimir` é `String[]` num banco e
 * `String` separada por vírgula no outro.
 *
 * Sem estas duas funções o mesmo código quebraria de um jeito traiçoeiro: em
 * SQLite, `"dinheiro,pix".includes('pix')` é `true` — mas
 * `"cartao_credito".includes('cartao')` também, e `"pix2".includes('pix')`
 * idem. Ou seja, a impressão automática dispararia para forma de pagamento
 * errada, sem erro nenhum no log. `paraLista` normaliza antes de comparar.
 */

/** Aceita o que vier do banco (array no Postgres, texto no SQLite) e devolve lista. */
export function paraLista(v: string[] | string | null | undefined): string[] {
  if (Array.isArray(v)) return v;
  if (typeof v !== 'string') return [];
  return v.split(',').map((x) => x.trim()).filter(Boolean);
}

/** Formata para gravar: array no Postgres, texto no SQLite. */
export function daLista(v: readonly string[], sqlite: boolean): string[] | string {
  return sqlite ? v.join(',') : [...v];
}

/** O PDV está rodando sobre SQLite (modo desktop offline)? */
export function ehSqlite(): boolean {
  return process.env['PDV_BANCO'] === 'sqlite';
}
