/**
 * Hooks de dados (react-query) ligados à API real.
 * Cada hook recebe o empresaId da empresa selecionada.
 */
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from './api';
import { C } from './theme';
import { limitesDoSemestre } from '@churrascaria/shared';

const enabled = (empresaId?: string) => !!empresaId;

/* ---------- Dashboard ---------- */
export interface DashboardKpis {
  receitaHoje: number;
  receitaAnterior: number;
  despesasHoje: number;
  despesasAnterior: number;
  lucroLiquido: number;
  lucroAnterior: number;
  pedidosAbertos: number;
  pedidosPendentes: number;
}

export function useDashboardKpis(empresaId?: string, periodo = 'mes') {
  return useQuery({
    queryKey: ['dashboard', 'kpis', empresaId, periodo],
    queryFn: async () => (await api.get<DashboardKpis>('/dashboard/kpis', { params: { empresaId, periodo } })).data,
    enabled: enabled(empresaId),
  });
}

export interface MesFinanceiro {
  mes: string;
  mesIndex: number;
  receitas: number | null;
  despesas: number | null;
  futuro: boolean;
  /** Mês anterior à abertura da empresa — fora do gráfico (ver grafico-meses.ts). */
  antesDoInicio?: boolean;
}

/**
 * Barras do gráfico no celular: o SEMESTRE corrente, cortado na abertura da
 * empresa. Seis cabem numa tela estreita sem virar risco; e o corte é o civil
 * (Jan–Jun / Jul–Dez), não uma janela móvel de 6 meses — assim o eixo não muda
 * de forma a cada carga. Antes era `.slice(-6)`, que deslizava mês a mês.
 */
/** Rótulo honesto para a janela do gráfico: descreve o semestre, não "últimos 6". */
export function rotuloDoSemestre(hoje = new Date()): string {
  return `${hoje.getMonth() < 6 ? '1º' : '2º'} semestre de ${hoje.getFullYear()}`;
}

export function barrasDoSemestre(meses: MesFinanceiro[] | undefined, hoje = new Date()) {
  const { inicio, fim } = limitesDoSemestre(hoje.getMonth());
  return (meses ?? [])
    .filter((m) => !m.futuro && !m.antesDoInicio && m.mesIndex >= inicio && m.mesIndex <= fim)
    .map((m) => ({ m: m.mes, rec: m.receitas ?? 0, desp: m.despesas ?? 0 }));
}

export function useGraficoFinanceiro(empresaId?: string) {
  return useQuery({
    queryKey: ['dashboard', 'grafico', empresaId],
    queryFn: async () => (await api.get<MesFinanceiro[]>('/dashboard/grafico-financeiro', { params: { empresaId } })).data,
    enabled: enabled(empresaId),
  });
}

/* ---------- Estoque ---------- */
export interface EstoqueResumoItem {
  tipo: string;
  label: string;
  icone: string;
  corHex: string | null;
  total: number;
  baixoEstoque: number;
  ocupacaoPct: number;
}

export function useEstoqueResumo(empresaId?: string) {
  return useQuery({
    queryKey: ['estoque', 'resumo', empresaId],
    queryFn: async () => (await api.get<EstoqueResumoItem[]>('/estoque/resumo', { params: { empresaId } })).data,
    enabled: enabled(empresaId),
  });
}

export interface EstoqueKpis {
  totalItens: number;
  quantidadeEstoques?: number;
  baixoEstoque: number;
  movimentacoes7d?: number; // nome real do campo na API (era "movimentacao7d")
  valorInventariado?: number; // nome real do campo na API (era "valorInventario")
}

export function useEstoqueKpis(empresaId?: string) {
  return useQuery({
    queryKey: ['estoque', 'kpis', empresaId],
    queryFn: async () => (await api.get<EstoqueKpis>('/estoque/kpis', { params: { empresaId } })).data,
    enabled: enabled(empresaId),
  });
}

const DONUT_PALETTE = [C.accent, C.info, C.violet, C.success, C.warning, C.danger, C.fg3];

