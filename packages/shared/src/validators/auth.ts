import { z } from 'zod';

export const loginSchema = z.object({
  email: z.string().email('E-mail inválido'),
  senha: z.string().min(1, 'Senha é obrigatória'),
  totpCode: z.string().optional(),
});

export const senhaSchema = z
  .string()
  .min(8, 'Mínimo 8 caracteres')
  .regex(/[A-Z]/, 'Deve conter pelo menos 1 letra maiúscula')
  .regex(/[0-9]/, 'Deve conter pelo menos 1 número')
  .regex(/[!@#$%^&*(),.?":{}|<>]/, 'Deve conter pelo menos 1 caractere especial');

export const alterarSenhaSchema = z
  .object({
    senhaAtual: z.string().min(1, 'Senha atual é obrigatória'),
    novaSenha: senhaSchema,
    confirmacaoSenha: z.string(),
  })
  .refine((d) => d.novaSenha === d.confirmacaoSenha, {
    message: 'As senhas não coincidem',
    path: ['confirmacaoSenha'],
  });

export const perfilSchema = z.object({
  nome: z.string().min(1, 'Nome é obrigatório'),
  email: z.string().email('E-mail inválido'),
  empresaPrincipalId: z.string().uuid().optional(),
  fusoHorario: z.string().optional(),
});

export type LoginInput = z.infer<typeof loginSchema>;
export type AlterarSenhaInput = z.infer<typeof alterarSenhaSchema>;
export type PerfilInput = z.infer<typeof perfilSchema>;
