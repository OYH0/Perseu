/**
 * Extratores de documento de compra (#68 / ADR-016).
 *
 * Seam plugável (mesma filosofia do gateway de pagamento: estrutura agora, IA depois):
 *   - XML de NF-e → determinístico, sem IA, já disponível.
 *   - PDF / imagem / foto / WhatsApp → IA (OCR + LLM), atrás da mesma interface.
 *
 * O resto do motor (matching, cascata) não sabe de onde o documento veio: depende
 * apenas de `ExtracaoDocumento`.
 */
import { parseNFeXml, type NFeParcela } from '@churrascaria/shared';

export interface ExtracaoItem {
  descricaoNota: string;
  codigoFornecedor: string | null;
  gtin: string | null;
  ncm: string | null;
  quantidade: number;
  unidade: string | null;
  valorUnitario: number;
  valorTotal: number;    // bruto (vProd)
  desconto: number;      // vDesc do item
  valorLiquido: number;  // vProd − vDesc
}

export interface ExtracaoDocumento {
  origem: 'xml' | 'imagem' | 'pdf' | 'manual' | 'whatsapp';
  fornecedorNome: string | null;
  fornecedorCnpj: string | null;
  numeroNota: string | null;
  chaveNfe: string | null;
  serie: string | null;
  dataEmissao: Date | null;
  valorTotal: number | null;   // líquido (vNF) — é o que vira conta a pagar
  valorBruto: number | null;   // Σ itens antes do desconto
  desconto: number | null;     // desconto total da nota
  frete: number;               // vFrete
  outras: number;              // outras despesas acessórias (vOutro)
  condicaoPagamento: string | null;
  parcelas: NFeParcela[];
  itens: ExtracaoItem[];
  /**
   * NF que refere outro documento (<NFref>) ou sem pagamento (tPag=90) — em geral
   * derivada de cupom fiscal, com risco de duplicar a conta a pagar. É propriedade
   * do DOCUMENTO, não do formato: por isso vive aqui, e não numa regex sobre o XML
   * lá no preview (que agora também atende extração por IA).
   */
  derivadoDeCupom: boolean;
  bruto: unknown; // payload original (auditoria / reprocesso)
}

export class ExtracaoError extends Error {
  constructor(public statusCode: number, message: string, public code: string) { super(message); }
}

/** Extrai um documento a partir do XML de NF-e (modelo 55). */
export function extrairDeXml(xml: string): ExtracaoDocumento {
  const nfe = parseNFeXml(xml);
  if (!nfe) throw new ExtracaoError(422, 'XML não reconhecido como NF-e.', 'xml_invalido');
  if (nfe.itens.length === 0) throw new ExtracaoError(422, 'NF-e sem itens legíveis.', 'sem_itens');

  return {
    origem: 'xml',
    fornecedorNome: nfe.emitenteNome,
    fornecedorCnpj: nfe.emitenteCnpj,
    numeroNota: nfe.numero,
    chaveNfe: nfe.chave,
    serie: nfe.serie,
    dataEmissao: nfe.dataEmissao ? new Date(`${nfe.dataEmissao}T12:00:00`) : null,
    valorTotal: nfe.valorTotal,
    valorBruto: nfe.valorBruto,
    desconto: nfe.desconto,
    frete: nfe.frete,
    outras: nfe.outras,
    condicaoPagamento: nfe.parcelas.length > 1 ? `${nfe.parcelas.length}x (duplicatas)` : null,
    derivadoDeCupom: /<(?:[\w-]+:)?NFref\b/i.test(xml) || /<(?:[\w-]+:)?tPag>\s*90\s*</i.test(xml),
    parcelas: nfe.parcelas,
    itens: nfe.itens.map((i) => ({
      descricaoNota: i.descricao,
      codigoFornecedor: i.codigoFornecedor,
      gtin: i.gtin,
      ncm: i.ncm,
      quantidade: i.quantidade,
      unidade: i.unidade,
      valorUnitario: i.valorUnitario,
      valorTotal: i.valorTotal,
      desconto: i.desconto,
      valorLiquido: i.valorLiquido,
    })),
    bruto: nfe,
  };
}

/* A extração por IA (NFS-e, foto) vive em `ia-extrator.ts` — este arquivo fica com
   o contrato e o caminho determinístico, sem depender do SDK do modelo. */
