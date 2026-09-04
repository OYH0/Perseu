import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { Badge, Button, Card, PageHeader } from '../../ui/primitives';
import { Icons } from '../../ui/icons';

interface Projeto {
  id: 'crm' | 'pdv' | 'mobile';
  nome: string;
  descricao: string;
  status: 'online' | 'offline' | 'desenvolvimento';
  versao: string | null;
  ultimoDeploy: string | null;
}

const REPO = 'https://github.com/OYH0/Perseu';
const PDV_WEB = import.meta.env['VITE_PDV_WEB_URL'] ?? 'http://localhost:5174';

const STATUS_BADGE: Record<Projeto['status'], { tone: 'success' | 'danger' | 'warning'; label: string }> = {
  online: { tone: 'success', label: 'Online' },
  offline: { tone: 'danger', label: 'Offline' },
  desenvolvimento: { tone: 'warning', label: 'Em Desenvolvimento' },
};

const ICONE: Record<Projeto['id'], keyof typeof Icons> = { crm: 'monitor', pdv: 'cart', mobile: 'smartphone' };

/** Projetos — visão arquitetural dos sistemas que compõem a plataforma (não operacional). */
export function ProjetosPlataforma() {
  const q = useQuery({
    queryKey: ['plataforma', 'projetos'],
    queryFn: async () => (await api.get<{ projetos: Projeto[] }>('/admin/plataforma/projetos')).data,
    retry: false,
    refetchInterval: 60_000,
  });

  const acoes = (p: Projeto) => {
    if (p.id === 'crm') {
      return (
        <>
          <Button size="sm" icon={<Icons.external size={12} />} onClick={() => window.open('/', '_blank', 'noopener')}>Abrir CRM</Button>
          <Button size="sm" variant="outline" icon={<Icons.book size={12} />} onClick={() => window.open('/api/docs', '_blank', 'noopener')}>Documentação</Button>
        </>
      );
    }
    if (p.id === 'pdv') {
      return (
        <>
          <Button size="sm" icon={<Icons.external size={12} />} onClick={() => window.open(PDV_WEB, '_blank', 'noopener')}>Abrir PDV</Button>
          <Button size="sm" variant="outline" icon={<Icons.book size={12} />} onClick={() => window.open(`${REPO}/tree/develop/apps/pdv-api`, '_blank', 'noopener')}>Documentação</Button>
        </>
      );
    }
    return (
      <>
        <Button size="sm" icon={<Icons.list size={12} />} onClick={() => window.open(`${REPO}/blob/develop/ARCHITECTURE_DECISIONS.md`, '_blank', 'noopener')}>Roadmap</Button>
        <Button size="sm" variant="outline" icon={<Icons.book size={12} />} onClick={() => window.open(`${REPO}/blob/develop/ARCHITECTURE_DECISIONS.md#adr-012`, '_blank', 'noopener')}>ADR-012</Button>
      </>
    );
  };

  return (
    <div>
      <PageHeader
        icon={<Icons.box size={18} />}
        title="Projetos"
        subtitle="Os sistemas que compõem a plataforma — visão arquitetural"
      />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 12 }}>
        {(q.data?.projetos ?? []).map((p) => {
          const IconC = Icons[ICONE[p.id]];
          const badge = STATUS_BADGE[p.status];
          return (
            <Card key={p.id}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
                <div style={{ width: 34, height: 34, borderRadius: 9, background: 'var(--accent-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <IconC size={17} color="var(--accent)" />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 15, fontWeight: 600 }}>{p.nome}</div>
                  <div style={{ fontSize: 13, color: 'var(--fg-3)' }}>{p.descricao}</div>
                </div>
                <Badge tone={badge.tone} dot>{badge.label}</Badge>
              </div>

              <div style={{ display: 'flex', gap: 16, fontSize: 13, color: 'var(--fg-3)', marginBottom: 12 }}>
                <span>Versão <b style={{ color: 'var(--fg-1)' }} className="mono">{p.versao ?? '—'}</b></span>
                <span>Último deploy <b style={{ color: 'var(--fg-1)' }}>{p.ultimoDeploy ? new Date(p.ultimoDeploy).toLocaleString('pt-BR') : '—'}</b></span>
              </div>

              <div style={{ display: 'flex', gap: 8 }}>{acoes(p)}</div>
            </Card>
          );
        })}
        {q.isLoading && (
          <Card><div style={{ color: 'var(--fg-3)', fontSize: 14 }}>Carregando…</div></Card>
        )}
      </div>
    </div>
  );
}
