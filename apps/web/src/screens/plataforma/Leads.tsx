import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { Badge, Card, PageHeader, thStyle, tdStyle } from '../../ui/primitives';
import { Icons } from '../../ui/icons';

interface Lead {
  id: string;
  nome: string;
  empresa: string;
  telefone: string;
  email: string;
  origem: string;
  criadoEm: string;
}

/** Leads da landing page (#67) — interessados em virar clientes da plataforma. */
export function LeadsPlataforma() {
  const q = useQuery({
    queryKey: ['plataforma', 'leads'],
    queryFn: async () => (await api.get<{ itens: Lead[]; total: number }>('/admin/plataforma/leads')).data,
    retry: false,
    refetchInterval: 60_000,
  });
  const itens = q.data?.itens ?? [];

  return (
    <div>
      <PageHeader
        icon={<Icons.trending size={18} />}
        title="Leads"
        subtitle={`Demonstrações solicitadas pela landing page — ${q.data?.total ?? 0} no total`}
      />

      <Card padding={0}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ borderBottom: '1px solid var(--bd-1)' }}>
              <th style={thStyle}>Quando</th>
              <th style={thStyle}>Nome</th>
              <th style={thStyle}>Empresa</th>
              <th style={thStyle}>Telefone</th>
              <th style={thStyle}>E-mail</th>
              <th style={thStyle}>Origem</th>
            </tr>
          </thead>
          <tbody>
            {q.isLoading && <tr><td style={{ ...tdStyle, color: 'var(--fg-3)' }} colSpan={6}>Carregando…</td></tr>}
            {!q.isLoading && itens.length === 0 && (
              <tr><td style={{ ...tdStyle, color: 'var(--fg-3)' }} colSpan={6}>Nenhum lead ainda — divulgue a landing page. 🚀</td></tr>
            )}
            {itens.map((l) => (
              <tr key={l.id} style={{ borderBottom: '1px solid var(--bd-1)' }}>
                <td style={{ ...tdStyle, whiteSpace: 'nowrap' }}>{new Date(l.criadoEm).toLocaleString('pt-BR')}</td>
                <td style={{ ...tdStyle, fontWeight: 600, color: 'var(--fg-0)' }}>{l.nome}</td>
                <td style={tdStyle}>{l.empresa}</td>
                <td style={tdStyle} className="mono">{l.telefone}</td>
                <td style={tdStyle}><a href={`mailto:${l.email}`} style={{ color: 'var(--accent)' }}>{l.email}</a></td>
                <td style={tdStyle}><Badge tone="info">{l.origem}</Badge></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
