import { useEffect, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Badge, Button, Card, Input, PageHeader, Select } from '../ui/primitives';
import { Icons } from '../ui/icons';
import { api } from '../lib/api';
import { useAuth } from '../auth/AuthContext';
import { validarSenhaForte } from '@churrascaria/shared';

/**
 * Configurações — painel seccionado (estilo SaaS). Cada seção é isolada; a navegação
 * lateral filtra o conteúdo (escala sem virar formulário infinito). Seções com backend
 * real são funcionais; as demais mostram o escopo planejado, sem controles falsos.
 */
interface Preferences {
  pushNotifications: boolean;
  emailAlerts: boolean;
  lembreteVencimento: boolean;
  diasAntecedenciaAlerta: number;
  fusoHorario: string;
  empresaPadraoId: string | null;
  unidadePadraoId: string | null;
  temaPreferido: 'dark' | 'light';
  densidadePreferida: 'compact' | 'comfortable';
}

type SecaoId =
  | 'perfil' | 'notificacoes' | 'seguranca' | 'empresas'
  | 'usuarios' | 'integracoes' | 'faturamento' | 'avancado';

interface SecaoDef { id: SecaoId; label: string; icon: keyof typeof Icons; soMaster?: boolean }

const SECOES: SecaoDef[] = [
  { id: 'perfil', label: 'Perfil', icon: 'user' },
  { id: 'notificacoes', label: 'Notificações', icon: 'bell' },
  { id: 'seguranca', label: 'Segurança', icon: 'shield' },
  { id: 'empresas', label: 'Empresas', icon: 'building' },
  { id: 'usuarios', label: 'Usuários e Permissões', icon: 'users', soMaster: true },
  { id: 'integracoes', label: 'Integrações', icon: 'globe' },
  { id: 'faturamento', label: 'Faturamento', icon: 'creditCard', soMaster: true },
  { id: 'avancado', label: 'Avançado', icon: 'settings' },
];

export function Configuracoes() {
  const { usuario } = useAuth();
  const [secao, setSecao] = useState<SecaoId>('perfil');
  const ehMaster = usuario?.papel === 'master';
  const itens = SECOES.filter((s) => !s.soMaster || ehMaster);

  return (
    <div className="fade-in">
      <PageHeader icon={<Icons.settings size={19} />} title="Configurações" subtitle="Gerencie sua conta, segurança e o sistema" />

      <div style={{ display: 'flex', gap: 18, alignItems: 'flex-start' }}>
        {/* Navegação das seções */}
        <nav style={{ width: 220, flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
          {itens.map((s) => {
            const IconC = Icons[s.icon];
            const ativo = secao === s.id;
            return (
              <button
                key={s.id}
                onClick={() => setSecao(s.id)}
                style={{
                  display: 'flex', alignItems: 'center', gap: 10, width: '100%', height: 36, padding: '0 12px',
                  borderRadius: 7, border: 'none', cursor: 'pointer', textAlign: 'left',
                  background: ativo ? 'var(--bg-3)' : 'transparent',
                  color: ativo ? 'var(--fg-0)' : 'var(--fg-2)',
                  fontSize: 13, fontWeight: ativo ? 500 : 400,
                }}
              >
                <IconC size={15} style={{ color: ativo ? 'var(--accent)' : 'var(--fg-3)' }} />
                {s.label}
              </button>
            );
          })}
        </nav>

        {/* Conteúdo da seção — preenche a largura disponível (cards full-width). */}
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
          {secao === 'perfil' && <SecaoPerfil />}
          {secao === 'notificacoes' && <SecaoNotificacoes />}
          {secao === 'seguranca' && <SecaoSeguranca />}
          {secao === 'empresas' && <SecaoEmpresas />}
          {secao === 'usuarios' && <SecaoUsuarios />}
          {secao === 'integracoes' && <SecaoIntegracoes />}
          {secao === 'faturamento' && <SecaoFaturamento />}
          {secao === 'avancado' && <SecaoAvancado />}
        </div>
      </div>
    </div>
  );
}

/* ─── hook de preferências (compartilhado por Perfil e Notificações) ─── */
function usePrefs() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['settings', 'preferences'], queryFn: async () => (await api.get<Preferences>('/settings/preferences')).data });
  const update = useMutation({
    mutationFn: async (patch: Partial<Preferences>) => (await api.patch<Preferences>('/settings/preferences', patch)).data,
    onSuccess: (data) => qc.setQueryData(['settings', 'preferences'], data),
  });
  return { p: q.data, update };
}

