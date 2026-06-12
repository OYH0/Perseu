import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { Badge, Card, Input, PageHeader, thStyle, tdStyle } from '../../ui/primitives';
import { Icons } from '../../ui/icons';

interface AuditItem {
  id: string;
  createdAt: string;
  usuarioEmail: string | null;
  acao: string;
  modulo: string;
  descricao: string | null;
}

const ACAO_TONE: Record<string, 'success' | 'info' | 'danger' | 'warning' | 'neutral'> = {
  create: 'success', update: 'info', delete: 'danger', login: 'neutral', logout: 'neutral',
  approve: 'success', reject: 'danger',
};

/** Auditoria GLOBAL da plataforma — últimos eventos de todos os grupos. */
export function AuditoriaPlataforma() {
  const [busca, setBusca] = useState('');
  const q = useQuery({
    queryKey: ['plataforma', 'auditoria'],
    queryFn: async () => (await api.get<{ itens: AuditItem[] }>('/admin/plataforma/auditoria')).data,
    retry: false,
  });

  const filtro = busca.trim().toLowerCase();
  const itens = (q.data?.itens ?? []).filter((i) =>
    !filtro ||
    (i.descricao ?? '').toLowerCase().includes(filtro) ||
    (i.usuarioEmail ?? '').toLowerCase().includes(filtro) ||
    i.modulo.toLowerCase().includes(filtro),
  );

  return (
    <div>
      <PageHeader
        icon={<Icons.list size={18} />}
        title="Auditoria"
        subtitle="Trilha global de ações — todos os grupos, últimos 100 eventos"
        actions={
          <Input
            icon={<Icons.search size={13} />}
            placeholder="Filtrar por usuário, módulo, descrição…"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            style={{ width: 280 }}
          />
        }
      />

      <Card padding={0}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ borderBottom: '1px solid var(--bd-1)' }}>
              <th style={thStyle}>Quando</th>
              <th style={thStyle}>Usuário</th>
              <th style={thStyle}>Ação</th>
              <th style={thStyle}>Módulo</th>
              <th style={thStyle}>Descrição</th>
            </tr>
          </thead>
          <tbody>
            {q.isLoading && <tr><td style={{ ...tdStyle, color: 'var(--fg-3)' }} colSpan={5}>Carregando…</td></tr>}
            {!q.isLoading && itens.length === 0 && (
              <tr><td style={{ ...tdStyle, color: 'var(--fg-3)' }} colSpan={5}>Nenhum evento {filtro ? 'para esse filtro' : 'registrado ainda'}.</td></tr>
            )}
            {itens.map((i) => (
              <tr key={i.id} style={{ borderBottom: '1px solid var(--bd-1)' }}>
                <td style={{ ...tdStyle, whiteSpace: 'nowrap' }}>{new Date(i.createdAt).toLocaleString('pt-BR')}</td>
                <td style={tdStyle}>{i.usuarioEmail ?? '—'}</td>
                <td style={tdStyle}><Badge tone={ACAO_TONE[i.acao] ?? 'neutral'}>{i.acao}</Badge></td>
                <td style={tdStyle} className="mono">{i.modulo}</td>
                <td style={{ ...tdStyle, maxWidth: 420 }}>{i.descricao ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