export function useItensMaisMovimentados(empresaId?: string) {
  return useQuery({
    queryKey: ['estoque', 'mais-movimentados', empresaId],
    queryFn: async () => {
      const data = (await api.get<{ nome: string; percentual: number }[]>('/estoque/itens-mais-movimentados', { params: { empresaId } })).data;
      return data.map((d, i) => ({ name: d.nome, pct: d.percentual, color: DONUT_PALETTE[i % DONUT_PALETTE.length]! }));
    },
    enabled: enabled(empresaId),
  });
}

export interface ItemEstoque {
  id: string;
  nome: string;
  categoria: string;
  quantidadeAtual: number;
  quantidadeMinima: number;
  tipoEstoque: string;
  status: string; // ok | baixo | zerado (calculado pela API)
  corBarra?: string;
  percentualBarra?: number;
  custoUnitario?: number;
  precoVenda?: number | null;
}

export function useItensEstoque(empresaId: string | undefined, slug: string) {
  return useQuery({
    queryKey: ['estoque', 'itens', empresaId, slug],
    queryFn: async () =>
      (await api.get<{ data: ItemEstoque[]; total: number }>('/estoque/itens', { params: { empresaId, tipoEstoque: slug, pageSize: 200 } })).data,
    enabled: enabled(empresaId) && !!slug,
  });
}

/* ---------- Pedidos ---------- */
export interface Pedido {
  id: string;
  numero: string;
  tipo: string;
  status: string;
  data: string;
  valorTotal: number;
  cliente?: { nome: string } | null;
  fornecedor?: { nome: string } | null;
}

export function usePedidos(empresaId?: string, status?: string) {
  return useQuery({
    queryKey: ['pedidos', empresaId, status],
    queryFn: async () =>
      (await api.get<{ data: Pedido[]; total: number }>('/pedidos', { params: { empresaId, status, pageSize: 100 } })).data,
    enabled: enabled(empresaId),
  });
}

/* ---------- Alertas ---------- */
export interface Alerta {
  id: string;
  severidade: string; // 'critico' | 'alerta' | 'info' (ou similar)
  titulo: string;
  descricao: string;
  geradoEm: string; // campo real do modelo Alerta (era "createdAt", que não existe)
  lido: boolean;
}

export interface AlertasResp {
  data: Alerta[];
  total: number;
  naoLidos: number;
  criticosNaoLidos: number;
}

export function useAlertas(empresaId?: string, apenasNaoLidos = false) {
  return useQuery({
    queryKey: ['alertas', empresaId, apenasNaoLidos],
    queryFn: async () =>
      (await api.get<AlertasResp>('/alertas', {
        params: { empresaId, pageSize: 50, ...(apenasNaoLidos && { lido: 'false' }) },
      })).data,
    enabled: enabled(empresaId),
  });
}
/**
 * Marca todos os alertas da empresa como lidos.
 *
 * O botão ✓ existia na barra da tela de Alertas sem handler nenhum: parecia
 * clicável e não fazia nada. A rota já existia no backend.
 */
export function useMarcarTodosLidos(empresaId?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => (await api.patch('/alertas/marcar-todos-lidos', null, { params: { empresaId } })).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['alertas'] }),
  });
}


/* ---------- Itens mais movimentados (home) ---------- */
export interface ItemMovimentado {
  itemId: string;
  nome: string;
  totalMovimentacoes: number;
  entradas: number;
  saidas: number;
}

export function useItensMovimentados(empresaId?: string) {
  return useQuery({
    queryKey: ['dashboard', 'itens-movimentados', empresaId],
    queryFn: async () => (await api.get<ItemMovimentado[]>('/dashboard/itens-movimentados', { params: { empresaId } })).data,
    enabled: enabled(empresaId),
  });
}

/* ---------- Despesas ---------- */
export interface Despesa {
  id: string;
  dataVencimento: string;
  descricao: string;
  categoria: string;
  subcategoria: string | null;
  valor: number;
  status: string;
}

export function useDespesas(empresaId?: string, status?: string) {
  return useQuery({
    queryKey: ['despesas', empresaId, status],
    queryFn: async () =>
      (await api.get<{ data: Despesa[]; total: number }>('/despesas', { params: { empresaId, status, pageSize: 100 } })).data,
    enabled: enabled(empresaId),
  });
}

/* ---------- Categorias (white-label, com subcategorias) ---------- */
export interface Categoria {
  id: string;
  escopo: string;
  categoriaPaiId: string | null;
  nome: string;
  ativo: boolean;
}

