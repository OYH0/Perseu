/**
 * Extração de documento de compra por IA — NFS-e e foto (ADR-016, fase 4).
 *
 * É o ÚLTIMO recurso da ordem de entradas, e de propósito: XML e chave entregam o
 * documento oficial; aqui o que existe é uma leitura, com tudo que "leitura" implica.
 * Como a cascata alimenta estoque, custo médio e conta a pagar, um erro aqui vira
 * dado financeiro errado num ledger que o ADR-007 proíbe sobrescrever. Duas defesas,
 * portanto:
 *
 *  1. **Confiança por campo** vinda do modelo. Campo abaixo do piso vira AVISO no
 *     preview — o usuário vê o que está fraco antes de aprovar, em vez de descobrir
 *     depois no estoque.
 *  2. **Conferência obrigatória**: nada é gravado direto. A saída é a mesma
 *     `ExtracaoDocumento` do XML, então cai na mesma tela de conferência, com o mesmo
 *     matching e a mesma aprovação. Não existe caminho curto para o dado entrar.
 *
 * Quando usar: NFS-e municipal (não tem chave nacional nem trafega no DFe da SEFAZ)
 * e foto/scan sem camada de texto. Para NF-e com chave, os caminhos anteriores são
 * melhores e mais baratos — este nem deveria ser alcançado.
 *
 * Sem credencial configurada, falha com mensagem clara (padrão do `notify.service`).
 */
import Anthropic from '@anthropic-ai/sdk';
import { ExtracaoError, type ExtracaoDocumento, type ExtracaoItem } from './extrator.js';

/** Abaixo disto o campo vira aviso na conferência. */
const PISO_CONFIANCA = 80;

/** Formatos que o modelo lê; o resto é recusado antes de gastar chamada. */
const MIMES = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/gif']);

const MODELO = 'claude-opus-5';

/**
 * Schema da resposta. Vai como `output_config.format`, então o modelo é OBRIGADO a
 * devolver esta forma — não é "peça JSON e torça". Números são números, não string.
 */
const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['fornecedorNome', 'fornecedorCnpj', 'numeroNota', 'dataEmissao', 'valorTotal', 'itens', 'confianca'],
  properties: {
    fornecedorNome: { type: ['string', 'null'], description: 'Razão social de quem EMITIU a nota (o fornecedor), não do destinatário' },
    fornecedorCnpj: { type: ['string', 'null'], description: 'CNPJ do emitente, apenas dígitos' },
    numeroNota: { type: ['string', 'null'] },
    serie: { type: ['string', 'null'] },
    dataEmissao: { type: ['string', 'null'], description: 'Data de emissão em ISO yyyy-mm-dd' },
    valorTotal: { type: ['number', 'null'], description: 'Valor total líquido do documento' },
    condicaoPagamento: { type: ['string', 'null'], description: 'Ex.: "30/60 dias", "à vista"' },
    itens: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['descricao', 'quantidade', 'valorUnitario', 'valorTotal'],
        properties: {
          descricao: { type: 'string' },
          codigoFornecedor: { type: ['string', 'null'] },
          unidade: { type: ['string', 'null'], description: 'UN, KG, CX, PAR…' },
          quantidade: { type: 'number' },
          valorUnitario: { type: 'number' },
          valorTotal: { type: 'number' },
        },
      },
    },
    confianca: {
      type: 'object',
      additionalProperties: false,
      required: ['fornecedor', 'numeroNota', 'valorTotal', 'itens'],
      description: 'Confiança 0-100 por campo: quão nítido/inequívoco estava no documento',
      properties: {
        fornecedor: { type: 'number' },
        numeroNota: { type: 'number' },
        valorTotal: { type: 'number' },
        itens: { type: 'number' },
      },
    },
  },
} as const;

const INSTRUCOES = [
  'Você extrai dados de documentos fiscais brasileiros: NFS-e (nota de serviço municipal),',
  'DANFE e recibos fotografados.',
  '',
  'Regras que mudam o resultado:',
  '- O FORNECEDOR é quem EMITIU a nota (prestador/emitente). Nunca confunda com o',
  '  destinatário/tomador, que é a empresa do usuário.',
  '- Valores em formato brasileiro (1.234,56) viram número (1234.56).',
  '- CNPJ apenas com dígitos.',
  '- Se um campo não estiver legível ou não existir no documento, devolva null.',
  '  NÃO invente, não complete e não deduza valor "provável": o dado vai alimentar',
  '  estoque e conta a pagar, e um número inventado é pior que um campo vazio.',
  '- Em NFS-e sem discriminação de itens, use UM item com a descrição do serviço e',
  '  quantidade 1.',
  '- confianca: 0-100 por campo, refletindo quão nítido e inequívoco ele estava.',
  '  Baixe a confiança em texto borrado, cortado, manuscrito ou ambíguo.',
].join('\n');

export function iaDisponivel(): boolean {
  return !!process.env['ANTHROPIC_API_KEY'];
}

interface RespostaIa {
  fornecedorNome: string | null;
  fornecedorCnpj: string | null;
  numeroNota: string | null;
  serie?: string | null;
  dataEmissao: string | null;
  valorTotal: number | null;
  condicaoPagamento?: string | null;
  itens: { descricao: string; codigoFornecedor?: string | null; unidade?: string | null; quantidade: number; valorUnitario: number; valorTotal: number }[];
  confianca: { fornecedor: number; numeroNota: number; valorTotal: number; itens: number };
}

