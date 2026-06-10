import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { Badge, Button, Card, Input } from '../../ui/primitives';
import { Modal } from '../../ui/Modal';
import { Icons } from '../../ui/icons';

interface GrupoRow {
  id: string;
  nome: string;
  slogan: string | null;
  modulosAtivos: string[];
  empresas: { id: string; nome: string }[];
  totalEmpresas: number;
  totalUsuarios: number;
  tiposEstoque: number;
}
interface Setor { id: string; rotulo: string; modulos: string[]; tipos: string[] }
interface GruposResp { grupos: GrupoRow[]; setores: Setor[] }

interface FormState {
  nomeGrupo: string; setor: string; empresaNome: string;
  masterNome: string; masterEmail: string; masterSenha: string;
}
const vazio: FormState = { nomeGrupo: '', setor: '', empresaNome: '', masterNome: '', masterEmail: '', masterSenha: '' };

export function GruposTab() {
  const qc = useQueryClient();
  const [novo, setNovo] = useState(false);
  const [form, setForm] = useState<FormState>(vazio);
  const [erro, setErro] = useState<string | null>(null);
  const [criado, setCriado] = useState<{ nomeGrupo: string; masterEmail: string; masterSenha: string } | null>(null);

  const q = useQuery({
    queryKey: ['admin', 'grupos'],
    queryFn: async () => (await api.get<GruposResp>('/admin/grupos')).data,
  });

  const setores = q.data?.setores ?? [];
  const grupos = q.data?.grupos ?? [];

  const abrir = () => {
    setForm({ ...vazio, setor: setores[0]?.id ?? 'generico' });
    setErro(null);
    setNovo(true);
  };

  const criar = useMutation({
    mutationFn: async () => (await api.post('/admin/grupos', form)).data,
    onSuccess: () => {
      setCriado({ nomeGrupo: form.nomeGrupo, masterEmail: form.masterEmail.trim().toLowerCase(), masterSenha: form.masterSenha });
      setNovo(false);
      qc.invalidateQueries({ queryKey: ['admin', 'grupos'] });
    },
    onError: (e: unknown) => setErro((e as { response?: { data?: { error?: string } } })?.response?.data?.error ?? 'Falha ao criar o grupo.'),
  });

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

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', marginBottom: 12 }}>
        <div>
          <div style={{ fontSize: 13.5, fontWeight: 600 }}>Organizações (grupos)</div>
          <div style={{ fontSize: 11.5, color: 'var(--fg-3)' }}>Cada grupo é um negócio independente, com seu próprio setor, estoque, equipe e dados.</div>
        </div>
        <Button icon={<Icons.plus size={13} />} variant="primary" onClick={abrir} style={{ marginLeft: 'auto' }}>
          Nova organização
        </Button>
      </div>

      {q.isLoading && <Card><div style={{ color: 'var(--fg-3)', fontSize: 12.5 }}>Carregando…</div></Card>}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 10 }}>
        {grupos.map((g) => (
          <Card key={g.id}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
              <div style={{ width: 34, height: 34, borderRadius: 9, background: 'var(--accent-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Icons.building size={17} color="var(--accent)" />
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13.5, fontWeight: 600 }}>{g.nome}</div>
                {g.slogan && <div style={{ fontSize: 11, color: 'var(--fg-3)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{g.slogan}</div>}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 14, fontSize: 12, marginBottom: 8 }}>
              <Stat n={g.totalEmpresas} label="empresas" />
              <Stat n={g.totalUsuarios} label="usuários" />
              <Stat n={g.tiposEstoque} label="estoques" />
            </div>
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
              {g.modulosAtivos.length === 0 && <Badge tone="neutral">todos os módulos</Badge>}
              {g.modulosAtivos.map((m) => <Badge key={m} tone="info">{m}</Badge>)}
            </div>
          </Card>
        ))}
      </div>

      {/* Modal criar */}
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

function Stat({ n, label }: { n: number; label: string }) {
  return (
    <div><span style={{ fontWeight: 700, fontSize: 14 }}>{n}</span> <span style={{ color: 'var(--fg-3)' }}>{label}</span></div>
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
