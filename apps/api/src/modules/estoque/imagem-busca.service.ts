import { gtinValido } from '@perseu/shared';
/**
 * Sugestões de imagem para um produto — duas fontes, com confiabilidade MUITO
 * diferente. A distinção não é detalhe: num caixa, imagem errada é pior que
 * imagem nenhuma, porque o operador toca pela foto e registra o item errado.
 *
 * ── 1. Por CÓDIGO DE BARRAS (GTIN) — exata ──
 * O GTIN identifica o produto do fabricante sem ambiguidade. Consultamos o Open
 * Food Facts e irmãos (Products/Beauty), que são catálogos ABERTOS: sem chave,
 * sem custo, imagens sob licença livre. Cobertura ótima para mercado e
 * conveniência no Brasil; fraca para eletrônicos e vestuário — daí as outras vias.
 *
 * ── 2. Por NOME (Google) — aproximada, e assumida como tal ──
 * Busca textual devolve o que PARECE o produto. "Capa Silicone iPhone 15" tem
 * milhares de imagens diferentes, e nenhuma garantia de ser a certa. Por isso
 * esta via:
 *   - exige a chave do PRÓPRIO cliente (`GOOGLE_CSE_KEY`/`GOOGLE_CSE_CX`), para o
 *     custo e os termos de uso ficarem com quem decidiu usá-la;
 *   - devolve `precisao: 'aproximada'`, e a UI obriga confirmação visual;
 *   - nunca é aplicada automaticamente.
 *
 * ── Regra que vale para as duas ──
 * A URL retornada é apenas CANDIDATA. Nada é gravado como link externo: quem
 * escolhe baixa o arquivo e ele passa a ser servido por nós (ver
 * `baixarImagem`). Link de terceiro morre, muda de conteúdo, e não existe quando
 * o caixa está sem internet — e o PDV agora é offline-first (ADR-020).
 */

export interface Sugestao {
  url: string;
  titulo: string;
  fonte: 'open-food-facts' | 'google';
  /** `exata` = casada por código de barras. `aproximada` = por texto. */
  precisao: 'exata' | 'aproximada';
}

export type ResultadoBusca =
  | { ok: true; sugestoes: Sugestao[] }
  | { ok: false; motivo: string; code: 'sem_credencial' | 'nao_encontrado' | 'falha_fonte' };

const TEMPO_LIMITE = 6000;

async function pegar(url: string): Promise<Response> {
  // Timeout explícito: uma fonte lenta não pode travar o cadastro de produto.
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TEMPO_LIMITE);
  try {
    return await fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': 'Perseu-ERP/1.0' } });
  } finally {
    clearTimeout(t);
  }
}

/** Busca EXATA pelo código de barras nos catálogos abertos. */
export async function buscarPorGtin(gtin: string): Promise<ResultadoBusca> {
  const limpo = gtin.replace(/\D/g, '');
  // Confere o dígito verificador ANTES de consultar. Um código digitado errado
  // tem chance real de existir como OUTRO produto — e aí a busca traria a foto
  // errada com cara de acerto (ver business/gtin.ts).
  if (!gtinValido(limpo)) {
    return { ok: false, code: 'nao_encontrado', motivo: 'Código de barras inválido (dígito verificador não confere).' };
  }

  // Os três catálogos compartilham o mesmo formato; tentamos na ordem de
  // cobertura para o varejo brasileiro.
  const bases = [
    'https://world.openfoodfacts.org/api/v2/product',
    'https://world.openproductsfacts.org/api/v2/product',
    'https://world.openbeautyfacts.org/api/v2/product',
  ];

  for (const base of bases) {
    try {
      const res = await pegar(`${base}/${limpo}.json?fields=product_name,image_url,image_front_url`);
      if (!res.ok) continue;
      const j = (await res.json()) as { status?: number; product?: Record<string, string> };
      if (j.status !== 1 || !j.product) continue;
      const url = j.product['image_front_url'] || j.product['image_url'];
      if (!url) continue;
      return {
        ok: true,
        sugestoes: [{ url, titulo: j.product['product_name'] || limpo, fonte: 'open-food-facts', precisao: 'exata' }],
      };
    } catch {
      // rede fora ou catálogo indisponível: tenta o próximo, sem derrubar nada
    }
  }
  return { ok: false, code: 'nao_encontrado', motivo: 'Código de barras não encontrado nos catálogos abertos.' };
}

/** Busca APROXIMADA por nome. Exige chave do próprio cliente. */
export async function buscarPorNome(nome: string, marca?: string | null): Promise<ResultadoBusca> {
  const key = process.env['GOOGLE_CSE_KEY'];
  const cx = process.env['GOOGLE_CSE_CX'];
  if (!key || !cx) {
    return {
      ok: false,
      code: 'sem_credencial',
      motivo:
        'Busca por nome não configurada. Cadastre GOOGLE_CSE_KEY e GOOGLE_CSE_CX ' +
        '(Google Custom Search) para habilitar — a cota e os termos de uso são da sua conta.',
    };
  }

  const termo = [nome, marca].filter(Boolean).join(' ').trim();
  const url =
    'https://www.googleapis.com/customsearch/v1' +
    `?key=${encodeURIComponent(key)}&cx=${encodeURIComponent(cx)}` +
    `&q=${encodeURIComponent(termo)}&searchType=image&num=6&safe=active&imgSize=medium`;

  try {
    const res = await pegar(url);
    if (!res.ok) {
      // 429 é cota estourada — merece mensagem própria, porque a ação do usuário
      // é diferente (esperar/pagar) da de um erro genérico.
      const motivo = res.status === 429
        ? 'Cota diária da busca por imagem esgotada (100/dia no plano gratuito).'
        : `A busca por nome falhou (HTTP ${res.status}).`;
      return { ok: false, code: 'falha_fonte', motivo };
    }
    const j = (await res.json()) as { items?: { link: string; title: string }[] };
    const itens = j.items ?? [];
    if (itens.length === 0) return { ok: false, code: 'nao_encontrado', motivo: 'Nenhuma imagem encontrada para esse nome.' };
    return {
      ok: true,
      sugestoes: itens.map((i) => ({ url: i.link, titulo: i.title, fonte: 'google', precisao: 'aproximada' })),
    };
  } catch {
    return { ok: false, code: 'falha_fonte', motivo: 'Não foi possível consultar a busca por imagem (sem conexão?).' };
  }
}

/**
 * Baixa uma imagem candidata para virar arquivo NOSSO.
 *
 * Limite de tamanho aplicado ANTES de ler o corpo inteiro: sem isso, uma URL
 * apontando para um arquivo enorme viraria consumo de memória do servidor a
 * pedido de quem chamou.
 */
export async function baixarImagem(url: string, maxBytes = 2 * 1024 * 1024): Promise<{ buf: Buffer; mimetype: string } | null> {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:') return null; // só HTTPS: a imagem vai para uma página nossa
    const res = await pegar(url);
    if (!res.ok) return null;

    const tipo = (res.headers.get('content-type') ?? '').split(';')[0]!.trim();
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(tipo)) return null;

    const tamanho = Number(res.headers.get('content-length') ?? 0);
    if (tamanho > maxBytes) return null;

    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > maxBytes) return null; // servidor pode omitir content-length
    return { buf, mimetype: tipo };
  } catch {
    return null;
  }
}
