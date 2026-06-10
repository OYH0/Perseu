import { z } from 'zod';

/**
 * Recorrência financeira: modelo de despesa/receita fixa que o sistema
 * lança automaticamente todo mês (aluguel, energia, salário, contratos...).
 */
export const recorrenciaSchema = z.object({
  empresaId: z.string().uuid(),
  tipo: z.enum(['despesa', 'receita']),
  descricao: z.string().min(1, 'Descrição é obrigatória').max(200),
  categoria: z.string().min(1, 'Categoria é obrigatória').max(60),
  subcategoria: z.string().max(60).optional().nullable(),
  valor: z.number({ invalid_type_error: 'Valor deve ser um número positivo' }).positive('Valor deve ser maior que zero'),
  diaVencimento: z.number().int().min(1).max(31),
  ativa: z.boolean().default(true),
  observacoes: z.string().max(300).optional(),
});

export type RecorrenciaInput = z.infer<typeof recorrenciaSchema>;
