import { useState, useMemo, lazy, Suspense } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, Card, Input, KPI, PageHeader, Select, tdStyle, thStyle } from '../ui/primitives';
import { Modal, ConfirmDialog } from '../ui/Modal';
import { Icons } from '../ui/icons';
import {
  formatarMoeda,
  formatarBannerAtrasadas,
  formatarPaginacao,
  type ChaveNFe,
} from '@churrascaria/shared';
import { api, downloadPdf, type Paginated } from '../lib/api';
import { useAuth } from '../auth/AuthContext';
import { DespesaForm, type DespesaFormValues, type DespesaStatus } from './despesas/DespesaForm';
import { useCategorias } from '../grupo/useCategorias';
import { usePeriodo, periodoParams } from '../periodo/PeriodoContext';
import { PeriodFilter } from '../ui/PeriodFilter';

// carregado sob demanda — só baixa a lib de leitura de QR ao abrir o scanner
const ScannerNota = lazy(() =>
  import('./despesas/ScannerNota').then((m) => ({ default: m.ScannerNota })),
);

/** Pré-preenche o formulário a partir dos dados extraídos da chave da NF-e/NFC-e. */
function prefillDeChave(c: ChaveNFe): Partial<DespesaFormValues> {
  const emissao = `${String(c.mes).padStart(2, '0')}/${c.ano}`;
  return {
    numeronf: String(c.numeroInt),
    descricao: `Compra ${c.modelo} nº ${c.numeroInt}`,
    observacoes: `Chave ${c.modelo}: ${c.chave} · Emitente CNPJ ${c.cnpjFormatado} · Emissão ${emissao}`,
  };
}

type Status = 'Pago' | 'Pendente' | 'Atrasado' | 'Cancelado';
type Categoria = string;

interface DespesaApi {
  id: string;
  dataVencimento: string;
  descricao: string;
  empresaId: string;
  categoria: Categoria;
  subcategoria: string | null;
  centroCusto: string | null;
  centroCustoId: string | null;
  fornecedorId: string | null;
  numeronf: string | null;
  valor: number;
  valorPago: number | null;
  status: Status;
  formaPagamento: string | null;
  contaBanco: string | null;
  dataPagamento: string | null;
  juros: number;
  multa: number;
  desconto: number;
  jurosCalculados: number;
  diasAtraso: number;
  observacoes?: string | null;
}

const numStr = (s?: string) => Number((s ?? '').toString().replace(',', '.')) || 0;

/** Converte os valores do formulário no corpo da API (campos condicionais por status). */
function toPayload(v: DespesaFormValues): Record<string, unknown> {
  const body: Record<string, unknown> = {
    dataVencimento: v.dataVencimento,
    descricao: v.descricao,
    categoria: v.categoria,
    subcategoria: v.subcategoria || undefined,
    centroCusto: v.centroCusto || undefined,
    centroCustoId: v.centroCustoId || null,
    fornecedorId: v.fornecedorId || undefined,
    valor: Number(v.valor),
    status: v.status,
    numeronf: v.numeronf || undefined,
    observacoes: v.observacoes || undefined,
  };
  if (v.status === 'Pago') {
    body.dataPagamento = v.dataPagamento || v.dataVencimento;
    body.formaPagamento = v.formaPagamento || undefined;
    body.contaBanco = v.contaBanco || undefined;
    body.juros = numStr(v.juros);
    body.multa = numStr(v.multa);
    body.desconto = numStr(v.desconto);
  }
  if (v.status === 'Parcelado' && v.parcelas) {
    body.parcelas = parseInt(v.parcelas) || undefined;
  }
  return body;
}

interface DespesasKpis {
  total: number;
  pagas: number;
  pendentes: number;
  atrasadas: number;
  jurosAplicados: number;
  quantidadeAtrasadas: number;
}

const CATEGORIA_TONE_DEFAULT: Record<string, 'violet' | 'danger' | 'success' | 'warning' | 'info' | 'accent' | 'neutral'> = {
  Fixas: 'violet',
  Insumos: 'danger',
  'Variáveis': 'success',
  Retiradas: 'warning',
};

function categoriaTone(nome: string): 'violet' | 'danger' | 'success' | 'warning' | 'info' | 'accent' | 'neutral' {
  return CATEGORIA_TONE_DEFAULT[nome] ?? 'neutral';
}

