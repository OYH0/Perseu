import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, Card, Input, tdStyle, thStyle } from '../../../ui/primitives';
import { Modal, ConfirmDialog } from '../../../ui/Modal';
import { Icons } from '../../../ui/icons';
import { api } from '../../../lib/api';
import { TipoEstoqueForm, type TipoEstoqueFormValues } from './TipoEstoqueForm';

interface Unidade {
  id: string;
  nome: string;
  codigo: string;
  cidade: string;
}

interface Empresa {
  id: string;
  grupoId: string | null;
  nome: string;
  cnpj: string | null;
  unidades: Unidade[];
  _count: {
    usuariosEmpresas: number;
    itensEstoque: number;
    despesas: number;
    receitas: number;
    pedidos: number;
  };
}

interface Grupo {
  id: string;
  nome: string;
}

interface TipoEstoque {
  id: string;
  slug: string;
  nome: string;
  icone: string | null;
  corHex: string | null;
  layout: 'tabela' | 'grid';
  empresaId: string | null;
  ativo: boolean;
}

interface Categoria {
  id: string;
  escopo: string;
  tipoEstoqueId: string | null;
  categoriaPaiId: string | null;
  nome: string;
  corHex: string | null;
  ativo: boolean;
}

export function EstruturaTab() {
  const [empresaSelId, setEmpresaSelId] = useState<string | null>(null);

  const grupoQ = useQuery({
    queryKey: ['admin', 'grupo', 'cabecalho'],
    queryFn: async () => (await api.get<{ id: string; nome: string } | null>('/admin/grupo')).data,
  });
  const empresasQ = useQuery({
    queryKey: ['admin', 'empresas'],
    queryFn: async () => (await api.get<Empresa[]>('/admin/empresas')).data,
  });

  const grupo = grupoQ.data;
  const empresas = empresasQ.data ?? [];
  const empresaSel = empresas.find((e) => e.id === empresaSelId) ?? null;

  // Drill-down: empresa selecionada → painel de configuração dela
  if (empresaSel) {
    return (
      <EmpresaDetalhe
        empresa={empresaSel}
        grupoNome={grupo?.nome ?? 'Grupo'}
        onVoltar={() => setEmpresaSelId(null)}
      />
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <GrupoHeader grupo={grupo ?? null} loading={grupoQ.isLoading} />

      <div>
        <div style={{ display: 'flex', alignItems: 'center', marginBottom: 10 }}>
          <div style={{ fontSize: 13, fontWeight: 600 }}>Empresas do grupo</div>
          <div style={{ fontSize: 11.5, color: 'var(--fg-3)', marginLeft: 8 }}>
            Clique numa empresa para configurar estoque e categorias dela
          </div>
        </div>

        {empresasQ.isLoading && <div style={{ color: 'var(--fg-3)', fontSize: 12 }}>Carregando…</div>}
        {empresasQ.data && empresas.length === 0 && (
          <Card padding={32}>
            <div style={{ textAlign: 'center', color: 'var(--fg-3)', fontSize: 12 }}>
              {grupo ? 'Nenhuma empresa ainda. Crie a primeira abaixo.' : 'Crie o grupo primeiro.'}
            </div>
          </Card>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 10 }}>
          {empresas.map((e) => (
            <EmpresaCard key={e.id} empresa={e} onAbrir={() => setEmpresaSelId(e.id)} />
          ))}
          {grupo && <NovaEmpresaCard />}
        </div>
      </div>

      {grupo && <CompartilhadoDoGrupo />}
    </div>
  );
}

/* ─── Bloco compartilhado pelo grupo (tipos null + categorias financeiras) ─── */

function CompartilhadoDoGrupo() {
  return (
    <div style={{ marginTop: 4 }}>
      <div style={{ display: 'flex', alignItems: 'center', marginBottom: 10 }}>
        <div style={{ fontSize: 13, fontWeight: 600 }}>Compartilhado por todo o grupo</div>
        <div style={{ fontSize: 11.5, color: 'var(--fg-3)', marginLeft: 8 }}>
          Vale para todas as empresas — use quando algo é comum a todas
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <TiposCompartilhados />
        <CategoriasFinanceiras />
      </div>
    </div>
  );
}

function TiposCompartilhados() {
  const qc = useQueryClient();
  const [novo, setNovo] = useState(false);
  const [excluir, setExcluir] = useState<TipoEstoque | null>(null);

  const tiposQ = useQuery({
    queryKey: ['admin', 'tipos-estoque', 'todos'],
    queryFn: async () => (await api.get<TipoEstoque[]>('/admin/tipos-estoque')).data,
  });
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['admin', 'tipos-estoque'] });
    qc.invalidateQueries({ queryKey: ['grupo'] });
  };
  const criar = useMutation({
    mutationFn: async (v: TipoEstoqueFormValues) => (await api.post('/admin/tipos-estoque', { ...v, empresaId: null })).data,
    onSuccess: () => { setNovo(false); invalidate(); },
    onError: (e: unknown) => alertErro(e),
  });
  const remover = useMutation({
    mutationFn: async (id: string) => (await api.delete(`/admin/tipos-estoque/${id}`)).data,
    onSuccess: () => { setExcluir(null); invalidate(); },
  });

  const compartilhados = (tiposQ.data ?? []).filter((t) => t.empresaId === null);

  return (
    <Card padding={0}>
      <SecaoHeader
        titulo="Tipos de estoque compartilhados"
        subtitulo="Aparecem em todas as empresas do grupo"
        onNovo={() => setNovo(true)}
        novoLabel="Tipo"
      />
      {tiposQ.isLoading && <Vazio texto="Carregando…" />}
      {tiposQ.data && compartilhados.length === 0 && <Vazio texto="Nenhum tipo compartilhado. Em geral cada empresa tem os seus." />}
      {compartilhados.map((t) => (
        <TipoLinha key={t.id} tipo={t} empresaId="" onExcluir={setExcluir} />
      ))}

      <Modal open={novo} onClose={() => setNovo(false)} title="Novo tipo compartilhado" subtitle="Visível em todas as empresas">
        <TipoEstoqueForm onCancel={() => setNovo(false)} submitting={criar.isPending} onSubmit={(v) => criar.mutate(v)} />
      </Modal>
      <ConfirmDialog
        open={!!excluir}
        title="Excluir tipo compartilhado"
        description={excluir ? `Confirma exclusão de "${excluir.nome}"? Se houver itens, será apenas desativado.` : ''}
        onConfirm={() => { if (excluir) remover.mutate(excluir.id); }}
        onClose={() => setExcluir(null)}
      />
    </Card>
  );
}

