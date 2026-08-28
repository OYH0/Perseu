import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, Card, Input, PageHeader, Select, tdStyle, thStyle } from '../ui/primitives';
import { Modal } from '../ui/Modal';
import { Icons } from '../ui/icons';
import { formatarMoeda } from '@churrascaria/shared';
import { api, type Paginated } from '../lib/api';
import { useAuth } from '../auth/AuthContext';
import { RegistrarPagamentoModal, type PagamentoInput } from './financeiro/RegistrarPagamentoModal';
import { HistoricoModal } from './financeiro/HistoricoModal';

interface ContaApi {
  id: string;
  descricao: string;
  categoria: string;
  valor: number;
  totalRecebidoPrincipal: number;
  saldoPendente: number;
  status: string;
  data: string;
  clienteId: string | null;
  cliente: { id: string; nome: string } | null;
}

type Bucket = 'vencidas' | 'hoje' | 'prox7' | 'prox30' | 'inadimplentes' | 'recebidas' | 'todas';

function localISO(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function addDias(n: number) { const d = new Date(); d.setDate(d.getDate() + n); return localISO(d); }
const ABERTO = (s: string) => s !== 'Recebida' && s !== 'Cancelada';

export function ContasReceber({ embutido }: { embutido?: boolean } = {}) {
  const { empresaSelecionada } = useAuth();
  const empresaId = empresaSelecionada?.id ?? '';
  const qc = useQueryClient();

  const [bucket, setBucket] = useState<Bucket>('vencidas');
  const [busca, setBusca] = useState('');
  const [clienteSel, setClienteSel] = useState('Todos');
  const [receber, setReceber] = useState<ContaApi | null>(null);
  const [historico, setHistorico] = useState<ContaApi | null>(null);
  const [renegociar, setRenegociar] = useState<ContaApi | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const listQuery = useQuery({
    queryKey: ['contas-receber', { empresaId, busca }],
    queryFn: async () =>
      (await api.get<Paginated<ContaApi>>('/receitas', {
        params: { empresaId, busca: busca.length >= 2 ? busca : undefined, pageSize: 100 },
      })).data,
    enabled: !!empresaId,
  });
  const contasRaw = listQuery.data?.data ?? [];

  const clientes = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of contasRaw) if (c.cliente) m.set(c.cliente.id, c.cliente.nome);
    return [...m.entries()].map(([id, nome]) => ({ id, nome }));
  }, [contasRaw]);

  const contas = clienteSel === 'Todos' ? contasRaw : contasRaw.filter((c) => c.cliente?.nome === clienteSel);

  const hoje = localISO(new Date());
  const em7 = addDias(7);
  const em30 = addDias(30);

  const buckets = useMemo(() => {
    const dt = (c: ContaApi) => c.data.slice(0, 10);
    return {
      vencidas: contas.filter((c) => ABERTO(c.status) && dt(c) < hoje),
      hoje: contas.filter((c) => ABERTO(c.status) && dt(c) === hoje),
      prox7: contas.filter((c) => ABERTO(c.status) && dt(c) > hoje && dt(c) <= em7),
      prox30: contas.filter((c) => ABERTO(c.status) && dt(c) > hoje && dt(c) <= em30),
      inadimplentes: contas.filter((c) => c.status === 'Inadimplente'),
      recebidas: contas.filter((c) => c.status === 'Recebida'),
      todas: contas,
    } as Record<Bucket, ContaApi[]>;
  }, [contas, hoje, em7, em30]);

  const soma = (cs: ContaApi[]) => cs.reduce((s, c) => s + (ABERTO(c.status) ? c.saldoPendente : c.valor), 0);
  const visiveis = buckets[bucket];

  const receberMutation = useMutation({
    mutationFn: async ({ id, input }: { id: string; input: PagamentoInput }) =>
      (await api.post(`/receitas/${id}/recebimentos`, input)).data,
    onSuccess: (data: { saldoPendente?: number } | undefined) => {
      qc.invalidateQueries({ queryKey: ['contas-receber'] });
      qc.invalidateQueries({ queryKey: ['receitas'] });
      setReceber(null);
      setFeedback(data && data.saldoPendente && data.saldoPendente > 0 ? 'Recebimento parcial registrado — conta segue aberta' : 'Conta recebida');
    },
  });

  const statusMutation = useMutation({
    mutationFn: async ({ id, body }: { id: string; body: Record<string, unknown> }) => (await api.put(`/receitas/${id}`, body)).data,
    onSuccess: (_d, vars) => {
      qc.invalidateQueries({ queryKey: ['contas-receber'] });
      setRenegociar(null);
      setFeedback(vars.body.status === 'Inadimplente' ? 'Marcada como inadimplente' : 'Atualizada');
    },
  });

  const cards: { id: Bucket; label: string; tone: 'danger' | 'warning' | 'neutral' | 'accent' | 'info' }[] = [
    { id: 'vencidas', label: 'Vencidas', tone: 'danger' },
    { id: 'hoje', label: 'Vence hoje', tone: 'warning' },
    { id: 'prox7', label: 'Próximos 7 dias', tone: 'accent' },
    { id: 'prox30', label: 'Próximos 30 dias', tone: 'info' },
    { id: 'inadimplentes', label: 'Inadimplentes', tone: 'danger' },
  ];

  return (
    <div className="fade-in">
      <PageHeader compacto={embutido} icon={<Icons.dollar size={19} />} title="Contas a Receber" subtitle="Cobranças, previsão e inadimplência" accent="var(--success)" />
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
                    <span>{c.label}</span><span style={{ color: `var(--${c.tone})`, fontWeight: 700 }}>{cs.length}</span>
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
          {clientes.length > 0 && <Select value={clienteSel} options={['Todos', ...clientes.map((c) => c.nome)]} onChange={setClienteSel} style={{ width: 160 }} />}
          <Button size="sm" variant={bucket === 'recebidas' ? 'primary' : 'ghost'} onClick={() => setBucket('recebidas')}>Recebidas</Button>
          <Button size="sm" variant={bucket === 'todas' ? 'primary' : 'ghost'} onClick={() => setBucket('todas')}>Todas</Button>
        </div>

        {listQuery.isLoading && <Empty texto="Carregando…" />}
        {listQuery.data && visiveis.length === 0 && <Empty texto="Nenhuma conta neste filtro." />}

        {visiveis.length > 0 && (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
            <thead>
              <tr style={{ background: 'var(--bg-0)', borderBottom: '1px solid var(--bd-1)' }}>
                <th style={thStyle}>Cliente</th>
                <th style={thStyle}>Descrição</th>
                <th style={thStyle}>Categoria</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Valor</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Recebido</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Saldo</th>
                <th style={thStyle}>Data</th>
                <th style={thStyle}>Status</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Ações</th>
              </tr>
            </thead>
            <tbody>
              {visiveis.map((c, i) => {
                const dt = c.data.slice(0, 10);
                const vencida = ABERTO(c.status) && dt < hoje;
                const statusLabel = vencida && c.status === 'Pendente' ? 'Vencida' : c.status;
                const tone = c.status === 'Recebida' ? 'success' : c.status === 'Parcial' ? 'warning' : c.status === 'Inadimplente' || vencida ? 'danger' : c.status === 'Cancelada' ? 'neutral' : 'info';
                return (
                  <tr key={c.id} style={{ borderBottom: i < visiveis.length - 1 ? '1px solid var(--bd-1)' : 'none' }}>
                    <td style={tdStyle}>{c.cliente?.nome ?? '—'}</td>
                    <td style={{ ...tdStyle, fontWeight: 500 }}>{c.descricao}</td>
                    <td style={tdStyle}><Badge tone="neutral">{c.categoria}</Badge></td>
                    <td style={{ ...tdStyle, textAlign: 'right' }} className="mono tabular">{formatarMoeda(c.valor)}</td>
                    <td style={{ ...tdStyle, textAlign: 'right', color: 'var(--success)' }} className="mono tabular">{formatarMoeda(c.totalRecebidoPrincipal)}</td>
                    <td style={{ ...tdStyle, textAlign: 'right', fontWeight: 600, color: c.saldoPendente > 0 ? 'var(--warning)' : 'var(--fg-3)' }} className="mono tabular">{formatarMoeda(c.saldoPendente)}</td>
                    <td style={tdStyle}><span className="mono">{dt.split('-').reverse().join('/')}</span></td>
                    <td style={tdStyle}><Badge tone={tone} dot>{statusLabel}</Badge></td>
                    <td style={{ ...tdStyle, textAlign: 'right', whiteSpace: 'nowrap' }}>
                      {ABERTO(c.status) && <Button variant="ghost" size="iconSm" title="Receber / parcial" onClick={() => setReceber(c)}><Icons.dollar size={12} /></Button>}
                      <Button variant="ghost" size="iconSm" title="Histórico" onClick={() => setHistorico(c)}><Icons.list size={12} /></Button>
                      {ABERTO(c.status) && <Button variant="ghost" size="iconSm" title="Renegociar / inadimplência" onClick={() => setRenegociar(c)}><Icons.calendar size={12} /></Button>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        <div style={{ padding: '9px 16px', borderTop: '1px solid var(--bd-1)', fontSize: 11.5, color: 'var(--fg-3)' }}>
          {visiveis.length} conta(s) · saldo {formatarMoeda(soma(visiveis))}
          {(listQuery.data?.total ?? 0) >= 100 && <span style={{ marginLeft: 8, color: 'var(--warning)' }}>· exibindo as 100 mais recentes</span>}
        </div>
      </Card>

      {receber && (
        <RegistrarPagamentoModal
          open tipo="receber" descricao={receber.descricao} valorTotal={receber.valor} jaPago={receber.totalRecebidoPrincipal}
          submitting={receberMutation.isPending} onClose={() => setReceber(null)}
          onConfirm={async (input) => { await receberMutation.mutateAsync({ id: receber.id, input }); }}
        />
      )}

      <HistoricoModal open={!!historico} onClose={() => setHistorico(null)} descricao={historico?.descricao ?? ''} valorTotal={historico?.valor ?? 0} url={historico ? `/receitas/${historico.id}/recebimentos` : null} />

      {renegociar && (
        <RenegociarModal
          conta={renegociar} submitting={statusMutation.isPending} onClose={() => setRenegociar(null)}
          onRenegociar={(data) => statusMutation.mutate({ id: renegociar.id, body: { data } })}
          onInadimplencia={() => statusMutation.mutate({ id: renegociar.id, body: { status: 'Inadimplente' } })}
        />
      )}
    </div>
  );
}

function RenegociarModal({ conta, onClose, onRenegociar, onInadimplencia, submitting }: { conta: ContaApi; onClose: () => void; onRenegociar: (d: string) => void; onInadimplencia: () => void; submitting?: boolean }) {
  const [data, setData] = useState(conta.data.slice(0, 10));
  return (
    <Modal open onClose={onClose} title="Renegociar recebimento" subtitle={conta.descricao}>
      <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <span style={{ fontSize: 10.5, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 500 }}>Nova data prevista</span>
        <Input type="date" value={data} onChange={(e) => setData(e.target.value)} style={{ width: '100%' }} />
      </label>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginTop: 14 }}>
        <Button variant="danger" onClick={onInadimplencia} disabled={submitting}>Registrar inadimplência</Button>
        <div style={{ display: 'flex', gap: 8 }}>
          <Button variant="ghost" onClick={onClose} disabled={submitting}>Cancelar</Button>
          <Button variant="primary" onClick={() => onRenegociar(data)} disabled={submitting}>Salvar data</Button>
        </div>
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