/* ─── PERFIL ─── */
function SecaoPerfil() {
  const { usuario } = useAuth();
  const { p, update } = usePrefs();
  return (
    <>
      <Card padding={0}>
        <CardHeader title="Perfil do usuário" subtitle="Informações da sua conta" />
        <PerfilForm />
      </Card>
      <Card padding={0}>
        <CardHeader title="Preferências" subtitle="Aparência e padrões do sistema" />
        <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <Row label="Tema">
            <Select value={p?.temaPreferido ?? 'dark'} options={['dark', 'light']} onChange={(v) => update.mutate({ temaPreferido: v as 'dark' | 'light' })} style={{ width: 130 }} />
          </Row>
          <Row label="Densidade">
            <Select value={p?.densidadePreferida ?? 'compact'} options={['compact', 'comfortable']} onChange={(v) => update.mutate({ densidadePreferida: v as 'compact' | 'comfortable' })} style={{ width: 150 }} />
          </Row>
          <Row label="Empresa padrão">
            <Select
              value={(usuario?.empresas ?? []).find((e) => e.id === p?.empresaPadraoId)?.nome ?? ''}
              options={(usuario?.empresas ?? []).map((e) => e.nome)}
              onChange={(nome) => { const e = usuario?.empresas.find((x) => x.nome === nome); if (e) update.mutate({ empresaPadraoId: e.id }); }}
              style={{ width: 220 }}
            />
          </Row>
          <Row label="Fuso horário">
            <span style={{ fontSize: 12.5, color: 'var(--fg-2)' }}>{p?.fusoHorario ?? 'America/Fortaleza'}</span>
          </Row>
        </div>
      </Card>
    </>
  );
}

/* ─── NOTIFICAÇÕES ─── */
function SecaoNotificacoes() {
  const { p, update } = usePrefs();
  return (
    <Card padding={0}>
      <CardHeader title="Notificações" subtitle="Quando e como o sistema avisa você" />
      <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <ToggleRow label="Notificações push" hint="Receber avisos no navegador" value={p?.pushNotifications ?? false} onChange={(v) => update.mutate({ pushNotifications: v })} disabled={!p} />
        <ToggleRow label="Alertas por e-mail" hint="Despesas atrasadas e vencimentos críticos" value={p?.emailAlerts ?? false} onChange={(v) => update.mutate({ emailAlerts: v })} disabled={!p} />
        <ToggleRow label="Lembrete de contas a vencer" hint="Aviso alguns dias antes do vencimento" value={p?.lembreteVencimento ?? false} onChange={(v) => update.mutate({ lembreteVencimento: v })} disabled={!p} />
        {p?.lembreteVencimento && (
          <Row indent label="Dias de antecedência">
            <Select value={String(p?.diasAntecedenciaAlerta ?? 3)} options={['1', '3', '7', '15']} onChange={(v) => update.mutate({ diasAntecedenciaAlerta: parseInt(v) })} style={{ width: 80 }} />
            <span style={{ fontSize: 12, color: 'var(--fg-3)' }}>dia(s) antes</span>
          </Row>
        )}
      </div>
      <div style={{ padding: '12px 16px', borderTop: '1px solid var(--bd-1)', fontSize: 11.5, color: 'var(--fg-3)' }}>
        Notificações granulares por categoria (financeiro, estoque, CRM) e por canal (WhatsApp, push mobile)
        chegam junto com as integrações. O e-mail dispara quando o servidor de e-mail estiver configurado.
      </div>
    </Card>
  );
}

