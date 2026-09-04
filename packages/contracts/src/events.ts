/**
 * Contratos de eventos do ecossistema (CRM ⇄ PDV).
 *
 * Estes schemas são a ÚNICA forma de os dois produtos trocarem dados. Nenhum lado
 * conhece as tabelas do outro — só estes envelopes. Versionados para evoluir sem
 * quebrar o consumidor.
 */
import { z } from 'zod';
import { randomUUID } from 'node:crypto';

/** Filas (BullMQ) — unidirecionais, uma por sentido. */
export const FILA_CRM_PARA_PDV = 'eco.crm-para-pdv';
export const FILA_PDV_PARA_CRM = 'eco.pdv-para-crm';
/** Dead Letter Queue (#63): eventos que esgotaram as retentativas caem aqui
 *  (com a fila de origem e o erro) para inspeção no painel da Plataforma. */
export const FILA_DLQ = 'eco.dlq';

/** Opções padrão de publicação: 5 tentativas com backoff exponencial (5s, 10s, 20s…). */
export const OPCOES_PUBLICACAO = {
  attempts: 5,
  backoff: { type: 'exponential' as const, delay: 5000 },
  removeOnComplete: 1000,
  removeOnFail: 5000,
};

/**
 * Eventos que carregam CREDENCIAL não ficam retidos no Redis depois de entregues.
 * `operador.upsert` leva o `pinHash` (necessário para o login offline do caixa —
 * ADR-004), e com `removeOnComplete: 1000` os 1000 últimos jobs concluídos guardavam
 * esses hashes. PIN é de 4 a 12 dígitos: um bcrypt de 4 dígitos tem 10.000 candidatos
 * e cai em segundos, e com o PIN vem o supervisor-override do PDV.
 */
export const OPCOES_PUBLICACAO_SENSIVEL = {
  ...OPCOES_PUBLICACAO,
  removeOnComplete: true,
};

/** Opções de publicação para um tipo — endurece o que trafega credencial. */
export function opcoesPara(tipo: TipoEvento) {
  return tipo.startsWith('operador.') ? OPCOES_PUBLICACAO_SENSIVEL : OPCOES_PUBLICACAO;
}

/* ───────────────── CRM → PDV ───────────────── */

export const produtoUpsertSchema = z.object({
  id: z.string(), // id do produto no CRM (chave de correlação entre os bancos)
  empresaId: z.string(),
  nome: z.string(),
  categoria: z.string(),
  codigo: z.string().nullish(), // código de barras / SKU (leitor do caixa)
  // Caminho da foto no CRM (ex.: /uploads/produto-<id>.webp). Campo ADITIVO:
  // `nullish` mantém compatível com PDV que ainda não conhece imagem (ADR-002/011).
  imagemUrl: z.string().nullish(),
  precoVenda: z.number().nonnegative(),
  estoqueDisponivel: z.number(),
  ativo: z.boolean(),
  tipoEstoque: z.string().optional(),
  atualizadoEm: z.string(), // ISO
});
export type ProdutoUpsert = z.infer<typeof produtoUpsertSchema>;

export const produtoRemovidoSchema = z.object({ id: z.string(), empresaId: z.string() });
export type ProdutoRemovido = z.infer<typeof produtoRemovidoSchema>;

export const clienteUpsertSchema = z.object({
  id: z.string(),
  empresaId: z.string(),
  nome: z.string(),
  telefone: z.string().nullish(),
  documento: z.string().nullish(),
  email: z.string().nullish(),
  nascimento: z.string().nullish(), // ISO date
  observacoes: z.string().nullish(),
  // Fidelidade (CRM é dono; o PDV só replica). Zerado por padrão.
  pontos: z.number().int().default(0),
  cashback: z.number().default(0),
  nivel: z.string().default('bronze'),
  progressoNivel: z.number().int().default(0), // pontos rumo ao próximo nível (fase 2)
  // Métricas pré-calculadas (atualizadas em venda.realizada/cancelada).
  totalCompras: z.number().int().default(0),
  valorTotalComprado: z.number().default(0),
  ticketMedio: z.number().default(0),
  ultimaCompraEm: z.string().nullish(),
});
export type ClienteUpsert = z.infer<typeof clienteUpsertSchema>;

export const empresaUpsertSchema = z.object({
  id: z.string(),
  nome: z.string(),
  grupoNome: z.string().nullish(),
  // Config do PDV por loja (jornada do cliente).
  exigirCliente: z.boolean().default(false),
  exigirCpf: z.boolean().default(false),
});
export type EmpresaUpsert = z.infer<typeof empresaUpsertSchema>;

// Operador de caixa — criado no CRM, replicado ao PDV (com hash do PIN) para
// login OFFLINE. O PDV nunca lê a tabela do CRM nem expõe empresas não autorizadas.
export const operadorUpsertSchema = z.object({
  id: z.string(),
  grupoId: z.string(), // tenant
  nome: z.string(),
  codigo: z.string(),
  pinHash: z.string(),
  ativo: z.boolean(),
  papel: z.enum(['operador', 'supervisor', 'gerente', 'administrador', 'master']).default('operador'), // RBAC (ADR-011)
  supervisor: z.boolean().default(false), // derivado de papel (compat) — pode autorizar ações críticas
  empresas: z.array(z.object({ id: z.string(), nome: z.string() })), // lojas autorizadas
});
export type OperadorUpsert = z.infer<typeof operadorUpsertSchema>;

