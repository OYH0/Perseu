import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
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
  });
  const r = resumo.data;

  const tabs: { id: Aba; label: string; pronto: boolean }[] = [
    { id: 'grupos', label: 'Grupos', pronto: true },
    { id: 'assinaturas', label: 'Assinaturas', pronto: false },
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
        {aba !== 'grupos' && (
          <Card>
            <div style={{ padding: 24, textAlign: 'center', color: 'var(--fg-3)', fontSize: 12.5 }}>
              Módulo planejado (épicos #64–#66): assinaturas/billing, auditoria global, health monitor e impersonação.
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}

const btnGhost: React.CSSProperties = {
  background: 'transparent', border: '1px solid var(--bd-1)', borderRadius: 6,
  color: 'var(--fg-2)', fontSize: 12, padding: '5px 10px', cursor: 'pointer',
};
