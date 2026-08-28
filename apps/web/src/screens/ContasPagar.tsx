import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, Card, Input, PageHeader, Select, tdStyle, thStyle } from '../ui/primitives';
import { Modal } from '../ui/Modal';
import { Icons } from '../ui/icons';
import { formatarMoeda } from '@churrascaria/shared';
import { api, type Paginated } from '../lib/api';
import { useAuth } from '../auth/AuthContext';
import { useCategorias } from '../grupo/useCategorias';
import { RegistrarPagamentoModal, type PagamentoInput } from './financeiro/RegistrarPagamentoModal';
import { HistoricoModal } from './financeiro/HistoricoModal';

interface ContaApi {
  id: string;
  descricao: string;
  categoria: string;
  subcategoria: string | null;
  centroCusto: string | null;
  fornecedorId: string | null;
  valor: number;
  totalPagoPrincipal: number;
  saldoPendente: number;
  status: string;
  dataVencimento: string;
  grupoParcelamento: string | null;
  diasAtraso: number;
}

type Bucket = 'vencidas' | 'hoje' | 'prox7' | 'prox30' | 'parceladas' | 'pagas' | 'todas';

function localISO(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function addDias(n: number) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return localISO(d);
}
const ABERTO = (s: string) => s !== 'Pago' && s !== 'Cancelado';

