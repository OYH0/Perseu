import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type Paginated, downloadPdf } from '../lib/api';
import { Avatar, Badge, Button, Card, Input, KPI, PageHeader, tdStyle, thStyle } from '../ui/primitives';
import { Modal, ConfirmDialog } from '../ui/Modal';
import { Icons } from '../ui/icons';
import { formatarMoeda } from '@churrascaria/shared';
import { useAuth } from '../auth/AuthContext';
import { FuncionarioForm, type FuncionarioFormValues } from './crm/FuncionarioForm';

interface FuncionarioRow {
  id: string;
  nome: string;
  cargo: string;
  unidadeId: string;
  status: 'Ativo' | 'Em férias' | 'Afastado' | 'Desligado';
  salario?: number;
  dataAdmissao: string;
}

interface RHKpis {
  total: number;
  folhaMensal: number;
  emFerias: number;
  turnover12m: number;
}

export function ScreenRH() {
  const [search, setSearch] = useState('');
  const { empresaSelecionada, podeAcao } = useAuth();
  const empresaId = empresaSelecionada?.id ?? '';
  const qc = useQueryClient();
  const [novo, setNovo] = useState(false);
  const [editar, setEditar] = useState<FuncionarioRow | null>(null);
  const [excluir, setExcluir] = useState<FuncionarioRow | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const kpisQuery = useQuery({
    queryKey: ['rh', 'kpis', empresaId],
    queryFn: async () => (await api.get<RHKpis>('/rh/kpis', { params: { empresaId } })).data,
    enabled: !!empresaId,
    retry: false,
  });

  const listQuery = useQuery({
    queryKey: ['rh', 'list', { empresaId, search }],
    queryFn: async () =>
      (
        await api.get<Paginated<FuncionarioRow>>('/rh/funcionarios', {
          params: { empresaId, busca: search || undefined },
        })
      ).data,
    enabled: !!empresaId,
    retry: false,
  });

  const invalidate = () => qc.invalidateQueries({ queryKey: ['rh'] });

  const criar = useMutation({
    mutationFn: async (v: FuncionarioFormValues) =>
      (
        await api.post('/rh/funcionarios', {
          empresaId,
          unidadeId: v.unidadeId,
          nome: v.nome,
          cargo: v.cargo,
          status: v.status,
          salario: Number(v.salario),
          dataAdmissao: v.dataAdmissao,
        })
      ).data,
    onSuccess: () => {
      setNovo(false);
      invalidate();
      setFeedback('Funcionário cadastrado');
    },
  });

  const atualizar = useMutation({
    mutationFn: async ({ id, v }: { id: string; v: FuncionarioFormValues }) =>
      (
        await api.put(`/rh/funcionarios/${id}`, {
          unidadeId: v.unidadeId,
          nome: v.nome,
          cargo: v.cargo,
          status: v.status,
          salario: Number(v.salario),
          dataAdmissao: v.dataAdmissao,
        })
      ).data,
    onSuccess: () => {
      setEditar(null);
      invalidate();
      setFeedback('Funcionário atualizado');
    },
  });

  const desligar = useMutation({
    mutationFn: async (id: string) => (await api.delete(`/rh/funcionarios/${id}`)).data,
    onSuccess: () => {
      setExcluir(null);
      invalidate();
      setFeedback('Funcionário desligado');
    },
  });

  const kpis = kpisQuery.data;
  const team = listQuery.data?.data ?? [];

  // Este botão existia sem handler — parecia clicável e não fazia nada. A rota
  // /export/rh.pdf foi criada junto (não existia no backend).
  const [erroExport, setErroExport] = useState<string | null>(null);
  const exportarPdf = async () => {
    try { await downloadPdf('/export/rh.pdf', { empresaId }); setErroExport(null); }
    catch { setErroExport('Falha ao exportar PDF.'); }
  };

  return (
    <div className="fade-in">
      <PageHeader
        icon={<Icons.briefcase size={19} />}
        title="RH / Equipe"
        subtitle="Gestão de pessoal, folha de pagamento e jornadas"
        actions={
          <>
            <Button icon={<Icons.download size={13} />} onClick={exportarPdf}>Exportar folha</Button>
            <Button icon={<Icons.plus size={13} />} variant="primary" onClick={() => setNovo(true)}>
              Contratar
            </Button>
          </>
        }
      />

      {feedback && <Feedback texto={feedback} onClose={() => setFeedback(null)} />}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, marginBottom: 12 }}>
        <KPI label="Funcionários" value={kpis?.total ?? '—'} sub="no quadro atual" icon={<Icons.users size={13} />} tone="info" />
        <KPI label="Folha mensal" value={kpis ? formatarMoeda(kpis.folhaMensal) : '—'} icon={<Icons.dollar size={13} />} tone="warning" />
        <KPI label="Em férias" value={kpis?.emFerias ?? '—'} sub="agora" icon={<Icons.calendar size={13} />} tone="accent" />
        <KPI
          label="Turnover 12m"
          value={kpis ? `${kpis.turnover12m}%` : '—'}
          sub="último ano"
          icon={<Icons.trendingDown size={13} />}
          tone="success"
        />
      </div>

      <Card padding={0}>
        <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--bd-1)', display: 'flex', gap: 10 }}>
          <div>
            <div style={{ fontSize: 15, fontWeight: 600 }}>Equipe</div>
            <div style={{ fontSize: 13, color: 'var(--fg-3)' }}>{team.length} colaboradores</div>
          </div>
          <div style={{ flex: 1 }} />
          <Input
            icon={<Icons.search size={13} />}
            placeholder="Buscar..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ width: 220 }}
          />
        </div>

        {listQuery.isError && <EmptyState title="Não foi possível carregar a equipe" hint="Verifique se a API está rodando" />}
        {listQuery.isLoading && <EmptyState title="Carregando..." />}
        {!listQuery.isLoading && !listQuery.isError && team.length === 0 && (
          <EmptyState title="Nenhum colaborador cadastrado" hint="Contrate o primeiro funcionário para começar." />
        )}

        {team.length > 0 && (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
            <thead>
              <tr style={{ background: 'var(--bg-0)', borderBottom: '1px solid var(--bd-1)' }}>
                <th style={thStyle}>Colaborador</th>
                <th style={thStyle}>Cargo</th>
                <th style={thStyle}>Desde</th>
                <th style={thStyle}>Status</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Salário</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Ações</th>
              </tr>
            </thead>
            <tbody>
              {team.map((t, i) => (
                <tr key={t.id} style={{ borderBottom: i < team.length - 1 ? '1px solid var(--bd-1)' : 'none' }}>
                  <td style={tdStyle}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                      <Avatar name={t.nome} size={28} />
                      <div style={{ fontSize: 14, fontWeight: 500 }}>{t.nome}</div>
                    </div>
                  </td>
                  <td style={tdStyle}>{t.cargo}</td>
                  <td style={tdStyle}>
                    <span className="mono">{t.dataAdmissao.slice(0, 7).split('-').reverse().join('/')}</span>
                  </td>
                  <td style={tdStyle}>
                    <Badge tone={t.status === 'Ativo' ? 'success' : t.status === 'Em férias' ? 'warning' : 'neutral'} dot>
                      {t.status}
                    </Badge>
                  </td>
                  <td style={{ ...tdStyle, textAlign: 'right' }}>
                    <span className="mono tabular">{t.salario !== undefined ? formatarMoeda(t.salario) : '—'}</span>
                  </td>
                  <td style={{ ...tdStyle, textAlign: 'right' }}>
                    {podeAcao('rh', 'editar') && (
                      <Button variant="ghost" size="iconSm" title="Editar" onClick={() => setEditar(t)}>
                        <Icons.edit size={12} />
                      </Button>
                    )}
                    {t.status !== 'Desligado' && podeAcao('rh', 'excluir') && (
                      <Button variant="ghost" size="iconSm" title="Desligar" onClick={() => setExcluir(t)}>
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

      <Modal open={novo} onClose={() => setNovo(false)} title="Contratar funcionário">
        <FuncionarioForm
          empresaId={empresaId}
          onCancel={() => setNovo(false)}
          submitting={criar.isPending}
          onSubmit={(v) => criar.mutateAsync(v).catch((e) => alert((e as Error).message))}
        />
      </Modal>

      <Modal open={!!editar} onClose={() => setEditar(null)} title="Editar funcionário" subtitle={editar?.nome}>
        {editar && (
          <FuncionarioForm
            empresaId={empresaId}
            initial={{
              nome: editar.nome,
              cargo: editar.cargo,
              unidadeId: editar.unidadeId,
              status: editar.status,
              salario: String(editar.salario ?? 0),
              dataAdmissao: editar.dataAdmissao.slice(0, 10),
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
          if (excluir) desligar.mutate(excluir.id);
        }}
        title="Desligar funcionário"
        description={excluir ? `Confirmar desligamento de "${excluir.nome}"? O registro será marcado como Desligado.` : ''}
        confirmLabel="Desligar"
        loading={desligar.isPending}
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