const CAT_DEFAULTS: Record<string, string[]> = {
  despesa: ['Fixas', 'Variáveis', 'Fornecedores', 'Impostos'],
  receita: ['Vendas', 'Serviços', 'Outros'],
  estoque: ['Geral'],
};

export function useCategorias(escopo: string) {
  const q = useQuery({
    queryKey: ['admin', 'categorias', escopo],
    queryFn: async () => (await api.get<Categoria[]>('/admin/categorias', { params: { escopo } })).data,
    staleTime: 60_000,
  });
  const ativas = (q.data ?? []).filter((c) => c.ativo);
  const raizes = ativas.filter((c) => !c.categoriaPaiId);
  const nomes = raizes.length > 0 ? raizes.map((c) => c.nome) : (CAT_DEFAULTS[escopo] ?? []);
  const subcategoriasDe = (nomeRaiz: string): string[] => {
    const raiz = raizes.find((c) => c.nome === nomeRaiz);
    if (!raiz) return [];
    return ativas.filter((c) => c.categoriaPaiId === raiz.id).map((c) => c.nome);
  };
  return { nomes, subcategoriasDe };
}

export interface DespesasKpis {
  total: number;
  pagas: number;
  pendentes: number;
  atrasadas: number;
  quantidadeAtrasadas: number;
}

export function useDespesasKpis(empresaId?: string) {
  return useQuery({
    queryKey: ['despesas', 'kpis', empresaId],
    queryFn: async () => (await api.get<DespesasKpis>('/despesas/kpis', { params: { empresaId, periodo: 'ano' } })).data,
    enabled: enabled(empresaId),
  });
}

/* ---------- Receitas ---------- */
export interface Receita {
  id: string;
  data: string;
  descricao: string;
  categoria: string;
  subcategoria: string | null;
  valor: number;
  status: string;
  cliente?: { nome: string } | null;
}

export function useReceitas(empresaId?: string, status?: string) {
  return useQuery({
    queryKey: ['receitas', empresaId, status],
    queryFn: async () => (await api.get<{ data: Receita[]; total: number }>('/receitas', { params: { empresaId, status, pageSize: 100 } })).data,
    enabled: enabled(empresaId),
  });
}

export interface ReceitasKpis { total: number; recebidas: number; pendentes: number; inadimplentes: number }
export function useReceitasKpis(empresaId?: string) {
  return useQuery({
    queryKey: ['receitas', 'kpis', empresaId],
    queryFn: async () => (await api.get<ReceitasKpis>('/receitas/kpis', { params: { empresaId, periodo: 'ano' } })).data,
    enabled: enabled(empresaId),
  });
}

/* ---------- CRM: Clientes ---------- */
export interface Cliente {
  id: string;
  nome: string;
  email: string | null;
  telefone: string | null;
  segmento: string; // PF | PJ
  cpfCnpj: string | null;
  ticketMedio: number;
  ultimaCompra: string | null;
  totalCompras: number;
}

export function useClientes(empresaId?: string) {
  return useQuery({
    queryKey: ['clientes', empresaId],
    queryFn: async () => (await api.get<{ data: Cliente[]; total: number }>('/clientes', { params: { empresaId, pageSize: 200 } })).data,
    enabled: enabled(empresaId),
  });
}

/* ---------- CRM: Fornecedores ---------- */
export interface Fornecedor {
  id: string;
  nome: string;
  email: string | null;
  telefone: string | null;
  cnpj: string | null;
  cidade: string | null;
  categoria: string;
  volume30d: number;
  score: number;
  ultimoPedido: string | null;
}

export function useFornecedores(empresaId?: string) {
  return useQuery({
    queryKey: ['fornecedores', empresaId],
    queryFn: async () => (await api.get<{ data: Fornecedor[]; total: number }>('/fornecedores', { params: { empresaId, pageSize: 200 } })).data,
    enabled: enabled(empresaId),
  });
}

/* ---------- RH: Funcionários ---------- */
export interface Funcionario {
  id: string;
  nome: string;
  cargo: string;
  status: string;
  salario: number;
  dataAdmissao: string;
}

