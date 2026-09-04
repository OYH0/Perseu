import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, Card, Input, KPI, PageHeader, tdStyle, thStyle, Tabela } from '../ui/primitives';
import { Modal, ConfirmDialog } from '../ui/Modal';
import { Icons } from '../ui/icons';
import { formatarMoeda, formatarPaginacao } from '@perseu/shared';
import { api, downloadPdf, type Paginated } from '../lib/api';
import { useAuth } from '../auth/AuthContext';
import { PedidoForm, type PedidoFormValues } from './pedidos/PedidoForm';
import { RastreabilidadeTimeline } from './rastreabilidade/Timeline';

interface RastroVenda {
  origem: { tipo: string; numero: string; origemVendaId: string | null; status: string };
  etapas: { etapa: string; ok: boolean; detalhe: string }[];
  movimentacoes: { id: string; produto: string; quantidade: number; custoUnitario: number; data: string }[];
  receitas: { id: string; descricao: string; valor: number; status: string }[];
}

type StatusPedido =
  | 'Rascunho'
  | 'Pendente'
  | 'Aprovado'
  | 'Processando'
  | 'Enviado'
  | 'Entregue'
  | 'Cancelado';
type TipoPedido = 'Compra' | 'Venda' | 'Transferência';
type Pagamento = 'Pago' | 'Não pago' | 'N/A';

const PROXIMO: Record<StatusPedido, StatusPedido | null> = {
  Rascunho: 'Pendente',
  Pendente: 'Aprovado',
  Aprovado: 'Processando',
  Processando: 'Enviado',
  Enviado: 'Entregue',
  Entregue: null,
  Cancelado: null,
};

const LABEL_PROXIMO: Record<StatusPedido, string> = {
  Rascunho: 'Enviar pra aprovação',
  Pendente: 'Aprovar',
  Aprovado: 'Iniciar processamento',
  Processando: 'Marcar enviado',
  Enviado: 'Marcar entregue',
  Entregue: '',
  Cancelado: '',
};

interface PedidoApi {
  id: string;
  numero: string;
  tipo: TipoPedido;
  data: string;
  status: StatusPedido;
  pagamento: Pagamento;
  valorTotal: number;
  cliente: { nome: string } | null;
  fornecedor: { nome: string } | null;
  itens?: Array<{
    id: string;
    produtoId: string;
    produtoNome: string;
    quantidade: number;
    precoUnitario: number;
    subtotal: number;
  }>;
}

interface HistoricoEvento {
  id: string;
  evento: string;
  descricao: string;
  usuarioEmail: string | null;
  createdAt: string;
}

interface PedidosKpis {
  pendentes: number;
  processando: number;
  enviados: number;
  entregues: number;
  receitaTotalAprovados: number;
  receitaHoje: number;
}

const TABS: ('Todos' | StatusPedido)[] = [
  'Todos',
  'Rascunho',
  'Pendente',
  'Aprovado',
  'Processando',
  'Enviado',
  'Entregue',
];

const STATUS_TONE: Record<StatusPedido, 'neutral' | 'warning' | 'info' | 'accent' | 'success' | 'danger'> = {
  Rascunho: 'neutral',
  Pendente: 'warning',
  Aprovado: 'info',
  Processando: 'accent',
  Enviado: 'info',
  Entregue: 'success',
  Cancelado: 'danger',
};

const TIPO_TONE: Record<TipoPedido, 'info' | 'success' | 'accent'> = {
  Compra: 'info',
  Venda: 'success',
  Transferência: 'accent',
};

