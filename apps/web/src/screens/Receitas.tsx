import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, Card, Input, KPI, PageHeader, Select, tdStyle, thStyle, Tabela } from '../ui/primitives';
import { Modal, ConfirmDialog } from '../ui/Modal';
import { Icons } from '../ui/icons';
import { formatarMoeda, formatarPaginacao } from '@perseu/shared';
import { api, downloadPdf, type Paginated } from '../lib/api';
import { useAuth } from '../auth/AuthContext';
import { ReceitaForm, type ReceitaFormValues } from './receitas/ReceitaForm';
import { usePeriodo, periodoParams } from '../periodo/PeriodoContext';
import { PeriodFilter } from '../ui/PeriodFilter';

type Status = 'Recebida' | 'Pendente' | 'Inadimplente';
type Categoria = string;

interface ReceitaApi {
  id: string;
  data: string;
  descricao: string;
  empresaId: string;
  categoria: Categoria;
  subcategoria: string | null;
  valor: number;
  status: Status;
  clienteId?: string | null;
  centroCustoId?: string | null;
  cliente?: { nome: string } | null;
  observacoes?: string | null;
}

interface ReceitasKpis {
  total: number;
  recebidas: number;
  pendentes: number;
  inadimplentes: number;
}

const CATEGORIA_TONE_RECEITA: Record<string, 'success' | 'info' | 'neutral' | 'accent' | 'warning'> = {
  Vendas: 'success',
  'Serviços': 'info',
  Outros: 'neutral',
};
function categoriaToneReceita(nome: string): 'success' | 'info' | 'neutral' | 'accent' | 'warning' {
  return CATEGORIA_TONE_RECEITA[nome] ?? 'neutral';
}

