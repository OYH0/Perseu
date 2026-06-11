import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { Card, KPI } from '../ui/primitives';
import { Icons } from '../ui/icons';
import { useAuth } from '../auth/AuthContext';
import { GruposTab } from './admin/GruposTab';

/**
 * 🌎 PlataformaShell — interface COMPLETA e enxuta do DEV (ADR-013).
 * Não reusa o layout do cliente (Sidebar/Topbar/módulos): o DEV administra o SaaS,
 * não o estoque dos clientes. Estilo painel de infraestrutura (Vercel/Stripe Admin).
 */
type Aba = 'grupos' | 'assinaturas' | 'auditoria' | 'health';
type Theme = 'dark' | 'light';

interface Resumo { grupos: number; empresas: number; usuarios: number; operadores: number }

export function PlataformaShell() {
  const { usuario, signOut } = useAuth();
  const [aba, setAba] = useState<Aba>('grupos');
  const [theme, setTheme] = useState<Theme>(() => (localStorage.getItem('theme') as Theme) ?? 'dark');

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('theme', theme);
  }, [theme]);

  const resumo = useQuery({
    queryKey: ['plataforma', 'resumo'],
    queryFn: async () => (await api.get<Resumo>('/admin/plataforma/resumo')).data,
    retry: false,
  });
  const r = resumo.data;

  // #63: a plataforma exige 2FA ativo — se o backend barrar, mostra o setup.
  const erroResumo = resumo.error as { response?: { data?: { code?: string } } } | null;
  const precisa2fa = erroResumo?.response?.data?.code === '2fa_requerido';

  const tabs: { id: Aba; label: string; pronto: boolean }[] = [
    { id: 'grupos', label: 'Grupos', pronto: true },
    { id: 'assinaturas', label: 'Assinaturas', pronto: true },
    { id: 'auditoria', label: 'Auditoria', pronto: false },
    { id: 'health', label: 'Health', pronto: false },
  ];

  return (
    <div style={{ minHeight: '100vh', overflow: 'auto', background: 'var(--bg-0)' }}>
      {/* Header enxuto — sem sidebar de cliente */}
      <header style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 28px', borderBottom: '1px solid var(--bd-1)', background: 'var(--bg-1)', position: 'sticky', top: 0, zIndex: 10 }}>
        <Icons.globe size={18} />
        <div style={{ fontSize: 14.5, fontWeight: 700 }}>Plataforma</div>
        <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--warning)', border: '1px solid var(--warning)', borderRadius: 4, padding: '1px 6px' }}>DEV</span>
        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ fontSize: 12, color: 'var(--fg-3)' }}>{usuario?.email}</span>
          <button onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} style={btnGhost} title="Tema">
            {theme === 'dark' ? '☀️' : '🌙'}
          </button>
          <button onClick={signOut} style={btnGhost}>Sair</button>
        </div>
      </header>

      <div style={{ maxWidth: 1080, margin: '0 auto', padding: '22px 28px' }}>
        {precisa2fa && <Setup2FA onConcluido={signOut} />}
        {!precisa2fa && <>
        {/* KPIs globais do SaaS */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, marginBottom: 16 }}>
          <KPI label="Grupos" value={r?.grupos ?? '—'} sub="tenants ativos" icon={<Icons.layers size={13} />} tone="accent" />
          <KPI label="Empresas" value={r?.empresas ?? '—'} sub="lojas no total" icon={<Icons.building size={13} />} tone="info" />
          <KPI label="Usuários" value={r?.usuarios ?? '—'} sub="de clientes" icon={<Icons.users size={13} />} tone="success" />
          <KPI label="Operadores PDV" value={r?.operadores ?? '—'} sub="caixas cadastrados" icon={<Icons.cart size={13} />} tone="warning" />
        </div>

        {/* Navegação do painel */}
        <div style={{ display: 'inline-flex', padding: 3, gap: 2, background: 'var(--bg-1)', border: '1px solid var(--bd-1)', borderRadius: 6, marginBottom: 14 }}>
          {tabs.map((t) => (
            <button
              key={t.id}
              onClick={() => setAba(t.id)}
              disabled={!t.pronto}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 6, height: 28, padding: '0 12px', fontSize: 12,
                border: 'none', borderRadius: 4,
                background: aba === t.id ? 'var(--bg-3)' : 'transparent',
                color: !t.pronto ? 'var(--fg-4)' : aba === t.id ? 'var(--fg-0)' : 'var(--fg-2)',
                fontWeight: aba === t.id ? 500 : 400, cursor: t.pronto ? 'pointer' : 'not-allowed',
              }}
            >
              {t.label}
              {!t.pronto && <span style={{ fontSize: 9, color: 'var(--fg-4)' }}>em breve</span>}
            </button>
          ))}
        </div>

        {aba === 'grupos' && <GruposTab />}
        {aba === 'assinaturas' && <AssinaturasTab />}
        {(aba === 'auditoria' || aba === 'health') && (
          <Card>
            <div style={{ padding: 24, textAlign: 'center', color: 'var(--fg-3)', fontSize: 12.5 }}>
              Módulo planejado (épico #64): auditoria global e health monitor.
            </div>
          </Card>
        )}
        </>}
      </div>
    </div>
  );
}