export function ContasPagar({ embutido }: { embutido?: boolean } = {}) {
  const { empresaSelecionada } = useAuth();
  const empresaId = empresaSelecionada?.id ?? '';
  const qc = useQueryClient();
  const { nomes: categorias } = useCategorias('despesa');

  const [bucket, setBucket] = useState<Bucket>('vencidas');
  const [busca, setBusca] = useState('');
  const [fornecedorSel, setFornecedorSel] = useState('Todos');
  const [categoria, setCategoria] = useState('Todas');
  const [centroCusto, setCentroCusto] = useState('Todos');

  const [pagar, setPagar] = useState<ContaApi | null>(null);
  const [historico, setHistorico] = useState<ContaApi | null>(null);
  const [renegociar, setRenegociar] = useState<ContaApi | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const fornecedoresQuery = useQuery({
    queryKey: ['fornecedores', 'select', empresaId],
    queryFn: async () => (await api.get<Paginated<{ id: string; nome: string }>>('/fornecedores', { params: { empresaId, pageSize: 100 } })).data,
    enabled: !!empresaId,
  });
  const fornecedores = fornecedoresQuery.data?.data ?? [];
  const nomeForn = (id: string | null) => (id ? fornecedores.find((f) => f.id === id)?.nome ?? '—' : '—');

  const centrosQuery = useQuery({
    queryKey: ['despesas', 'centros-custo', empresaId],
    queryFn: async () => (await api.get<string[]>('/despesas/centros-custo', { params: { empresaId } })).data,
    enabled: !!empresaId,
  });
  const centros = centrosQuery.data ?? [];

  const listQuery = useQuery({
    queryKey: ['contas-pagar', { empresaId, busca, fornecedorSel, categoria, centroCusto }],
    queryFn: async () =>
      (await api.get<Paginated<ContaApi>>('/despesas', {
        params: {
          empresaId,
          busca: busca.length >= 2 ? busca : undefined,
          fornecedorId: fornecedorSel !== 'Todos' ? fornecedores.find((f) => f.nome === fornecedorSel)?.id : undefined,
          categoria: categoria !== 'Todas' ? categoria : undefined,
          centroCusto: centroCusto !== 'Todos' ? centroCusto : undefined,
          pageSize: 100,
          orderBy: 'dataVencimento',
          orderDir: 'asc',
        },
      })).data,
    enabled: !!empresaId,
  });
  const contas = listQuery.data?.data ?? [];

  const hoje = localISO(new Date());
  const em7 = addDias(7);
  const em30 = addDias(30);

  const buckets = useMemo(() => {
    const venc = (c: ContaApi) => c.dataVencimento.slice(0, 10);
    return {
      vencidas: contas.filter((c) => ABERTO(c.status) && venc(c) < hoje),
      hoje: contas.filter((c) => ABERTO(c.status) && venc(c) === hoje),
      prox7: contas.filter((c) => ABERTO(c.status) && venc(c) > hoje && venc(c) <= em7),
      prox30: contas.filter((c) => ABERTO(c.status) && venc(c) > hoje && venc(c) <= em30),
      parceladas: contas.filter((c) => ABERTO(c.status) && c.grupoParcelamento),
      pagas: contas.filter((c) => c.status === 'Pago'),
      todas: contas,
    } as Record<Bucket, ContaApi[]>;
  }, [contas, hoje, em7, em30]);

  const soma = (cs: ContaApi[]) => cs.reduce((s, c) => s + (ABERTO(c.status) ? c.saldoPendente : c.valor), 0);
  const visiveis = buckets[bucket];

  const pagarMutation = useMutation({
    mutationFn: async ({ id, input }: { id: string; input: PagamentoInput }) =>
      (await api.post(`/despesas/${id}/pagamentos`, input)).data,
    onSuccess: (data: { saldoPendente?: number } | undefined) => {
      qc.invalidateQueries({ queryKey: ['contas-pagar'] });
      qc.invalidateQueries({ queryKey: ['despesas'] });
      setPagar(null);
      setFeedback(data && data.saldoPendente && data.saldoPendente > 0 ? 'Pagamento parcial registrado — conta segue aberta' : 'Conta quitada');
    },
  });

  const renegociarMutation = useMutation({
    mutationFn: async ({ id, dataVencimento }: { id: string; dataVencimento: string }) =>
      (await api.put(`/despesas/${id}`, { dataVencimento })).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['contas-pagar'] });
      setRenegociar(null);
      setFeedback('Vencimento renegociado');
    },
  });

  const cards: { id: Bucket; label: string; tone: 'danger' | 'warning' | 'neutral' | 'accent' | 'info' }[] = [
    { id: 'vencidas', label: 'Vencidas', tone: 'danger' },
    { id: 'hoje', label: 'Vence hoje', tone: 'warning' },
    { id: 'prox7', label: 'Próximos 7 dias', tone: 'accent' },
    { id: 'prox30', label: 'Próximos 30 dias', tone: 'info' },
    { id: 'parceladas', label: 'Parceladas', tone: 'neutral' },
  ];

  return (
    <div className="fade-in">
      <PageHeader compacto={embutido} icon={<Icons.creditCard size={19} />} title="Contas a Pagar" subtitle="Operação financeira do dia a dia" accent="var(--danger)" />

      {feedback && <Feedback texto={feedback} onClose={() => setFeedback(null)} />}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 10, marginBottom: 12 }}>
        {cards.map((c) => {
          const cs = buckets[c.id];
          const ativo = bucket === c.id;
          return (
            <button key={c.id} onClick={() => setBucket(c.id)} style={{ textAlign: 'left', cursor: 'pointer', padding: 0, background: 'none', border: 'none' }}>
              <Card padding={0} style={{ borderColor: ativo ? `var(--${c.tone})` : 'var(--bd-1)', background: ativo ? `var(--${c.tone}-soft)` : undefined }}>
                <div style={{ padding: '11px 13px' }}>
                  <div style={{ fontSize: 11, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.04em', display: 'flex', justifyContent: 'space-between' }}>
                    <span>{c.label}</span>
                    <span style={{ color: `var(--${c.tone})`, fontWeight: 700 }}>{cs.length}</span>
                  </div>
                  <div className="mono tabular" style={{ fontSize: 16, fontWeight: 600, marginTop: 4, color: `var(--${c.tone})` }}>{formatarMoeda(soma(cs))}</div>
                </div>
              </Card>
            </button>
          );
        })}
      </div>

      <Card padding={0}>
        <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--bd-1)', display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <Input icon={<Icons.search size={13} />} placeholder="Buscar descrição..." value={busca} onChange={(e) => setBusca(e.target.value)} style={{ flex: 1, minWidth: 180 }} />
          <Select value={fornecedorSel} options={['Todos', ...fornecedores.map((f) => f.nome)]} onChange={setFornecedorSel} style={{ width: 150 }} />
          <Select value={categoria} options={['Todas', ...categorias]} onChange={setCategoria} style={{ width: 130 }} />
          {centros.length > 0 && <Select value={centroCusto} options={['Todos', ...centros]} onChange={setCentroCusto} style={{ width: 150 }} />}
          <Button size="sm" variant={bucket === 'pagas' ? 'primary' : 'ghost'} onClick={() => setBucket('pagas')}>Pagas</Button>
          <Button size="sm" variant={bucket === 'todas' ? 'primary' : 'ghost'} onClick={() => setBucket('todas')}>Todas</Button>
        </div>

        {listQuery.isLoading && <Empty texto="Carregando…" />}
        {listQuery.data && visiveis.length === 0 && <Empty texto="Nenhuma conta neste filtro." />}

        {visiveis.length > 0 && (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
            <thead>
              <tr style={{ background: 'var(--bg-0)', borderBottom: '1px solid var(--bd-1)' }}>
                <th style={thStyle}>Fornecedor</th>
                <th style={thStyle}>Descrição</th>
                <th style={thStyle}>Categoria</th>
                <th style={thStyle}>Centro</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Valor</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Pago</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Saldo</th>
                <th style={thStyle}>Vencimento</th>
                <th style={thStyle}>Status</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Ações</th>
              </tr>
            </thead>
            <tbody>
              {visiveis.map((c, i) => {
                const venc = c.dataVencimento.slice(0, 10);
                const vencida = ABERTO(c.status) && venc < hoje;
                const statusLabel = vencida && c.status !== 'Parcial' ? 'Vencida' : c.status;
                const tone = c.status === 'Pago' ? 'success' : c.status === 'Parcial' ? 'warning' : vencida ? 'danger' : c.status === 'Cancelado' ? 'neutral' : 'info';
                return (
                  <tr key={c.id} style={{ borderBottom: i < visiveis.length - 1 ? '1px solid var(--bd-1)' : 'none' }}>
                    <td style={tdStyle}>{nomeForn(c.fornecedorId)}</td>
                    <td style={{ ...tdStyle, fontWeight: 500 }}>{c.descricao}</td>
                    <td style={tdStyle}><Badge tone="neutral">{c.categoria}</Badge>{c.subcategoria && <span style={{ fontSize: 11, color: 'var(--fg-3)', marginLeft: 5 }}>› {c.subcategoria}</span>}</td>
                    <td style={{ ...tdStyle, color: 'var(--fg-3)' }}>{c.centroCusto ?? '—'}</td>
                    <td style={{ ...tdStyle, textAlign: 'right' }} className="mono tabular">{formatarMoeda(c.valor)}</td>
                    <td style={{ ...tdStyle, textAlign: 'right', color: 'var(--success)' }} className="mono tabular">{formatarMoeda(c.totalPagoPrincipal)}</td>
                    <td style={{ ...tdStyle, textAlign: 'right', fontWeight: 600, color: c.saldoPendente > 0 ? 'var(--warning)' : 'var(--fg-3)' }} className="mono tabular">{formatarMoeda(c.saldoPendente)}</td>
                    <td style={tdStyle}><span className="mono">{venc.split('-').reverse().join('/')}</span>{c.diasAtraso > 0 && <span style={{ fontSize: 10.5, color: 'var(--danger)', marginLeft: 5 }}>({c.diasAtraso}d)</span>}</td>
                    <td style={tdStyle}><Badge tone={tone} dot>{statusLabel}</Badge></td>
                    <td style={{ ...tdStyle, textAlign: 'right', whiteSpace: 'nowrap' }}>
                      {ABERTO(c.status) && (
                        <Button variant="ghost" size="iconSm" title="Pagar / parcial" onClick={() => setPagar(c)}><Icons.dollar size={12} /></Button>
                      )}
                      <Button variant="ghost" size="iconSm" title="Histórico" onClick={() => setHistorico(c)}><Icons.list size={12} /></Button>
                      {ABERTO(c.status) && (
                        <Button variant="ghost" size="iconSm" title="Renegociar vencimento" onClick={() => setRenegociar(c)}><Icons.calendar size={12} /></Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        <div style={{ padding: '9px 16px', borderTop: '1px solid var(--bd-1)', fontSize: 11.5, color: 'var(--fg-3)' }}>
          {visiveis.length} conta(s) · saldo {formatarMoeda(soma(visiveis))}
          {(listQuery.data?.total ?? 0) >= 100 && <span style={{ marginLeft: 8, color: 'var(--warning)' }}>· exibindo as 100 mais urgentes</span>}
        </div>
      </Card>

      {pagar && (
        <RegistrarPagamentoModal
          open
          tipo="pagar"
          descricao={pagar.descricao}
          valorTotal={pagar.valor}
          jaPago={pagar.totalPagoPrincipal}
          submitting={pagarMutation.isPending}
          onClose={() => setPagar(null)}
          onConfirm={async (input) => { await pagarMutation.mutateAsync({ id: pagar.id, input }); }}
        />
      )}

      <HistoricoModal
        open={!!historico}
        onClose={() => setHistorico(null)}
        descricao={historico?.descricao ?? ''}
        valorTotal={historico?.valor ?? 0}
        url={historico ? `/despesas/${historico.id}/pagamentos` : null}
      />

      {renegociar && (
        <RenegociarModal
          conta={renegociar}
          submitting={renegociarMutation.isPending}
          onClose={() => setRenegociar(null)}
          onConfirm={(dataVencimento) => renegociarMutation.mutate({ id: renegociar.id, dataVencimento })}
        />
      )}
    </div>
  );
}

function RenegociarModal({ conta, onClose, onConfirm, submitting }: { conta: ContaApi; onClose: () => void; onConfirm: (d: string) => void; submitting?: boolean }) {
  const [data, setData] = useState(conta.dataVencimento.slice(0, 10));
  return (
    <Modal open onClose={onClose} title="Renegociar vencimento" subtitle={conta.descricao}>
      <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <span style={{ fontSize: 10.5, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 500 }}>Novo vencimento</span>
        <Input type="date" value={data} onChange={(e) => setData(e.target.value)} style={{ width: '100%' }} />
      </label>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 14 }}>
        <Button variant="ghost" onClick={onClose} disabled={submitting}>Cancelar</Button>
        <Button variant="primary" onClick={() => onConfirm(data)} disabled={submitting}>Salvar</Button>
      </div>
    </Modal>
  );
}

function Empty({ texto }: { texto: string }) {
  return <div style={{ padding: '48px 16px', textAlign: 'center', color: 'var(--fg-3)', fontSize: 12 }}>{texto}</div>;
}
function Feedback({ texto, onClose }: { texto: string; onClose: () => void }) {
  return (
    <div style={{ marginBottom: 12, padding: '10px 14px', background: 'var(--success-soft)', color: 'var(--success)', borderRadius: 6, fontSize: 12.5, display: 'flex', alignItems: 'center', gap: 10 }}>
      <Icons.check size={14} /><span style={{ flex: 1 }}>{texto}</span>
      <Button variant="ghost" size="iconSm" onClick={onClose}><Icons.x size={12} /></Button>
    </div>
  );
}
