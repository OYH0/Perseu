/**
 * Backup/Restore de uma empresa — formato e validação de integridade (puro/testável).
 *
 * O envelope reúne TODAS as entidades operacionais de uma empresa. O checksum
 * (sha256 do `conteudo`) é verificado na importação; a versão protege contra
 * formatos incompatíveis.
 */

export const VERSAO_BACKUP = 1;

/** Entidades incluídas no backup (ordem = dependência de inserção no restore). */
export const ENTIDADES_BACKUP = [
  'unidades',
  'centrosCusto',
  'itensEstoque',
  'fornecedores',
  'clientes',
  'funcionarios',
  'despesas',
  'pagamentosDespesa',
  'receitas',
  'recebimentosReceita',
  'pedidos',
  'itensPedido',
  'pedidoHistorico',
  'movimentacoes',
  'contasBancarias',
  'extratosBancarios',
  'transacoesBancarias',
  'recorrencias',
  'leads',
  'oportunidades',
] as const;

export type EntidadeBackup = (typeof ENTIDADES_BACKUP)[number];

export interface BackupEnvelope {
  versao: number;
  geradoEm: string;
  empresa: { nome: string; cnpj?: string | null };
  entidades: Record<string, unknown[]>;
}

/** Conta registros por entidade (para o histórico e a conferência). */
export function contarTotais(entidades: Record<string, unknown[]>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const chave of ENTIDADES_BACKUP) out[chave] = Array.isArray(entidades[chave]) ? entidades[chave]!.length : 0;
  return out;
}

/** Soma total de registros do backup. */
export function totalRegistros(totais: Record<string, number>): number {
  return Object.values(totais).reduce((s, n) => s + n, 0);
}

export interface ResultadoValidacao {
  ok: boolean;
  erros: string[];
  versao?: number | undefined;
}

/**
 * Valida a ESTRUTURA do envelope (não o checksum — esse é verificado à parte com o
 * conteúdo bruto). Garante versão suportada, presença de empresa.nome e que cada
 * entidade, quando presente, é um array.
 */
export function validarBackup(obj: unknown): ResultadoValidacao {
  const erros: string[] = [];
  if (obj === null || typeof obj !== 'object') {
    return { ok: false, erros: ['Backup inválido: não é um objeto JSON.'] };
  }
  const env = obj as Partial<BackupEnvelope>;
  if (typeof env.versao !== 'number') erros.push('Campo "versao" ausente ou inválido.');
  else if (env.versao > VERSAO_BACKUP) erros.push(`Versão ${env.versao} é mais nova que a suportada (${VERSAO_BACKUP}).`);
  if (!env.empresa || typeof env.empresa.nome !== 'string' || !env.empresa.nome.trim()) {
    erros.push('Dados da empresa ausentes (empresa.nome).');
  }
  if (!env.entidades || typeof env.entidades !== 'object') {
    erros.push('Bloco "entidades" ausente.');
  } else {
    for (const [chave, valor] of Object.entries(env.entidades)) {
      if (!Array.isArray(valor)) erros.push(`Entidade "${chave}" deveria ser uma lista.`);
    }
  }
  return { ok: erros.length === 0, erros, versao: typeof env.versao === 'number' ? env.versao : undefined };
}
