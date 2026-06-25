/**
 * Parser de XML de NF-e (#68 / ADR-016) — extração DETERMINÍSTICA, sem IA.
 *
 * O XML da NF-e (modelo 55) é estruturado e padronizado pela SEFAZ: traz emitente,
 * número, valor, itens e as duplicatas (parcelas/vencimentos). É de longe o insumo
 * mais comum e confiável que um fornecedor brasileiro envia — então é o primeiro
 * extrator do motor de Compras. PDF/imagem/foto entram depois, atrás do mesmo seam.
 *
 * Implementação sem dependência externa: extração tolerante a namespaces (nfe:, ns:)
 * por tag local. Não valida assinatura — assume XML de NF-e autorizada.
 */

export interface NFeItem {
  descricao: string;
  codigoFornecedor: string | null; // cProd — código no catálogo do fornecedor
  gtin: string | null;             // cEAN — código de barras EAN/GTIN
  ncm: string | null;
  quantidade: number;
  unidade: string | null;
  valorUnitario: number;
  valorTotal: number;    // vProd — valor BRUTO do item (antes do desconto)
  desconto: number;      // vDesc — desconto do item (0 se ausente)
  valorLiquido: number;  // vProd − vDesc — é o que de fato compõe o total da nota
}

export interface NFeParcela {
  numero: string;
  vencimento: string | null; // ISO yyyy-mm-dd
  valor: number;
}

export interface NFeDocumento {
  chave: string | null;
  numero: string | null;
  serie: string | null;
  dataEmissao: string | null; // ISO
  emitenteNome: string | null;
  emitenteCnpj: string | null; // só dígitos
  valorTotal: number | null;   // vNF — total LÍQUIDO da nota (já com desconto/frete)
  valorBruto: number | null;   // Σ vProd dos itens (antes do desconto)
  desconto: number | null;     // vDesc total da nota
  frete: number;               // vFrete (0 se ausente)
  outras: number;              // vOutro — outras despesas acessórias (0 se ausente)
  itens: NFeItem[];
  parcelas: NFeParcela[];
}

/** Remove o prefixo de namespace de um nome de tag (nfe:emit → emit). */
function tagLocal(tag: string): string {
  const i = tag.indexOf(':');
  return i >= 0 ? tag.slice(i + 1) : tag;
}

/** Conteúdo do PRIMEIRO elemento <tag>…</tag> (qualquer namespace) dentro de `xml`. */
function pegar(xml: string, tag: string): string | null {
  const re = new RegExp(`<(?:[\\w-]+:)?${tag}\\b[^>]*>([\\s\\S]*?)</(?:[\\w-]+:)?${tag}>`, 'i');
  const m = re.exec(xml);
  return m ? m[1]!.trim() : null;
}

/** Todos os blocos <tag>…</tag> (para repetições: det, dup). */
function pegarTodos(xml: string, tag: string): string[] {
  const re = new RegExp(`<(?:[\\w-]+:)?${tag}\\b[^>]*>([\\s\\S]*?)</(?:[\\w-]+:)?${tag}>`, 'gi');
  const out: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) !== null) out.push(m[1]!);
  return out;
}