/* ─── SEGURANÇA ─── */
function SecaoSeguranca() {
  return (
    <>
      <Card padding={0}>
        <CardHeader title="Alterar senha" subtitle="Use uma senha forte e única" />
        <AlterarSenhaForm />
      </Card>
      <Card padding={0}>
        <CardHeader title="Autenticação em duas etapas (2FA)" subtitle="Camada extra de segurança no login" />
        <Ativar2FA />
      </Card>
      <Card padding={0}>
        <CardHeader title="Sessões ativas" subtitle="Dispositivos conectados à sua conta" />
        <SessoesPanel />
      </Card>
    </>
  );
}

function Ativar2FA() {
  const [qr, setQr] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function iniciar() {
    setBusy(true); setErro(null);
    try { setQr((await api.post<{ qr: string }>('/auth/2fa/setup')).data.qr); }
    catch { setErro('Não foi possível gerar o QR Code.'); }
    setBusy(false);
  }
  async function ativar() {
    setBusy(true); setErro(null);
    try { setBackupCodes((await api.post<{ backupCodes: string[] }>('/auth/2fa/activate', { code: code.trim() })).data.backupCodes); }
    catch (e) { setErro((e as { response?: { data?: { error?: string } } }).response?.data?.error ?? 'Código inválido.'); }
    setBusy(false);
  }

  if (backupCodes) {
    return (
      <div style={{ padding: 16 }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--success)', marginBottom: 8 }}>✓ 2FA ativado. Guarde seus backup codes — não serão exibidos de novo:</div>
        <div className="mono" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, background: 'var(--bg-0)', border: '1px solid var(--bd-1)', borderRadius: 8, padding: 14, fontSize: 13 }}>
          {backupCodes.map((c) => <span key={c}>{c}</span>)}
        </div>
      </div>
    );
  }
  return (
    <div style={{ padding: 16 }}>
      {!qr ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ flex: 1, fontSize: 12.5, color: 'var(--fg-2)' }}>Use um app autenticador (Google Authenticator, Authy, 1Password) para gerar códigos.</span>
          <Button variant="primary" onClick={iniciar} disabled={busy}>{busy ? 'Gerando…' : 'Configurar 2FA'}</Button>
        </div>
      ) : (
        <div style={{ display: 'flex', gap: 18, alignItems: 'center', flexWrap: 'wrap' }}>
          <img src={qr} alt="QR Code 2FA" style={{ width: 150, height: 150, borderRadius: 8, background: '#fff', padding: 6 }} />
          <div style={{ flex: 1, minWidth: 180 }}>
            <div style={{ fontSize: 12, color: 'var(--fg-3)', marginBottom: 8 }}>Escaneie e digite o código de 6 dígitos:</div>
            <div style={{ display: 'flex', gap: 8 }}>
              <Input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} maxLength={6} placeholder="000000" style={{ width: 120, textAlign: 'center' }} />
              <Button variant="primary" onClick={ativar} disabled={busy || code.length !== 6}>{busy ? 'Ativando…' : 'Ativar'}</Button>
            </div>
            {erro && <div style={{ color: 'var(--danger)', fontSize: 12, marginTop: 8 }}>{erro}</div>}
          </div>
        </div>
      )}
    </div>
  );
}