const ESCOPOS_FIN = ['despesa', 'receita', 'fornecedor'] as const;
type EscopoFin = (typeof ESCOPOS_FIN)[number];
const LABEL_ESCOPO: Record<EscopoFin, string> = {
  despesa: 'Despesas',
  receita: 'Receitas',
  fornecedor: 'Fornecedores',
};

type NovaCatAlvo =
  | { tipo: 'raiz'; escopo: EscopoFin }
  | { tipo: 'sub'; escopo: EscopoFin; pai: Categoria };

function CategoriasFinanceiras() {
  const qc = useQueryClient();
  const [novo, setNovo] = useState<NovaCatAlvo | null>(null);

  const catQ = useQuery({
    queryKey: ['admin', 'categorias', 'financeiras'],
    queryFn: async () => (await api.get<Categoria[]>('/admin/categorias')).data,
  });

  const criar = useMutation({
    mutationFn: async (body: { escopo: EscopoFin; nome: string; corHex?: string; categoriaPaiId?: string }) =>
      (await api.post('/admin/categorias', body)).data,
    onSuccess: () => { setNovo(null); qc.invalidateQueries({ queryKey: ['admin', 'categorias'] }); },
    onError: (e: unknown) => alertErro(e),
  });
  const remover = useMutation({
    mutationFn: async (id: string) => (await api.delete(`/admin/categorias/${id}`)).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'categorias'] }),
  });

  const todas = catQ.data ?? [];

  const tituloModal = novo
    ? novo.tipo === 'raiz'
      ? `Nova categoria — ${LABEL_ESCOPO[novo.escopo]}`
      : `Nova subcategoria de "${novo.pai.nome}"`
    : '';

  return (
    <Card padding={0}>
      <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--bd-1)' }}>
        <div style={{ fontSize: 13, fontWeight: 600 }}>Categorias financeiras</div>
        <div style={{ fontSize: 11.5, color: 'var(--fg-3)' }}>
          Categorias e subcategorias usadas em despesas, receitas e fornecedores de todas as empresas
        </div>
      </div>
      <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 18 }}>
        {ESCOPOS_FIN.map((escopo) => {
          const raizes = todas.filter((c) => c.escopo === escopo && !c.categoriaPaiId);
          return (
            <div key={escopo}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                <span style={{ fontSize: 11, color: 'var(--fg-2)', fontWeight: 600 }}>{LABEL_ESCOPO[escopo]}</span>
                <div style={{ flex: 1, height: 1, background: 'var(--bd-1)' }} />
                <Button variant="ghost" size="sm" icon={<Icons.plus size={11} />} onClick={() => setNovo({ tipo: 'raiz', escopo })}>
                  Categoria
                </Button>
              </div>

              {raizes.length === 0 && (
                <span style={{ fontSize: 11.5, color: 'var(--fg-3)' }}>
                  Sem categorias personalizadas — o sistema usa as padrão.
                </span>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {raizes.map((raiz) => {
                  const subs = todas.filter((c) => c.categoriaPaiId === raiz.id);
                  return (
                    <div
                      key={raiz.id}
                      style={{ border: '1px solid var(--bd-1)', borderRadius: 8, padding: '8px 10px', background: 'var(--bg-1)' }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span style={{ width: 9, height: 9, borderRadius: 9, background: raiz.corHex ?? 'var(--accent)' }} />
                        <span style={{ fontSize: 12.5, fontWeight: 600, flex: 1 }}>{raiz.nome}</span>
                        <Button variant="ghost" size="sm" icon={<Icons.plus size={11} />} onClick={() => setNovo({ tipo: 'sub', escopo, pai: raiz })}>
                          Subcategoria
                        </Button>
                        <button
                          onClick={() => remover.mutate(raiz.id)}
                          style={{ background: 'transparent', border: 'none', color: 'var(--fg-3)', cursor: 'pointer', display: 'inline-flex', padding: 4 }}
                          title="Remover categoria (e suas subcategorias)"
                        >
                          <Icons.trash size={12} />
                        </button>
                      </div>

                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: subs.length ? 8 : 0, paddingLeft: 17 }}>
                        {subs.map((s) => (
                          <span
                            key={s.id}
                            style={{
                              display: 'inline-flex', alignItems: 'center', gap: 6,
                              padding: '3px 8px', borderRadius: 6,
                              background: 'var(--bg-2)', border: '1px solid var(--bd-1)', fontSize: 11.5,
                            }}
                          >
                            <span style={{ width: 7, height: 7, borderRadius: 7, background: s.corHex ?? 'var(--fg-3)' }} />
                            {s.nome}
                            <button
                              onClick={() => remover.mutate(s.id)}
                              style={{ background: 'transparent', border: 'none', color: 'var(--fg-3)', cursor: 'pointer', display: 'inline-flex', padding: 0 }}
                              title="Remover subcategoria"
                            >
                              <Icons.x size={10} />
                            </button>
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <Modal open={!!novo} onClose={() => setNovo(null)} title={tituloModal}>
        {novo && (
          <CategoriaForm
            onCancel={() => setNovo(null)}
            submitting={criar.isPending}
            onSubmit={(v) =>
              criar.mutate({
                escopo: novo.escopo,
                ...v,
                ...(novo.tipo === 'sub' && { categoriaPaiId: novo.pai.id }),
              })
            }
          />
        )}
      </Modal>
    </Card>
  );
}

/* ─── Cabeçalho do grupo ─────────────────────────────────────────────── */

function GrupoHeader({ grupo, loading }: { grupo: Grupo | null; loading: boolean }) {
  const qc = useQueryClient();
  const [editando, setEditando] = useState(false);
  const [criando, setCriando] = useState(false);
  const [nome, setNome] = useState('');

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['admin', 'grupo'] });
    qc.invalidateQueries({ queryKey: ['grupo'] });
  };

  const salvarNome = useMutation({
    mutationFn: async (n: string) => (await api.patch('/admin/grupo', { nome: n })).data,
    onSuccess: () => {
      setEditando(false);
      invalidate();
    },
  });
  const criarGrupo = useMutation({
    mutationFn: async (n: string) => (await api.post('/admin/grupo', { nome: n })).data,
    onSuccess: () => {
      setCriando(false);
      invalidate();
    },
    onError: (e: unknown) => alertErro(e),
  });

  if (loading) return null;

  // Sem grupo → onboarding
  if (!grupo) {
    return (
      <Card padding={20}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <Icons.flame size={20} style={{ color: 'var(--accent)' }} />
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 14, fontWeight: 600 }}>Nenhum grupo configurado</div>
            <div style={{ fontSize: 12, color: 'var(--fg-3)' }}>
              Crie o grupo que reúne suas empresas (ex.: Grupo Camerino)
            </div>
          </div>
          <Button variant="primary" icon={<Icons.plus size={13} />} onClick={() => setCriando(true)}>
            Criar grupo
          </Button>
        </div>
        <Modal open={criando} onClose={() => setCriando(false)} title="Criar grupo">
          <SimpleNomeForm
            label="Nome do grupo"
            placeholder="Grupo Camerino"
            submitting={criarGrupo.isPending}
            onCancel={() => setCriando(false)}
            onSubmit={(n) => criarGrupo.mutate(n)}
          />
        </Modal>
      </Card>
    );
  }

  return (
    <Card padding={20}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <div
          style={{
            width: 40,
            height: 40,
            borderRadius: 9,
            background: 'linear-gradient(135deg, var(--accent), oklch(0.58 0.18 30))',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#fff',
            flexShrink: 0,
          }}
        >
          <Icons.flame size={20} />
        </div>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 10.5, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 600 }}>
            Grupo
          </div>
          <div style={{ fontSize: 17, fontWeight: 600, letterSpacing: '-0.01em' }}>{grupo.nome}</div>
        </div>
        <Button variant="ghost" size="sm" icon={<Icons.edit size={12} />} onClick={() => { setNome(grupo.nome); setEditando(true); }}>
          Renomear
        </Button>
      </div>
      <Modal open={editando} onClose={() => setEditando(false)} title="Renomear grupo">
        <SimpleNomeForm
          label="Nome do grupo"
          initial={nome}
          submitting={salvarNome.isPending}
          onCancel={() => setEditando(false)}
          onSubmit={(n) => salvarNome.mutate(n)}
        />
      </Modal>
    </Card>
  );
}

/* ─── Card de empresa na lista ───────────────────────────────────────── */

function EmpresaCard({ empresa, onAbrir }: { empresa: Empresa; onAbrir: () => void }) {
  return (
    <Card
      padding={0}
      style={{ cursor: 'pointer', transition: 'border-color 0.12s' }}
    >
      <div
        onClick={onAbrir}
        style={{ padding: 16 }}
        onMouseEnter={(e) => (e.currentTarget.parentElement!.style.borderColor = 'var(--bd-strong)')}
        onMouseLeave={(e) => (e.currentTarget.parentElement!.style.borderColor = 'var(--bd-1)')}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
          <div
            style={{
              width: 32,
              height: 32,
              borderRadius: 7,
              background: 'var(--bg-2)',
              color: 'var(--accent)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icons.building size={16} />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {empresa.nome}
            </div>
            {empresa.cnpj && <div style={{ fontSize: 11, color: 'var(--fg-3)' }}>{empresa.cnpj}</div>}
          </div>
          <Icons.chevRight size={14} style={{ color: 'var(--fg-3)' }} />
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <Badge tone="info">{empresa.unidades.length} unidade(s)</Badge>
          <Badge tone="neutral">{empresa._count.usuariosEmpresas} usuário(s)</Badge>
        </div>
      </div>
    </Card>
  );
}

function NovaEmpresaCard() {
  const qc = useQueryClient();
  const [aberto, setAberto] = useState(false);
  const criar = useMutation({
    mutationFn: async (v: { nome: string; cnpj?: string }) => (await api.post('/admin/empresas', v)).data,
    onSuccess: () => {
      setAberto(false);
      qc.invalidateQueries({ queryKey: ['admin', 'empresas'] });
      qc.invalidateQueries({ queryKey: ['admin', 'grupo'] });
      qc.invalidateQueries({ queryKey: ['grupo'] });
    },
    onError: (e: unknown) => alertErro(e),
  });
  return (
    <>
      <button
        onClick={() => setAberto(true)}
        style={{
          border: '1px dashed var(--bd-2)',
          borderRadius: 8,
          background: 'transparent',
          color: 'var(--fg-2)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 6,
          minHeight: 96,
          cursor: 'pointer',
          fontSize: 12.5,
        }}
      >
        <Icons.plus size={18} />
        Nova empresa
      </button>
      <Modal open={aberto} onClose={() => setAberto(false)} title="Nova empresa" subtitle="Você terá acesso master automaticamente">
        <EmpresaForm onCancel={() => setAberto(false)} submitting={criar.isPending} onSubmit={(v) => criar.mutate(v)} />
      </Modal>
    </>
  );
}

/* ─── Detalhe da empresa (drill-down) ────────────────────────────────── */

function EmpresaDetalhe({ empresa, grupoNome, onVoltar }: { empresa: Empresa; grupoNome: string; onVoltar: () => void }) {
  const qc = useQueryClient();
  const [editarEmpresa, setEditarEmpresa] = useState(false);

  const atualizarEmpresa = useMutation({
    mutationFn: async (v: { nome: string; cnpj?: string }) => (await api.put(`/admin/empresas/${empresa.id}`, v)).data,
    onSuccess: () => {
      setEditarEmpresa(false);
      qc.invalidateQueries({ queryKey: ['admin', 'empresas'] });
    },
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* breadcrumb */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
        <button
          onClick={onVoltar}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: 'transparent', border: 'none', color: 'var(--fg-2)', cursor: 'pointer', fontSize: 13 }}
        >
          <Icons.chevRight size={13} style={{ transform: 'rotate(180deg)' }} />
          {grupoNome}
        </button>
        <span style={{ color: 'var(--fg-4)' }}>/</span>
        <span style={{ fontWeight: 600 }}>{empresa.nome}</span>
        <Button variant="ghost" size="iconSm" onClick={() => setEditarEmpresa(true)} title="Editar empresa">
          <Icons.edit size={12} />
        </Button>
      </div>

      <SecaoUnidades empresa={empresa} />
      <SecaoTipos empresa={empresa} />
      <SecaoAutomacoes empresa={empresa} />

      <Modal open={editarEmpresa} onClose={() => setEditarEmpresa(false)} title={`Editar ${empresa.nome}`}>
        <EmpresaForm
          initial={{ nome: empresa.nome, cnpj: empresa.cnpj ?? '' }}
          onCancel={() => setEditarEmpresa(false)}
          submitting={atualizarEmpresa.isPending}
          onSubmit={(v) => atualizarEmpresa.mutate(v)}
        />
      </Modal>
    </div>
  );
}

/* ─── Seção: Unidades da empresa ─────────────────────────────────────── */

function SecaoUnidades({ empresa }: { empresa: Empresa }) {
  const qc = useQueryClient();
  const [nova, setNova] = useState(false);
  const [editar, setEditar] = useState<Unidade | null>(null);
  const [excluir, setExcluir] = useState<Unidade | null>(null);

  const invalidate = () => qc.invalidateQueries({ queryKey: ['admin', 'empresas'] });
  const criar = useMutation({
    mutationFn: async (v: UnidadeValues) => (await api.post(`/admin/empresas/${empresa.id}/unidades`, v)).data,
    onSuccess: () => { setNova(false); invalidate(); },
    onError: (e: unknown) => alertErro(e),
  });
  const atualizar = useMutation({
    mutationFn: async ({ id, v }: { id: string; v: UnidadeValues }) => (await api.put(`/admin/unidades/${id}`, v)).data,
    onSuccess: () => { setEditar(null); invalidate(); },
  });
  const remover = useMutation({
    mutationFn: async (id: string) => (await api.delete(`/admin/unidades/${id}`)).data,
    onSuccess: () => { setExcluir(null); invalidate(); },
    onError: (e: unknown) => alertErro(e),
  });

  return (
    <Card padding={0}>
      <SecaoHeader titulo="Unidades" subtitulo="Locais físicos desta empresa" onNovo={() => setNova(true)} novoLabel="Unidade" />
      {empresa.unidades.length === 0 ? (
        <Vazio texto="Nenhuma unidade ainda." />
      ) : (
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
          <thead>
            <tr style={{ background: 'var(--bg-0)', borderBottom: '1px solid var(--bd-1)' }}>
              <th style={thStyle}>Unidade</th>
              <th style={thStyle}>Código</th>
              <th style={thStyle}>Cidade</th>
              <th style={{ ...thStyle, textAlign: 'right' }}>Ações</th>
            </tr>
          </thead>
          <tbody>
            {empresa.unidades.map((u, i) => (
              <tr key={u.id} style={{ borderBottom: i < empresa.unidades.length - 1 ? '1px solid var(--bd-1)' : 'none' }}>
                <td style={{ ...tdStyle, fontWeight: 500 }}>{u.nome}</td>
                <td style={tdStyle}><Badge tone="info">{u.codigo}</Badge></td>
                <td style={tdStyle}>{u.cidade}</td>
                <td style={{ ...tdStyle, textAlign: 'right' }}>
                  <Button variant="ghost" size="iconSm" onClick={() => setEditar(u)}><Icons.edit size={12} /></Button>
                  <Button variant="ghost" size="iconSm" onClick={() => setExcluir(u)}><Icons.trash size={12} /></Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <Modal open={nova} onClose={() => setNova(false)} title={`Nova unidade — ${empresa.nome}`}>
        <UnidadeForm onCancel={() => setNova(false)} submitting={criar.isPending} onSubmit={(v) => criar.mutate(v)} />
      </Modal>
      <Modal open={!!editar} onClose={() => setEditar(null)} title={editar ? `Editar ${editar.nome}` : ''}>
        {editar && (
          <UnidadeForm initial={editar} onCancel={() => setEditar(null)} submitting={atualizar.isPending} onSubmit={(v) => atualizar.mutate({ id: editar.id, v })} />
        )}
      </Modal>
      <ConfirmDialog
        open={!!excluir}
        title="Excluir unidade"
        description={excluir ? `Confirma exclusão de "${excluir.nome}"?` : ''}
        onConfirm={() => { if (excluir) remover.mutate(excluir.id); }}
        onClose={() => setExcluir(null)}
      />
    </Card>
  );
}

/* ─── Seção: Tipos de estoque da empresa (+ categorias por tipo) ─────── */

function SecaoTipos({ empresa }: { empresa: Empresa }) {
  const qc = useQueryClient();
  const [novo, setNovo] = useState(false);
  const [excluir, setExcluir] = useState<TipoEstoque | null>(null);

  const tiposQ = useQuery({
    queryKey: ['admin', 'tipos-estoque', 'empresa', empresa.id],
    queryFn: async () =>
      (await api.get<TipoEstoque[]>('/admin/tipos-estoque', { params: { empresaId: empresa.id } })).data,
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['admin', 'tipos-estoque'] });
    qc.invalidateQueries({ queryKey: ['grupo'] });
  };

  const criar = useMutation({
    mutationFn: async (v: TipoEstoqueFormValues) => (await api.post('/admin/tipos-estoque', v)).data,
    onSuccess: () => { setNovo(false); invalidate(); },
    onError: (e: unknown) => alertErro(e),
  });
  const remover = useMutation({
    mutationFn: async (id: string) => (await api.delete(`/admin/tipos-estoque/${id}`)).data,
    onSuccess: () => { setExcluir(null); invalidate(); },
  });

  const tipos = tiposQ.data ?? [];
  const exclusivos = tipos.filter((t) => t.empresaId === empresa.id);
  const compartilhados = tipos.filter((t) => t.empresaId === null);

  return (
    <Card padding={0}>
      <SecaoHeader
        titulo="Tipos de estoque"
        subtitulo="Configure os tipos conforme a necessidade desta empresa"
        onNovo={() => setNovo(true)}
        novoLabel="Tipo"
      />

      {tiposQ.isLoading && <Vazio texto="Carregando…" />}
      {tiposQ.data && tipos.length === 0 && (
        <Vazio texto="Nenhum tipo de estoque. Crie o primeiro para esta empresa." />
      )}

      {exclusivos.length > 0 && (
        <ListaTipos titulo="Exclusivos desta empresa" tipos={exclusivos} empresaId={empresa.id} onExcluir={setExcluir} />
      )}
      {compartilhados.length > 0 && (
        <ListaTipos titulo="Compartilhados do grupo" tipos={compartilhados} empresaId={empresa.id} readonly />
      )}

      <Modal open={novo} onClose={() => setNovo(false)} title={`Novo tipo — ${empresa.nome}`} subtitle="Será exclusivo desta empresa">
        <TipoEstoqueForm
          empresaFixa={{ id: empresa.id, nome: empresa.nome }}
          onCancel={() => setNovo(false)}
          submitting={criar.isPending}
          onSubmit={(v) => criar.mutate(v)}
        />
      </Modal>
      <ConfirmDialog
        open={!!excluir}
        title="Excluir tipo de estoque"
        description={excluir ? `Confirma exclusão de "${excluir.nome}"? Se houver itens, será apenas desativado.` : ''}
        onConfirm={() => { if (excluir) remover.mutate(excluir.id); }}
        onClose={() => setExcluir(null)}
      />
    </Card>
  );
}

function ListaTipos({
  titulo,
  tipos,
  empresaId,
  readonly,
  onExcluir,
}: {
  titulo: string;
  tipos: TipoEstoque[];
  empresaId: string;
  readonly?: boolean;
  onExcluir?: (t: TipoEstoque) => void;
}) {
  return (
    <div>
      <div style={{ padding: '8px 16px', fontSize: 10.5, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 600, background: 'var(--bg-0)' }}>
        {titulo}
      </div>
      {tipos.map((t) => (
        <TipoLinha key={t.id} tipo={t} empresaId={empresaId} readonly={readonly} onExcluir={onExcluir} />
      ))}
    </div>
  );
}

/* Linha de tipo com suas categorias (expansível) */
function TipoLinha({
  tipo,
  empresaId,
  readonly,
  onExcluir,
}: {
  tipo: TipoEstoque;
  empresaId: string;
  readonly?: boolean;
  onExcluir?: (t: TipoEstoque) => void;
}) {
  const qc = useQueryClient();
  const [aberto, setAberto] = useState(false);
  const [novaCat, setNovaCat] = useState(false);

  const catQ = useQuery({
    queryKey: ['admin', 'categorias', 'estoque', tipo.id],
    queryFn: async () =>
      (await api.get<Categoria[]>('/admin/categorias', { params: { escopo: 'estoque', tipoEstoqueId: tipo.id } })).data,
    enabled: aberto,
  });

  const criarCat = useMutation({
    mutationFn: async (v: { nome: string; corHex?: string }) =>
      (await api.post('/admin/categorias', { escopo: 'estoque', tipoEstoqueId: tipo.id, nome: v.nome, corHex: v.corHex })).data,
    onSuccess: () => {
      setNovaCat(false);
      qc.invalidateQueries({ queryKey: ['admin', 'categorias', 'estoque', tipo.id] });
    },
    onError: (e: unknown) => alertErro(e),
  });
  const removerCat = useMutation({
    mutationFn: async (id: string) => (await api.delete(`/admin/categorias/${id}`)).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'categorias', 'estoque', tipo.id] }),
  });

  const IconC = (tipo.icone && (tipo.icone in Icons) ? Icons[tipo.icone as keyof typeof Icons] : Icons.package);
  const cats = catQ.data ?? [];

  return (
    <div style={{ borderTop: '1px solid var(--bd-1)' }}>
      <div style={{ padding: '10px 16px', display: 'flex', alignItems: 'center', gap: 10 }}>
        <button
          onClick={() => setAberto((v) => !v)}
          style={{ background: 'transparent', border: 'none', color: 'var(--fg-3)', cursor: 'pointer', display: 'inline-flex' }}
        >
          <Icons.chevRight size={13} style={{ transform: aberto ? 'rotate(90deg)' : 'none', transition: 'transform 0.15s' }} />
        </button>
        <span
          style={{
            width: 26, height: 26, borderRadius: 6,
            background: tipo.corHex ? `${tipo.corHex}22` : 'var(--bg-2)',
            color: tipo.corHex ?? 'var(--fg-1)',
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          }}
        >
          <IconC size={13} />
        </span>
        <div style={{ flex: 1 }}>
          <span style={{ fontSize: 12.5, fontWeight: 500 }}>{tipo.nome}</span>
          <span className="mono" style={{ fontSize: 11, color: 'var(--fg-3)', marginLeft: 8 }}>/{tipo.slug}</span>
        </div>
        <Badge tone="neutral">{tipo.layout}</Badge>
        {!readonly && onExcluir && (
          <Button variant="ghost" size="iconSm" onClick={() => onExcluir(tipo)} title="Excluir tipo">
            <Icons.trash size={12} />
          </Button>
        )}
      </div>

      {aberto && (
        <div style={{ padding: '0 16px 12px 52px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
            <span style={{ fontSize: 11, color: 'var(--fg-3)' }}>Categorias</span>
            <div style={{ flex: 1, height: 1, background: 'var(--bd-1)' }} />
            <Button variant="ghost" size="sm" icon={<Icons.plus size={11} />} onClick={() => setNovaCat(true)}>
              Categoria
            </Button>
          </div>
          {catQ.isLoading && <div style={{ fontSize: 11.5, color: 'var(--fg-3)' }}>Carregando…</div>}
          {catQ.data && cats.length === 0 && (
            <div style={{ fontSize: 11.5, color: 'var(--fg-3)' }}>Sem categorias. Adicione conforme a necessidade.</div>
          )}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {cats.map((c) => (
              <span
                key={c.id}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 6,
                  padding: '3px 8px', borderRadius: 6,
                  background: 'var(--bg-2)', border: '1px solid var(--bd-1)', fontSize: 12,
                }}
              >
                <span style={{ width: 8, height: 8, borderRadius: 8, background: c.corHex ?? 'var(--accent)' }} />
                {c.nome}
                <button
                  onClick={() => removerCat.mutate(c.id)}
                  style={{ background: 'transparent', border: 'none', color: 'var(--fg-3)', cursor: 'pointer', display: 'inline-flex', padding: 0 }}
                  title="Remover"
                >
                  <Icons.x size={11} />
                </button>
              </span>
            ))}
          </div>

          <Modal open={novaCat} onClose={() => setNovaCat(false)} title={`Nova categoria — ${tipo.nome}`}>
            <CategoriaForm onCancel={() => setNovaCat(false)} submitting={criarCat.isPending} onSubmit={(v) => criarCat.mutate(v)} />
          </Modal>
        </div>
      )}
    </div>
  );
}

/* ─── Forms reutilizáveis ────────────────────────────────────────────── */

/* ─── Seção: Automações da empresa ───────────────────────────────────── */

interface Automacoes {
  reposicaoAuto?: boolean;
  reposicaoModo?: 'aprovar' | 'auto';
  emailAlertas?: boolean;
  emailResumo?: boolean;
  pushAlertas?: boolean;
  pdvExigirCliente?: boolean;
  pdvExigirCpf?: boolean;
}

function SecaoAutomacoes({ empresa }: { empresa: Empresa }) {
  const qc = useQueryClient();

  const cfgQuery = useQuery({
    queryKey: ['admin', 'empresa-config', empresa.id],
    queryFn: async () => (await api.get<{ automacoes: Automacoes | null }>(`/admin/empresas/${empresa.id}/config`)).data,
  });
  const auto = cfgQuery.data?.automacoes ?? {};

  const salvar = useMutation({
    mutationFn: async (patch: Automacoes) =>
      (await api.patch(`/admin/empresas/${empresa.id}/config`, { automacoes: { ...auto, ...patch } })).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'empresa-config', empresa.id] }),
  });

  return (
    <Card padding={0}>
      <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--bd-1)' }}>
        <div style={{ fontSize: 13, fontWeight: 600 }}>Automações</div>
        <div style={{ fontSize: 11.5, color: 'var(--fg-3)' }}>O que o sistema faz sozinho nesta empresa</div>
      </div>
      <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <Toggle
          label="Reposição automática de estoque"
          desc="Quando um item fica abaixo do mínimo, o sistema gera um pedido de compra ao fornecedor habitual."
          checked={!!auto.reposicaoAuto}
          onChange={(v) => salvar.mutate({ reposicaoAuto: v })}
        />
        {auto.reposicaoAuto && (
          <div style={{ paddingLeft: 28, marginTop: -6 }}>
            <div style={{ fontSize: 11, color: 'var(--fg-3)', marginBottom: 4 }}>Como gerar o pedido:</div>
            <div style={{ display: 'flex', gap: 8 }}>
              <ModoBtn ativo={(auto.reposicaoModo ?? 'aprovar') === 'aprovar'} label="Rascunho (eu aprovo)" onClick={() => salvar.mutate({ reposicaoModo: 'aprovar' })} />
              <ModoBtn ativo={auto.reposicaoModo === 'auto'} label="Automático (já pendente)" onClick={() => salvar.mutate({ reposicaoModo: 'auto' })} />
            </div>
          </div>
        )}

        <div style={{ height: 1, background: 'var(--bd-1)' }} />

        <Toggle
          label="Alertas por e-mail"
          desc="Envia os alertas críticos (estoque, vencimentos) por e-mail aos responsáveis."
          checked={!!auto.emailAlertas}
          onChange={(v) => salvar.mutate({ emailAlertas: v })}
        />
        <Toggle
          label="Resumo diário por e-mail"
          desc="Um resumo do dia (vendas, despesas, alertas) enviado automaticamente."
          checked={!!auto.emailResumo}
          onChange={(v) => salvar.mutate({ emailResumo: v })}
        />
        <Toggle
          label="Notificações push no celular"
          desc="Alertas importantes chegam como notificação no app mobile."
          checked={!!auto.pushAlertas}
          onChange={(v) => salvar.mutate({ pushAlertas: v })}
        />

        <div style={{ height: 1, background: 'var(--bd-1)' }} />
        <div style={{ fontSize: 11.5, color: 'var(--fg-3)', fontWeight: 600 }}>PDV — Jornada do cliente</div>
        <Toggle
          label="Exigir cliente na venda"
          desc="O caixa precisa identificar/cadastrar um cliente antes de finalizar a venda."
          checked={!!auto.pdvExigirCliente}
          onChange={(v) => salvar.mutate({ pdvExigirCliente: v })}
        />
        <Toggle
          label="Exigir CPF do cliente"
          desc="A venda só conclui com um cliente que tenha CPF/CNPJ cadastrado."
          checked={!!auto.pdvExigirCpf}
          onChange={(v) => salvar.mutate({ pdvExigirCpf: v })}
        />

        <div style={{ fontSize: 10.5, color: 'var(--fg-4)', marginTop: 2 }}>
          ⚙️ Reposição e push já funcionam. O push chega no app de quem instalou e permitiu notificações.
          O e-mail só dispara após conectar um provedor (Resend) nas variáveis do servidor — até lá, fica em espera silenciosa.
        </div>
      </div>
    </Card>
  );
}

function Toggle({ label, desc, checked, onChange }: { label: string; desc: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
      <button
        onClick={() => onChange(!checked)}
        style={{
          width: 38, height: 22, borderRadius: 22, flexShrink: 0, marginTop: 1, cursor: 'pointer',
          background: checked ? 'var(--accent)' : 'var(--bg-3)', border: '1px solid var(--bd-2)', position: 'relative', transition: 'background .15s',
        }}
        aria-pressed={checked}
      >
        <span style={{ position: 'absolute', top: 2, left: checked ? 18 : 2, width: 16, height: 16, borderRadius: 16, background: '#fff', transition: 'left .15s' }} />
      </button>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 12.5, fontWeight: 500, color: 'var(--fg-0)' }}>{label}</div>
        <div style={{ fontSize: 11, color: 'var(--fg-3)' }}>{desc}</div>
      </div>
    </div>
  );
}