function num(s: string | null): number {
  if (!s) return 0;
  const n = Number(s.replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
}

/** Arredonda para 2 casas (centavo). */
const r2 = (n: number): number => Math.round(n * 100) / 100;

function soDigitos(s: string | null): string | null {
  if (!s) return null;
  const d = s.replace(/\D/g, '');
  return d.length ? d : null;
}

/** GTIN só vale se for numérico (8/12/13/14 díg.); a NF-e usa "SEM GTIN" quando não há. */
function gtinValido(s: string | null): string | null {
  if (!s) return null;
  const d = s.trim();
  if (!/^\d{8}$|^\d{12,14}$/.test(d)) return null;
  return d;
}

/** Extrai a chave do atributo Id="NFe35..." do elemento infNFe. */
function extrairChave(xml: string): string | null {
  const m = /<(?:[\w-]+:)?infNFe\b[^>]*\bId="(?:NFe)?(\d{44})"/i.exec(xml);
  return m ? m[1]! : null;
}

/** dhEmi vem como ISO com fuso (2026-06-13T10:00:00-03:00); dEmi (antigo) só data. */
function dataEmissaoIso(infNfe: string): string | null {
  const dh = pegar(infNfe, 'dhEmi') ?? pegar(infNfe, 'dEmi');
  if (!dh) return null;
  return dh.slice(0, 10);
}

/**
 * Faz o parse do XML da NF-e. Retorna null se não parecer um XML de NF-e
 * (sem o bloco infNFe). Tolera o XML envelopado em nfeProc / soap.
 */
export function parseNFeXml(xml: string): NFeDocumento | null {
  if (!xml || !/infNFe/i.test(xml)) return null;

  const chave = extrairChave(xml);

  // Bloco infNFe (núcleo) — se não achar o fechamento, usa o XML todo.
  const infNfe =
    /<(?:[\w-]+:)?infNFe\b[\s\S]*?<\/(?:[\w-]+:)?infNFe>/i.exec(xml)?.[0] ?? xml;

  const ide = /<(?:[\w-]+:)?ide\b[\s\S]*?<\/(?:[\w-]+:)?ide>/i.exec(infNfe)?.[0] ?? '';
  const emit = /<(?:[\w-]+:)?emit\b[\s\S]*?<\/(?:[\w-]+:)?emit>/i.exec(infNfe)?.[0] ?? '';
  const total = /<(?:[\w-]+:)?total\b[\s\S]*?<\/(?:[\w-]+:)?total>/i.exec(infNfe)?.[0] ?? '';
  const cobr = /<(?:[\w-]+:)?cobr\b[\s\S]*?<\/(?:[\w-]+:)?cobr>/i.exec(infNfe)?.[0] ?? '';

  // Itens (det) — cada um tem um sub-bloco <prod>
  const itens: NFeItem[] = pegarTodos(infNfe, 'det').map((det) => {
    const prod = /<(?:[\w-]+:)?prod\b[\s\S]*?<\/(?:[\w-]+:)?prod>/i.exec(det)?.[0] ?? det;
    const vProd = num(pegar(prod, 'vProd'));
    // vDesc fica em <prod> (desconto do item). Sem ele, desconto = 0.
    const vDesc = num(pegar(prod, 'vDesc'));
    return {
      descricao: (pegar(prod, 'xProd') ?? '').trim(),
      codigoFornecedor: pegar(prod, 'cProd'),
      gtin: gtinValido(pegar(prod, 'cEAN') ?? pegar(prod, 'cEANTrib')),
      ncm: pegar(prod, 'NCM'),
      quantidade: num(pegar(prod, 'qCom') ?? pegar(prod, 'qTrib')),
      unidade: pegar(prod, 'uCom') ?? pegar(prod, 'uTrib'),
      valorUnitario: num(pegar(prod, 'vUnCom') ?? pegar(prod, 'vUnTrib')),
      valorTotal: vProd,
      desconto: vDesc,
      valorLiquido: r2(vProd - vDesc),
    };
  }).filter((i) => i.descricao.length > 0);

  // Duplicatas (parcelas)
  const parcelas: NFeParcela[] = pegarTodos(cobr, 'dup').map((dup) => ({
    numero: (pegar(dup, 'nDup') ?? '').trim(),
    vencimento: pegar(dup, 'dVenc'),
    valor: num(pegar(dup, 'vDup')),
  }));

  const valorBruto = r2(itens.reduce((s, i) => s + i.valorTotal, 0)) || null;
  // desconto: prioriza o vDesc do total (ICMSTot); senão soma o desconto dos itens.
  const descontoTotal = num(pegar(total, 'vDesc')) || r2(itens.reduce((s, i) => s + i.desconto, 0));
  const valorTotal = num(pegar(total, 'vNF')) || itens.reduce((s, i) => s + i.valorLiquido, 0) || null;

  return {
    chave,
    numero: pegar(ide, 'nNF'),
    serie: pegar(ide, 'serie'),
    dataEmissao: dataEmissaoIso(infNfe),
    emitenteNome: pegar(emit, 'xNome'),
    emitenteCnpj: soDigitos(pegar(emit, 'CNPJ')),
    valorTotal,
    valorBruto,
    desconto: descontoTotal || null,
    frete: num(pegar(total, 'vFrete')),
    outras: num(pegar(total, 'vOutro')),
    itens,
    parcelas,
  };
}

export interface ConferenciaParcelas {
  ok: boolean;          // Σ duplicatas bate com vNF (dentro da tolerância)?
  soma: number;         // Σ vDup
  diferenca: number;    // soma − vNF (positivo = parcelas a mais; negativo = falta)
  aplicavel: boolean;   // havia parcelas e vNF para conferir?
}

/**
 * Reconcilia Σ das duplicatas (vDup) com o total da nota (vNF). A SEFAZ exige que
 * o somatório das duplicatas seja igual ao vNF; se divergir, ou perdemos um <dup>
 * no parse, ou o emissor está inconsistente — em ambos os casos NÃO se deve confiar
 * cegamente nas parcelas extraídas.
 *
 * Sem parcelas (à vista) ou sem vNF → não há o que conferir (`aplicavel: false`).
 * Tolerância de 1 centavo por parcela para absorver arredondamento de rateio do emissor
 * (ex.: 100,00 / 3 = 33,33 + 33,33 + 33,34).
 */
export function conferirParcelas(
  parcelas: Pick<NFeParcela, 'valor'>[],
  valorTotal: number | null,
): ConferenciaParcelas {
  const soma = r2(parcelas.reduce((s, p) => s + p.valor, 0));
  if (parcelas.length === 0 || valorTotal == null) {
    return { ok: true, soma, diferenca: 0, aplicavel: false };
  }
  const diferenca = r2(soma - valorTotal);
  const tolerancia = Math.max(0.01, parcelas.length * 0.01);
  return { ok: Math.abs(diferenca) <= tolerancia, soma, diferenca, aplicavel: true };
}

// silencia o noUnusedLocals do helper exposto p/ futuros extratores
export { tagLocal };