export function useFuncionarios(empresaId?: string) {
  return useQuery({
    queryKey: ['rh', 'funcionarios', empresaId],
    queryFn: async () => (await api.get<{ data: Funcionario[]; total: number }>('/rh/funcionarios', { params: { empresaId, pageSize: 200 } })).data,
    enabled: enabled(empresaId),
  });
}

export interface RhKpis { total: number; folhaMensal: number; emFerias: number; turnover12m: number }
export function useRhKpis(empresaId?: string) {
  return useQuery({
    queryKey: ['rh', 'kpis', empresaId],
    queryFn: async () => (await api.get<RhKpis>('/rh/kpis', { params: { empresaId } })).data,
    enabled: enabled(empresaId),
  });
}

/* ---------- Pedido (detalhe) ---------- */
export interface PedidoItem { id: string; produtoNome: string; quantidade: number; precoUnitario: number; subtotal: number }
export interface PedidoDetalhe extends Pedido {
  observacoes?: string | null;
  pagamento?: string | null;
  itens?: PedidoItem[];
}

export function usePedido(id?: string) {
  return useQuery({
    queryKey: ['pedido', id],
    queryFn: async () => (await api.get<PedidoDetalhe>(`/pedidos/${id}`)).data,
    enabled: !!id,
  });
}

export interface PedidoHistoricoEvento {
  id: string;
  evento: string;
  descricao: string;
  usuarioEmail: string | null;
  createdAt: string;
}

export function usePedidoHistorico(id?: string) {
  return useQuery({
    queryKey: ['pedido', id, 'historico'],
    queryFn: async () => (await api.get<PedidoHistoricoEvento[]>(`/pedidos/${id}/historico`)).data,
    enabled: !!id,
  });
}

/* ---------- Unidades (para cadastro de funcionário) ---------- */
export interface Unidade { id: string; nome: string; codigo: string | null }

export function useUnidades(empresaId?: string) {
  return useQuery({
    queryKey: ['empresas', 'unidades', empresaId],
    queryFn: async () => (await api.get<Unidade[]>(`/empresas/${empresaId}/unidades`)).data,
    enabled: enabled(empresaId),
  });
}

/* ---------- Produtos (itens de estoque, para montar pedido) ---------- */
export function useProdutos(empresaId?: string) {
  return useQuery({
    queryKey: ['estoque', 'produtos', empresaId],
    queryFn: async () => (await api.get<{ data: ItemEstoque[]; total: number }>('/estoque/itens', { params: { empresaId, pageSize: 300 } })).data.data,
    enabled: enabled(empresaId),
  });
}

/* ---------- Estoque: extrato (movimentações auditadas de um item) ---------- */
export interface MovimentacaoExtrato {
  id: string;
  tipo: string; // entrada | saida
  motivo: string | null;
  // null/'pedido'/'transferencia' = movimentação simples (motivo null); 'ajuste' = perda/ajuste
  // com motivo real. Só confiamos no motivo quando referenceType === 'ajuste'.
  referenceType: string | null;
  quantidade: number;
  status: string | null; // aprovada | pendente | recusada (ajustes) | null (mov simples)
  responsavel: string | null;
  observacao: string | null;
  createdAt: string;
  createdBy?: { nome: string; email: string } | null;
  aprovadoPor?: { nome: string } | null;
}

export function useExtratoItem(itemId?: string) {
  return useQuery({
    queryKey: ['estoque', 'extrato', itemId],
    queryFn: async () => (await api.get<{ data: MovimentacaoExtrato[]; total: number }>(`/estoque/itens/${itemId}/extrato`, { params: { pageSize: 40 } })).data,
    enabled: !!itemId,
  });
}

/* ---------- Estoque: fila de ajustes pendentes (aprovação do dono) ---------- */
export interface AjustePendente {
  id: string;
  tipo: string;
  motivo: string | null;
  quantidade: number;
  status: string;
  observacao: string | null;
  createdAt: string;
  item: { id: string; nome: string; quantidadeAtual: number } | null;
  createdBy?: { nome: string; email: string } | null;
}

export function useAjustesPendentes(empresaId?: string) {
  return useQuery({
    queryKey: ['estoque', 'ajustes', 'pendentes', empresaId],
    queryFn: async () => (await api.get<AjustePendente[]>('/estoque/ajustes', { params: { empresaId, status: 'pendente' } })).data,
    enabled: enabled(empresaId),
  });
}

