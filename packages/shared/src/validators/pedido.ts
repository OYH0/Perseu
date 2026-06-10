import { z } from 'zod';

export const itemPedidoSchema = z.object({
  produtoId: z.string().uuid(),
  quantidade: z.number().positive('Quantidade deve ser maior que zero'),
  precoUnitario: z.number().min(0),
});

export const pedidoSchema = z
  .object({
    empresaId: z.string().uuid(),
    tipo: z.enum(['Compra', 'Venda', 'Transferência']),
    clienteId: z.string().uuid().optional(),
    fornecedorId: z.string().uuid().optional(),
    data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    itens: z.array(itemPedidoSchema).min(1, 'Pedido deve ter pelo menos 1 item'),
    observacoes: z.string().optional(),
  })
  .refine(
    (d) => d.tipo !== 'Compra' || d.fornecedorId != null,
    { message: 'Selecione um fornecedor para pedidos de compra', path: ['fornecedorId'] },
  )
  .refine(
    (d) => d.tipo !== 'Venda' || d.clienteId != null,
    { message: 'Selecione um cliente para pedidos de venda', path: ['clienteId'] },
  );

// Edição dos itens de um pedido (só permitido em Rascunho/Pendente).
export const pedidoItensSchema = z.object({
  itens: z.array(itemPedidoSchema).min(1, 'Pedido deve ter pelo menos 1 item'),
});

// Cancelamento (motivo opcional, vai para o histórico).
export const cancelarPedidoSchema = z.object({
  motivo: z.string().max(300).optional(),
});

export type PedidoInput = z.infer<typeof pedidoSchema>;
export type PedidoItensInput = z.infer<typeof pedidoItensSchema>;
