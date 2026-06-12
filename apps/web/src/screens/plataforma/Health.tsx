import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { Badge, Card, PageHeader, thStyle, tdStyle } from '../../ui/primitives';
import { Icons } from '../../ui/icons';
import type { DashboardResp } from './types';

interface DlqResp { total: number; itens: { filaOrigem?: string; erro?: string; em?: string; evento?: { tipo?: string } }[] }

/** Health — status dos serviços + DLQ (eventos que esgotaram retentativas). */
export function HealthPlataforma() {
  const dash = useQuery({
    queryKey: ['plataforma', 'dashboard'],
    queryFn: async () => (await api.get<DashboardResp>('/admin/plataforma/dashboard')).data,
    retry: false,
    refetchInterval: 30_000,
  });
  const dlq = useQuery({
    queryKey: ['plataforma', 'dlq'],
    queryFn: async () => (await api.get<DlqResp>('/admin/plataforma/dlq')).data,
    retry: false,
    refetchInterval: 60_000,
  });

  const s = dash.data?.servicos ?? {};
  const SERVICOS: { id: string; label: string; detalhe: string }[] = [
    { id: 'crmApi', label: 'CRM API', detalhe: 'porta 3001 — gestão' },
    { id: 'pdvApi', label: 'PDV API', detalhe: 'porta 3002 — vendas (offline-first)' },
    { id: 'redis', label: 'Redis', detalhe: 'cache + fila de eventos' },
    { id: 'bullmq', label: 'BullMQ', detalhe: 'barramento CRM ⇄ PDV' },
    { id: 'postgres', label: 'PostgreSQL', detalhe: 'bancos churrascaria + pdv' },
  ];

  return (
    <div>
      <PageHeader
        icon={<Icons.activity size={18} />}
        title="Health"
        subtitle="Saúde dos serviços e eventos com falha definitiva"
      />

      <Card padding={0} style={{ marginBottom: 14 }}>
        <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--bd-1)', fontSize: 12.5, fontWeight: 600 }}>Serviços</div>
        {SERVICOS.map((sv, i) => {
          const ok = s[sv.id] === true;
          return (
            <div key={sv.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 16px', borderBottom: i < SERVICOS.length - 1 ? '1px solid var(--bd-1)' : 'none' }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 12.5, color: 'var(--fg-1)' }}>{sv.label}</div>
                <div style={{ fontSize: 10.5, color: 'var(--fg-3)' }}>{sv.detalhe}</div>
              </div>
              {dash.isLoading
                ? <span style={{ fontSize: 11.5, color: 'var(--fg-3)' }}>verificando…</span>
                : <Badge tone={ok ? 'success' : 'danger'} dot>{ok ? 'online' : 'offline'}</Badge>}
            </div>
          );
        })}
      </Card>

      <Card padding={0}>
        <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--bd-1)', display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 12.5, fontWeight: 600 }}>Dead Letter Queue</span>
          <Badge tone={(dlq.data?.total ?? 0) > 0 ? 'danger' : 'success'}>{dlq.data?.total ?? 0} eventos</Badge>
        </div>
        {(dlq.data?.itens ?? []).length === 0 ? (
          <div style={{ padding: '14px 16px', fontSize: 12, color: 'var(--fg-3)' }}>
            Nenhum evento com falha definitiva — o barramento está saudável. 🎉
          </div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--bd-1)' }}>
                <th style={thStyle}>Quando</th>
                <th style={thStyle}>Fila</th>
                <th style={thStyle}>Evento</th>
                <th style={thStyle}>Erro</th>
              </tr>
            </thead>
            <tbody>
              {(dlq.data?.itens ?? []).map((it, i) => (
                <tr key={i} style={{ borderBottom: '1px solid var(--bd-1)' }}>
                  <td style={tdStyle}>{it.em ? new Date(it.em).toLocaleString('pt-BR') : '—'}</td>
                  <td style={tdStyle} className="mono">{it.filaOrigem ?? '—'}</td>
                  <td style={tdStyle} className="mono">{it.evento?.tipo ?? '—'}</td>
                  <td style={{ ...tdStyle, color: 'var(--danger)', fontSize: 11.5 }}>{it.erro ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