interface Sessao { id: string; dispositivo: string | null; ip: string | null; createdAt: string }
function SessoesPanel() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['auth', 'sessoes'], queryFn: async () => (await api.get<Sessao[]>('/auth/sessoes')).data });
  const encerrar = useMutation({
    mutationFn: async (id: string) => (await api.delete(`/auth/sessoes/${id}`)).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['auth', 'sessoes'] }),
  });
  const itens = q.data ?? [];
  return (
    <div style={{ padding: itens.length ? 0 : 16 }}>
      {q.isLoading && <div style={{ padding: 16, fontSize: 12.5, color: 'var(--fg-3)' }}>Carregando…</div>}
      {!q.isLoading && itens.length === 0 && <div style={{ fontSize: 12.5, color: 'var(--fg-3)' }}>Nenhuma sessão ativa.</div>}
      {itens.map((s, i) => (
        <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', borderBottom: i < itens.length - 1 ? '1px solid var(--bd-1)' : 'none' }}>
          <Icons.shield size={15} style={{ color: 'var(--fg-3)' }} />
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 12.5, color: 'var(--fg-1)' }}>{s.dispositivo || 'Dispositivo desconhecido'}</div>
            <div style={{ fontSize: 11, color: 'var(--fg-3)' }}>{s.ip ?? 'IP —'} · desde {new Date(s.createdAt).toLocaleString('pt-BR')}</div>
          </div>
          <Button size="sm" variant="danger" onClick={() => encerrar.mutate(s.id)} disabled={encerrar.isPending}>Encerrar</Button>
        </div>
      ))}
    </div>
  );
}

