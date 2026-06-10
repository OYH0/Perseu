import { z } from 'zod';

export const clienteSchema = z.object({
  empresaId: z.string().uuid(),
  nome: z.string().min(1, 'Nome é obrigatório').max(120),
  email: z.string().email('E-mail inválido').optional().or(z.literal('').transform(() => undefined)),
  telefone: z.string().optional(),
  segmento: z.enum(['PF', 'PJ']),
  cpfCnpj: z.string().optional(),
});
export type ClienteInput = z.infer<typeof clienteSchema>;

export const fornecedorSchema = z.object({
  empresaId: z.string().uuid(),
  nome: z.string().min(1, 'Nome é obrigatório').max(120),
  email: z.string().email('E-mail inválido').optional().or(z.literal('').transform(() => undefined)),
  telefone: z.string().optional(),
  cnpj: z.string().optional(),
  categoria: z.string().min(1, 'Categoria é obrigatória'),
});
export type FornecedorInput = z.infer<typeof fornecedorSchema>;

export const funcionarioSchema = z.object({
  empresaId: z.string().uuid(),
  unidadeId: z.string().uuid(),
  nome: z.string().min(1).max(120),
  cargo: z.string().min(1),
  status: z.enum(['Ativo', 'Em férias', 'Afastado', 'Desligado']).default('Ativo'),
  salario: z.number().nonnegative('Salário deve ser não-negativo'),
  dataAdmissao: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  dataDesligamento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});
export type FuncionarioInput = z.infer<typeof funcionarioSchema>;

// ─── CRM comercial: Leads & Pipeline ───────────────────────────────────────
export const ORIGENS_LEAD = ['manual', 'site', 'indicacao', 'redes', 'evento', 'outro'] as const;
export const STATUS_LEAD = ['novo', 'contato', 'qualificado', 'convertido', 'perdido'] as const;
export const ETAPAS_PIPELINE = ['novo', 'contato', 'proposta', 'negociacao', 'fechado_ganho', 'fechado_perdido'] as const;

const emailOpcional = z.string().email('E-mail inválido').optional().or(z.literal('').transform(() => undefined));

export const leadSchema = z.object({
  empresaId: z.string().uuid(),
  nome: z.string().min(1, 'Nome é obrigatório').max(120),
  email: emailOpcional,
  telefone: z.string().optional(),
  origem: z.enum(ORIGENS_LEAD).default('manual'),
  status: z.enum(STATUS_LEAD).default('novo'),
  observacoes: z.string().max(500).optional(),
});

export const leadStatusSchema = z.object({
  status: z.enum(STATUS_LEAD),
  nota: z.string().max(300).optional(),
});

export const oportunidadeSchema = z.object({
  empresaId: z.string().uuid(),
  leadId: z.string().uuid().optional(),
  clienteId: z.string().uuid().optional(),
  titulo: z.string().min(1, 'Título é obrigatório').max(160),
  etapa: z.enum(ETAPAS_PIPELINE).default('novo'),
  valorEstimado: z.number().nonnegative().default(0),
  probabilidade: z.number().int().min(0).max(100).default(50),
  dataFechamentoPrevista: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export const moverEtapaSchema = z.object({
  etapa: z.enum(ETAPAS_PIPELINE),
  motivoPerda: z.string().max(300).optional(),
});

export type LeadInput = z.infer<typeof leadSchema>;
export type OportunidadeInput = z.infer<typeof oportunidadeSchema>;
