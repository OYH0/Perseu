import { z } from 'zod';

export const despesaSchema = z.object({
  dataVencimento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inválida'),
  descricao: z.string().min(1).max(200),
  empresaId: z.string().uuid(),
  // categoria/subcategoria são white-label (definidas por grupo na personalização)
  categoria: z.string().min(1).max(60),
  subcategoria: z.string().max(60).optional().nullable(),
  valor: z.number({ invalid_type_error: 'Valor deve ser um número positivo' }).positive('Valor deve ser um número positivo'),
  status: z.enum(['Pendente', 'Pago', 'Atrasado', 'Cancelado']).default('Pendente'),
  numeronf: z.string().optional(),
  observacoes: z.string().optional(),
});

export const despesaFiltroSchema = z.object({
  status: z.enum(['Todas', 'Pago', 'Pendente', 'Atrasado']).optional(),
  categoria: z.string().optional(),
  subcategoria: z.string().optional(),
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