export function Despesas({ embutido }: { embutido?: boolean } = {}) {
  const { empresaSelecionada, podeAcao } = useAuth();
  const empresaId = empresaSelecionada?.id ?? '';
  const periodo = usePeriodo();
  const qc = useQueryClient();
  const { nomes: categoriasGrupo } = useCategorias('despesa');
  const [filtroStatus, setFiltroStatus] = useState<'Todas' | Status>('Todas');
  const [filtroCategoria, setFiltroCategoria] = useState<'Todas' | Categoria>('Todas');
  const [filtroCentroCusto, setFiltroCentroCusto] = useState<string>('Todos');
  const [busca, setBusca] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 50;

  const [novaAberta, setNovaAberta] = useState(false);
  const [scannerAberto, setScannerAberto] = useState(false);
  const [prefill, setPrefill] = useState<Partial<DespesaFormValues> | null>(null);
  const [editar, setEditar] = useState<DespesaApi | null>(null);
  const [excluir, setExcluir] = useState<DespesaApi | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const abrirNovaManual = () => {
    setPrefill(null);
    setNovaAberta(true);
  };

  const kpisQuery = useQuery({
    queryKey: ['despesas', 'kpis', empresaId, periodo.modo, periodo.inicioISO, periodo.fimISO],
    queryFn: async () =>
      (await api.get<DespesasKpis>('/despesas/kpis', { params: { empresaId, ...periodoParams(periodo) } })).data,
    enabled: !!empresaId,
  });

  const listQuery = useQuery({
    queryKey: ['despesas', 'list', { empresaId, filtroStatus, filtroCategoria, filtroCentroCusto, busca, page, modo: periodo.modo, ini: periodo.inicioISO, fim: periodo.fimISO }],
    queryFn: async () =>
      (
        await api.get<Paginated<DespesaApi>>('/despesas', {
          params: {
            empresaId,
            status: filtroStatus !== 'Todas' ? filtroStatus : undefined,
            categoria: filtroCategoria !== 'Todas' ? filtroCategoria : undefined,
            centroCusto: filtroCentroCusto !== 'Todos' ? filtroCentroCusto : undefined,
            busca: busca.length >= 2 ? busca : undefined,
            inicio: periodo.inicioISO,
            fim: periodo.fimISO,
            page,
            pageSize,
          },
        })
      ).data,
    enabled: !!empresaId,
  });

  const atrasadasQuery = useQuery({
    queryKey: ['despesas', 'banner-atrasadas', empresaId],
    queryFn: async () =>
      (
        await api.get<Paginated<DespesaApi>>('/despesas', {
          params: { empresaId, status: 'Atrasado', pageSize: 100 },
        })
      ).data,
    enabled: !!empresaId,
  });

  const fornecedoresQuery = useQuery({
    queryKey: ['fornecedores', 'select', empresaId],
    queryFn: async () =>
      (await api.get<Paginated<{ id: string; nome: string }>>('/fornecedores', { params: { empresaId, pageSize: 100 } })).data,
    enabled: !!empresaId,
  });
  const fornecedores = fornecedoresQuery.data?.data ?? [];

  const centrosCustoQuery = useQuery({
    queryKey: ['despesas', 'centros-custo', empresaId],
    queryFn: async () => (await api.get<string[]>('/despesas/centros-custo', { params: { empresaId } })).data,
    enabled: !!empresaId,
  });
  const centrosCusto = centrosCustoQuery.data ?? [];

  const invalidateAll = () => {
    qc.invalidateQueries({ queryKey: ['despesas'] });
  };

  const criarMutation = useMutation({
    mutationFn: async (v: DespesaFormValues) =>
      (await api.post('/despesas', { empresaId, ...toPayload(v) })).data,
    onSuccess: (data) => {
      setNovaAberta(false);
      invalidateAll();
      setFeedback(
        data && typeof data === 'object' && 'parcelado' in data
          ? `${(data as { parcelas: number }).parcelas} parcelas criadas com sucesso`
          : 'Despesa criada com sucesso',
      );
    },
  });

  const editarMutation = useMutation({
    mutationFn: async ({ id, v }: { id: string; v: DespesaFormValues }) =>
      (await api.put(`/despesas/${id}`, toPayload(v))).data,
    onSuccess: () => {
      setEditar(null);
      invalidateAll();
      setFeedback('Despesa atualizada');
    },
  });

  const marcarPagoMutation = useMutation({
    mutationFn: async (id: string) => (await api.put(`/despesas/${id}`, { status: 'Pago' })).data,
    onSuccess: () => {
      invalidateAll();
      setFeedback('Despesa marcada como paga');
    },
  });

  const excluirMutation = useMutation({
    mutationFn: async (id: string) => (await api.delete(`/despesas/${id}`)).data,
    onSuccess: () => {
      setExcluir(null);
      invalidateAll();
      setFeedback('Despesa excluída');
    },
  });

  const k = kpisQuery.data;
  const despesas = listQuery.data?.data ?? [];

  const banner = useMemo(() => {
    const atr = atrasadasQuery.data?.data ?? [];
    const nomes = atr.map((d) => d.descricao);
    const valor = atr.reduce((s, d) => s + Number(d.valor), 0);
    return formatarBannerAtrasadas(nomes, atr.length, valor);
  }, [atrasadasQuery.data]);

  const exportarPdf = async () => {
    try {
      await downloadPdf('/export/despesas.pdf', {
        empresaId,
        status: filtroStatus !== 'Todas' ? filtroStatus : undefined,
        categoria: filtroCategoria !== 'Todas' ? filtroCategoria : undefined,
        busca: busca.length >= 2 ? busca : undefined,
      });
    } catch {
      setFeedback('Falha ao exportar PDF');
    }
  };

  return (
    <div className="fade-in">
      <PageHeader compacto={embutido}
        icon={<Icons.trendingDown size={19} />}
        title="Despesas"
        subtitle="Lançamentos e acompanhamento financeiro"
        accent="var(--danger)"
        actions={
          <>
            <PeriodFilter />
            <Button icon={<Icons.download size={13} />} onClick={exportarPdf}>
              Exportar PDF
            </Button>
            {podeAcao('financeiro', 'criar') && (
              <Button icon={<Icons.search size={13} />} onClick={() => setScannerAberto(true)}>
                Escanear nota
              </Button>
            )}
            {podeAcao('financeiro', 'criar') && (
              <Button icon={<Icons.plus size={13} />} variant="primary" onClick={abrirNovaManual}>
                Nova despesa
              </Button>
            )}
          </>
        }
      />

      {feedback && <Feedback texto={feedback} onClose={() => setFeedback(null)} />}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 10, marginBottom: 12 }}>
        <KPI label="Total" value={k ? formatarMoeda(k.total) : '—'} sub="no período" icon={<Icons.dollar size={13} />} tone="neutral" />
        <KPI label="Pagas" value={k ? formatarMoeda(k.pagas) : '—'} sub="quitadas" icon={<Icons.check size={13} />} tone="success" />
        <KPI label="Pendentes" value={k ? formatarMoeda(k.pendentes) : '—'} sub="a pagar" icon={<Icons.calendar size={13} />} tone="warning" />
        <KPI label="Atrasadas" value={k ? formatarMoeda(k.atrasadas) : '—'} sub={k ? `${k.quantidadeAtrasadas} despesas` : ''} icon={<Icons.trendingDown size={13} />} tone="danger" />
        <KPI label="Juros aplicados" value={k ? formatarMoeda(k.jurosAplicados) : '—'} sub="sobre atrasadas" icon={<Icons.dollar size={13} />} tone="accent" />
      </div>

      {banner.visivel && (
        <Card padding={0} style={{ marginBottom: 12, background: 'var(--danger-soft)', borderColor: 'var(--danger)' }}>
          <div style={{ padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 14 }}>
            <span
              style={{
                width: 32,
                height: 32,
                borderRadius: 8,
                background: 'var(--danger)',
                color: 'var(--bg-0)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icons.trendingDown size={16} />
            </span>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--danger)' }}>{banner.titulo}</div>
              <div style={{ fontSize: 12, color: 'var(--fg-1)', marginTop: 2 }}>
                <span className="mono tabular" style={{ fontWeight: 600 }}>
                  {banner.valorFormatado}
                </span>{' '}
                em débito pendente — {banner.fornecedoresTexto}
              </div>
            </div>
            <Button variant="danger" size="sm" onClick={() => setFiltroStatus('Atrasado')}>
              Ver atrasadas
            </Button>
          </div>
        </Card>
      )}

      <Card padding={0}>
        <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--bd-1)', display: 'flex', gap: 10 }}>
          <Input
            icon={<Icons.search size={13} />}
            placeholder="Buscar descrição..."
            value={busca}
            onChange={(e) => {
              setPage(1);
              setBusca(e.target.value);
            }}
            style={{ flex: 1 }}
          />
          <Select
            value={filtroCategoria}
            options={['Todas', ...categoriasGrupo]}
            onChange={(v) => {
              setPage(1);
              setFiltroCategoria(v as 'Todas' | Categoria);
            }}
            style={{ width: 130 }}
          />
          <Select
            value={filtroStatus}
            options={['Todas', 'Pago', 'Pendente', 'Atrasado']}
            onChange={(v) => {
              setPage(1);
              setFiltroStatus(v as 'Todas' | Status);
            }}
            style={{ width: 120 }}
          />
          {centrosCusto.length > 0 && (
            <Select
              value={filtroCentroCusto}
              options={['Todos', ...centrosCusto]}
              onChange={(v) => {
                setPage(1);
                setFiltroCentroCusto(v);
              }}
              style={{ width: 150 }}
            />
          )}
        </div>

        {listQuery.isLoading && <Empty texto="Carregando…" />}
        {listQuery.isError && <Empty texto="Não foi possível carregar despesas" />}
        {listQuery.data && despesas.length === 0 && <Empty texto="Nenhuma despesa encontrada com esses filtros." />}

        {despesas.length > 0 && (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
            <thead>
              <tr style={{ background: 'var(--bg-0)', borderBottom: '1px solid var(--bd-1)' }}>
                <th style={thStyle}>Data</th>
                <th style={thStyle}>Descrição</th>
                <th style={thStyle}>Categoria</th>
                <th style={thStyle}>NF</th>
                <th style={thStyle}>Status</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Valor</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Ações</th>
              </tr>
            </thead>
            <tbody>
              {despesas.map((d, i) => {
                const statusTone =
                  d.status === 'Pago' ? 'success' : d.status === 'Pendente' ? 'warning' : 'danger';
                const dataIso = d.dataVencimento.slice(0, 10);
                return (
                  <tr
                    key={d.id}
                    style={{ borderBottom: i < despesas.length - 1 ? '1px solid var(--bd-1)' : 'none' }}
                  >
                    <td style={tdStyle}>
                      <span className="mono">{dataIso.split('-').reverse().join('/')}</span>
                    </td>
                    <td style={{ ...tdStyle, fontWeight: 500 }}>
                      {d.descricao}
                      {d.diasAtraso > 0 && (
                        <span style={{ fontSize: 11, color: 'var(--danger)', marginLeft: 8 }}>
                          ({d.diasAtraso}d atraso · juros {formatarMoeda(d.jurosCalculados)})
                        </span>
                      )}
                    </td>
                    <td style={tdStyle}>
                      <Badge tone={categoriaTone(d.categoria)}>{d.categoria}</Badge>
                      {d.subcategoria && (
                        <span style={{ fontSize: 11, color: 'var(--fg-3)', marginLeft: 6 }}>› {d.subcategoria}</span>
                      )}
                      {d.centroCusto && (
                        <span style={{ fontSize: 11, color: 'var(--fg-3)', marginLeft: 6 }}>· {d.centroCusto}</span>
                      )}
                    </td>
                    <td style={tdStyle}>
                      <span className="mono" style={{ color: 'var(--fg-3)' }}>
                        {d.numeronf ?? '—'}
                      </span>
                    </td>
                    <td style={tdStyle}>
                      <Badge tone={statusTone} dot>
                        {d.status}
                      </Badge>
                    </td>
                    <td style={{ ...tdStyle, textAlign: 'right' }}>
                      <span
                        className="mono tabular"
                        style={{
                          fontWeight: 600,
                          color: d.status === 'Atrasado' ? 'var(--danger)' : 'var(--fg-0)',
                        }}
                      >
                        {formatarMoeda(Number(d.valor))}
                      </span>
                    </td>
                    <td style={{ ...tdStyle, textAlign: 'right' }}>
                      {podeAcao('financeiro', 'editar') && (
                        <Button variant="ghost" size="iconSm" title="Editar" onClick={() => setEditar(d)}>
                          <Icons.edit size={12} />
                        </Button>
                      )}
                      {d.status !== 'Pago' && podeAcao('financeiro', 'editar') && (
                        <Button
                          variant="ghost"
                          size="iconSm"
                          title="Marcar pago"
                          onClick={() => marcarPagoMutation.mutate(d.id)}
                          disabled={marcarPagoMutation.isPending}
                        >
                          <Icons.check size={12} />
                        </Button>
                      )}
                      {podeAcao('financeiro', 'excluir') && (
                        <Button variant="ghost" size="iconSm" title="Excluir" onClick={() => setExcluir(d)}>
                          <Icons.trash size={12} />
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}

        <div
          style={{
            padding: '10px 16px',
            borderTop: '1px solid var(--bd-1)',
            fontSize: 11.5,
            color: 'var(--fg-3)',
            display: 'flex',
            justifyContent: 'space-between',
          }}
        >
          <span>{formatarPaginacao(page, pageSize, listQuery.data?.total ?? 0)}</span>
          {listQuery.data && listQuery.data.totalPages > 1 && (
            <div style={{ display: 'flex', gap: 6 }}>
              <Button size="sm" variant="ghost" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1}>
                Anterior
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setPage((p) => p + 1)}
                disabled={page >= listQuery.data.totalPages}
              >
                Próxima
              </Button>
            </div>
          )}
        </div>
      </Card>

      {/* Escanear nota fiscal (NF-e / NFC-e) — código carregado sob demanda */}
      {scannerAberto && (
        <Suspense fallback={null}>
          <ScannerNota
            open
            onClose={() => setScannerAberto(false)}
            onConfirmar={(chave) => {
              setScannerAberto(false);
              setPrefill(prefillDeChave(chave));
              setNovaAberta(true);
            }}
          />
        </Suspense>
      )}

      {/* Nova despesa */}
      <Modal
        open={novaAberta}
        onClose={() => setNovaAberta(false)}
        title="Nova despesa"
        subtitle={prefill ? 'Dados pré-preenchidos pela nota — confirme o valor' : 'Cadastro de lançamento financeiro'}
      >
        <DespesaForm
          initial={prefill ?? undefined}
          fornecedores={fornecedores}
          empresaId={empresaId}
          onCancel={() => setNovaAberta(false)}
          submitting={criarMutation.isPending}
          onSubmit={(v) => criarMutation.mutateAsync(v).catch((e) => alert((e as Error).message))}
        />
      </Modal>

      {/* Editar */}
      <Modal
        open={!!editar}
        onClose={() => setEditar(null)}
        title="Editar despesa"
        subtitle={editar?.descricao}
      >
        {editar && (
          <DespesaForm
            modoEdicao
            fornecedores={fornecedores}
            empresaId={empresaId}
            initial={{
              dataVencimento: editar.dataVencimento.slice(0, 10),
              descricao: editar.descricao,
              categoria: editar.categoria,
              subcategoria: editar.subcategoria ?? '',
              centroCusto: editar.centroCusto ?? '',
              centroCustoId: editar.centroCustoId ?? '',
              fornecedorId: editar.fornecedorId ?? '',
              valor: String(editar.valor),
              status: editar.status as DespesaStatus,
              numeronf: editar.numeronf ?? '',
              observacoes: editar.observacoes ?? '',
              dataPagamento: editar.dataPagamento ? editar.dataPagamento.slice(0, 10) : '',
              formaPagamento: editar.formaPagamento ?? 'PIX',
              contaBanco: editar.contaBanco ?? '',
              juros: editar.juros ? String(editar.juros) : '',
              multa: editar.multa ? String(editar.multa) : '',
              desconto: editar.desconto ? String(editar.desconto) : '',
            }}
            onCancel={() => setEditar(null)}
            submitting={editarMutation.isPending}
            onSubmit={(v) =>
              editarMutation
                .mutateAsync({ id: editar.id, v })
                .catch((e) => alert((e as Error).message))
            }
          />
        )}
      </Modal>

      {/* Excluir */}
      <ConfirmDialog
        open={!!excluir}
        onClose={() => setExcluir(null)}
        onConfirm={() => {
          if (excluir) excluirMutation.mutate(excluir.id);
        }}
        title="Excluir despesa"
        description={
          excluir
            ? `Confirmar exclusão de "${excluir.descricao}"? Esta ação não pode ser desfeita.`
            : ''
        }
        confirmLabel="Excluir"
        loading={excluirMutation.isPending}
      />
    </div>
  );
}

function Empty({ texto }: { texto: string }) {
  return (
    <div style={{ padding: '48px 16px', textAlign: 'center', color: 'var(--fg-3)', fontSize: 12 }}>{texto}</div>
  );
}

function Feedback({ texto, onClose }: { texto: string; onClose: () => void }) {
  return (
    <div
      style={{
        marginBottom: 12,
        padding: '10px 14px',
        background: 'var(--success-soft)',
        color: 'var(--success)',
        borderRadius: 6,
        fontSize: 12.5,
        display: 'flex',
        alignItems: 'center',
        gap: 10,
      }}
    >
      <Icons.check size={14} />
      <span style={{ flex: 1 }}>{texto}</span>
      <Button variant="ghost" size="iconSm" onClick={onClose}>
        <Icons.x size={12} />
      </Button>
    </div>
  );
}