/** Setup obrigatório de 2FA da conta Root (#63). Ao concluir, força re-login (claim novo). */
function Setup2FA({ onConcluido }: { onConcluido: () => void }) {
  const [qr, setQr] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function iniciar() {
    setBusy(true); setErro(null);
    try { const r = await api.post<{ qr: string }>('/auth/2fa/setup'); setQr(r.data.qr); }
    catch { setErro('Não foi possível gerar o QR.'); }
    setBusy(false);
  }
  async function ativar() {
    setBusy(true); setErro(null);
    try { const r = await api.post<{ backupCodes: string[] }>('/auth/2fa/activate', { code: code.trim() }); setBackupCodes(r.data.backupCodes); }
    catch (e) { setErro((e as { response?: { data?: { error?: string } } }).response?.data?.error ?? 'Código inválido.'); }
    setBusy(false);
  }

  return (
    <Card>
      <div style={{ padding: 24, maxWidth: 460, margin: '0 auto', textAlign: 'center' }}>
        <div style={{ fontSize: 28 }}>🔐</div>
        <div style={{ fontSize: 15, fontWeight: 700, margin: '8px 0 4px' }}>2FA obrigatório para a conta Root</div>
        <div style={{ fontSize: 12.5, color: 'var(--fg-3)', marginBottom: 16 }}>
          A plataforma só libera com autenticação em duas etapas ativa (app autenticador: Google Authenticator, 1Password, Authy…).
        </div>

        {backupCodes ? (
          <>
            <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--warning)', marginBottom: 8 }}>Guarde seus backup codes — não serão exibidos de novo:</div>
            <div className="mono" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, background: 'var(--bg-0)', border: '1px solid var(--bd-1)', borderRadius: 8, padding: 14, fontSize: 13, marginBottom: 14 }}>
              {backupCodes.map((c) => <span key={c}>{c}</span>)}
            </div>
            <button onClick={onConcluido} style={{ padding: '10px 16px', borderRadius: 8, background: 'var(--accent)', color: '#fff', border: 'none', fontWeight: 700, cursor: 'pointer' }}>
              Concluir e entrar de novo (com 2FA)
            </button>
          </>
        ) : qr ? (
          <>
            <img src={qr} alt="QR Code 2FA" style={{ width: 190, height: 190, borderRadius: 8, background: '#fff', padding: 8 }} />
            <div style={{ fontSize: 12, color: 'var(--fg-3)', margin: '10px 0' }}>Escaneie no app e digite o código de 6 dígitos:</div>
            <input value={code} onChange={(e) => setCode(e.target.value)} maxLength={6} placeholder="000000"
              style={{ width: 140, textAlign: 'center', fontSize: 18, letterSpacing: 4, padding: '8px 10px', borderRadius: 8, border: '1px solid var(--bd-1)', background: 'var(--bg-0)', color: 'var(--fg-0)' }} />
            {erro && <div style={{ color: 'var(--danger)', fontSize: 12, marginTop: 8 }}>{erro}</div>}
            <div style={{ marginTop: 12 }}>
              <button onClick={ativar} disabled={busy || code.length !== 6} style={{ padding: '10px 16px', borderRadius: 8, background: 'var(--accent)', color: '#fff', border: 'none', fontWeight: 700, cursor: 'pointer', opacity: busy || code.length !== 6 ? 0.6 : 1 }}>
                {busy ? 'Ativando…' : 'Ativar 2FA'}
              </button>
            </div>
          </>
        ) : (
          <>
            {erro && <div style={{ color: 'var(--danger)', fontSize: 12, marginBottom: 8 }}>{erro}</div>}
            <button onClick={iniciar} disabled={busy} style={{ padding: '10px 16px', borderRadius: 8, background: 'var(--accent)', color: '#fff', border: 'none', fontWeight: 700, cursor: 'pointer' }}>
              {busy ? 'Gerando…' : 'Configurar 2FA agora'}
            </button>
          </>
        )}
      </div>
    </Card>
  );
}

const btnGhost: React.CSSProperties = {
  background: 'transparent', border: '1px solid var(--bd-1)', borderRadius: 6,
  color: 'var(--fg-2)', fontSize: 12, padding: '5px 10px', cursor: 'pointer',
};

/* ───────── Assinaturas (#66) — plano/status/uso por grupo + ações do DEV ───────── */
type Limite = { atual: number; max: number | null };
interface Plano { id: string; nome: string; precoMensal: number | null }
interface Assinatura {
  grupoId: string; grupoNome: string; plano: string; planoNome: string; precoMensal: number | null;
  status: string; statusEfetivo: string; expiraEm: string | null; trialAte: string | null;
  uso: { empresas: Limite; tiposEstoque: Limite; usuariosCrm: Limite; operadoresPdv: Limite };
}

