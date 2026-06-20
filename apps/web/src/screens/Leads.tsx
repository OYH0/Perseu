import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type Paginated } from '../lib/api';
import { Badge, Button, Card, Input, KPI, PageHeader, Select, tdStyle, thStyle } from '../ui/primitives';
import { Modal, ConfirmDialog } from '../ui/Modal';
import { Icons } from '../ui/icons';
import { formatarMoeda } from '@churrascaria/shared';
import { useAuth } from '../auth/AuthContext';

interface LeadRow {
  id: string;
  nome: string;
  email: string | null;
  telefone: string | null;
  origem: string;
  status: string;
  clienteId: string | null;
  createdAt: string;
  _count?: { oportunidades: number };
}

interface LeadKpis {
  totalLeads: number;
  leadsAtivos: number;
  convertidos: number;
  perdidos: number;
  taxaConversao: number;
  receitaPrevista: number;
  receitaGanha: number;
  ticketMedio: number;
}

const STATUS_TONE: Record<string, 'info' | 'warning' | 'success' | 'danger' | 'accent' | 'neutral'> = {
  novo: 'info', contato: 'accent', qualificado: 'warning', convertido: 'success', perdido: 'danger',
};
const STATUS_LABEL: Record<string, string> = {
  novo: 'Novo', contato: 'Em contato', qualificado: 'Qualificado', convertido: 'Convertido', perdido: 'Perdido',
};
const ORIGEM_LABEL: Record<string, string> = {
  manual: 'Manual', site: 'Site', indicacao: 'Indicação', redes: 'Redes', evento: 'Evento', outro: 'Outro',
};

