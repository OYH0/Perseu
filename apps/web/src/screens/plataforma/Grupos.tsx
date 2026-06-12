import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { Badge, Button, Card, Input, PageHeader, thStyle, tdStyle } from '../../ui/primitives';
import { Modal, ConfirmDialog } from '../../ui/Modal';
import { Icons } from '../../ui/icons';
import { type AssinaturasResp, type AssinaturaRow, STATUS_TONE, fmtLimite } from './types';

interface Setor { id: string; rotulo: string; modulos: string[]; tipos: string[] }
interface GrupoRow { id: string; nome: string; slogan: string | null }
interface GruposResp { grupos: GrupoRow[]; setores: Setor[] }

interface FormState {
  nomeGrupo: string; setor: string; empresaNome: string;
  masterNome: string; masterEmail: string; masterSenha: string;
}
const vazio: FormState = { nomeGrupo: '', setor: '', empresaNome: '', masterNome: '', masterEmail: '', masterSenha: '' };

/** Grupos da plataforma: tabela com plano/status/limites + ações administrativas. */
export function GruposPlataforma({ onAssinatura }: { onAssinatura: (grupoId: string) => void }) {
  const qc = useQueryClient();
  const [novo, setNovo] = useState(false);
  const [form, setForm] = useState<FormState>(vazio);
  const [erro, setErro] = useState<string | null>(null);
  const [criado, setCriado] = useState<{ nomeGrupo: string; masterEmail: string; masterSenha: string } | null>(null);
  const [editando, setEditando] = useState<{ grupoId: string; nome: string; slogan: string } | null>(null);
  const [suspender, setSuspender] = useState<AssinaturaRow | null>(null);

  const q = useQuery({
    queryKey: ['plataforma', 'assinaturas'],
    queryFn: async () => (await api.get<AssinaturasResp>('/admin/plataforma/assinaturas')).data,
    retry: false,
  });
  const qGrupos = useQuery({
    queryKey: ['admin', 'grupos'],
    queryFn: async () => (await api.get<GruposResp>('/admin/grupos')).data,
  });
  const setores = qGrupos.data?.setores ?? [];

  const invalidar = () => {
    qc.invalidateQueries({ queryKey: ['plataforma'] });
    qc.invalidateQueries({ queryKey: ['admin', 'grupos'] });
  };

  const criar = useMutation({
    mutationFn: async () => (await api.post('/admin/grupos', form)).data,
    onSuccess: () => {
      setCriado({ nomeGrupo: form.nomeGrupo, masterEmail: form.masterEmail.trim().toLowerCase(), masterSenha: form.masterSenha });
      setNovo(false);
      invalidar();
    },
    onError: (e: unknown) => setErro((e as { response?: { data?: { error?: string } } })?.response?.data?.error ?? 'Falha ao criar o grupo.'),
  });

  const salvarGrupo = useMutation({
    mutationFn: async (p: { grupoId: string; nome: string; slogan: string }) =>
      (await api.put(`/admin/grupos/${p.grupoId}`, { nome: p.nome, slogan: p.slogan || null })).data,
    onSuccess: () => { setEditando(null); invalidar(); },
  });

  const mudarStatus = useMutation({
    mutationFn: async (p: { grupoId: string; status: string }) =>
      (await api.put(`/admin/plataforma/assinaturas/${p.grupoId}`, { status: p.status })).data,
    onSuccess: () => { setSuspender(null); invalidar(); },
  });

  const abrir = () => {
    setForm({ ...vazio, setor: setores[0]?.id ?? 'generico' });
    setErro(null);
    setNovo(true);
  };

  const submit = () => {
    setErro(null);
    if (form.nomeGrupo.trim().length < 2) return setErro('Informe o nome do grupo.');
    if (!form.setor) return setErro('Escolha o setor.');
    if (form.empresaNome.trim().length < 2) return setErro('Informe o nome da empresa.');
    if (form.masterNome.trim().length < 2) return setErro('Informe o responsável.');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.masterEmail)) return setErro('E-mail do responsável inválido.');
    if (form.masterSenha.length < 8) return setErro('Senha deve ter ao menos 8 caracteres.');
    criar.mutate();
  };

  const set = (k: keyof FormState) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const setorSel = setores.find((s) => s.id === form.setor);
  const linhas = q.data?.assinaturas ?? [];

  return (
    <div>
      <PageHeader
        icon={<Icons.building size={18} />}
        title="Grupos"
        subtitle="Cada grupo é um negócio independente — plano, limites e dados isolados"
        actions={
          <Button icon={<Icons.plus size={13} />} variant="primary" onClick={abrir}>
            Nova organização
          </Button>
        }
      />

      <Card padding={0}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ borderBottom: '1px solid var(--bd-1)' }}>
              <th style={thStyle}>Grupo</th>
              <th style={thStyle}>Plano</th>
              <th style={thStyle}>Status</th>
              <th style={thStyle}>Empresas</th>
              <th style={thStyle}>Tipos de estoque</th>
              <th style={{ ...thStyle, textAlign: 'right' }}>Ações</th>
            </tr>
          </thead>
          <tbody>
            {q.isLoading && (
              <tr><td style={{ ...tdStyle, color: 'var(--fg-3)' }} colSpan={6}>Carregando…</td></tr>
            )}
            {!q.isLoading && linhas.length === 0 && (
              <tr><td style={{ ...tdStyle, color: 'var(--fg-3)' }} colSpan={6}>Nenhum grupo ainda — crie a primeira organização.</td></tr>
            )}
            {linhas.map((a) => (
              <tr key={a.grupoId} style={{ borderBottom: '1px solid var(--bd-1)' }}>
                <td style={tdStyle}>
                  <div style={{ fontWeight: 600, color: 'var(--fg-0)' }}>{a.grupoNome}</div>
                  {a.grupoSlogan && <div style={{ fontSize: 11, color: 'var(--fg-3)' }}>{a.grupoSlogan}</div>}
                </td>
                <td style={tdStyle}>{a.planoNome}</td>
                <td style={tdStyle}>
                  <Badge tone={STATUS_TONE[a.statusEfetivo] ?? 'neutral'} dot>{a.statusEfetivo}</Badge>
                </td>
                <td style={{ ...tdStyle }} className="mono tabular">{fmtLimite(a.uso.empresas)}</td>
                <td style={{ ...tdStyle }} className="mono tabular">{fmtLimite(a.uso.tiposEstoque)}</td>
                <td style={{ ...tdStyle, textAlign: 'right', whiteSpace: 'nowrap' }}>
                  <div style={{ display: 'inline-flex', gap: 6 }}>
                    <Button size="sm" disabled title="Impersonação chega no épico #65">Entrar</Button>
                    <Button size="sm" onClick={() => setEditando({ grupoId: a.grupoId, nome: a.grupoNome, slogan: a.grupoSlogan ?? '' })}>Editar</Button>
                    <Button size="sm" onClick={() => onAssinatura(a.grupoId)}>Assinatura</Button>
                    {a.statusEfetivo === 'suspenso'
                      ? <Button size="sm" variant="success" onClick={() => mudarStatus.mutate({ grupoId: a.grupoId, status: 'ativo' })}>Reativar</Button>
                      : <Button size="sm" variant="danger" onClick={() => setSuspender(a)}>Suspender</Button>}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      {/* Modal criar organização */}
      <Modal open={novo} onClose={() => setNovo(false)} title="Nova organização" subtitle="Cria um grupo independente com setor, empresa e responsável">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <Campo label="Nome do grupo"><Input value={form.nomeGrupo} onChange={set('nomeGrupo')} placeholder="Ex: PPCELL" /></Campo>

          <Campo label="Setor (define módulos e tipos de estoque)">
            <select value={form.setor} onChange={(e) => setForm((f) => ({ ...f, setor: e.target.value }))} style={selectStyle}>
              {setores.map((s) => <option key={s.id} value={s.id}>{s.rotulo}</option>)}
            </select>
          </Campo>
          {setorSel && (
            <div style={{ fontSize: 11, color: 'var(--fg-3)', marginTop: -6 }}>
              Estoques: {setorSel.tipos.join(', ')}
            </div>
          )}

          <Campo label="Nome da primeira empresa"><Input value={form.empresaNome} onChange={set('empresaNome')} placeholder="Ex: PPCELL Matriz" /></Campo>

          <div style={{ height: 1, background: 'var(--bd-1)', margin: '2px 0' }} />
          <div style={{ fontSize: 11.5, color: 'var(--fg-3)', fontWeight: 600 }}>Responsável (usuário Master do grupo)</div>
          <Campo label="Nome"><Input value={form.masterNome} onChange={set('masterNome')} placeholder="Nome do dono" /></Campo>
          <div style={{ display: 'flex', gap: 10 }}>
            <Campo label="E-mail" style={{ flex: 1 }}><Input value={form.masterEmail} onChange={set('masterEmail')} placeholder="dono@empresa.com" /></Campo>
            <Campo label="Senha" style={{ flex: 1 }}><Input value={form.masterSenha} onChange={set('masterSenha')} placeholder="mín. 8 caracteres" type="password" /></Campo>
          </div>

          {erro && <div style={{ background: 'var(--danger-soft)', color: 'var(--danger)', padding: '8px 10px', borderRadius: 7, fontSize: 12 }}>{erro}</div>}

          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 4 }}>
            <Button onClick={() => setNovo(false)}>Cancelar</Button>
            <Button variant="primary" onClick={submit} disabled={criar.isPending}>{criar.isPending ? 'Criando…' : 'Criar organização'}</Button>
          </div>
        </div>
      </Modal>

      {/* Modal editar grupo */}
      <Modal open={!!editando} onClose={() => setEditando(null)} title="Editar grupo" subtitle={editando?.nome} width={420}>
        {editando && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <Campo label="Nome"><Input value={editando.nome} onChange={(e) => setEditando({ ...editando, nome: e.target.value })} /></Campo>
            <Campo label="Slogan"><Input value={editando.slogan} onChange={(e) => setEditando({ ...editando, slogan: e.target.value })} placeholder="opcional" /></Campo>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <Button onClick={() => setEditando(null)}>Cancelar</Button>
              <Button variant="primary" disabled={salvarGrupo.isPending || editando.nome.trim().length < 2} onClick={() => salvarGrupo.mutate(editando)}>
                {salvarGrupo.isPending ? 'Salvando…' : 'Salvar'}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Confirmação de suspensão */}
      <ConfirmDialog
        open={!!suspender}
        onClose={() => setSuspender(null)}
        onConfirm={() => { if (suspender) mudarStatus.mutate({ grupoId: suspender.grupoId, status: 'suspenso' }); }}
        title="Suspender grupo"
        description={`Os usuários de "${suspender?.grupoNome}" não conseguirão mais entrar no sistema até a reativação. Confirmar?`}
        confirmLabel="Suspender"
        loading={mudarStatus.isPending}
      />

      {/* Sucesso — credenciais */}
      <Modal open={!!criado} onClose={() => setCriado(null)} title="Organização criada ✅" subtitle={criado?.nomeGrupo}>
        {criado && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ fontSize: 12.5, color: 'var(--fg-2)' }}>Entregue estas credenciais ao responsável. Ele entra pelo mesmo login e já vê só o próprio negócio.</div>
            <div style={{ background: 'var(--bg-0)', border: '1px solid var(--bd-1)', borderRadius: 8, padding: 12, fontSize: 13 }}>
              <div style={{ marginBottom: 6 }}><span style={{ color: 'var(--fg-3)' }}>E-mail:</span> <span className="mono">{criado.masterEmail}</span></div>
              <div><span style={{ color: 'var(--fg-3)' }}>Senha:</span> <span className="mono">{criado.masterSenha}</span></div>
            </div>
            <div style={{ fontSize: 11, color: 'var(--fg-3)' }}>Recomende trocar a senha no primeiro acesso (Configurações).</div>
            <Button variant="primary" onClick={() => setCriado(null)} style={{ alignSelf: 'flex-end' }}>Entendi</Button>
          </div>
        )}
      </Modal>
    </div>
  );
}

function Campo({ label, children, style }: { label: string; children: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 5, ...style }}>
      <label style={{ fontSize: 11, color: 'var(--fg-3)', fontWeight: 600 }}>{label}</label>
      {children}
    </div>
  );
}
const selectStyle = { width: '100%', padding: '9px 10px', borderRadius: 8, border: '1px solid var(--bd-1)', background: 'var(--bg-0)', color: 'var(--fg-0)', fontSize: 13 } as const;