/* ═══════════════════════════════════════════════════════════════════════════
   GESTÃO FINANCEIRA — paridade com a web (fluxo de caixa, DRE, executivo,
   contas a pagar/receber). Mesmos endpoints do CRM: nada de regra duplicada.
   ═══════════════════════════════════════════════════════════════════════════ */

/* ---------- Fluxo de caixa ---------- */
export interface DiaFluxo {
  data: string;
  entradasPrevistas: number;
  entradasRealizadas: number;
  saidasPrevistas: number;
  saidasRealizadas: number;
  saldoAcumulado: number;
}
export interface FluxoCaixaResp {
  saldoInicial: number;
  dias: DiaFluxo[];
  totais: {
    entradasPrevistas: number; entradasRealizadas: number;
    saidasPrevistas: number; saidasRealizadas: number; saldoPrevisto: number;
  };
}

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** horizonte: '30' | '60' | '90' (dias à frente) | 'mes' | 'ano' */
export function useFluxoCaixa(empresaId?: string, horizonte: string = '30', saldoInicial = 0) {
  return useQuery({
    queryKey: ['fluxo-caixa', empresaId, horizonte, saldoInicial],
    queryFn: async () => {
      const params: Record<string, string> = { empresaId: empresaId!, saldoInicial: String(saldoInicial) };
      if (horizonte === 'mes' || horizonte === 'ano') params.periodo = horizonte;
      else {
        const fim = new Date();
        fim.setDate(fim.getDate() + Number(horizonte));
        params.periodo = 'personalizado';
        params.inicio = iso(new Date());
        params.fim = iso(fim);
      }
      return (await api.get<FluxoCaixaResp>('/financeiro/fluxo-caixa', { params })).data;
    },
    enabled: enabled(empresaId),
  });
}

/* ---------- DRE ---------- */
/** Espelha `GET /relatorios/dre`: a API manda `label`/`tipo`. A interface antiga
 *  declarava `rotulo`/`destaque`/`nivel`, que não existem na resposta — o DRE do
 *  celular vinha renderizando a tabela SEM os nomes das linhas, só os valores. */
export interface LinhaDRE {
  chave: string;
  label: string;
  valor: number;
  tipo: 'receita' | 'deducao' | 'subtotal' | 'resultado';
}
export interface DreResp {
  periodo: { tipo: string; inicio: string; fim: string };
  receitaLiquida: number;
  lucroBruto: number;
  ebitda: number;
  resultadoLiquido: number;
  margemBrutaPct: number;
  margemEbitdaPct: number;
  margemLiquidaPct: number;
  avisoCentro: string | null;
  linhas: LinhaDRE[];
}

export function useDre(empresaId?: string, periodo = 'mes') {
  return useQuery({
    queryKey: ['dre', empresaId, periodo],
    queryFn: async () =>
      (await api.get<DreResp>('/relatorios/dre', { params: { empresaId, periodo, grupo: 'false' } })).data,
    enabled: enabled(empresaId),
  });
}

/* ---------- Dashboard executivo ---------- */
/**
 * Espelha `GET /financeiro/dashboard-executivo`.
 *
 * A interface anterior descrevia outra resposta inteira (receita/despesa/lucro/
 * margemPct/inadimplencia, e topCategorias com {nome,valor}) — nada disso é
 * enviado. A tela mostrava R$ 0,00 em todos os indicadores e "R$ NaN" na lista.
 * O `[k: string]: unknown` no fim é que escondia o erro: com index signature,
 * qualquer acesso passa no typecheck. Por isso ele não volta aqui.
 */
export interface TopItem { label: string; total: number }

export interface ExecutivoResp {
  risco: {
    contasVencidas: number;
    valorVencido: number;
    recebimentosVencidos: number;
    valorAReceberVencido: number;
  };
  topClientes: TopItem[];
  topFornecedores: TopItem[];
  topCategorias: TopItem[];
  topCentrosCusto: TopItem[];
  agenda: { tipo: string; descricao: string; parte: string | null; valor: number; data: string; dias: number }[];
}

export function useDashboardExecutivo(empresaId?: string, periodo = 'mes') {
  return useQuery({
    queryKey: ['executivo', empresaId, periodo],
    queryFn: async () =>
      (await api.get<ExecutivoResp>('/financeiro/dashboard-executivo', { params: { empresaId, periodo } })).data,
    enabled: enabled(empresaId),
  });
}