export function Pedidos() {
  const { empresaSelecionada, podeAcao } = useAuth();
  const empresaId = empresaSelecionada?.id ?? '';
  const qc = useQueryClient();
  const [tab, setTab] = useState<'Todos' | StatusPedido>('Todos');
  const [busca, setBusca] = useState('');
  const page = 1;
  const pageSize = 50;
  const [novo, setNovo] = useState(false);
  const [detalhe, setDetalhe] = useState<PedidoApi | null>(null);
  const [confirmar, setConfirmar] = useState<{
    pedido: PedidoApi;
    proximo: StatusPedido;
    avisar?: string;
  } | null>(null);
  const [excluir, setExcluir] = useState<PedidoApi | null>(null);
  const [editandoItens, setEditandoItens] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const kpisQuery = useQuery({
    queryKey: ['pedidos', 'kpis', empresaId],
    queryFn: async () =>
      (await api.get<PedidosKpis>('/pedidos/kpis', { params: { empresaId } })).data,
    enabled: !!empresaId,
  });

  const listQuery = useQuery({
    queryKey: ['pedidos', 'list', empresaId, tab, busca, page],
    queryFn: async () =>
      (
        await api.get<Paginated<PedidoApi>>('/pedidos', {
          params: {
            empresaId,
            status: tab !== 'Todos' ? tab : undefined,
            page,
            pageSize,
          },
        })
      ).data,
    enabled: !!empresaId,
  });

  const detalheQuery = useQuery({
    queryKey: ['pedido', detalhe?.id],
    queryFn: async () => (await api.get<PedidoApi>(`/pedidos/${detalhe!.id}`)).data,
    enabled: !!detalhe,
  });

  const historicoQuery = useQuery({
    queryKey: ['pedido', detalhe?.id, 'historico'],
    queryFn: async () => (await api.get<HistoricoEvento[]>(`/pedidos/${detalhe!.id}/historico`)).data,
    enabled: !!detalhe,
  });

  const rastroQuery = useQuery({
    queryKey: ['pedido', detalhe?.id, 'rastreabilidade'],
    queryFn: async () => (await api.get<RastroVenda>(`/pedidos/${detalhe!.id}/rastreabilidade`, { params: { empresaId } })).data,
    enabled: !!detalhe && detalhe.tipo === 'Venda',
  });

  const invalidate = () => qc.invalidateQueries({ queryKey: ['pedidos'] });

  const criar = useMutation({
    mutationFn: async (v: PedidoFormValues) =>
      (
        await api.post('/pedidos', {
          empresaId,
          tipo: v.tipo,
          data: v.data,
          clienteId: v.clienteId,
          fornecedorId: v.fornecedorId,
          observacoes: v.observacoes,
          itens: v.itens.map((it) => ({
            produtoId: it.produtoId,
            quantidade: Number(it.quantidade.replace(',', '.')),
            precoUnitario: Number(it.precoUnitario.replace(',', '.') || '0'),
          })),
        })
      ).data,
    onSuccess: () => {
      setNovo(false);
      invalidate();
      setFeedback('Pedido criado');
    },
  });

  const mudarStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: StatusPedido }) =>
      (await api.patch(`/pedidos/${id}/status`, { status })).data,
    onSuccess: () => {
      setConfirmar(null);
      invalidate();
      // Concluir uma Venda (ou entregar uma Compra) mexe no ledger de estoque e no
      // dashboard — `cancelar` logo abaixo já invalidava estoque, `mudarStatus` não.
      qc.invalidateQueries({ queryKey: ['estoque'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      setFeedback('Status atualizado');
    },
    onError: (err) => {
      const e = err as { response?: { data?: { error?: string } } };
      alert(e.response?.data?.error ?? 'Erro ao mudar status');
    },
  });

  const remover = useMutation({
    mutationFn: async (id: string) => (await api.delete(`/pedidos/${id}`)).data,
    onSuccess: () => {
      setExcluir(null);
      invalidate();
      setFeedback('Pedido excluído');
    },
  });

  const cancelar = useMutation({
    mutationFn: async ({ id, motivo }: { id: string; motivo?: string }) =>
      (await api.post(`/pedidos/${id}/cancelar`, { motivo })).data,
    onSuccess: () => {
      setConfirmar(null);
      invalidate();
      qc.invalidateQueries({ queryKey: ['estoque'] });
      setFeedback('Pedido cancelado');
    },
    onError: (err) => {
      const e = err as { response?: { data?: { error?: string } } };
      alert(e.response?.data?.error ?? 'Erro ao cancelar');
    },
  });

  const editarItens = useMutation({
    mutationFn: async ({ id, itens }: { id: string; itens: { produtoId: string; quantidade: number; precoUnitario: number }[] }) =>
      (await api.put(`/pedidos/${id}/itens`, { itens })).data,
    onSuccess: () => {
      setEditandoItens(false);
      invalidate();
      qc.invalidateQueries({ queryKey: ['pedido'] });
      setFeedback('Itens do pedido atualizados');
    },
    onError: (err) => {
      const e = err as { response?: { data?: { error?: string } } };
      alert(e.response?.data?.error ?? 'Erro ao editar itens');
    },
  });

  const k = kpisQuery.data;
  let pedidos = listQuery.data?.data ?? [];
  if (busca.length >= 2) {
    pedidos = pedidos.filter((p) => {
      const txt = `${p.numero} ${p.cliente?.nome ?? ''} ${p.fornecedor?.nome ?? ''}`.toLowerCase();
      return txt.includes(busca.toLowerCase());
    });
  }

  const handleProximo = (p: PedidoApi) => {
    const prox = PROXIMO[p.status];
    if (!prox) return;
    setConfirmar({
      pedido: p,
      proximo: prox,
    });
  };

  const handleCancelar = (p: PedidoApi) => {
    setConfirmar({
      pedido: p,
      proximo: 'Cancelado',
      avisar:
        p.status === 'Entregue'
          ? 'Pedido já entregue. O cancelamento vai ESTORNAR o estoque automaticamente.'
          : p.status === 'Enviado'
            ? 'Pedido já enviado. Cancelar pode gerar custos de devolução.'
            : undefined,
    });
  };

  const exportarPdf = async () => {
    try {
      await downloadPdf('/export/pedidos.pdf', {
        empresaId,
        status: tab !== 'Todos' ? tab : undefined,
      });
    } catch {
      setFeedback('Falha ao exportar PDF');
    }
  };

  return (
    <div className="fade-in">
      <PageHeader
        icon={<Icons.cart size={19} />}
        title="Pedidos"
        subtitle="Compras, vendas e transferências entre unidades"
        actions={
          <>
            <Button icon={<Icons.download size={13} />} onClick={exportarPdf}>
              Exportar PDF
            </Button>
            {podeAcao('pedidos', 'criar') && (
              <Button icon={<Icons.plus size={13} />} variant="primary" onClick={() => setNovo(true)}>
                Novo pedido
              </Button>
            )}
          </>
        }
      />

      {feedback && <Feedback texto={feedback} onClose={() => setFeedback(null)} />}

      <div className="grid-kpis" style={{ gap: 10, marginBottom: 12 }}>
        <KPI label="Pendentes" value={k?.pendentes ?? '—'} sub="aguardando" icon={<Icons.calendar size={13} />} tone="warning" />
        <KPI label="Processando" value={k?.processando ?? '—'} sub="em andamento" icon={<Icons.cart size={13} />} tone="accent" />
        <KPI label="Enviados" value={k?.enviados ?? '—'} sub="em trânsito" icon={<Icons.truck size={13} />} tone="info" />
        <KPI label="Entregues" value={k?.entregues ?? '—'} sub="concluídos" icon={<Icons.check size={13} />} tone="success" />
        <KPI label="Receita total" value={k ? formatarMoeda(k.receitaTotalAprovados) : '—'} sub="aprovados" icon={<Icons.dollar size={13} />} tone="success" />
        <KPI label="Receita hoje" value={k ? formatarMoeda(k.receitaHoje) : '—'} sub="hoje" icon={<Icons.trending size={13} />} tone="accent" />
      </div>

      {/* `inline-flex` com 7 abas não cabe em tela pequena e as últimas eram
          cortadas. `abas-rolaveis` mantém a aparência e deixa rolar. */}
      <div className="abas-rolaveis" style={{ marginBottom: 12 }}>
        {TABS.map((t) => {
          const active = t === tab;
          return (
            <button
              key={t}
              onClick={() => setTab(t)}
              style={{
                height: 26,
                padding: '0 10px',
                fontSize: 13,
                border: 'none',
                borderRadius: 4,
                background: active ? 'var(--bg-3)' : 'transparent',
                color: active ? 'var(--fg-0)' : 'var(--fg-2)',
                fontWeight: active ? 500 : 400,
              }}
            >
              {t}
            </button>
          );
        })}
      </div>

      <Card padding={0}>
        <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--bd-1)', display: 'flex', gap: 10 }}>
          <Input
            icon={<Icons.search size={13} />}
            placeholder="Buscar por número, cliente ou fornecedor..."
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            style={{ flex: 1 }}
          />
        </div>

        {listQuery.isLoading && <Empty texto="Carregando…" />}
        {listQuery.isError && <Empty texto="Não foi possível carregar pedidos" />}
        {listQuery.data && pedidos.length === 0 && <Empty texto="Nenhum pedido encontrado." />}

        {pedidos.length > 0 && (
          <Tabela>
            <thead>
              <tr style={{ background: 'var(--bg-0)', borderBottom: '1px solid var(--bd-1)' }}>
                <th style={thStyle}>Número</th>
                <th style={thStyle}>Tipo</th>
                <th style={thStyle}>Cliente / Fornecedor</th>
                <th style={thStyle}>Data</th>
                <th style={thStyle}>Status</th>
                <th style={thStyle}>Pagamento</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Total</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Ações</th>
              </tr>
            </thead>
            <tbody>
              {pedidos.map((p, i) => {
                const parte = p.cliente?.nome ?? p.fornecedor?.nome ?? '—';
                return (
                  <tr key={p.id} style={{ borderBottom: i < pedidos.length - 1 ? '1px solid var(--bd-1)' : 'none' }}>
                    <td style={tdStyle}>
                      <span className="mono" style={{ fontWeight: 500 }}>
                        {p.numero}
                      </span>
                    </td>
                    <td style={tdStyle}>
                      <Badge tone={TIPO_TONE[p.tipo]}>{p.tipo}</Badge>
                    </td>
                    <td style={tdStyle}>{parte}</td>
                    <td style={tdStyle}>
                      <span className="mono">{p.data.slice(0, 10).split('-').reverse().join('/')}</span>
                    </td>
                    <td style={tdStyle}>
                      <Badge tone={STATUS_TONE[p.status]} dot>
                        {p.status}
                      </Badge>
                    </td>
                    <td style={tdStyle}>
                      <Badge tone={p.pagamento === 'Pago' ? 'success' : p.pagamento === 'Não pago' ? 'danger' : 'neutral'}>
                        {p.pagamento}
                      </Badge>
                    </td>
                    <td style={{ ...tdStyle, textAlign: 'right' }}>
                      <span className="mono tabular" style={{ fontWeight: 600 }}>
                        {p.tipo === 'Transferência' ? '—' : formatarMoeda(Number(p.valorTotal))}
                      </span>
                    </td>
                    <td style={{ ...tdStyle, textAlign: 'right' }}>
                      <Button variant="ghost" size="iconSm" title="Ver detalhes" onClick={() => setDetalhe(p)}>
                        <Icons.eye size={12} />
                      </Button>
                      {PROXIMO[p.status] && podeAcao('pedidos', 'editar') && (
                        <Button
                          variant="ghost"
                          size="iconSm"
                          title={LABEL_PROXIMO[p.status]}
                          onClick={() => handleProximo(p)}
                        >
                          <Icons.chevRight size={12} />
                        </Button>
                      )}
                      {p.status !== 'Entregue' && p.status !== 'Cancelado' && podeAcao('pedidos', 'editar') && (
                        <Button variant="ghost" size="iconSm" title="Cancelar" onClick={() => handleCancelar(p)}>
                          <Icons.x size={12} />
                        </Button>
                      )}
                      {podeAcao('pedidos', 'excluir') && (
                        <Button variant="ghost" size="iconSm" title="Excluir" onClick={() => setExcluir(p)}>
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

        <div style={{ padding: '10px 16px', borderTop: '1px solid var(--bd-1)', fontSize: 13, color: 'var(--fg-3)' }}>
          {formatarPaginacao(page, pageSize, listQuery.data?.total ?? 0)}
        </div>
      </Card>

      {/* Novo pedido */}
      <Modal open={novo} onClose={() => setNovo(false)} title="Novo pedido" subtitle="Cadastro de compra/venda/transferência" width={720}>
        <PedidoForm
          empresaId={empresaId}
          onCancel={() => setNovo(false)}
          submitting={criar.isPending}
          onSubmit={(v) => criar.mutateAsync(v).catch((e) => alert((e as Error).message))}
        />
      </Modal>

      {/* Detalhe */}
      <Modal
        open={!!detalhe}
        onClose={() => setDetalhe(null)}
        title={detalhe?.numero ?? 'Pedido'}
        subtitle={detalhe ? `${detalhe.tipo} · ${detalhe.status}` : ''}
        width={600}
      >
        {detalheQuery.data && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: 14 }}>
            {detalhe?.tipo === 'Venda' && (
              <RastreabilidadeTimeline
                titulo="Rastreabilidade da venda — uma origem, tudo nasce dela"
                etapas={rastroQuery.data?.etapas}
                derivados={rastroQuery.data ? [
                  { titulo: 'Baixas de estoque', itens: rastroQuery.data.movimentacoes.map((m) => ({ k: m.id, esq: m.produto, dir: `${m.quantidade} un` })) },
                  { titulo: 'Receitas geradas', itens: rastroQuery.data.receitas.map((r) => ({ k: r.id, esq: r.descricao, dir: `${formatarMoeda(r.valor)} · ${r.status}` })) },
                ] : []}
              />
            )}
            <div className="grid-2" style={{ gap: 8 }}>
              <KV label="Tipo" value={detalheQuery.data.tipo} />
              <KV label="Data" value={detalheQuery.data.data.slice(0, 10).split('-').reverse().join('/')} />
              <KV label="Status" value={detalheQuery.data.status} />
              <KV label="Pagamento" value={detalheQuery.data.pagamento} />
              <KV label="Cliente/Fornecedor" value={detalheQuery.data.cliente?.nome ?? detalheQuery.data.fornecedor?.nome ?? '—'} />
              <KV label="Total" value={detalheQuery.data.tipo === 'Transferência' ? '—' : formatarMoeda(Number(detalheQuery.data.valorTotal))} />
            </div>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--fg-3)', textTransform: 'uppercase' }}>Itens</div>
                {(detalheQuery.data.status === 'Rascunho' || detalheQuery.data.status === 'Pendente') && !editandoItens && (
                  <Button size="sm" variant="ghost" icon={<Icons.edit size={12} />} onClick={() => setEditandoItens(true)}>
                    Editar itens
                  </Button>
                )}
              </div>
              {editandoItens ? (
                <EditorItens
                  itens={(detalheQuery.data.itens ?? []).map((it) => ({
                    produtoId: (it as { produtoId?: string }).produtoId ?? '',
                    produtoNome: it.produtoNome,
                    quantidade: String(Number(it.quantidade)),
                    precoUnitario: String(Number(it.precoUnitario)),
                  }))}
                  submitting={editarItens.isPending}
                  onCancel={() => setEditandoItens(false)}
                  onSubmit={(linhas) =>
                    editarItens.mutate({
                      id: detalheQuery.data!.id,
                      itens: linhas.map((l) => ({
                        produtoId: l.produtoId,
                        quantidade: Number(l.quantidade.replace(',', '.')),
                        precoUnitario: Number(l.precoUnitario.replace(',', '.') || '0'),
                      })),
                    })
                  }
                />
              ) : (
              <Tabela>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--bd-1)' }}>
                    <th style={{ ...thStyle, padding: 8 }}>Produto</th>
                    <th style={{ ...thStyle, padding: 8, textAlign: 'right' }}>Qtd</th>
                    <th style={{ ...thStyle, padding: 8, textAlign: 'right' }}>Preço unit.</th>
                    <th style={{ ...thStyle, padding: 8, textAlign: 'right' }}>Subtotal</th>
                  </tr>
                </thead>
                <tbody>
                  {detalheQuery.data.itens?.map((it) => (
                    <tr key={it.id} style={{ borderBottom: '1px solid var(--bd-1)' }}>
                      <td style={{ padding: 8 }}>{it.produtoNome}</td>
                      <td style={{ padding: 8, textAlign: 'right' }}>
                        <span className="mono">{Number(it.quantidade)}</span>
                      </td>
                      <td style={{ padding: 8, textAlign: 'right' }}>
                        <span className="mono">{formatarMoeda(Number(it.precoUnitario))}</span>
                      </td>
                      <td style={{ padding: 8, textAlign: 'right' }}>
                        <span className="mono tabular" style={{ fontWeight: 600 }}>
                          {formatarMoeda(Number(it.subtotal))}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Tabela>
              )}
            </div>

            {/* Linha do tempo (histórico) */}
            <div>
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--fg-3)', textTransform: 'uppercase', marginBottom: 6 }}>
                Histórico
              </div>
              {(historicoQuery.data ?? []).length === 0 ? (
                <div style={{ fontSize: 14, color: 'var(--fg-3)' }}>Sem eventos registrados.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {(historicoQuery.data ?? []).map((h) => {
                    const tone = h.evento === 'cancelado' ? 'var(--danger)' : h.evento === 'criado' ? 'var(--success)' : h.evento === 'editado' ? 'var(--info)' : 'var(--accent)';
                    return (
                      <div key={h.id} style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                        <span style={{ width: 8, height: 8, borderRadius: 8, background: tone, marginTop: 5, flexShrink: 0 }} />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 14, color: 'var(--fg-1)' }}>{h.descricao}</div>
                          <div style={{ fontSize: 13, color: 'var(--fg-3)' }}>
                            {h.usuarioEmail ?? 'sistema'} · {new Date(h.createdAt).toLocaleString('pt-BR')}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Confirmar mudança de status / cancelar */}
      <ConfirmDialog
        open={!!confirmar}
        onClose={() => setConfirmar(null)}
        onConfirm={() => {
          if (!confirmar) return;
          if (confirmar.proximo === 'Cancelado') {
            cancelar.mutate({ id: confirmar.pedido.id });
          } else {
            mudarStatus.mutate({ id: confirmar.pedido.id, status: confirmar.proximo });
          }
        }}
        title={confirmar?.proximo === 'Cancelado' ? 'Cancelar pedido' : 'Confirmar mudança de status'}
        description={
          confirmar
            ? `${confirmar.pedido.numero}: ${confirmar.pedido.status} → ${confirmar.proximo}${
                confirmar.avisar ? `\n\n${confirmar.avisar}` : ''
              }`
            : ''
        }
        confirmLabel={confirmar?.proximo === 'Cancelado' ? 'Cancelar pedido' : 'Confirmar'}
        variant={confirmar?.proximo === 'Cancelado' ? 'danger' : 'primary'}
        loading={mudarStatus.isPending}
      />

      <ConfirmDialog
        open={!!excluir}
        onClose={() => setExcluir(null)}
        onConfirm={() => {
          if (excluir) remover.mutate(excluir.id);
        }}
        title="Excluir pedido"
        description={excluir ? `Confirmar exclusão de ${excluir.numero}? Esta ação não pode ser desfeita.` : ''}
        confirmLabel="Excluir"
        loading={remover.isPending}
      />
    </div>
  );
}

interface LinhaEdit {
  produtoId: string;
  produtoNome: string;
  quantidade: string;
  precoUnitario: string;
}

/** Editor inline de itens (ajusta qtd/preço e remove linhas). */
function EditorItens({
  itens,
  submitting,
  onCancel,
  onSubmit,
}: {
  itens: LinhaEdit[];
  submitting?: boolean;
  onCancel: () => void;
  onSubmit: (linhas: LinhaEdit[]) => void;
}) {
  const [linhas, setLinhas] = useState<LinhaEdit[]>(itens);

  const set = (i: number, patch: Partial<LinhaEdit>) =>
    setLinhas((ls) => ls.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));
  const remover = (i: number) => setLinhas((ls) => ls.filter((_, idx) => idx !== i));

  const total = linhas.reduce(
    (s, l) => s + (Number(l.quantidade.replace(',', '.')) || 0) * (Number(l.precoUnitario.replace(',', '.')) || 0),
    0,
  );

  const submit = () => {
    const validas = linhas.filter((l) => Number(l.quantidade.replace(',', '.')) > 0);
    if (validas.length === 0) {
      alert('O pedido precisa de ao menos 1 item com quantidade.');
      return;
    }
    onSubmit(validas);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {linhas.map((l, i) => (
        <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <span style={{ flex: 1, fontSize: 14, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{l.produtoNome}</span>
          <Input value={l.quantidade} onChange={(e) => set(i, { quantidade: e.target.value })} placeholder="Qtd" style={{ width: 80 }} />
          <Input value={l.precoUnitario} onChange={(e) => set(i, { precoUnitario: e.target.value })} placeholder="Preço" style={{ width: 90 }} />
          <Button variant="ghost" size="iconSm" title="Remover" onClick={() => remover(i)} disabled={linhas.length === 1}>
            <Icons.trash size={12} />
          </Button>
        </div>
      ))}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid var(--bd-1)', paddingTop: 8 }}>
        <span style={{ fontSize: 14, color: 'var(--fg-2)' }}>
          Total: <span className="mono tabular" style={{ fontWeight: 600, color: 'var(--fg-0)' }}>{formatarMoeda(total)}</span>
        </span>
        <div style={{ display: 'flex', gap: 8 }}>
          <Button variant="ghost" size="sm" onClick={onCancel} disabled={submitting}>Cancelar</Button>
          <Button variant="primary" size="sm" onClick={submit} disabled={submitting}>
            {submitting ? 'Salvando…' : 'Salvar itens'}
          </Button>
        </div>
      </div>
    </div>
  );
}

function KV({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div style={{ fontSize: 12, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
        {label}
      </div>
      <div style={{ fontSize: 14, fontWeight: 500 }}>{value}</div>
    </div>
  );
}

function Empty({ texto }: { texto: string }) {
  return <div style={{ padding: '48px 16px', textAlign: 'center', color: 'var(--fg-3)', fontSize: 14 }}>{texto}</div>;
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