export function Leads() {
  const { empresaSelecionada, podeAcao } = useAuth();
  const empresaId = empresaSelecionada?.id ?? '';
  const qc = useQueryClient();
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState('Todos');
  const [novo, setNovo] = useState(false);
  const [excluir, setExcluir] = useState<LeadRow | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const kpisQuery = useQuery({
    queryKey: ['leads', 'kpis', empresaId],
    queryFn: async () => (await api.get<LeadKpis>('/leads/kpis', { params: { empresaId } })).data,
    enabled: !!empresaId,
    retry: false,
  });

  const listQuery = useQuery({
    queryKey: ['leads', 'list', empresaId, busca, filtro],
    queryFn: async () =>
      (await api.get<Paginated<LeadRow>>('/leads', {
        params: { empresaId, busca: busca.length >= 2 ? busca : undefined, status: filtro !== 'Todos' ? filtro : undefined, pageSize: 100 },
      })).data,
    enabled: !!empresaId,
    retry: false,
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['leads'] });
    qc.invalidateQueries({ queryKey: ['clientes'] });
  };

  const criar = useMutation({
    mutationFn: async (v: { nome: string; email?: string; telefone?: string; origem: string }) =>
      (await api.post('/leads', { empresaId, ...v })).data,
    onSuccess: () => { setNovo(false); invalidate(); setFeedback('Lead criado'); },
    onError: (e: unknown) => alert((e as { response?: { data?: { error?: string } } }).response?.data?.error ?? 'Erro'),
  });

  const mudarStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) =>
      (await api.patch(`/leads/${id}/status`, { status })).data,
    onSuccess: () => { invalidate(); setFeedback('Status atualizado'); },
  });

  const converter = useMutation({
    mutationFn: async (id: string) => (await api.post(`/leads/${id}/converter`, { segmento: 'PF' })).data,
    onSuccess: () => { invalidate(); setFeedback('Lead convertido em cliente! 🎉'); },
    onError: (e: unknown) => alert((e as { response?: { data?: { error?: string } } }).response?.data?.error ?? 'Erro ao converter'),
  });

  const remover = useMutation({
    mutationFn: async (id: string) => (await api.delete(`/leads/${id}`)).data,
    onSuccess: () => { setExcluir(null); invalidate(); setFeedback('Lead excluído'); },
  });

  const k = kpisQuery.data;
  const leads = listQuery.data?.data ?? [];

  return (
    <div className="fade-in">
      <PageHeader
        icon={<Icons.users size={19} />}
        title="Leads"
        subtitle="Captação e qualificação de oportunidades comerciais"
        actions={
          podeAcao('crm', 'criar') ? (
            <Button icon={<Icons.plus size={13} />} variant="primary" onClick={() => setNovo(true)}>
              Novo lead
            </Button>
          ) : undefined
        }
      />

      {feedback && (
        <div style={{ marginBottom: 12, padding: '10px 14px', background: 'var(--success-soft)', color: 'var(--success)', borderRadius: 6, fontSize: 12.5, display: 'flex', alignItems: 'center', gap: 10 }}>
          <Icons.check size={14} /><span style={{ flex: 1 }}>{feedback}</span>
          <Button variant="ghost" size="iconSm" onClick={() => setFeedback(null)}><Icons.x size={12} /></Button>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 10, marginBottom: 12 }}>
        <KPI label="Total leads" value={k?.totalLeads ?? '—'} sub="cadastrados" icon={<Icons.users size={13} />} tone="info" />
        <KPI label="Ativos" value={k?.leadsAtivos ?? '—'} sub="em aberto" icon={<Icons.trending size={13} />} tone="accent" />
        <KPI label="Conversão" value={k ? `${k.taxaConversao}%` : '—'} sub={`${k?.convertidos ?? 0} convertidos`} icon={<Icons.check size={13} />} tone="success" />
        <KPI label="Receita prevista" value={k ? formatarMoeda(k.receitaPrevista) : '—'} sub="pipeline ponderado" icon={<Icons.dollar size={13} />} tone="warning" />
        <KPI label="Ticket médio" value={k ? formatarMoeda(k.ticketMedio) : '—'} sub="negócios ganhos" icon={<Icons.barChart size={13} />} tone="violet" />
      </div>

      <Card padding={0}>
        <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--bd-1)', display: 'flex', gap: 10 }}>
          <Input icon={<Icons.search size={13} />} placeholder="Buscar lead..." value={busca} onChange={(e) => setBusca(e.target.value)} style={{ flex: 1 }} />
          <Select value={filtro} options={['Todos', 'novo', 'contato', 'qualificado', 'convertido', 'perdido']} onChange={setFiltro} style={{ width: 150 }} />
        </div>

        {listQuery.isLoading && <Empty texto="Carregando…" />}
        {listQuery.data && leads.length === 0 && <Empty texto="Nenhum lead. Clique em 'Novo lead' para começar a captar." />}

        {leads.length > 0 && (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
            <thead>
              <tr style={{ background: 'var(--bg-0)', borderBottom: '1px solid var(--bd-1)' }}>
                <th style={thStyle}>Lead</th>
                <th style={thStyle}>Contato</th>
                <th style={thStyle}>Origem</th>
                <th style={thStyle}>Status</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Ações</th>
              </tr>
            </thead>
            <tbody>
              {leads.map((l, i) => (
                <tr key={l.id} style={{ borderBottom: i < leads.length - 1 ? '1px solid var(--bd-1)' : 'none' }}>
                  <td style={{ ...tdStyle, fontWeight: 500 }}>{l.nome}</td>
                  <td style={tdStyle}>
                    <span style={{ color: 'var(--fg-2)' }}>{l.telefone ?? l.email ?? '—'}</span>
                  </td>
                  <td style={tdStyle}><Badge tone="neutral">{ORIGEM_LABEL[l.origem] ?? l.origem}</Badge></td>
                  <td style={tdStyle}>
                    {l.status === 'convertido' || l.status === 'perdido' ? (
                      <Badge tone={STATUS_TONE[l.status]} dot>{STATUS_LABEL[l.status]}</Badge>
                    ) : (
                      <Select
                        value={l.status}
                        options={['novo', 'contato', 'qualificado', 'perdido']}
                        onChange={(s) => mudarStatus.mutate({ id: l.id, status: s })}
                        style={{ width: 130, height: 26 }}
                      />
                    )}
                  </td>
                  <td style={{ ...tdStyle, textAlign: 'right', whiteSpace: 'nowrap' }}>
                    {l.status !== 'convertido' && podeAcao('crm', 'editar') && (
                      <Button variant="ghost" size="sm" title="Converter em cliente" onClick={() => converter.mutate(l.id)} disabled={converter.isPending}>
                        Converter
                      </Button>
                    )}
                    {podeAcao('crm', 'excluir') && (
                      <Button variant="ghost" size="iconSm" title="Excluir" onClick={() => setExcluir(l)}>
                        <Icons.trash size={12} />
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <Modal open={novo} onClose={() => setNovo(false)} title="Novo lead" subtitle="Captação de oportunidade">
        <LeadForm onCancel={() => setNovo(false)} submitting={criar.isPending} onSubmit={(v) => criar.mutate(v)} />
      </Modal>

      <ConfirmDialog
        open={!!excluir}
        title="Excluir lead"
        description={excluir ? `Confirmar exclusão de "${excluir.nome}"?` : ''}
        onConfirm={() => { if (excluir) remover.mutate(excluir.id); }}
        onClose={() => setExcluir(null)}
      />
    </div>
  );
}

function LeadForm({ onCancel, onSubmit, submitting }: { onCancel: () => void; onSubmit: (v: { nome: string; email?: string; telefone?: string; origem: string }) => void; submitting?: boolean }) {
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [telefone, setTelefone] = useState('');
  const [origem, setOrigem] = useState('manual');
  const [erro, setErro] = useState<string | null>(null);

  return (
    <form
      onSubmit={(e) => { e.preventDefault(); if (!nome.trim()) return setErro('Nome é obrigatório'); onSubmit({ nome: nome.trim(), email: email.trim() || undefined, telefone: telefone.trim() || undefined, origem }); }}
      style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
    >
      <Field label="Nome"><Input value={nome} onChange={(e) => setNome(e.target.value)} required style={{ width: '100%' }} /></Field>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <Field label="Telefone"><Input value={telefone} onChange={(e) => setTelefone(e.target.value)} style={{ width: '100%' }} /></Field>
        <Field label="Origem">
          <Select value={origem} options={['manual', 'site', 'indicacao', 'redes', 'evento', 'outro']} onChange={setOrigem} style={{ width: '100%' }} />
        </Field>
      </div>
      <Field label="E-mail (opcional)"><Input value={email} onChange={(e) => setEmail(e.target.value)} style={{ width: '100%' }} /></Field>
      {erro && <div style={{ padding: '8px 10px', borderRadius: 6, background: 'var(--danger-soft)', color: 'var(--danger)', fontSize: 12 }}>{erro}</div>}
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
        <Button variant="ghost" type="button" onClick={onCancel}>Cancelar</Button>
        <Button variant="primary" type="submit" disabled={submitting}>{submitting ? 'Salvando…' : 'Criar lead'}</Button>
      </div>
    </form>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <span style={{ fontSize: 11, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{label}</span>
      {children}
    </label>
  );
}

function Empty({ texto }: { texto: string }) {
  return <Card padding={48}><div style={{ textAlign: 'center', color: 'var(--fg-3)', fontSize: 12 }}>{texto}</div></Card>;
}
