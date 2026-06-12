import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { Badge, Card, KPI, PageHeader } from '../../ui/primitives';
import { Icons } from '../../ui/icons';
import type { DashboardResp } from './types';

/** Dashboard da Plataforma — APENAS grupos por status + status dos serviços (spec #66). */
export function DashboardPlataforma() {
  const q = useQuery({
    queryKey: ['plataforma', 'dashboard'],
    queryFn: async () => (await api.get<DashboardResp>('/admin/plataforma/dashboard')).data,
    retry: false,
    refetchInterval: 30_000,
  });
  const g = q.data?.grupos;
  const s = q.data?.servicos ?? {};

  const SERVICOS: { id: string; label: string }[] = [
    { id: 'crmApi', label: 'CRM API' },
    { id: 'pdvApi', label: 'PDV API' },
    { id: 'redis', label: 'Redis' },
    { id: 'bullmq', label: 'BullMQ' },
    { id: 'postgres', label: 'PostgreSQL' },
  ];

  return (
    <div>
      <PageHeader
        icon={<Icons.globe size={18} />}
        title="Dashboard"
        subtitle="Visão geral da plataforma"
      />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 10, marginBottom: 14 }}>
        <KPI label="Total de grupos" value={g?.total ?? '—'} icon={<Icons.layers size={13} />} tone="accent" />
        <KPI label="Ativos" value={g?.ativos ?? '—'} icon={<Icons.check size={13} />} tone="success" />
        <KPI label="Trial" value={g?.trial ?? '—'} icon={<Icons.calendar size={13} />} tone="warning" />
        <KPI label="Cortesia" value={g?.cortesia ?? '—'} icon={<Icons.star size={13} />} tone="info" />
        <KPI label="Suspensos" value={g?.suspensos ?? '—'} icon={<Icons.x size={13} />} tone="danger" />
      </div>

      <Card padding={0}>
        <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--bd-1)', fontSize: 12.5, fontWeight: 600 }}>
          Serviços
        </div>
        {SERVICOS.map((sv, i) => {
          const ok = s[sv.id] === true;
          return (
            <div
              key={sv.id}
              style={{
                display: 'flex', alignItems: 'center', gap: 10, padding: '10px 16px',
                borderBottom: i < SERVICOS.length - 1 ? '1px solid var(--bd-1)' : 'none',
              }}
            >
              <span style={{ fontSize: 12.5, color: 'var(--fg-1)', flex: 1 }}>{sv.label}</span>
              {q.isLoading
                ? <span style={{ fontSize: 11.5, color: 'var(--fg-3)' }}>verificando…</span>
                : <Badge tone={ok ? 'success' : 'danger'} dot>{ok ? 'online' : 'offline'}</Badge>}
            </div>
          );
        })}
      </Card>
    </div>
  );
}