function ModoBtn({ ativo, label, onClick }: { ativo: boolean; label: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      style={{
        padding: '5px 10px', borderRadius: 6, fontSize: 11.5, cursor: 'pointer',
        background: ativo ? 'var(--accent-soft)' : 'transparent',
        color: ativo ? 'var(--accent)' : 'var(--fg-2)',
        border: `1px solid ${ativo ? 'var(--accent)' : 'var(--bd-1)'}`,
      }}
    >
      {label}
    </button>
  );
}

function SecaoHeader({ titulo, subtitulo, onNovo, novoLabel }: { titulo: string; subtitulo: string; onNovo: () => void; novoLabel: string }) {
  return (
    <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--bd-1)', display: 'flex', alignItems: 'center', gap: 10 }}>
      <div style={{ flex: 1 }}>
        <div style={{ fontSize: 13, fontWeight: 600 }}>{titulo}</div>
        <div style={{ fontSize: 11.5, color: 'var(--fg-3)' }}>{subtitulo}</div>
      </div>
      <Button variant="default" size="sm" icon={<Icons.plus size={11} />} onClick={onNovo}>
        {novoLabel}
      </Button>
    </div>
  );
}

function EmpresaForm({
  initial,
  onCancel,
  onSubmit,
  submitting,
}: {
  initial?: { nome: string; cnpj?: string };
  onCancel: () => void;
  onSubmit: (v: { nome: string; cnpj?: string }) => void;
  submitting?: boolean;
}) {
  const [nome, setNome] = useState(initial?.nome ?? '');
  const [cnpj, setCnpj] = useState(initial?.cnpj ?? '');
  const [erro, setErro] = useState<string | null>(null);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!nome.trim()) return setErro('Nome é obrigatório');
        setErro(null);
        onSubmit({ nome: nome.trim(), cnpj: cnpj.trim() || undefined });
      }}
      style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
    >
      <Field label="Nome">
        <Input value={nome} onChange={(e) => setNome(e.target.value)} required style={{ width: '100%' }} />
      </Field>
      <Field label="CNPJ (opcional)">
        <Input value={cnpj} onChange={(e) => setCnpj(e.target.value)} placeholder="00.000.000/0001-00" style={{ width: '100%' }} />
      </Field>
      {erro && <Erro texto={erro} />}
      <Footer onCancel={onCancel} submitting={submitting} />
    </form>
  );
}

