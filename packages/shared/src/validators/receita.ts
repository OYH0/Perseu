import { z } from 'zod';

export const receitaSchema = z.object({
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inválida'),
  descricao: z.string().min(1).max(200),
  empresaId: z.string().uuid(),
  // categoria/subcategoria são white-label (definidas por grupo na personalização)
  categoria: z.string().min(1).max(60),
  subcategoria: z.string().max(60).optional().nullable(),
  valor: z.number({ invalid_type_error: 'Valor deve ser maior que zero' }).positive('Valor deve ser maior que zero'),
  status: z.enum(['Recebida', 'Pendente', 'Inadimplente', 'Cancelada']).default('Pendente'),
  clienteId: z.string().uuid().optional(),
  observacoes: z.string().optional(),
  // Fluxo de caixa: previsão de recebimento (≠ vencimento) e data efetiva (realizado).
  dataPrevistaRecebimento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inválida').optional().nullable(),
  dataRecebimento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inválida').optional().nullable(),
});

export type ReceitaInput = z.infer<typeof receitaSchema>;
