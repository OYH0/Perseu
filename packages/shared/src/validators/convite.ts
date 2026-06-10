import { z } from 'zod';

export const conviteSchema = z.object({
  email: z.string().email('E-mail inválido'),
  papel: z.enum(['master', 'admin', 'staff']),
  empresaId: z.string().uuid(),
  permissoes: z.array(
    z.object({
      modulo: z.string().min(1),
      acoes: z.array(z.string().min(1)),
    }),
  ),
});
export type ConviteInput = z.infer<typeof conviteSchema>;

export const aceitarConviteSchema = z.object({
  token: z.string().min(8),
  nome: z.string().min(1, 'Nome é obrigatório').max(120),
  senha: z.string().min(8, 'Senha deve ter no mínimo 8 caracteres'),
});
export type AceitarConviteInput = z.infer<typeof aceitarConviteSchema>;
