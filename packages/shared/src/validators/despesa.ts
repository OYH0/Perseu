import { z } from 'zod';

export const despesaSchema = z.object({
  dataVencimento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inválida'),
  descricao: z.string().min(1).max(200),
  empresaId: z.string().uuid(),
  // categoria/subcategoria são white-label (definidas por grupo na personalização)
  categoria: z.string().min(1).max(60),
  subcategoria: z.string().max(60).optional().nullable(),
  // Centro de custo: texto livre (legado) + vínculo estruturado hierárquico.
  centroCusto: z.string().max(80).optional().nullable(),
  centroCustoId: z.string().uuid().optional().nullable(),
  fornecedorId: z.string().uuid().optional().nullable(),
  valor: z.number({ invalid_type_error: 'Valor deve ser um número positivo' }).positive('Valor deve ser um número positivo'),
  status: z.enum(['Pendente', 'Pago', 'Parcial', 'Parcelado', 'Atrasado', 'Cancelado']).default('Pendente'),
  numeronf: z.string().optional(),
  observacoes: z.string().optional(),
  // ── Pagamento (status = Pago) ──
  dataPagamento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inválida').optional().nullable(),
  formaPagamento: z.enum(['PIX', 'Dinheiro', 'Cartão débito', 'Cartão crédito', 'Boleto', 'Transferência']).optional().nullable(),
  contaBanco: z.string().max(80).optional().nullable(),
  juros: z.number().nonnegative().default(0),
  multa: z.number().nonnegative().default(0),
  desconto: z.number().nonnegative().default(0),
  // ── Parcelamento (status = Parcelado): nº de parcelas a gerar (cada uma vira uma Despesa) ──
  parcelas: z.number().int().min(2).max(60).optional(),
  // Previsão de pagamento p/ o fluxo de caixa (≠ vencimento).
  dataPrevistaPagamento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inválida').optional().nullable(),
});

/** Um pagamento (parcial ou total) registrado no ledger de uma despesa. */
export const pagamentoDespesaSchema = z.object({
  valor: z.number({ invalid_type_error: 'Valor deve ser positivo' }).positive('Valor deve ser positivo'),
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inválida'),
  juros: z.number().nonnegative().default(0),
  multa: z.number().nonnegative().default(0),
  desconto: z.number().nonnegative().default(0),
  formaPagamento: z.enum(['PIX', 'Dinheiro', 'Cartão débito', 'Cartão crédito', 'Boleto', 'Transferência']).optional().nullable(),
  contaBanco: z.string().max(80).optional().nullable(),
  observacao: z.string().max(300).optional().nullable(),
});
export type PagamentoDespesaInput = z.infer<typeof pagamentoDespesaSchema>;

export const despesaFiltroSchema = z.object({
  status: z.enum(['Todas', 'Pago', 'Pendente', 'Parcial', 'Atrasado', 'Parcelado', 'Cancelado']).optional(),
  categoria: z.string().optional(),
  subcategoria: z.string().optional(),
  centroCusto: z.string().optional(),
  fornecedorId: z.string().uuid().optional(),
  empresaId: z.string().uuid().optional(),
  busca: z.string().min(2).optional(),
  // Período (#70): filtra dataVencimento no intervalo [inicio, fim] (ISO).
  inicio: z.string().datetime().optional(),
  fim: z.string().datetime().optional(),
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(100).default(50),
  orderBy: z.string().optional(),
  orderDir: z.enum(['asc', 'desc']).default('desc'),
});

export type DespesaInput = z.infer<typeof despesaSchema>;
export type DespesaFiltro = z.infer<typeof despesaFiltroSchema>;