interface UnidadeValues {
  nome: string;
  codigo: string;
  cidade: string;
}

function UnidadeForm({
  initial,
  onCancel,
  onSubmit,
  submitting,
}: {
  initial?: UnidadeValues;
  onCancel: () => void;
  onSubmit: (v: UnidadeValues) => void;
  submitting?: boolean;
}) {
  const [nome, setNome] = useState(initial?.nome ?? '');
  const [codigo, setCodigo] = useState(initial?.codigo ?? '');
  const [cidade, setCidade] = useState(initial?.cidade ?? '');
  const [erro, setErro] = useState<string | null>(null);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!nome.trim() || !codigo.trim() || !cidade.trim()) return setErro('Preencha nome, código e cidade');
        if (!/^[A-Za-z0-9]+$/.test(codigo)) return setErro('Código usa apenas letras e números');
        setErro(null);
        onSubmit({ nome: nome.trim(), codigo: codigo.trim().toUpperCase(), cidade: cidade.trim() });
      }}
      style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
    >
      <Field label="Nome">
        <Input value={nome} onChange={(e) => setNome(e.target.value)} required style={{ width: '100%' }} />
      </Field>
      <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr', gap: 12 }}>
        <Field label="Código (max 8)">
          <Input value={codigo} maxLength={8} onChange={(e) => setCodigo(e.target.value.toUpperCase())} placeholder="FOR" required style={{ width: '100%' }} />
        </Field>
        <Field label="Cidade">
          <Input value={cidade} onChange={(e) => setCidade(e.target.value)} required style={{ width: '100%' }} />
        </Field>
      </div>
      {erro && <Erro texto={erro} />}
      <Footer onCancel={onCancel} submitting={submitting} />
    </form>
  );
}