export function Receitas({ embutido }: { embutido?: boolean } = {}) {
  const { empresaSelecionada, podeAcao } = useAuth();
  const empresaId = empresaSelecionada?.id ?? '';
  const periodo = usePeriodo();
  const qc = useQueryClient();
  const [filtroStatus, setFiltroStatus] = useState<'Todas' | Status>('Todas');
  const [busca, setBusca] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 50;

  const [novaAberta, setNovaAberta] = useState(false);
  const [editar, setEditar] = useState<ReceitaApi | null>(null);
  const [excluir, setExcluir] = useState<ReceitaApi | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const kpisQuery = useQuery({
    queryKey: ['receitas', 'kpis', empresaId, periodo.modo, periodo.inicioISO, periodo.fimISO],
    queryFn: async () =>
      (await api.get<ReceitasKpis>('/receitas/kpis', { params: { empresaId, ...periodoParams(periodo) } })).data,
    enabled: !!empresaId,
  });

  const listQuery = useQuery({
    queryKey: ['receitas', 'list', empresaId, filtroStatus, busca, page, periodo.modo, periodo.inicioISO, periodo.fimISO],
    queryFn: async () =>
      (
        await api.get<Paginated<ReceitaApi>>('/receitas', {
          params: {
            empresaId,
            status: filtroStatus !== 'Todas' ? filtroStatus : undefined,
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

  // Receita mexe em contas a receber e nos KPIs do dashboard — o caminho inverso
  // (ContasReceber) já invalidava os dois; aqui só invalidava 'receitas'.
  const invalidateAll = () => {
    qc.invalidateQueries({ queryKey: ['receitas'] });
    qc.invalidateQueries({ queryKey: ['contas-receber'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const criar = useMutation({
    mutationFn: async (v: ReceitaFormValues) =>
      (
        await api.post('/receitas', {
          empresaId,
          data: v.data,
          descricao: v.descricao,
          categoria: v.categoria,
          subcategoria: v.subcategoria || undefined,
          valor: Number(v.valor),
          clienteId: v.clienteId,
          centroCustoId: v.centroCustoId || null,
          observacoes: v.observacoes || undefined,
        })
      ).data,
    onSuccess: () => {
      setNovaAberta(false);
      invalidateAll();
      setFeedback('Receita criada com sucesso');
    },
  });

  const atualizar = useMutation({
    mutationFn: async ({ id, v }: { id: string; v: ReceitaFormValues }) =>
      (
        await api.put(`/receitas/${id}`, {
          data: v.data,
          descricao: v.descricao,
          categoria: v.categoria,
          subcategoria: v.subcategoria || undefined,
          valor: Number(v.valor),
          clienteId: v.clienteId,
          centroCustoId: v.centroCustoId || null,
          observacoes: v.observacoes || undefined,
        })
      ).data,
    onSuccess: () => {
      setEditar(null);
      invalidateAll();
      setFeedback('Receita atualizada');
    },
  });

  const marcarRecebida = useMutation({
    mutationFn: async (id: string) =>
      (await api.put(`/receitas/${id}`, { status: 'Recebida' })).data,
    onSuccess: () => {
      invalidateAll();
      setFeedback('Receita marcada como recebida');
    },
  });

  const remover = useMutation({
    mutationFn: async (id: string) => (await api.delete(`/receitas/${id}`)).data,
    onSuccess: () => {
      setExcluir(null);
      invalidateAll();
      setFeedback('Receita excluída');
    },
  });

  const k = kpisQuery.data;
  const receitas = listQuery.data?.data ?? [];

  const exportarPdf = async () => {
    try {
      await downloadPdf('/export/receitas.pdf', {
        empresaId,
        status: filtroStatus !== 'Todas' ? filtroStatus : undefined,
        busca: busca.length >= 2 ? busca : undefined,
      });
    } catch {
      setFeedback('Falha ao exportar PDF');
    }
  };

  return (
    <div className="fade-in">
      <PageHeader compacto={embutido}
        icon={<Icons.trending size={19} />}
        title="Receitas"
        subtitle="Faturamento e recebimentos"
        accent="var(--success)"
        actions={
          <>
            <PeriodFilter />
            <Button icon={<Icons.download size={13} />} onClick={exportarPdf}>
              Exportar PDF
            </Button>
            {podeAcao('financeiro', 'criar') && (
              <Button icon={<Icons.plus size={13} />} variant="primary" onClick={() => setNovaAberta(true)}>
                Nova receita
              </Button>
            )}
          </>
        }
      />

      {feedback && <Feedback texto={feedback} onClose={() => setFeedback(null)} />}

      <div className="grid-4" style={{ gap: 10, marginBottom: 12 }}>
        <KPI label="Total" value={k ? formatarMoeda(k.total) : '—'} sub="no período" icon={<Icons.dollar size={13} />} tone="neutral" />
        <KPI label="Recebidas" value={k ? formatarMoeda(k.recebidas) : '—'} sub="quitadas" icon={<Icons.check size={13} />} tone="success" />
        <KPI label="Pendentes" value={k ? formatarMoeda(k.pendentes) : '—'} sub="a receber" icon={<Icons.calendar size={13} />} tone="warning" />
        <KPI label="Inadimplentes" value={k ? formatarMoeda(k.inadimplentes) : '—'} sub="atrasadas" icon={<Icons.trendingDown size={13} />} tone="danger" />
      </div>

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
            value={filtroStatus}
            options={['Todas', 'Recebida', 'Pendente', 'Inadimplente']}
            onChange={(v) => {
              setPage(1);
              setFiltroStatus(v as 'Todas' | Status);
            }}
            style={{ width: 140 }}
          />
        </div>

        {listQuery.isLoading && <Empty texto="Carregando…" />}
        {listQuery.isError && <Empty texto="Não foi possível carregar receitas" />}
        {listQuery.data && receitas.length === 0 && <Empty texto="Nenhuma receita encontrada." />}

        {receitas.length > 0 && (
          <Tabela>
            <thead>
              <tr style={{ background: 'var(--bg-0)', borderBottom: '1px solid var(--bd-1)' }}>
                <th style={thStyle}>Data</th>
                <th style={thStyle}>Descrição</th>
                <th style={thStyle}>Cliente</th>
                <th style={thStyle}>Categoria</th>
                <th style={thStyle}>Status</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Valor</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Ações</th>
              </tr>
            </thead>
            <tbody>
              {receitas.map((r, i) => {
                const statusTone =
                  r.status === 'Recebida' ? 'success' : r.status === 'Pendente' ? 'warning' : 'danger';
                return (
                  <tr key={r.id} style={{ borderBottom: i < receitas.length - 1 ? '1px solid var(--bd-1)' : 'none' }}>
                    <td style={tdStyle}>
                      <span className="mono">{r.data.slice(0, 10).split('-').reverse().join('/')}</span>
                    </td>
                    <td style={{ ...tdStyle, fontWeight: 500 }}>{r.descricao}</td>
                    <td style={tdStyle}>{r.cliente?.nome ?? '—'}</td>
                    <td style={tdStyle}>
                      <Badge tone={categoriaToneReceita(r.categoria)}>{r.categoria}</Badge>
                      {r.subcategoria && (
                        <span style={{ fontSize: 13, color: 'var(--fg-3)', marginLeft: 6 }}>› {r.subcategoria}</span>
                      )}
                    </td>
                    <td style={tdStyle}>
                      <Badge tone={statusTone} dot>
                        {r.status}
                      </Badge>
                    </td>
                    <td style={{ ...tdStyle, textAlign: 'right' }}>
                      <span className="mono tabular" style={{ fontWeight: 600, color: r.status === 'Recebida' ? 'var(--success)' : 'var(--fg-0)' }}>
                        + {formatarMoeda(Number(r.valor))}
                      </span>
                    </td>
                    <td style={{ ...tdStyle, textAlign: 'right' }}>
                      {podeAcao('financeiro', 'editar') && (
                        <Button variant="ghost" size="iconSm" title="Editar" onClick={() => setEditar(r)}>
                          <Icons.edit size={12} />
                        </Button>
                      )}
                      {r.status !== 'Recebida' && podeAcao('financeiro', 'editar') && (
                        <Button
                          variant="ghost"
                          size="iconSm"
                          title="Marcar recebida"
                          onClick={() => marcarRecebida.mutate(r.id)}
                          disabled={marcarRecebida.isPending}
                        >
                          <Icons.check size={12} />
                        </Button>
                      )}
                      {podeAcao('financeiro', 'excluir') && (
                        <Button variant="ghost" size="iconSm" title="Excluir" onClick={() => setExcluir(r)}>
                          <Icons.trash size={12} />
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Tabela>
        )}

        <div
          style={{
            padding: '10px 16px',
            borderTop: '1px solid var(--bd-1)',
            fontSize: 13,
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

      <Modal open={novaAberta} onClose={() => setNovaAberta(false)} title="Nova receita" subtitle="Lançamento de receita">
        <ReceitaForm
          empresaId={empresaId}
          onCancel={() => setNovaAberta(false)}
          submitting={criar.isPending}
          onSubmit={(v) => criar.mutateAsync(v).catch((e) => alert((e as Error).message))}
        />
      </Modal>

      <Modal
        open={!!editar}
        onClose={() => setEditar(null)}
        title="Editar receita"
        subtitle={editar?.descricao}
      >
        {editar && (
          <ReceitaForm
            empresaId={empresaId}
            initial={{
              data: editar.data.slice(0, 10),
              descricao: editar.descricao,
              categoria: editar.categoria,
              subcategoria: editar.subcategoria ?? '',
              valor: String(editar.valor),
              clienteId: editar.clienteId ?? undefined,
              centroCustoId: editar.centroCustoId ?? '',
              observacoes: editar.observacoes ?? '',
            }}
            onCancel={() => setEditar(null)}
            submitting={atualizar.isPending}
            onSubmit={(v) =>
              atualizar.mutateAsync({ id: editar.id, v }).catch((e) => alert((e as Error).message))
            }
          />
        )}
      </Modal>

      <ConfirmDialog
        open={!!excluir}
        onClose={() => setExcluir(null)}
        onConfirm={() => {
          if (excluir) remover.mutate(excluir.id);
        }}
        title="Excluir receita"
        description={excluir ? `Confirmar exclusão de "${excluir.descricao}"?` : ''}
        confirmLabel="Excluir"
        loading={remover.isPending}
      />
    </div>
  );
}

function Empty({ texto }: { texto: string }) {
  return (
    <div style={{ padding: '48px 16px', textAlign: 'center', color: 'var(--fg-3)', fontSize: 14 }}>{texto}</div>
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
        fontSize: 14,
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