/* ─── EMPRESAS ─── */
function SecaoEmpresas() {
  const { usuario } = useAuth();
  const navigate = useNavigate();
  const ehMaster = usuario?.papel === 'master';
  return (
    <Card padding={0}>
      <CardHeader title="Empresas" subtitle="As empresas do seu grupo às quais você tem acesso" />
      <div>
        {(usuario?.empresas ?? []).map((e, i, arr) => (
          <div key={e.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', borderBottom: i < arr.length - 1 ? '1px solid var(--bd-1)' : 'none' }}>
            <div style={{ width: 30, height: 30, borderRadius: 7, background: 'var(--accent-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Icons.building size={15} color="var(--accent)" />
            </div>
            <div style={{ flex: 1, fontSize: 13, color: 'var(--fg-0)' }}>{e.nome}</div>
            <Badge tone={e.papel === 'master' ? 'warning' : e.papel === 'admin' ? 'info' : 'neutral'}>{e.papel}</Badge>
          </div>
        ))}
      </div>
      <div style={{ padding: '12px 16px', borderTop: '1px solid var(--bd-1)', display: 'flex', alignItems: 'center', gap: 10 }}>
        <span style={{ flex: 1, fontSize: 11.5, color: 'var(--fg-3)' }}>
          {ehMaster ? 'Edição de empresas, unidades, dados fiscais e branding ficam na Administração do Grupo.' : 'Só o Master do grupo edita dados das empresas.'}
        </span>
        {ehMaster && <Button size="sm" onClick={() => navigate('/master')}>Administração do Grupo</Button>}
      </div>
    </Card>
  );
}

/* ─── USUÁRIOS E PERMISSÕES (master) — matriz de RBAC por módulo ─── */
interface UsuarioAdmin {
  id: string; nome: string; email: string;
  empresas: { id: string; nome: string; papel: string; permissoes: { modulo: string; acoes: string[] }[] | null }[];
}
const MODULOS_RBAC: { id: string; label: string }[] = [
  { id: 'financeiro', label: 'Financeiro' },
  { id: 'estoque', label: 'Estoque / Compras' },
  { id: 'pedidos', label: 'Pedidos' },
  { id: 'crm', label: 'CRM (clientes, fornecedores, leads)' },
  { id: 'rh', label: 'RH' },
  { id: 'alertas', label: 'Alertas' },
];
const ACOES_RBAC = ['visualizar', 'criar', 'editar', 'excluir'] as const;

function SecaoUsuarios() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const usuariosQ = useQuery({ queryKey: ['admin', 'usuarios'], queryFn: async () => (await api.get<UsuarioAdmin[]>('/admin/usuarios')).data });
  const usuarios = usuariosQ.data ?? [];

  const [selUser, setSelUser] = useState('');
  const [selEmp, setSelEmp] = useState('');
  const [matriz, setMatriz] = useState<Record<string, Set<string>>>({});
  const [feedback, setFeedback] = useState<{ tipo: 'sucesso' | 'erro'; msg: string } | null>(null);

  const userObj = usuarios.find((u) => u.id === selUser);
  const vinculo = userObj?.empresas.find((e) => e.id === selEmp);
  const ehMasterVinculo = vinculo?.papel === 'master';

  // Carrega a matriz a partir do vínculo selecionado.
  useEffect(() => {
    if (!vinculo) { setMatriz({}); return; }
    const m: Record<string, Set<string>> = {};
    for (const p of vinculo.permissoes ?? []) {
      const acoes = Array.isArray(p.acoes) && p.acoes.includes('*') ? [...ACOES_RBAC] : p.acoes;
      m[p.modulo === '*' ? '__all__' : p.modulo] = new Set(acoes);
    }
    // permissão global '*' → marca tudo
    if (m['__all__']) { for (const mod of MODULOS_RBAC) m[mod.id] = new Set(ACOES_RBAC); delete m['__all__']; }
    setMatriz(m);
    setFeedback(null);
  }, [selUser, selEmp, usuariosQ.dataUpdatedAt]);

  const toggle = (mod: string, acao: string) =>
    setMatriz((prev) => {
      const next = { ...prev };
      const s = new Set(next[mod] ?? []);
      if (s.has(acao)) s.delete(acao); else { s.add(acao); if (acao !== 'visualizar') s.add('visualizar'); }
      next[mod] = s;
      return next;
    });

  const salvar = useMutation({
    mutationFn: async () => {
      const permissoes = Object.entries(matriz).filter(([, s]) => s.size > 0).map(([modulo, s]) => ({ modulo, acoes: [...s] }));
      return (await api.put(`/admin/usuarios/${selUser}/permissoes`, { empresaId: selEmp, permissoes })).data;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'usuarios'] }); setFeedback({ tipo: 'sucesso', msg: 'Permissões salvas. O usuário aplica no próximo login.' }); },
    onError: (e) => setFeedback({ tipo: 'erro', msg: (e as { response?: { data?: { error?: string } } }).response?.data?.error ?? 'Erro ao salvar' }),
  });

  // Off-boarding (RBAC-02): remove o vínculo desta empresa; o acesso cai na hora.
  const remover = useMutation({
    mutationFn: async (motivo?: string) => (await api.delete(`/admin/usuarios/${selUser}/empresas/${selEmp}`, { data: motivo ? { motivo } : {} })).data,
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'usuarios'] }); setSelUser(''); setSelEmp(''); setFeedback({ tipo: 'sucesso', msg: 'Acesso removido — o usuário perde o acesso imediatamente.' }); },
    onError: (e) => setFeedback({ tipo: 'erro', msg: (e as { response?: { data?: { error?: string } } }).response?.data?.error ?? 'Erro ao remover acesso' }),
  });
  function confirmarRemocao() {
    if (!userObj || !vinculo) return;
    if (!window.confirm(`Remover ${userObj.nome} de ${vinculo.nome}?\nO acesso é revogado imediatamente.`)) return;
    const motivo = window.prompt('Motivo (opcional):')?.trim();
    remover.mutate(motivo || undefined);
  }

  return (
    <>
      <Card padding={0}>
        <CardHeader title="Permissões por módulo" subtitle="Defina o que cada usuário acessa, por empresa (o backend é a fonte da verdade)" />
        <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <Field label="Usuário">
              <Select
                value={userObj?.nome ?? ''}
                options={usuarios.map((u) => u.nome)}
                onChange={(nome) => { const u = usuarios.find((x) => x.nome === nome); setSelUser(u?.id ?? ''); setSelEmp(u?.empresas[0]?.id ?? ''); }}
                style={{ width: 240 }}
              />
            </Field>
            {userObj && (
              <Field label="Empresa">
                <Select
                  value={vinculo?.nome ?? ''}
                  options={userObj.empresas.map((e) => e.nome)}
                  onChange={(nome) => setSelEmp(userObj.empresas.find((e) => e.nome === nome)?.id ?? '')}
                  style={{ width: 220 }}
                />
              </Field>
            )}
          </div>

          {!userObj && <div style={{ fontSize: 12.5, color: 'var(--fg-3)' }}>Selecione um usuário para editar as permissões.</div>}
          {ehMasterVinculo && <div style={{ fontSize: 12.5, color: 'var(--warning)' }}>Este vínculo é <b>Master</b> — acesso total ao grupo, sem restrição de módulo.</div>}

          {userObj && vinculo && !ehMasterVinculo && (
            <div style={{ border: '1px solid var(--bd-1)', borderRadius: 8, overflow: 'hidden' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
                <thead>
                  <tr style={{ background: 'var(--bg-0)', borderBottom: '1px solid var(--bd-1)' }}>
                    <th style={{ textAlign: 'left', padding: '9px 12px', fontSize: 11, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Módulo</th>
                    {ACOES_RBAC.map((a) => <th key={a} style={{ padding: '9px 8px', fontSize: 11, color: 'var(--fg-3)', textTransform: 'capitalize', width: 80 }}>{a === 'visualizar' ? 'Ver' : a}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {MODULOS_RBAC.map((mod, i) => (
                    <tr key={mod.id} style={{ borderBottom: i < MODULOS_RBAC.length - 1 ? '1px solid var(--bd-1)' : 'none' }}>
                      <td style={{ padding: '8px 12px', color: 'var(--fg-1)' }}>{mod.label}</td>
                      {ACOES_RBAC.map((a) => {
                        const on = matriz[mod.id]?.has(a) ?? false;
                        return (
                          <td key={a} style={{ padding: '8px', textAlign: 'center' }}>
                            <button
                              onClick={() => toggle(mod.id, a)}
                              aria-checked={on}
                              role="checkbox"
                              style={{ width: 20, height: 20, borderRadius: 5, cursor: 'pointer', border: `1px solid ${on ? 'var(--accent)' : 'var(--bd-2)'}`, background: on ? 'var(--accent)' : 'transparent', color: on ? 'var(--accent-fg, #fff)' : 'transparent', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                            >
                              {on && <Icons.check size={12} />}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {userObj && vinculo && !ehMasterVinculo && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Button variant="primary" onClick={() => salvar.mutate()} disabled={salvar.isPending}>{salvar.isPending ? 'Salvando…' : 'Salvar permissões'}</Button>
              <Button variant="ghost" onClick={confirmarRemocao} disabled={remover.isPending} style={{ color: 'var(--danger)' }}>{remover.isPending ? 'Removendo…' : 'Remover acesso'}</Button>
              {feedback && <FeedbackPill {...feedback} />}
              <span style={{ fontSize: 11, color: 'var(--fg-3)', marginLeft: 'auto' }}>Marcar criar/editar/excluir inclui “ver” automaticamente.</span>
            </div>
          )}
        </div>
      </Card>

      <Card padding={0}>
        <CardHeader title="Equipe, papéis e convites" subtitle="Criar usuários, papel por empresa e operadores de PDV" />
        <div style={{ padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ flex: 1, fontSize: 12, color: 'var(--fg-3)' }}>Convites, papéis (master/admin/staff) e operadores de PDV ficam na Administração do Grupo.</span>
          <Button onClick={() => navigate('/master')}>Administração do Grupo</Button>
        </div>
      </Card>
    </>
  );
}

/* ─── INTEGRAÇÕES (seam — Fase 2) ─── */
function SecaoIntegracoes() {
  const grupos: { titulo: string; itens: string[] }[] = [
    { titulo: 'Mensageria', itens: ['WhatsApp (recepção de pedidos/notas)', 'E-mail — SMTP / Gmail / Outlook'] },
    { titulo: 'Pagamentos', itens: ['Asaas', 'Mercado Pago', 'Stripe', 'Pagar.me'] },
    { titulo: 'Marketplaces', itens: ['Mercado Livre', 'Shopee', 'Amazon'] },
    { titulo: 'ERP / Fiscal', itens: ['Bling', 'Tiny', 'Omie'] },
  ];
  return (
    <>
      <EmBreve titulo="Integrações" descricao="Conecte canais e serviços externos. A arquitetura já está preparada (mesmo padrão do gateway de pagamento); cada conector entra atrás desta tela." />
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        {grupos.map((g) => (
          <Card key={g.titulo}>
            <div style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 8 }}>{g.titulo}</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {g.itens.map((i) => (
                <div key={i} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12, color: 'var(--fg-2)' }}>
                  <span>{i}</span><Badge tone="neutral">em breve</Badge>
                </div>
              ))}
            </div>
          </Card>
        ))}
      </div>
    </>
  );
}

/* ─── FATURAMENTO (master, leitura) ─── */
function SecaoFaturamento() {
  return (
    <EmBreve
      titulo="Faturamento"
      descricao="Seu plano, uso e faturas. O plano da sua conta é gerido pela plataforma (cobrança manual nesta fase); a tela de autoatendimento com cartão/PIX e histórico de faturas entra com o gateway de pagamento. Para mudar de plano agora, fale com o suporte."
    />
  );
}

/* ─── AVANÇADO ─── */
function SecaoAvancado() {
  return (
    <EmBreve
      titulo="Avançado"
      descricao="Exportação e importação de dados, API & Webhooks, backup manual e solicitações LGPD (exportar/excluir meus dados). O backup automático diário do sistema já roda no servidor; o autoatendimento destas ações entra aqui."
    />
  );
}

function EmBreve({ titulo, descricao }: { titulo: string; descricao: string }) {
  return (
    <Card padding={0}>
      <CardHeader title={titulo} subtitle="Em desenvolvimento" />
      <div style={{ padding: 16, display: 'flex', gap: 12, alignItems: 'flex-start' }}>
        <div style={{ width: 30, height: 30, borderRadius: 7, background: 'var(--bg-2)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <Icons.settings size={15} style={{ color: 'var(--fg-3)' }} />
        </div>
        <p style={{ fontSize: 12.5, color: 'var(--fg-2)', lineHeight: 1.6, margin: 0 }}>{descricao}</p>
      </div>
    </Card>
  );
}

/* ─── componentes reutilizados ─── */
function CardHeader({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--bd-1)' }}>
      <div style={{ fontSize: 13, fontWeight: 600 }}>{title}</div>
      <div style={{ fontSize: 11.5, color: 'var(--fg-3)' }}>{subtitle}</div>
    </div>
  );
}

function Row({ label, children, indent }: { label: string; children: ReactNode; indent?: boolean }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, paddingLeft: indent ? 18 : 0 }}>
      <span style={{ flex: 1, fontSize: 12.5, color: 'var(--fg-1)' }}>{label}</span>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>{children}</div>
    </div>
  );
}

function ToggleRow({ label, hint, value, onChange, disabled }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
      <div style={{ flex: 1 }}>
        <div style={{ fontSize: 12.5, color: 'var(--fg-1)', fontWeight: 500 }}>{label}</div>
        {hint && <div style={{ fontSize: 11, color: 'var(--fg-3)' }}>{hint}</div>}
      </div>
      <button
        role="switch" aria-checked={value} disabled={disabled} onClick={() => onChange(!value)}
        style={{ width: 32, height: 18, padding: 0, background: value ? 'var(--accent)' : 'var(--bg-3)', border: 'none', borderRadius: 12, position: 'relative', transition: 'background 0.15s', cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.5 : 1 }}
      >
        <span style={{ position: 'absolute', top: 2, left: value ? 16 : 2, width: 14, height: 14, borderRadius: '50%', background: '#fff', transition: 'left 0.15s' }} />
      </button>
    </div>
  );
}

function PerfilForm() {
  const { usuario } = useAuth();
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [feedback, setFeedback] = useState<{ tipo: 'sucesso' | 'erro'; msg: string } | null>(null);

  useEffect(() => { if (usuario) { setNome(usuario.nome); setEmail(usuario.email); } }, [usuario]);

  const salvar = async () => {
    if (!nome.trim()) { setFeedback({ tipo: 'erro', msg: 'Nome é obrigatório' }); return; }
    setSalvando(true); setFeedback(null);
    try {
      await api.put('/auth/perfil', { nome, email });
      setFeedback({ tipo: 'sucesso', msg: 'Perfil atualizado' });
    } catch (err) {
      const e = err as { response?: { data?: { error?: string } } };
      setFeedback({ tipo: 'erro', msg: e.response?.data?.error ?? 'Erro ao salvar' });
    }
    setSalvando(false);
  };

  return (
    <div style={{ padding: 16, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
      <Field label="Nome completo"><Input value={nome} onChange={(e) => setNome(e.target.value)} style={{ width: '100%' }} /></Field>
      <Field label="E-mail"><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} style={{ width: '100%' }} /></Field>
      <div style={{ gridColumn: '1 / span 2', display: 'flex', alignItems: 'center', gap: 10 }}>
        <Button variant="primary" onClick={salvar} disabled={salvando}>{salvando ? 'Salvando…' : 'Atualizar perfil'}</Button>
        {feedback && <FeedbackPill {...feedback} />}
      </div>
    </div>
  );
}

function AlterarSenhaForm() {
  const [atual, setAtual] = useState('');
  const [nova, setNova] = useState('');
  const [conf, setConf] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [feedback, setFeedback] = useState<{ tipo: 'sucesso' | 'erro'; msg: string } | null>(null);

  const submit = async () => {
    if (nova !== conf) { setFeedback({ tipo: 'erro', msg: 'As senhas não coincidem' }); return; }
    const v = validarSenhaForte(nova);
    if (!v.valida) { setFeedback({ tipo: 'erro', msg: v.erros[0] ?? 'Senha fraca' }); return; }
    setSalvando(true); setFeedback(null);
    try {
      await api.post('/auth/senha', { senhaAtual: atual, novaSenha: nova });
      setFeedback({ tipo: 'sucesso', msg: 'Senha alterada. Faça login novamente.' });
      setAtual(''); setNova(''); setConf('');
    } catch (err) {
      const e = err as { response?: { data?: { error?: string } } };
      setFeedback({ tipo: 'erro', msg: e.response?.data?.error ?? 'Erro ao alterar senha' });
    }
    setSalvando(false);
  };

  return (
    <div style={{ padding: 16, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
      <Field label="Senha atual"><Input type="password" value={atual} onChange={(e) => setAtual(e.target.value)} style={{ width: '100%' }} /></Field>
      <div />
      <Field label="Nova senha"><Input type="password" value={nova} onChange={(e) => setNova(e.target.value)} style={{ width: '100%' }} /></Field>
      <Field label="Confirmar nova senha"><Input type="password" value={conf} onChange={(e) => setConf(e.target.value)} style={{ width: '100%' }} /></Field>
      <div style={{ gridColumn: '1 / span 2', fontSize: 11, color: 'var(--fg-3)' }}>Mínimo 8 caracteres · 1 maiúscula · 1 número · 1 caractere especial (!@#$%…)</div>
      <div style={{ gridColumn: '1 / span 2', display: 'flex', alignItems: 'center', gap: 10 }}>
        <Button variant="primary" onClick={submit} disabled={salvando || !atual || !nova || !conf}>{salvando ? 'Salvando…' : 'Alterar senha'}</Button>
        {feedback && <FeedbackPill {...feedback} />}
      </div>
    </div>
  );
}

function FeedbackPill({ tipo, msg }: { tipo: 'sucesso' | 'erro'; msg: string }) {
  return (
    <span style={{ fontSize: 12, color: tipo === 'sucesso' ? 'var(--success)' : 'var(--danger)', padding: '4px 10px', background: tipo === 'sucesso' ? 'var(--success-soft)' : 'var(--danger-soft)', borderRadius: 6 }}>
      {msg}
    </span>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <span style={{ fontSize: 10.5, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 500 }}>{label}</span>
      {children}
    </label>
  );
}
