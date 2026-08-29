import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type Paginated, downloadPdf } from '../lib/api';
import { Avatar, Badge, Button, Card, Input, KPI, PageHeader, Select, tdStyle, thStyle } from '../ui/primitives';
import { Modal, ConfirmDialog } from '../ui/Modal';
import { Icons } from '../ui/icons';
import { formatarMoeda } from '@churrascaria/shared';
import { useAuth } from '../auth/AuthContext';
import { ClienteForm, type ClienteFormValues } from './crm/ClienteForm';

interface ClienteRow {
  id: string;
  nome: string;
  email?: string;
  telefone?: string;
  segmento: 'PF' | 'PJ';
  cpfCnpj?: string;
  ticketMedio: number;
  ultimaCompra: string | null;
}

interface ClientesKpis {
  total: number;
  ativos: number;
  pf: number;
  pj: number;
  ticketMedio: number;
}

export function ScreenClientes() {
  const [search, setSearch] = useState('');
  const [segmento, setSegmento] = useState('Todos');

  const { empresaSelecionada, podeAcao } = useAuth();
  const empresaId = empresaSelecionada?.id ?? '';
  const qc = useQueryClient();
  const [novo, setNovo] = useState(false);
  const [editar, setEditar] = useState<ClienteRow | null>(null);
  const [excluir, setExcluir] = useState<ClienteRow | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const kpisQuery = useQuery({
    queryKey: ['clientes', 'kpis', empresaId],
    queryFn: async () => (await api.get<ClientesKpis>('/clientes/kpis', { params: { empresaId } })).data,
    enabled: !!empresaId,
    retry: false,
  });

  const listQuery = useQuery({
    queryKey: ['clientes', 'list', { empresaId, search, segmento }],
    queryFn: async () =>
      (
        await api.get<Paginated<ClienteRow>>('/clientes', {
          params: { empresaId, busca: search || undefined, segmento: segmento !== 'Todos' ? segmento : undefined },
        })
      ).data,
    enabled: !!empresaId,
    retry: false,
  });

  const invalidate = () => qc.invalidateQueries({ queryKey: ['clientes'] });

  const criar = useMutation({
    mutationFn: async (v: ClienteFormValues) =>
      (await api.post('/clientes', { empresaId, ...v })).data,
    onSuccess: () => {
      setNovo(false);
      invalidate();
      setFeedback('Cliente cadastrado');
    },
  });

  const atualizar = useMutation({
    mutationFn: async ({ id, v }: { id: string; v: ClienteFormValues }) =>
      (await api.put(`/clientes/${id}`, v)).data,
    onSuccess: () => {
      setEditar(null);
      invalidate();
      setFeedback('Cliente atualizado');
    },
  });

  const remover = useMutation({
    mutationFn: async (id: string) => (await api.delete(`/clientes/${id}`)).data,
    onSuccess: () => {
      setExcluir(null);
      invalidate();
      setFeedback('Cliente excluído');
    },
  });

  const kpis = kpisQuery.data;
  const clientes = listQuery.data?.data ?? [];

  // Este botão existia sem handler — parecia clicável e não fazia nada. A rota
  // /export/clientes.pdf foi criada junto (não existia no backend).
  const [erroExport, setErroExport] = useState<string | null>(null);
  const exportarPdf = async () => {
    try { await downloadPdf('/export/clientes.pdf', { empresaId, busca: search.length >= 2 ? search : undefined }); setErroExport(null); }
    catch { setErroExport('Falha ao exportar PDF.'); }
  };

  return (
    <div className="fade-in">
      <PageHeader
        icon={<Icons.users size={19} />}
        title="Clientes"
        subtitle="Base de clientes pessoa física e jurídica"
        actions={
          <>
            <Button icon={<Icons.download size={13} />} onClick={exportarPdf}>Exportar</Button>
            {podeAcao('crm', 'criar') && (
              <Button icon={<Icons.plus size={13} />} variant="primary" onClick={() => setNovo(true)}>
                Novo cliente
              </Button>
            )}
          </>
        }
      />

      {feedback && <Feedback texto={feedback} onClose={() => setFeedback(null)} />}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, marginBottom: 12 }}>
        <KPI label="Clientes ativos" value={kpis?.ativos ?? '—'} sub={`${kpis?.total ?? 0} cadastrados`} icon={<Icons.users size={13} />} tone="info" />
        <KPI label="Pessoa Física" value={kpis?.pf ?? '—'} sub="PF" icon={<Icons.user size={13} />} tone="success" />
        <KPI label="Pessoa Jurídica" value={kpis?.pj ?? '—'} sub="PJ" icon={<Icons.building size={13} />} tone="accent" />
        <KPI label="Ticket médio" value={kpis ? formatarMoeda(kpis.ticketMedio) : '—'} sub="por cliente" icon={<Icons.dollar size={13} />} tone="warning" />
      </div>

      <Card padding={0}>
        <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--bd-1)', display: 'flex', gap: 10 }}>
          <Input
            icon={<Icons.search size={13} />}
            placeholder="Buscar cliente..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ flex: 1 }}
          />
          <Select value={segmento} options={['Todos', 'PF', 'PJ']} onChange={setSegmento} style={{ width: 110 }} />
        </div>

        {listQuery.isError && (
          <EmptyState title="Não foi possível carregar clientes" hint="Verifique se a API está rodando em http://localhost:3001" />
        )}
        {listQuery.isLoading && <EmptyState title="Carregando..." />}
        {!listQuery.isLoading && !listQuery.isError && clientes.length === 0 && (
          <EmptyState title="Nenhum cliente encontrado" hint="Cadastre o primeiro cliente para começar." />
        )}

        {clientes.length > 0 && (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
            <thead>
              <tr style={{ background: 'var(--bg-0)', borderBottom: '1px solid var(--bd-1)' }}>
                <th style={thStyle}>Cliente</th>
                <th style={thStyle}>Segmento</th>
                <th style={thStyle}>Contato</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Ticket médio</th>
                <th style={thStyle}>Última compra</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Ações</th>
              </tr>
            </thead>
            <tbody>
              {clientes.map((c, i) => (
                <tr key={c.id} style={{ borderBottom: i < clientes.length - 1 ? '1px solid var(--bd-1)' : 'none' }}>
                  <td style={tdStyle}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                      <Avatar name={c.nome} size={26} />
                      <div>
                        <div style={{ fontSize: 14, fontWeight: 500 }}>{c.nome}</div>
                        {c.email && <div style={{ fontSize: 13, color: 'var(--fg-3)' }}>{c.email}</div>}
                      </div>
                    </div>
                  </td>
                  <td style={tdStyle}>
                    <Badge tone={c.segmento === 'PF' ? 'success' : 'accent'} dot>
                      {c.segmento}
                    </Badge>
                  </td>
                  <td style={tdStyle}>
                    <span className="mono">{c.telefone ?? '—'}</span>
                  </td>
                  <td style={{ ...tdStyle, textAlign: 'right' }}>
                    <span className="mono tabular" style={{ fontWeight: 600 }}>
                      {formatarMoeda(c.ticketMedio)}
                    </span>
                  </td>
                  <td style={tdStyle}>
                    <span className="mono">{c.ultimaCompra ?? '—'}</span>
                  </td>
                  <td style={{ ...tdStyle, textAlign: 'right' }}>
                    {podeAcao('crm', 'editar') && (
                      <Button variant="ghost" size="iconSm" title="Editar" onClick={() => setEditar(c)}>
                        <Icons.edit size={12} />
                      </Button>
                    )}
                    {podeAcao('crm', 'excluir') && (
                      <Button variant="ghost" size="iconSm" title="Excluir" onClick={() => setExcluir(c)}>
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

      <Modal open={novo} onClose={() => setNovo(false)} title="Novo cliente">
        <ClienteForm
          onCancel={() => setNovo(false)}
          submitting={criar.isPending}
          onSubmit={(v) => criar.mutateAsync(v).catch((e) => alert((e as Error).message))}
        />
      </Modal>

      <Modal open={!!editar} onClose={() => setEditar(null)} title="Editar cliente" subtitle={editar?.nome}>
        {editar && (
          <ClienteForm
            initial={{
              nome: editar.nome,
              email: editar.email,
              telefone: editar.telefone,
              segmento: editar.segmento,
              cpfCnpj: editar.cpfCnpj,
            }}
            onCancel={() => setEditar(null)}
            submitting={atualizar.isPending}
            onSubmit={(v) => atualizar.mutateAsync({ id: editar.id, v }).catch((e) => alert((e as Error).message))}
          />
        )}
      </Modal>

      <ConfirmDialog
        open={!!excluir}
        onClose={() => setExcluir(null)}
        onConfirm={() => {
          if (excluir) remover.mutate(excluir.id);
        }}
        title="Excluir cliente"
        description={excluir ? `Confirmar exclusão de "${excluir.nome}"?` : ''}
        confirmLabel="Excluir"
        loading={remover.isPending}
      />
    </div>
  );
}

function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return (
    <div style={{ padding: '48px 16px', textAlign: 'center', color: 'var(--fg-3)' }}>
      <div style={{ fontSize: 15, fontWeight: 500, color: 'var(--fg-1)', marginBottom: 4 }}>{title}</div>
      {hint && <div style={{ fontSize: 14 }}>{hint}</div>}
    </div>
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
