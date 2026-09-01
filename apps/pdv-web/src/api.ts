/** Cliente do pdv-api. O PDV-web SÓ conhece o pdv-api — nunca o CRM. */

/**
 * Onde está a API, em ordem de precedência:
 *
 * 1. `window.perseuPdv.apiUrl` — PerseuPDV Desktop em modo LOCAL (ADR-020). O
 *    servidor sobe dentro do aplicativo, numa porta escolhida na hora (a fixa
 *    poderia estar ocupada por outro programa da máquina do caixa), então o
 *    endereço só existe em tempo de execução: não dá para fixar no build.
 * 2. `VITE_PDV_API_URL` — build apontando para o servidor da loja.
 * 3. localhost:3002 — desenvolvimento.
 */
function resolverBase(): string {
  const local = (window as unknown as { perseuPdv?: { apiUrl?: string } }).perseuPdv?.apiUrl;
  const bruto = local ?? (import.meta.env.VITE_PDV_API_URL as string | undefined) ?? 'http://localhost:3002';
  return bruto.replace(/\/$/, '');
}

const BASE = resolverBase();

/**
 * URL da foto de um produto — servida pelo PRÓPRIO pdv-api.
 *
 * A primeira versão apontava para o CRM por uma variável de build
 * (`VITE_CRM_URL`) que nunca foi configurada em lugar nenhum: o `src` virava um
 * caminho relativo à origem do PDV, dava 404, e o fallback escondia a imagem.
 * Nenhuma foto jamais apareceu. Agora os bytes vivem no banco do PDV e a rota é
 * do mesmo servidor que o resto — sem configuração, e funcionando offline.
 */
export function urlFotoProduto(id: string): string {
  return `${BASE}/produtos/${id}/imagem`;
}

const TOKEN_KEY = 'pdv.token';
let token: string | null = localStorage.getItem(TOKEN_KEY);
export function setToken(t: string | null) {
  token = t;
  if (t) localStorage.setItem(TOKEN_KEY, t); else localStorage.removeItem(TOKEN_KEY);
}
export function getToken() { return token; }

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(BASE + path, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers ?? {}),
    },
  });
  if (res.status === 401) {
    setToken(null);
    window.dispatchEvent(new Event('pdv-logout'));
    throw new Error('Sessão expirada. Faça login.');
  }
  if (!res.ok) {
    let msg = `Erro ${res.status}`; let code: string | undefined;
    try { const j = await res.json(); if (j?.error) msg = j.error; code = j?.code; } catch { /* ignore */ }
    const err = new Error(msg) as ApiError;
    err.status = res.status; err.code = code;
    throw err;
  }
  return res.json() as Promise<T>;
}

export interface ApiError extends Error { status?: number; code?: string }

export interface LoginResp { token: string; operador: { id: string; nome: string; papel?: string }; permissoes?: string[]; empresas: { id: string; nome: string }[] }

export interface Loja { id: string; nome: string; grupoNome: string | null; produtos: number }
export interface Produto { id: string; nome: string; categoria: string; codigo: string | null; precoVenda: number; estoqueDisponivel: number; tipoEstoque: string | null; temFoto?: boolean }
export interface ClientePdv { id: string; nome: string; telefone: string | null; documento: string | null; email?: string | null; pontos?: number; cashback?: number; nivel?: string }
export interface NovoCliente { empresaId: string; nome: string; documento?: string; telefone?: string; email?: string; nascimento?: string; observacoes?: string }
export interface ClienteHistorico {
  id: string; nome: string; documento: string | null; telefone: string | null; email: string | null;
  nivel: string; pontos: number; progressoNivel: number; cashback: number;
  totalCompras: number; valorTotalComprado: number; ticketMedio: number; ultimaCompraEm: string | null;
  ultimasCompras: { id: string; total: number; formaPagamento: string; ocorridaEm: string }[];
}
export interface CaixaResumo {
  aberto: boolean; caixaId?: string; operador?: string; valorAbertura?: number;
  quantidadeVendas?: number; totalVendas?: number; vendasDinheiro?: number;
  vendasPix?: number; vendasCartao?: number; vendasFiado?: number;
  suprimentos?: number; sangrias?: number; saldoEsperado?: number; abertoEm?: string;
}
export interface ComprovanteCaixa {
  caixaId: string; operador: string; abertura: number;
  vendas: { dinheiro: number; pix: number; cartao: number; fiado: number; total: number; quantidade: number };
  suprimentos: number; sangrias: number; esperado: number; contado: number; diferenca: number;
  justificativa: string | null; supervisor: string | null; fechadoEm: string;
}
export interface FecharCaixaResp { id: string; comprovante: ComprovanteCaixa; resumo: CaixaResumo }
export interface LogCaixa { id: string; tipo: string; operadorNome: string; detalhe: string | null; criadoEm: string }
export interface CupomItem { nome: string; quantidade: number; precoUnitario: number; subtotal: number }
export interface CupomConteudo {
  vendaId: string; loja: string; operador: string; dataHora: string; cliente?: string | null;
  itens: CupomItem[]; subtotal: number; desconto: number; total: number; formaPagamento: string; troco?: number; tipoDocumento: string;
}
export interface CupomResultado {
  cupomId: string; status: string; imprimirNavegador: boolean; modo: string; conteudo: CupomConteudo; texto: string; vias: number;
}
export interface VendaResp { vendaId: string; total: number; troco: number; pago: boolean; formaPagamento: string; cupom: CupomResultado | null }

