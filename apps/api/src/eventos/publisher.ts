/**
 * CRM → ecossistema: publica eventos de domínio na fila do barramento.
 * O CRM não conhece o PDV — só emite eventos padronizados (@perseu/contracts).
 * Best-effort: falha de publicação nunca derruba a requisição do CRM.
 */
import { Queue } from 'bullmq';
import { FILA_CRM_PARA_PDV, OPCOES_PUBLICACAO, criarEvento, type ProdutoUpsert, type ClienteUpsert, type EmpresaUpsert, type OperadorUpsert, type TipoEvento } from '@perseu/contracts';

const connection = {
  host: process.env['REDIS_HOST'] ?? 'localhost',
  port: parseInt(process.env['REDIS_PORT'] ?? '6379'),
};

// Fila criada sob demanda (não no import) — assim os testes não abrem Redis.
let _fila: Queue | null = null;
function fila(): Queue {
  if (!_fila) _fila = new Queue(FILA_CRM_PARA_PDV, { connection });
  return _fila;
}

async function publicar(tipo: TipoEvento, payload: unknown) {
  if (process.env['NODE_ENV'] === 'test') return; // sem barramento em testes
  try {
    const ev = criarEvento(tipo, payload);
    await fila().add(tipo, ev, { jobId: ev.id, ...OPCOES_PUBLICACAO });
  } catch (e) {
    console.error(`[eventos] falha ao publicar ${tipo}:`, (e as Error).message);
  }
}

/** Mapeia um ItemEstoque do CRM para o contrato ProdutoUpsert. */
export function produtoDeItem(item: {
  id: string; empresaId: string; nome: string; categoria: string;
  codigoQr?: string | null; precoVenda?: unknown; custoUnitario?: unknown; quantidadeAtual?: unknown;
  tipoEstoque?: string | null; deletedAt?: Date | null; imagemUrl?: string | null;
}): ProdutoUpsert {
  const preco = item.precoVenda != null ? Number(item.precoVenda) : item.custoUnitario != null ? Number(item.custoUnitario) : 0;
  return {
    id: item.id,
    empresaId: item.empresaId,
    nome: item.nome,
    categoria: item.categoria,
    codigo: item.codigoQr ?? null,
    imagemUrl: item.imagemUrl ?? null,
    precoVenda: preco,
    estoqueDisponivel: item.quantidadeAtual != null ? Number(item.quantidadeAtual) : 0,
    ativo: item.deletedAt == null,
    tipoEstoque: item.tipoEstoque ?? undefined,
    atualizadoEm: new Date().toISOString(),
  };
}

/** Mapeia um Cliente do CRM para o contrato ClienteUpsert (fidelidade + métricas). */
export function clienteUpsertDe(c: {
  id: string; empresaId: string; nome: string; telefone?: string | null; cpfCnpj?: string | null;
  email?: string | null; nascimento?: Date | null; observacoes?: string | null;
  pontos?: number | null; cashback?: unknown; nivel?: string | null; progressoNivel?: number | null;
  totalCompras?: number | null; valorTotalComprado?: unknown; ticketMedio?: unknown; ultimaCompraEm?: Date | null;
}): ClienteUpsert {
  return {
    id: c.id, empresaId: c.empresaId, nome: c.nome,
    telefone: c.telefone ?? null, documento: c.cpfCnpj ?? null,
    email: c.email ?? null, nascimento: c.nascimento ? c.nascimento.toISOString() : null, observacoes: c.observacoes ?? null,
    pontos: c.pontos ?? 0, cashback: c.cashback != null ? Number(c.cashback) : 0, nivel: c.nivel ?? 'bronze', progressoNivel: c.progressoNivel ?? 0,
    totalCompras: c.totalCompras ?? 0, valorTotalComprado: c.valorTotalComprado != null ? Number(c.valorTotalComprado) : 0,
    ticketMedio: c.ticketMedio != null ? Number(c.ticketMedio) : 0, ultimaCompraEm: c.ultimaCompraEm ? c.ultimaCompraEm.toISOString() : null,
  };
}

/** Mapeia Empresa + EmpresaConfig para o contrato EmpresaUpsert (config do PDV). */
export function empresaUpsertDe(e: { id: string; nome: string; grupoNome?: string | null; automacoes?: unknown }): EmpresaUpsert {
  const a = (e.automacoes ?? {}) as { pdvExigirCliente?: boolean; pdvExigirCpf?: boolean };
  return { id: e.id, nome: e.nome, grupoNome: e.grupoNome ?? null, exigirCliente: a.pdvExigirCliente === true, exigirCpf: a.pdvExigirCpf === true };
}

export const publicarProdutoUpsert = (p: ProdutoUpsert) => publicar('produto.upsert', p);
export const publicarProdutoRemovido = (id: string, empresaId: string) => publicar('produto.removido', { id, empresaId });
export const publicarClienteUpsert = (c: ClienteUpsert) => publicar('cliente.upsert', c);
export const publicarEmpresaUpsert = (e: EmpresaUpsert) => publicar('empresa.upsert', e);
export const publicarOperadorUpsert = (o: OperadorUpsert) => publicar('operador.upsert', o);
export const publicarOperadorRemovido = (id: string) => publicar('operador.removido', { id });
