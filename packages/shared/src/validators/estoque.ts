import { z } from 'zod';

export const itemEstoqueSchema = z.object({
  empresaId: z.string().uuid(),
  // slug do tipo de estoque — white-label (definido por grupo/empresa na personalização)
  tipoEstoque: z.string().min(1).max(60),
  nome: z.string().min(1).max(200),
  categoria: z.string().min(1),
  codigoQr: z.string().optional(),
  // Identificadores universais (#68) — qualquer segmento.
  gtin: z.string().max(14).regex(/^\d*$/, 'GTIN deve conter só dígitos').optional().nullable(),
  sku: z.string().max(60).optional().nullable(),
  unidadeMedida: z.string().max(10).optional().nullable(),
  ncm: z.string().max(10).optional().nullable(),
  marca: z.string().max(80).optional().nullable(),
  unidadeId: z.string().uuid().optional(),
  quantidadeAtual: z.number().min(0),
  quantidadeMinima: z.number().positive(),
  custoUnitario: z.number().min(0),
  // Preço de venda usado pelo PDV (opcional — cai no custo se não informado).
  precoVenda: z.number().min(0).optional().nullable(),
  dataValidade: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export const movimentacaoSchema = z.object({
  itemId: z.string().uuid(),
  tipo: z.enum(['entrada', 'saida']),
  quantidade: z.number().positive('Quantidade deve ser maior que zero'),
  data: z.string().datetime(),
  responsavel: z.string().min(1),
  observacao: z.string().optional(),
});

export const transferenciaSchema = z.object({
  itemId: z.string().uuid(),
  quantidade: z.number().positive('Quantidade deve ser maior que zero'),
  origemUnidadeId: z.string().uuid(),
  destinoUnidadeId: z.string().uuid(),
}).refine((d) => d.origemUnidadeId !== d.destinoUnidadeId, {
  message: 'Origem e destino devem ser diferentes',
});

// Ajuste manual de estoque (perda, quebra, consumo, validade, ajuste, entrada extra).
// Sempre exige motivo + justificativa — é a baixa que mais expõe o dono a desvio.
export const MOTIVOS_AJUSTE = ['perda', 'quebra', 'consumo_interno', 'validade', 'ajuste', 'entrada_nf', 'devolucao'] as const;

export const ajusteEstoqueSchema = z.object({
  itemId: z.string().uuid(),
  // entrada soma ao estoque; saida debita. A maioria dos motivos é saída.
  tipo: z.enum(['entrada', 'saida']),
  motivo: z.enum(MOTIVOS_AJUSTE),
  quantidade: z.number().positive('Quantidade deve ser maior que zero'),
  justificativa: z.string().min(3, 'Descreva o motivo do ajuste').max(300),
});

export type ItemEstoqueInput = z.infer<typeof itemEstoqueSchema>;
export type MovimentacaoInput = z.infer<typeof movimentacaoSchema>;
export type TransferenciaInput = z.infer<typeof transferenciaSchema>;
export type AjusteEstoqueInput = z.infer<typeof ajusteEstoqueSchema>;
