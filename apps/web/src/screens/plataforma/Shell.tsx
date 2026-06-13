import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { Avatar, Badge, Button } from '../../ui/primitives';
import { Icons } from '../../ui/icons';
import { useAuth } from '../../auth/AuthContext';
import type { DashboardResp } from './types';
import { DashboardPlataforma } from './Dashboard';
import { GruposPlataforma } from './Grupos';
import { ProjetosPlataforma } from './Projetos';
import { AssinaturasPlataforma } from './Assinaturas';
import { HealthPlataforma } from './Health';
import { AuditoriaPlataforma } from './Auditoria';
import { LeadsPlataforma } from './Leads';
import { Setup2FA } from './Setup2FA';

/**
 * 🌎 PlataformaShell (ADR-013/#66) — painel de administração do SaaS, exclusivo do
 * DEV (papelSistema='dev'). MESMO design system do CRM (sidebar/cards/tabelas/modais),
 * responsabilidade completamente diferente: administrar a plataforma, não a operação.
 */
type Secao = 'dashboard' | 'grupos' | 'projetos' | 'assinaturas' | 'leads' | 'health' | 'auditoria';
type Theme = 'dark' | 'light';

const SECOES: { id: Secao; label: string; icon: keyof typeof Icons }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: 'home' },
  { id: 'grupos', label: 'Grupos', icon: 'building' },
  { id: 'projetos', label: 'Projetos', icon: 'box' },
  { id: 'assinaturas', label: 'Assinaturas', icon: 'creditCard' },
  { id: 'leads', label: 'Leads', icon: 'trending' },
  { id: 'health', label: 'Health', icon: 'activity' },
  { id: 'auditoria', label: 'Auditoria', icon: 'list' },
];