const STATUS_TONE: Record<string, string> = {
  cortesia: 'var(--accent)', ativo: 'var(--accent)', trial: 'var(--warning)',
  inadimplente: 'var(--danger)', suspenso: 'var(--danger)',
};
const lim = (l: Limite) => `${l.atual}/${l.max ?? '∞'}`;

function AssinaturasTab() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['plataforma', 'assinaturas'],
    queryFn: async () => (await api.get<{ assinaturas: Assinatura[]; planos: Plano[] }>('/admin/plataforma/assinaturas')).data,
    retry: false,
  });
  const [editando, setEditando] = useState<Assinatura | null>(null);

  const salvar = useMutation({
    mutationFn: async (p: { grupoId: string; body: Record<string, unknown> }) => (await api.put(`/admin/plataforma/assinaturas/${p.grupoId}`, p.body)).data,
    onSuccess: () => { setEditando(null); qc.invalidateQueries({ queryKey: ['plataforma', 'assinaturas'] }); qc.invalidateQueries({ queryKey: ['plataforma', 'resumo'] }); },
  });

  if (q.isLoading) return <Card><div style={{ padding: 24, color: 'var(--fg-3)', fontSize: 12.5 }}>Carregando…</div></Card>;
  const planos = q.data?.planos ?? [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {(q.data?.assinaturas ?? []).map((a) => (
        <Card key={a.grupoId} padding={0}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14, padding: '14px 16px' }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 6 }}>{a.grupoNome}</div>
              <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', fontSize: 12.5, color: 'var(--fg-2)' }}>
                <span>Plano <b>{a.planoNome}</b>{a.precoMensal != null ? ` · R$ ${a.precoMensal}/mês` : ' · sob consulta'}</span>
                <span>Status <b style={{ color: STATUS_TONE[a.statusEfetivo] ?? 'var(--fg-1)' }}>{a.statusEfetivo}</b>{a.statusEfetivo !== a.status ? ` (${a.status})` : ''}</span>
                <span>Expira <b>{a.expiraEm ? new Date(a.expiraEm).toLocaleDateString('pt-BR') : 'Nunca'}</b></span>
              </div>
              <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 11.5, color: 'var(--fg-3)', marginTop: 8 }}>
                <span>Empresas {lim(a.uso.empresas)}</span>
                <span>Tipos estoque {lim(a.uso.tiposEstoque)}</span>
                <span>Usuários {lim(a.uso.usuariosCrm)}</span>
                <span>Operadores PDV {lim(a.uso.operadoresPdv)}</span>
              </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <button onClick={() => setEditando(a)} style={btnAcao}>Alterar plano</button>
              <button onClick={() => salvar.mutate({ grupoId: a.grupoId, body: { plano: 'enterprise', status: 'cortesia', expiraEm: null } })} style={{ ...btnAcao, color: 'var(--accent)' }}>Liberar cortesia</button>
              {a.statusEfetivo === 'suspenso'
                ? <button onClick={() => salvar.mutate({ grupoId: a.grupoId, body: { status: 'ativo' } })} style={{ ...btnAcao, color: 'var(--accent)' }}>Reativar</button>
                : <button onClick={() => salvar.mutate({ grupoId: a.grupoId, body: { status: 'suspenso' } })} style={{ ...btnAcao, color: 'var(--danger)' }}>Suspender</button>}
            </div>
          </div>
        </Card>
      ))}

      {editando && (
        <div onClick={() => setEditando(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50, padding: 20 }}>
          <div onClick={(e) => e.stopPropagation()} style={{ background: 'var(--bg-1)', border: '1px solid var(--bd-1)', borderRadius: 12, padding: 20, width: 360 }}>
            <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 4 }}>Alterar plano — {editando.grupoNome}</div>
            <div style={{ fontSize: 11.5, color: 'var(--fg-3)', marginBottom: 14 }}>Escolha o novo plano (sem cobrança — pagamento manual).</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {planos.map((p) => (
                <button key={p.id} onClick={() => salvar.mutate({ grupoId: editando.grupoId, body: { plano: p.id } })}
                  style={{ textAlign: 'left', padding: '10px 12px', borderRadius: 8, border: `1px solid ${editando.plano === p.id ? 'var(--accent)' : 'var(--bd-1)'}`, background: 'var(--bg-0)', color: 'var(--fg-0)', fontSize: 13, cursor: 'pointer' }}>
                  <b>{p.nome}</b>{p.precoMensal != null ? ` — R$ ${p.precoMensal}/mês` : ' — sob consulta'}
                </button>
              ))}
            </div>
            <button onClick={() => setEditando(null)} style={{ ...btnGhost, width: '100%', marginTop: 12, padding: 10 }}>Cancelar</button>
          </div>
        </div>
      )}
    </div>
  );
}

const btnAcao: React.CSSProperties = {
  background: 'var(--bg-2)', border: '1px solid var(--bd-1)', borderRadius: 6,
  color: 'var(--fg-1)', fontSize: 11.5, fontWeight: 600, padding: '5px 12px', cursor: 'pointer', whiteSpace: 'nowrap',
};
