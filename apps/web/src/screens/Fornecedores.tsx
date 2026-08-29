import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type Paginated, downloadPdf } from '../lib/api';
import { Badge, Button, Card, Input, KPI, PageHeader, Select, tdStyle, thStyle } from '../ui/primitives';
import { Modal, ConfirmDialog } from '../ui/Modal';
import { Icons } from '../ui/icons';
import { formatarMoeda } from '@churrascaria/shared';
import { useAuth } from '../auth/AuthContext';
import { useCategorias } from '../grupo/useCategorias';
import { FornecedorForm, type FornecedorFormValues } from './crm/FornecedorForm';

interface FornecedorRow {
  id: string;
  nome: string;
  email?: string;
  telefone?: string;
  cnpj?: string;
  categoria: string;
  score: 'Crédito A' | 'Crédito B' | 'Crédito C';
  volume30d: number;
  ultimoPedido: string | null;
}

interface FornecedoresKpis {
  total: number;
  volume30d: number;
  creditoA: number;
  categorias: number;
}

export function ScreenFornecedores() {
  const [search, setSearch] = useState('');
  const [categoria, setCategoria] = useState('Todas');
  const { empresaSelecionada, podeAcao } = useAuth();
  const { nomes: categoriasGrupo } = useCategorias('fornecedor');
  const empresaId = empresaSelecionada?.id ?? '';
  const qc = useQueryClient();
  const [novo, setNovo] = useState(false);
  const [editar, setEditar] = useState<FornecedorRow | null>(null);
  const [excluir, setExcluir] = useState<FornecedorRow | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const kpisQuery = useQuery({
    queryKey: ['fornecedores', 'kpis', empresaId],
    queryFn: async () =>
      (await api.get<FornecedoresKpis>('/fornecedores/kpis', { params: { empresaId } })).data,
    enabled: !!empresaId,
    retry: false,
  });

  const listQuery = useQuery({
    queryKey: ['fornecedores', 'list', { empresaId, search, categoria }],
    queryFn: async () =>
      (
        await api.get<Paginated<FornecedorRow>>('/fornecedores', {
          params: {
            empresaId,
            busca: search || undefined,
            categoria: categoria !== 'Todas' ? categoria : undefined,
          },
        })
      ).data,
    enabled: !!empresaId,
    retry: false,
  });

  const invalidate = () => qc.invalidateQueries({ queryKey: ['fornecedores'] });

  const criar = useMutation({
    mutationFn: async (v: FornecedorFormValues) =>
      (await api.post('/fornecedores', { empresaId, ...v })).data,
    onSuccess: () => {
      setNovo(false);
      invalidate();
      setFeedback('Fornecedor cadastrado');
    },
  });

  const atualizar = useMutation({
    mutationFn: async ({ id, v }: { id: string; v: FornecedorFormValues }) =>
      (await api.put(`/fornecedores/${id}`, v)).data,
    onSuccess: () => {
      setEditar(null);
      invalidate();
      setFeedback('Fornecedor atualizado');
    },
  });

  const remover = useMutation({
    mutationFn: async (id: string) => (await api.delete(`/fornecedores/${id}`)).data,
    onSuccess: () => {
      setExcluir(null);
      invalidate();
      setFeedback('Fornecedor excluído');
    },
  });

  const kpis = kpisQuery.data;
  const fornecedores = listQuery.data?.data ?? [];

  // Este botão existia sem handler — parecia clicável e não fazia nada. A rota
  // /export/fornecedores.pdf foi criada junto (não existia no backend).
  const [erroExport, setErroExport] = useState<string | null>(null);
  const exportarPdf = async () => {
    try { await downloadPdf('/export/fornecedores.pdf', { empresaId, busca: search.length >= 2 ? search : undefined }); setErroExport(null); }
    catch { setErroExport('Falha ao exportar PDF.'); }
  };

  return (
    <div className="fade-in">
      <PageHeader
        icon={<Icons.truck size={19} />}
        title="Fornecedores"
        subtitle="Cadastro e gestão de fornecedores"
        actions={
          <>
            <Button icon={<Icons.download size={13} />} onClick={exportarPdf}>Exportar</Button>
            {podeAcao('crm', 'criar') && (
              <Button icon={<Icons.plus size={13} />} variant="primary" onClick={() => setNovo(true)}>
                Novo fornecedor
              </Button>
            )}
          </>
        }
      />

      {feedback && <Feedback texto={feedback} onClose={() => setFeedback(null)} />}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, marginBottom: 12 }}>
        <KPI label="Fornecedores" value={kpis?.total ?? '—'} sub="ativos" icon={<Icons.truck size={13} />} tone="info" />
        <KPI label="Volume 30d" value={kpis ? formatarMoeda(kpis.volume30d) : '—'} sub="total comprado" icon={<Icons.dollar size={13} />} tone="success" />
        <KPI label="Crédito A" value={kpis?.creditoA ?? '—'} sub="alta confiança" icon={<Icons.star size={13} />} tone="warning" />
        <KPI label="Categorias" value={kpis?.categorias ?? '—'} sub="diferentes" icon={<Icons.layers size={13} />} tone="accent" />
      </div>

      <Card padding={0}>
        <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--bd-1)', display: 'flex', gap: 10 }}>
          <Input
            icon={<Icons.search size={13} />}
            placeholder="Buscar fornecedor..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ flex: 1 }}
          />
          <Select
            value={categoria}
            options={['Todas', ...categoriasGrupo]}
            onChange={setCategoria}
            style={{ width: 150 }}
          />
        </div>

        {listQuery.isError && (
          <EmptyState title="Não foi possível carregar fornecedores" hint="Verifique se a API está rodando" />
        )}
        {listQuery.isLoading && <EmptyState title="Carregando..." />}
        {!listQuery.isLoading && !listQuery.isError && fornecedores.length === 0 && (
          <EmptyState title="Nenhum fornecedor encontrado" hint="Cadastre o primeiro fornecedor para começar." />
        )}

        {fornecedores.length > 0 && (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
            <thead>
              <tr style={{ background: 'var(--bg-0)', borderBottom: '1px solid var(--bd-1)' }}>
                <th style={thStyle}>Fornecedor</th>
                <th style={thStyle}>Categoria</th>
                <th style={thStyle}>Score</th>
                <th style={thStyle}>Último pedido</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Volume 30d</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Ações</th>
              </tr>
            </thead>
            <tbody>
              {fornecedores.map((f, i) => (
                <tr key={f.id} style={{ borderBottom: i < fornecedores.length - 1 ? '1px solid var(--bd-1)' : 'none' }}>
                  <td style={tdStyle}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                      <div style={{ width: 28, height: 28, borderRadius: 6, background: 'var(--bg-2)', color: 'var(--fg-2)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                        <Icons.truck size={14} />
                      </div>
                      <div style={{ fontSize: 14, fontWeight: 500 }}>{f.nome}</div>
                    </div>
                  </td>
                  <td style={tdStyle}>
                    <Badge tone="neutral">{f.categoria}</Badge>
                  </td>
                  <td style={tdStyle}>
                    <Badge tone={f.score === 'Crédito A' ? 'success' : f.score === 'Crédito B' ? 'warning' : 'danger'} dot>
                      {f.score}
                    </Badge>
                  </td>
                  <td style={tdStyle}>
                    <span className="mono">{f.ultimoPedido ?? '—'}</span>
                  </td>
                  <td style={{ ...tdStyle, textAlign: 'right' }}>
                    <span className="mono tabular" style={{ fontWeight: 600 }}>
                      {formatarMoeda(f.volume30d)}
                    </span>
                  </td>
                  <td style={{ ...tdStyle, textAlign: 'right' }}>
                    {podeAcao('crm', 'editar') && (
                      <Button variant="ghost" size="iconSm" title="Editar" onClick={() => setEditar(f)}>
                        <Icons.edit size={12} />
                      </Button>
                    )}
                    {podeAcao('crm', 'excluir') && (
                      <Button variant="ghost" size="iconSm" title="Excluir" onClick={() => setExcluir(f)}>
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

      <Modal open={novo} onClose={() => setNovo(false)} title="Novo fornecedor">
        <FornecedorForm
          onCancel={() => setNovo(false)}
          submitting={criar.isPending}
          onSubmit={(v) => criar.mutateAsync(v).catch((e) => alert((e as Error).message))}
        />
      </Modal>

      <Modal open={!!editar} onClose={() => setEditar(null)} title="Editar fornecedor" subtitle={editar?.nome}>
        {editar && (
          <FornecedorForm
            initial={{
              nome: editar.nome,
              email: editar.email,
              telefone: editar.telefone,
              cnpj: editar.cnpj,
              categoria: editar.categoria,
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
        title="Excluir fornecedor"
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