export function PlataformaShell() {
  const { usuario, signOut } = useAuth();
  const [secao, setSecao] = useState<Secao>('dashboard');
  const [focoGrupo, setFocoGrupo] = useState<string | null>(null);
  const [theme, setTheme] = useState<Theme>(() => (localStorage.getItem('theme') as Theme) ?? 'dark');
  const [collapsed, setCollapsed] = useState<boolean>(() => localStorage.getItem('sidebar-collapsed') === 'true');

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('theme', theme);
  }, [theme]);
  useEffect(() => {
    localStorage.setItem('sidebar-collapsed', String(collapsed));
  }, [collapsed]);

  // #63: a plataforma exige 2FA ativo — se o backend barrar, mostra o setup.
  const gate = useQuery({
    queryKey: ['plataforma', 'dashboard'],
    queryFn: async () => (await api.get<DashboardResp>('/admin/plataforma/dashboard')).data,
    retry: false,
  });
  const erroGate = gate.error as { response?: { data?: { code?: string } } } | null;
  const precisa2fa = erroGate?.response?.data?.code === '2fa_requerido';

  const abrirAssinatura = (grupoId: string) => {
    setFocoGrupo(grupoId);
    setSecao('assinaturas');
  };

  const ativa = SECOES.find((s) => s.id === secao)!;
  const width = collapsed ? 56 : 224;

  return (
    <div style={{ display: 'flex', height: '100vh', overflow: 'hidden' }}>
      {/* Sidebar — mesma identidade do CRM */}
      <aside
        style={{
          width, flexShrink: 0, height: '100vh', background: 'var(--bg-0)',
          borderRight: '1px solid var(--bd-1)', display: 'flex', flexDirection: 'column',
          transition: 'width 0.18s ease', position: 'relative',
        }}
      >
        {/* Brand */}
        <div
          style={{
            display: 'flex', alignItems: 'center', gap: 9,
            padding: collapsed ? '14px 0' : '14px 14px',
            borderBottom: '1px solid var(--bd-1)', height: 56,
            justifyContent: collapsed ? 'center' : 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 9, overflow: 'hidden' }}>
            <div
              style={{
                width: 28, height: 28, borderRadius: 7,
                background: 'linear-gradient(135deg, var(--accent), oklch(0.58 0.18 30))',
                display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                color: '#fff', flexShrink: 0, boxShadow: '0 2px 6px oklch(0.72 0.18 50 / 0.3)',
              }}
            >
              <Icons.globe size={15} strokeWidth={2.2} />
            </div>
            {!collapsed && (
              <div style={{ overflow: 'hidden' }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--fg-0)', lineHeight: 1.1, whiteSpace: 'nowrap' }}>
                  Plataforma
                </div>
                <div style={{ fontSize: 10.5, color: 'var(--fg-3)', lineHeight: 1.2 }}>Perseu</div>
              </div>
            )}
          </div>
          {!collapsed && (
            <button
              onClick={() => setCollapsed(true)}
              style={{ background: 'transparent', border: 'none', color: 'var(--fg-3)', padding: 4, borderRadius: 4, display: 'inline-flex' }}
              title="Recolher sidebar"
            >
              <Icons.sidebar size={15} />
            </button>
          )}
        </div>

        {/* Nav */}
        <nav style={{ flex: 1, overflowY: 'auto', padding: collapsed ? '10px 8px' : '6px 10px' }}>
          <div style={{ marginBottom: 8 }}>
            {!collapsed && (
              <div
                style={{
                  padding: '4px 10px', color: 'var(--fg-3)', fontSize: 10.5, fontWeight: 600,
                  textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 2, marginTop: 4,
                }}
              >
                🌎 Plataforma
              </div>
            )}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
              {SECOES.map((s) => {
                const IconC = Icons[s.icon];
                const isActive = secao === s.id;
                return (
                  <button
                    key={s.id}
                    onClick={() => setSecao(s.id)}
                    title={collapsed ? s.label : undefined}
                    style={{
                      position: 'relative', display: 'flex', alignItems: 'center', gap: 9, height: 30,
                      padding: collapsed ? 0 : '0 10px', borderRadius: 6, border: 'none',
                      background: isActive ? 'var(--bg-3)' : 'transparent',
                      color: isActive ? 'var(--fg-0)' : 'var(--fg-2)',
                      fontSize: 12.5, fontWeight: isActive ? 500 : 400, cursor: 'pointer',
                      justifyContent: collapsed ? 'center' : 'flex-start', width: '100%',
                      transition: 'background 0.1s, color 0.1s',
                    }}
                  >
                    {isActive && (
                      <span style={{ position: 'absolute', left: -8, top: 6, bottom: 6, width: 2, background: 'var(--accent)', borderRadius: 2 }} />
                    )}
                    <span style={{ display: 'inline-flex', color: isActive ? 'var(--accent)' : 'inherit', flexShrink: 0 }}>
                      <IconC size={15} strokeWidth={isActive ? 2 : 1.75} />
                    </span>
                    {!collapsed && <span style={{ flex: 1, textAlign: 'left' }}>{s.label}</span>}
                  </button>
                );
              })}
            </div>
          </div>
        </nav>

        {/* User */}
        <div style={{ borderTop: '1px solid var(--bd-1)', padding: 10 }}>
          <div
            style={{
              display: 'flex', alignItems: 'center', gap: 9, padding: 6, borderRadius: 6,
              background: 'var(--bg-1)', border: '1px solid var(--bd-1)',
              justifyContent: collapsed ? 'center' : 'flex-start',
            }}
          >
            <Avatar name={usuario?.nome ?? 'Root'} size={26} />
            {!collapsed && (
              <>
                <div style={{ flex: 1, overflow: 'hidden' }}>
                  <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--fg-0)', lineHeight: 1.2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {usuario?.nome ?? 'Root'}
                  </div>
                  <div style={{ marginTop: 1 }}>
                    <Badge tone="warning" style={{ height: 14, padding: '0 4px', fontSize: 9, fontWeight: 600 }}>ROOT</Badge>
                  </div>
                </div>
                <button
                  onClick={signOut}
                  style={{ background: 'transparent', border: 'none', color: 'var(--fg-3)', padding: 4, borderRadius: 4, display: 'inline-flex', cursor: 'pointer' }}
                  title="Sair"
                >
                  <Icons.logout size={14} />
                </button>
              </>
            )}
          </div>
        </div>

        {collapsed && (
          <button
            onClick={() => setCollapsed(false)}
            style={{
              position: 'absolute', top: 18, right: -11, zIndex: 5, width: 22, height: 22, borderRadius: 22,
              background: 'var(--bg-2)', border: '1px solid var(--bd-1)', color: 'var(--fg-2)',
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
            }}
            title="Expandir"
          >
            <Icons.chevRight size={12} />
          </button>
        )}
      </aside>

      {/* Main */}
      <main style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        {/* Topbar — mesma identidade do CRM */}
        <header
          style={{
            display: 'flex', alignItems: 'center', gap: 14, padding: '0 18px', height: 48,
            borderBottom: '1px solid var(--bd-1)', background: 'var(--bg-0)', flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
            <span style={{ color: 'var(--fg-3)' }}>Plataforma</span>
            <span style={{ color: 'var(--fg-4)' }}>/</span>
            <span style={{ color: 'var(--fg-0)', fontWeight: 500 }}>{ativa.label}</span>
          </div>
          <div style={{ flex: 1 }} />
          <Button variant="ghost" size="icon" title={theme === 'light' ? 'Modo escuro' : 'Modo claro'} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
            {theme === 'light' ? <Icons.moon size={14} /> : <Icons.sun size={14} />}
          </Button>
          <div style={{ height: 18, width: 1, background: 'var(--bd-1)' }} />
          <Badge tone="warning">DEV</Badge>
          <div
            style={{
              display: 'flex', alignItems: 'center', gap: 8, padding: '3px 9px 3px 3px',
              background: 'var(--bg-1)', border: '1px solid var(--bd-1)', borderRadius: 7,
            }}
          >
            <Avatar name={usuario?.nome ?? 'Root'} size={22} />
            <span style={{ fontSize: 12, fontWeight: 500 }}>{(usuario?.nome ?? 'Root').split(' ')[0]}</span>
            <Button variant="ghost" size="iconSm" title="Sair" onClick={signOut}>
              <Icons.logout size={12} />
            </Button>
          </div>
        </header>

        <div style={{ flex: 1, overflow: 'auto', padding: 18 }}>
          {precisa2fa ? (
            <Setup2FA onConcluido={signOut} />
          ) : (
            <>
              {secao === 'dashboard' && <DashboardPlataforma />}
              {secao === 'grupos' && <GruposPlataforma onAssinatura={abrirAssinatura} />}
              {secao === 'projetos' && <ProjetosPlataforma />}
              {secao === 'assinaturas' && <AssinaturasPlataforma focoGrupo={focoGrupo} onConsumirFoco={() => setFocoGrupo(null)} />}
              {secao === 'leads' && <LeadsPlataforma />}
              {secao === 'health' && <HealthPlataforma />}
              {secao === 'auditoria' && <AuditoriaPlataforma />}
            </>
          )}
        </div>
      </main>
    </div>
  );
}