/* ---------- Centros de custo (rollup) ---------- */
export interface CentroRollup {
  centro: { id: string; nome: string; codigo: string | null };
  nivel: number;
  proprio: { despesas: number; receitas: number };
  total: { despesas: number; receitas: number };
  saldo: number;
  filhos: CentroRollup[];
}
export interface RollupResp {
  arvore: CentroRollup[];
  semCentro: { despesas: number; receitas: number };
}

export function useCentrosCustoRollup(empresaId?: string, periodo = 'mes') {
  return useQuery({
    queryKey: ['centros-custo', 'rollup', empresaId, periodo],
    queryFn: async () =>
      (await api.get<RollupResp>('/financeiro/centros-custo/rollup', { params: { empresaId, periodo } })).data,
    enabled: enabled(empresaId),
  });
}

/* ---------- Recorrências ---------- */
export interface Recorrencia {
  id: string;
  tipo: 'despesa' | 'receita';
  descricao: string;
  categoria: string;
  valor: number;
  diaVencimento: number;
  ativa: boolean;
  proximaGeracao: string;
}

export function useRecorrencias(empresaId?: string, tipo?: string) {
  return useQuery({
    queryKey: ['recorrencias', empresaId, tipo],
    queryFn: async () =>
      (await api.get<{ data: Recorrencia[] } | Recorrencia[]>('/recorrencias', { params: { empresaId, tipo } })).data,
    enabled: enabled(empresaId),
    select: (d) => (Array.isArray(d) ? d : (d.data ?? [])),
  });
}

/* ---------- Compras (motor de NF-e, ADR-016) ---------- */
export interface DocumentoCompra {
  id: string;
  origem: string;
  status: string;
  fornecedorNome: string | null;
  numeroNota: string | null;
  dataEmissao: string | null;
  valorTotal: number | null;
  confiancaMedia: number | null;
  recebidoEm: string;
  _count?: { itens: number };
}

export function useDocumentosCompra(empresaId?: string, status?: string) {
  return useQuery({
    queryKey: ['compras', 'documentos', empresaId, status],
    queryFn: async () =>
      (await api.get<{ documentos: DocumentoCompra[] }>('/compras/documentos', { params: { empresaId, status } })).data
        .documentos,
    enabled: enabled(empresaId),
  });
}

export interface ItemDocumento {
  id: string;
  descricaoNota: string;
  quantidade: number;
  unidade: string | null;
  valorUnitario: number;
  valorTotal: number;
  valorLiquido: number | null;
  statusVinculo: string;
  confianca: number | null;
  produtoNomeSnapshot: string | null;
  produto?: { id: string; nome: string } | null;
}
export interface DocumentoDetalhe extends DocumentoCompra {
  itens: ItemDocumento[];
  despesas?: { id: string; valor: number; status: string; dataVencimento: string }[];
  parcelas?: { numero: string; vencimento: string | null; valor: number }[];
}

export function useDocumentoCompra(id?: string, empresaId?: string) {
  return useQuery({
    queryKey: ['compras', 'documento', id],
    queryFn: async () =>
      (await api.get<DocumentoDetalhe>(`/compras/documentos/${id}`, { params: { empresaId } })).data,
    enabled: !!id && !!empresaId,
  });
}

/* ---------- Conciliação bancária ---------- */
export interface SugestaoConc {
  vinculoTipo: string; vinculoId: string; label: string; descricao: string;
  valor: number; data: string; score: number; valorExato: boolean; diffDias: number;
}
export interface TransacaoBanco {
  id: string; data: string; valor: number; tipo: 'credito' | 'debito';
  descricao: string; documento?: string | null; status: string; sugestoes: SugestaoConc[];
}
export interface ConciliacaoResp {
  transacoes: TransacaoBanco[];
  resumo: { total: number; pendentes: number; conciliadas: number; ignoradas: number };
}

export function useConciliacao(empresaId?: string, status?: string) {
  return useQuery({
    queryKey: ['conciliacao', empresaId, status],
    queryFn: async () =>
      (await api.get<ConciliacaoResp>('/financeiro/conciliacao/transacoes', { params: { empresaId, status } })).data,
    enabled: enabled(empresaId),
  });
}