/** Campos fracos viram aviso legível na conferência. */
export function avisosDeConfianca(c: RespostaIa['confianca']): string[] {
  const rotulos: [keyof RespostaIa['confianca'], string][] = [
    ['fornecedor', 'fornecedor'],
    ['numeroNota', 'número da nota'],
    ['valorTotal', 'valor total'],
    ['itens', 'itens'],
  ];
  return rotulos
    .filter(([k]) => c[k] < PISO_CONFIANCA)
    .map(([k, rotulo]) => `Leitura incerta em "${rotulo}" (${Math.round(c[k])}% de confiança) — confira contra o documento antes de aprovar.`);
}

/**
 * Lê o documento e devolve a mesma `ExtracaoDocumento` do XML.
 *
 * `avisos` carrega os campos de baixa confiança; a rota os junta aos avisos do
 * preview, para o usuário ver tudo num lugar só.
 */
export async function extrairPorIa(
  arquivo: Buffer,
  mime: string,
): Promise<{ extracao: ExtracaoDocumento; avisos: string[] }> {
  if (!iaDisponivel()) {
    throw new ExtracaoError(
      501,
      'Leitura por IA não configurada (falta ANTHROPIC_API_KEY). Envie o XML da NF-e, digite a chave de acesso ou cadastre manualmente.',
      'ia_indisponivel',
    );
  }
  if (!MIMES.has(mime)) {
    throw new ExtracaoError(422, `Formato não suportado para leitura: ${mime}.`, 'formato_nao_suportado');
  }

  const client = new Anthropic();
  const dados = arquivo.toString('base64');
  // PDF vai como `document`; imagem como `image`. O bloco tem de casar com o MIME.
  const anexo =
    mime === 'application/pdf'
      ? { type: 'document' as const, source: { type: 'base64' as const, media_type: 'application/pdf' as const, data: dados } }
      : { type: 'image' as const, source: { type: 'base64' as const, media_type: mime as 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif', data: dados } };

  let bruto: RespostaIa;
  try {
    const resposta = await client.messages.create({
      model: MODELO,
      max_tokens: 16000,
      thinking: { type: 'adaptive' },
      system: INSTRUCOES,
      output_config: { format: { type: 'json_schema', schema: SCHEMA } },
      messages: [{ role: 'user', content: [anexo, { type: 'text', text: 'Extraia os dados deste documento fiscal.' }] }],
    });

    if (resposta.stop_reason === 'refusal') {
      throw new ExtracaoError(422, 'O modelo recusou processar este documento.', 'recusado');
    }
    const texto = resposta.content.find((b): b is Anthropic.TextBlock => b.type === 'text')?.text;
    if (!texto) throw new ExtracaoError(502, 'Resposta vazia da leitura por IA.', 'ia_sem_resposta');
    bruto = JSON.parse(texto) as RespostaIa;
  } catch (e) {
    if (e instanceof ExtracaoError) throw e;
    if (e instanceof Anthropic.RateLimitError) {
      throw new ExtracaoError(429, 'Limite de uso da leitura por IA atingido. Tente em instantes.', 'ia_rate_limit');
    }
    if (e instanceof Anthropic.AuthenticationError) {
      throw new ExtracaoError(502, 'Credencial da leitura por IA inválida.', 'ia_credencial');
    }
    throw new ExtracaoError(502, `Falha na leitura por IA: ${(e as Error).message}`, 'ia_falhou');
  }

  if (!bruto.itens?.length) {
    throw new ExtracaoError(422, 'Não foi possível ler itens neste documento. Confira a foto ou cadastre manualmente.', 'sem_itens');
  }

  const itens: ExtracaoItem[] = bruto.itens.map((i) => ({
    descricaoNota: i.descricao,
    codigoFornecedor: i.codigoFornecedor ?? null,
    gtin: null, // foto/NFS-e não trazem GTIN confiável — melhor nulo que adivinhado
    ncm: null,
    quantidade: i.quantidade,
    unidade: i.unidade ?? null,
    valorUnitario: i.valorUnitario,
    valorTotal: i.valorTotal,
    desconto: 0,
    valorLiquido: i.valorTotal,
  }));

  const somaItens = itens.reduce((s, i) => s + i.valorLiquido, 0);

  return {
    extracao: {
      origem: mime === 'application/pdf' ? 'pdf' : 'imagem',
      fornecedorNome: bruto.fornecedorNome,
      fornecedorCnpj: bruto.fornecedorCnpj ? bruto.fornecedorCnpj.replace(/\D/g, '') : null,
      numeroNota: bruto.numeroNota,
      chaveNfe: null, // NFS-e não tem chave nacional; se tivesse, o caminho anterior teria pego
      serie: bruto.serie ?? null,
      dataEmissao: bruto.dataEmissao ? new Date(`${bruto.dataEmissao}T12:00:00`) : null,
      valorTotal: bruto.valorTotal ?? somaItens,
      valorBruto: somaItens,
      desconto: null,
      frete: 0,
      outras: 0,
      condicaoPagamento: bruto.condicaoPagamento ?? null,
      parcelas: [],
      derivadoDeCupom: false,
      itens,
      bruto, // guarda a resposta inteira, com as confianças, para auditoria
    },
    avisos: avisosDeConfianca(bruto.confianca),
  };
}