function CategoriaForm({
  onCancel,
  onSubmit,
  submitting,
}: {
  onCancel: () => void;
  onSubmit: (v: { nome: string; corHex?: string }) => void;
  submitting?: boolean;
}) {
  const [nome, setNome] = useState('');
  const [corHex, setCorHex] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!nome.trim()) return setErro('Nome é obrigatório');
        setErro(null);
        onSubmit({ nome: nome.trim(), corHex: corHex.trim() || undefined });
      }}
      style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
    >
      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 12 }}>
        <Field label="Nome">
          <Input value={nome} onChange={(e) => setNome(e.target.value)} required style={{ width: '100%' }} />
        </Field>
        <Field label="Cor (#hex)">
          <Input value={corHex} onChange={(e) => setCorHex(e.target.value)} placeholder="#3B82F6" style={{ width: '100%' }} />
        </Field>
      </div>
      {erro && <Erro texto={erro} />}
      <Footer onCancel={onCancel} submitting={submitting} />
    </form>
  );
}

function SimpleNomeForm({
  label,
  initial,
  placeholder,
  onCancel,
  onSubmit,
  submitting,
}: {
  label: string;
  initial?: string;
  placeholder?: string;
  onCancel: () => void;
  onSubmit: (n: string) => void;
  submitting?: boolean;
}) {
  const [nome, setNome] = useState(initial ?? '');
  const [erro, setErro] = useState<string | null>(null);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!nome.trim()) return setErro('Obrigatório');
        setErro(null);
        onSubmit(nome.trim());
      }}
      style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
    >
      <Field label={label}>
        <Input value={nome} onChange={(e) => setNome(e.target.value)} placeholder={placeholder} required style={{ width: '100%' }} autoFocus />
      </Field>
      {erro && <Erro texto={erro} />}
      <Footer onCancel={onCancel} submitting={submitting} />
    </form>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <span style={{ fontSize: 10.5, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 500 }}>
        {label}
      </span>
      {children}
    </label>
  );
}

function Erro({ texto }: { texto: string }) {
  return (
    <div style={{ padding: '8px 10px', borderRadius: 6, background: 'var(--danger-soft)', color: 'var(--danger)', fontSize: 12 }}>
      {texto}
    </div>
  );
}

function Footer({ onCancel, submitting }: { onCancel: () => void; submitting?: boolean }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
      <Button variant="ghost" type="button" onClick={onCancel} disabled={submitting}>Cancelar</Button>
      <Button variant="primary" type="submit" disabled={submitting}>{submitting ? 'Salvando…' : 'Salvar'}</Button>
    </div>
  );
}

function Vazio({ texto }: { texto: string }) {
  return <div style={{ padding: '24px 16px', textAlign: 'center', color: 'var(--fg-3)', fontSize: 12 }}>{texto}</div>;
}

function alertErro(e: unknown) {
  const err = e as { response?: { data?: { error?: string } } };
  alert(err.response?.data?.error ?? 'Erro');
}