export interface UltimaVenda {
  vendaId: string; total: number; formaPagamento: string; ocorridaEm: string; operador: string; itens: number; status: string;
  cupom: { id: string; status: string; reimpressoes: number; texto: string; conteudo: CupomConteudo } | null;
}
export interface Impressora {
  id: string; empresaId: string; nome: string; tipo: 'browser' | 'esc_pos_tcp'; ip: string | null; porta: number | null;
  modoImpressao: 'auto' | 'perguntar' | 'nao'; vias: number; tipoDocumento: string; formasAutoImprimir: string[]; padrao: boolean; ativa: boolean;
}
export type ImpressoraInput = Omit<Impressora, 'id'>;

export const api = {
  login: async (codigo: string, pin: string) => {
    const r = await req<LoginResp>('/auth/login', { method: 'POST', body: JSON.stringify({ codigo, pin }) });
    setToken(r.token);
    return r;
  },
  // Autorização de supervisor para ações críticas (desconto acima do limite etc).
  verificarSupervisor: (codigo: string, pin: string, empresaId: string, acao = 'desconto') =>
    req<{ token: string; supervisor: { id: string; nome: string }; acao: string }>('/auth/supervisor', { method: 'POST', body: JSON.stringify({ codigo, pin, empresaId, acao }) }),
  lojas: () => req<{ data: Loja[] }>('/lojas'),
  syncStatus: () => req<{ pendentes: number; em: string }>('/sync/status'),
  produtos: (empresaId: string, busca?: string) =>
    req<{ data: Produto[]; total: number }>(`/produtos?empresaId=${empresaId}${busca ? `&busca=${encodeURIComponent(busca)}` : ''}`),
  clientes: (empresaId: string, busca?: string) =>
    req<{ data: ClientePdv[] }>(`/clientes?empresaId=${empresaId}${busca ? `&busca=${encodeURIComponent(busca)}` : ''}`),
  criarCliente: (body: NovoCliente) => req<{ cliente: ClientePdv; criado: boolean }>('/clientes', { method: 'POST', body: JSON.stringify(body) }),
  clienteHistorico: (empresaId: string, id: string) => req<ClienteHistorico>(`/clientes/${id}?empresaId=${empresaId}`),
  caixaAberto: (empresaId: string) => req<CaixaResumo>(`/caixa/aberto?empresaId=${empresaId}`),
  abrirCaixa: (body: { empresaId: string; operador: string; valorAbertura?: number }) =>
    req('/caixa/abrir', { method: 'POST', body: JSON.stringify(body) }),
  fecharCaixa: (id: string, body: { valorContado?: number; justificativa?: string; aprovacaoSupervisor?: string }) =>
    req<FecharCaixaResp>(`/caixa/${id}/fechar`, { method: 'POST', body: JSON.stringify(body) }),
  bloquearCaixa: (id: string) => req(`/caixa/${id}/bloquear`, { method: 'POST' }),
  assumirCaixa: (id: string) => req<{ ok: boolean; troca: boolean }>(`/caixa/${id}/assumir`, { method: 'POST' }),
  caixaLog: (id: string) => req<{ data: LogCaixa[] }>(`/caixa/${id}/log`),
  movimentoCaixa: (id: string, body: { tipo: 'suprimento' | 'sangria'; valor: number; motivo?: string; operador: string }) =>
    req(`/caixa/${id}/movimento`, { method: 'POST', body: JSON.stringify(body) }),
  vender: (body: unknown) => req<VendaResp>('/vendas', { method: 'POST', body: JSON.stringify(body) }),
  ultimaVenda: (empresaId: string) => req<UltimaVenda>(`/vendas/ultima?empresaId=${empresaId}`),
  reimprimir: (vendaId: string) => req<CupomResultado>(`/vendas/${vendaId}/imprimir`, { method: 'POST' }),
  cancelarVenda: (vendaId: string, motivo: string, aprovacaoSupervisor?: string) =>
    req<{ vendaId: string; status: string }>(`/vendas/${vendaId}/cancelar`, { method: 'POST', body: JSON.stringify({ motivo, ...(aprovacaoSupervisor && { aprovacaoSupervisor }) }) }),
  ultimoCaixaFechado: (empresaId: string) =>
    req<{ caixa: { caixaId: string; fechadoEm: string; valorFechamento: number } | null }>(`/caixa/ultimo-fechado?empresaId=${empresaId}`),
  reabrirCaixa: (caixaId: string, aprovacaoSupervisor?: string) =>
    req(`/caixa/${caixaId}/reabrir`, { method: 'POST', body: JSON.stringify(aprovacaoSupervisor ? { aprovacaoSupervisor } : {}) }),
  confirmarCupom: (vendaId: string, sucesso: boolean) =>
    req(`/vendas/${vendaId}/cupom/confirmar`, { method: 'POST', body: JSON.stringify({ sucesso }) }),
  impressoras: (empresaId: string) => req<{ data: Impressora[] }>(`/impressoras?empresaId=${empresaId}`),
  criarImpressora: (body: Partial<ImpressoraInput> & { empresaId: string; nome: string }) =>
    req<Impressora>('/impressoras', { method: 'POST', body: JSON.stringify(body) }),
  atualizarImpressora: (id: string, body: Partial<ImpressoraInput>) =>
    req<Impressora>(`/impressoras/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  removerImpressora: (id: string) => req(`/impressoras/${id}`, { method: 'DELETE' }),
};