/* ---------- CRM comercial ---------- */
export interface Lead {
  id: string; nome: string; email: string | null; telefone: string | null;
  origem: string; status: string; observacoes: string | null; createdAt: string;
}
export function useLeads(empresaId?: string, status?: string) {
  return useQuery({
    queryKey: ['leads', empresaId, status],
    queryFn: async () =>
      (await api.get<{ data: Lead[] }>('/leads', { params: { empresaId, status, pageSize: 100 } })).data.data,
    enabled: enabled(empresaId),
  });
}

export interface Oportunidade {
  id: string; titulo: string; etapa: string; valorEstimado: number;
  probabilidade: number; dataFechamentoPrevista: string | null;
  lead?: { nome: string } | null; cliente?: { nome: string } | null;
}
export function useOportunidades(empresaId?: string) {
  return useQuery({
    queryKey: ['oportunidades', empresaId],
    queryFn: async () =>
      // `/oportunidades` devolve um ARRAY, não um envelope paginado. O `.data.data`
      // daqui virava undefined — a query estourava ("Query data cannot be undefined")
      // e o Pipeline mostrava 0 oportunidades mesmo com negócios em aberto.
      (await api.get<Oportunidade[]>('/oportunidades', { params: { empresaId, pageSize: 200 } })).data,
    enabled: enabled(empresaId),
  });
}

/* ── Conta, governança e administração do grupo (telas trazidas para o mobile) ──
 * Ver ADR-012, adendo de 2026-08-29: a decisão original mantinha isso só na web.
 */

/**
 * Espelha `GET /auth/sessoes` — conferido contra a resposta real, não escrito de
 * memória: a API manda `createdAt` e NÃO informa qual sessão é a atual.
 */
export interface SessaoAtiva { id: string; dispositivo: string | null; ip: string | null; createdAt: string }

export function useSessoes() {
  return useQuery({
    queryKey: ['sessoes'],
    queryFn: async () => (await api.get<SessaoAtiva[]>('/auth/sessoes')).data,
  });
}

export function useEncerrarSessao() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => (await api.delete(`/auth/sessoes/${id}`)).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['sessoes'] }),
  });
}

export function useTrocarSenha() {
  return useMutation({
    mutationFn: async (v: { senhaAtual: string; novaSenha: string }) => (await api.post('/auth/senha', v)).data,
  });
}

/**
 * Espelha `GET /backups` — conferido contra o `select` do backend. Não tem
 * `empresaNome` (a lista já é filtrada por empresa) e traz quem gerou e o total
 * de registros, que é o que diz se a cópia está completa.
 */
export interface BackupResumo {
  id: string;
  createdAt: string;
  tamanhoBytes: number | null;
  versao: string;
  criadoPorNome: string | null;
  checksum: string;
  totalRegistros: number;
}

export function useBackups(empresaId?: string) {
  return useQuery({
    queryKey: ['backups', empresaId],
    queryFn: async () => (await api.get<BackupResumo[]>('/backups', { params: { empresaId } })).data,
    enabled: enabled(empresaId),
  });
}

export function useGerarBackup(empresaId?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => (await api.post('/backups', { empresaId })).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['backups'] }),
  });
}

export interface UsuarioAdmin {
  id: string; nome: string; email: string; ultimoLoginEm: string | null; twoFactorEnabled: boolean;
  empresas: { id: string; nome: string; papel: string }[];
}

export function useUsuariosAdmin() {
  return useQuery({
    queryKey: ['admin', 'usuarios'],
    queryFn: async () => (await api.get<UsuarioAdmin[]>('/admin/usuarios')).data,
  });
}

export interface EstruturaGrupo {
  grupos: { id: string; nome: string }[];
  empresas: { id: string; nome: string; unidades: { id: string; nome: string; codigo: string; cidade: string }[]; usuariosCount: number }[];
  kpis: { totalUsuarios: number; ativos30d: number; masters: number; convitesAbertos: number };
}

export function useEstruturaGrupo() {
  return useQuery({
    queryKey: ['admin', 'estrutura'],
    queryFn: async () => (await api.get<EstruturaGrupo>('/admin/estrutura')).data,
  });
}