export const operadorRemovidoSchema = z.object({ id: z.string() });
export type OperadorRemovido = z.infer<typeof operadorRemovidoSchema>;

/* ───────────────── PDV → CRM ───────────────── */

export const vendaItemSchema = z.object({
  produtoId: z.string(),
  produtoNome: z.string(),
  quantidade: z.number().positive(),
  precoUnitario: z.number().nonnegative(),
});
export type VendaItemEvento = z.infer<typeof vendaItemSchema>;

export const vendaRealizadaSchema = z.object({
  vendaId: z.string(), // id local da venda no PDV — usado p/ idempotência no CRM
  empresaId: z.string(),
  operadorId: z.string().nullish(), // operador autenticado (auditoria)
  operadorNome: z.string().nullish(),
  clienteId: z.string().nullish(),
  itens: z.array(vendaItemSchema).min(1),
  subtotal: z.number(),
  desconto: z.number(),
  total: z.number(),
  formaPagamento: z.string(),
  pago: z.boolean(),
  ocorridaEm: z.string(),
});
export type VendaRealizada = z.infer<typeof vendaRealizadaSchema>;

export const vendaCanceladaSchema = z.object({ vendaId: z.string(), empresaId: z.string(), motivo: z.string().optional() });
export type VendaCancelada = z.infer<typeof vendaCanceladaSchema>;

// Devolução (parcial/total) de uma venda do PDV. O CRM retorna estoque, estorna
// financeiro e credita vale (quando for o caso). Idempotência por devolucaoId.
export const vendaDevolvidaSchema = z.object({
  devolucaoId: z.string(), // id local da devolução no PDV — idempotência no CRM
  vendaId: z.string(),
  empresaId: z.string(),
  operadorId: z.string().nullish(),
  operadorNome: z.string().nullish(),
  clienteId: z.string().nullish(),
  itens: z.array(vendaItemSchema).min(1), // itens/quantidades efetivamente devolvidos
  total: z.number(), // valor devolvido (soma dos itens)
  tipo: z.enum(['parcial', 'total']),
  formaReembolso: z.enum(['dinheiro', 'vale_credito', 'estorno']),
  motivo: z.string().nullish(),
  ocorridaEm: z.string(),
});
export type VendaDevolvida = z.infer<typeof vendaDevolvidaSchema>;

// Cliente cadastrado no PDV durante a venda. O CRM (dono) concilia por CPF:
// se já existe, associa ao existente; senão cria. Depois republica cliente.upsert.
export const clienteCriadoSchema = z.object({
  id: z.string(),       // id local gerado no PDV (vira o id no CRM se for novo)
  empresaId: z.string(),
  nome: z.string(),
  documento: z.string().nullish(), // CPF/CNPJ
  telefone: z.string().nullish(),
  email: z.string().nullish(),
  nascimento: z.string().nullish(),
  observacoes: z.string().nullish(),
});
export type ClienteCriado = z.infer<typeof clienteCriadoSchema>;

export const caixaEventoSchema = z.object({
  caixaId: z.string(),
  empresaId: z.string(),
  operador: z.string(),
  valor: z.number().optional(),
  em: z.string(),
});
export type CaixaEvento = z.infer<typeof caixaEventoSchema>;

/* ───────────────── Envelope ───────────────── */

export const TIPOS_CRM_PDV = ['produto.upsert', 'produto.removido', 'cliente.upsert', 'empresa.upsert', 'operador.upsert', 'operador.removido'] as const;
export const TIPOS_PDV_CRM = ['venda.realizada', 'venda.cancelada', 'venda.devolvida', 'caixa.aberto', 'caixa.fechado', 'cliente.criado'] as const;
export type TipoEvento = (typeof TIPOS_CRM_PDV)[number] | (typeof TIPOS_PDV_CRM)[number];

export interface Evento<T = unknown> {
  id: string; // uuid do evento — idempotência no consumidor
  tipo: TipoEvento;
  versao: number;
  ocorridoEm: string;
  payload: T;
}

/** Cria um envelope de evento padronizado. */
export function criarEvento<T>(tipo: TipoEvento, payload: T): Evento<T> {
  return { id: randomUUID(), tipo, versao: 1, ocorridoEm: new Date().toISOString(), payload };
}

/** Valida o payload de um evento conforme o tipo. Lança ZodError se inválido. */
export function validarPayload(tipo: TipoEvento, payload: unknown): unknown {
  switch (tipo) {
    case 'produto.upsert': return produtoUpsertSchema.parse(payload);
    case 'produto.removido': return produtoRemovidoSchema.parse(payload);
    case 'cliente.upsert': return clienteUpsertSchema.parse(payload);
    case 'empresa.upsert': return empresaUpsertSchema.parse(payload);
    case 'operador.upsert': return operadorUpsertSchema.parse(payload);
    case 'operador.removido': return operadorRemovidoSchema.parse(payload);
    case 'venda.realizada': return vendaRealizadaSchema.parse(payload);
    case 'venda.cancelada': return vendaCanceladaSchema.parse(payload);
    case 'venda.devolvida': return vendaDevolvidaSchema.parse(payload);
    case 'cliente.criado': return clienteCriadoSchema.parse(payload);
    case 'caixa.aberto':
    case 'caixa.fechado': return caixaEventoSchema.parse(payload);
    default: return payload;
  }
}
