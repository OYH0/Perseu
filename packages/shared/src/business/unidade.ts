/**
 * Normalização de unidade de medida (#68 / P2) — genérico, multissegmento.
 *
 * Fornecedores escrevem a MESMA unidade de formas diferentes (UN/UND/PC, KG/KILO,
 * CX/CAIXA). Igualdade literal geraria muito falso-positivo. Aqui colapsamos
 * sinônimos a um canônico; a compatibilidade é "mesmo canônico".
 *
 * Regra de segurança: compatível ⇔ MESMO canônico. KG e G são a mesma "categoria"
 * (peso) mas magnitudes diferentes — sem conversão conhecida (futuro), tratá-los
 * como compatíveis daria custo/qtd 1000× errado. Então canônicos diferentes
 * bloqueiam, mesmo na mesma categoria.
 */

// sinônimo (normalizado, sem acento/pontuação, maiúsculo) → canônico
const SINONIMOS: Record<string, string> = {
  UN: 'UN', UND: 'UN', UNID: 'UN', UNIDADE: 'UN', PC: 'UN', PCS: 'UN', PECA: 'UN', PECAS: 'UN',
  KG: 'KG', KGS: 'KG', KILO: 'KG', KILOS: 'KG', QUILO: 'KG',
  G: 'G', GR: 'G', GRS: 'G', GRAMA: 'G', GRAMAS: 'G',
  CX: 'CX', CXA: 'CX', CAIXA: 'CX', CAIXAS: 'CX',
  RL: 'RL', ROLO: 'RL', ROLOS: 'RL',
  LT: 'LT', L: 'LT', LITRO: 'LT', LITROS: 'LT',
  ML: 'ML',
  MT: 'MT', M: 'MT', METRO: 'MT', METROS: 'MT',
  FD: 'FD', FARDO: 'FD', FARDOS: 'FD',
  PCT: 'PCT', PACOTE: 'PCT', PACOTES: 'PCT',
  SC: 'SC', SACO: 'SC', SACA: 'SC', SACOS: 'SC',
  DZ: 'DZ', DUZIA: 'DZ', DUZIAS: 'DZ',
};

const CATEGORIA: Record<string, string> = {
  UN: 'contagem', PCT: 'contagem', FD: 'contagem', SC: 'contagem', DZ: 'contagem', CX: 'embalagem',
  KG: 'peso', G: 'peso',
  LT: 'volume', ML: 'volume',
  MT: 'comprimento', RL: 'comprimento',
};

/** Limpa: sem acento/cedilha (PÇ→PC), sem pontuação, maiúsculo. */
function limpar(u: string | null | undefined): string {
  return (u ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .trim();
}

/** Unidade canônica (UN, KG, CX, …). Desconhecida → ela mesma (limpa). */
export function normalizarUnidade(u: string | null | undefined): string {
  const c = limpar(u);
  if (!c) return '';
  return SINONIMOS[c] ?? c;
}

/** Categoria da unidade (para a mensagem): peso/contagem/volume/comprimento/embalagem/outra. */
export function categoriaUnidade(u: string | null | undefined): string {
  return CATEGORIA[normalizarUnidade(u)] ?? 'outra';
}

/**
 * Unidades compatíveis para aprovar a entrada de estoque. Sem informação em um dos
 * lados → compatível (não bloqueia). Senão, compatível ⇔ mesmo canônico.
 */
export function unidadesCompativeis(notaUnidade: string | null | undefined, produtoUnidade: string | null | undefined): boolean {
  const a = normalizarUnidade(notaUnidade);
  const b = normalizarUnidade(produtoUnidade);
  if (!a || !b) return true; // sem unidade de um dos lados → não há o que conferir
  return a === b;
}
