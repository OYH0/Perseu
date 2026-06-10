import { useState, Fragment } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Badge, Card, Select, tdStyle, thStyle } from '../../ui/primitives';
import { Icons } from '../../ui/icons';
import { api, type Paginated } from '../../lib/api';
import { useAuth } from '../../auth/AuthContext';

interface AuditRow {
  id: string;
  usuarioEmail: string | null;
  empresaId: string | null;
  acao: string;
  modulo: string;
  entidadeId: string | null;
  descricao: string | null;
  antes: unknown;
  depois: unknown;
  ip: string | null;
  createdAt: string;
}

const ACAO_TONE: Record<string, 'success' | 'info' | 'danger' | 'warning' | 'neutral' | 'accent'> = {
  create: 'success', update: 'info', delete: 'danger',
  approve: 'success', reject: 'danger', login: 'neutral', logout: 'neutral',
};
const ACAO_LABEL: Record<string, string> = {
  create: 'Criou', update: 'Editou', delete: 'Excluiu',
  approve: 'Aprovou', reject: 'Recusou', login: 'Entrou', logout: 'Saiu',
};

export function AuditoriaTab() {
  const { empresaSelecionada } = useAuth();
  const [modulo, setModulo] = useState('Todos');
  const [acao, setAcao] = useState('Todas');
  const [expandido, setExpandido] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'auditoria', empresaSelecionada?.id, modulo, acao],
    queryFn: async () =>
      (
        await api.get<Paginated<AuditRow>>('/admin/auditoria', {
          params: {
            empresaId: empresaSelecionada?.id,
            modulo: modulo !== 'Todos' ? modulo : undefined,
            acao: acao !== 'Todas' ? acao : undefined,
            pageSize: 100,
          },
        })
      ).data,
  });

  const rows = data?.data ?? [];

  return (
    <div>
      <div style={{ display: 'flex', gap: 10, marginBottom: 12, alignItems: 'center' }}>
        <Badge tone="info">{data?.total ?? 0} registros</Badge>
        <div style={{ flex: 1 }} />
        <Select
          value={modulo}
          options={['Todos', 'auth', 'despesa', 'receita', 'estoque-ajuste', 'empresa', 'usuario']}
          onChange={setModulo}
          style={{ width: 160 }}
        />
        <Select
          value={acao}
          options={['Todas', 'create', 'update', 'delete', 'approve', 'reject', 'login', 'logout']}
          onChange={setAcao}
          style={{ width: 130 }}
        />
      </div>

      {isLoading && <Empty texto="Carregando…" />}
      {data && rows.length === 0 && <Empty texto="Nenhum registro de auditoria com esses filtros." />}

      {rows.length > 0 && (
        <Card padding={0}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
            <thead>
              <tr style={{ background: 'var(--bg-0)', borderBottom: '1px solid var(--bd-1)' }}>
                <th style={thStyle}>Quando</th>
                <th style={thStyle}>Usuário</th>
                <th style={thStyle}>Ação</th>
                <th style={thStyle}>Módulo</th>
                <th style={thStyle}>Descrição</th>
                <th style={thStyle}>IP</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Detalhe</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <Fragment key={r.id}>
                  <tr style={{ borderBottom: i < rows.length - 1 ? '1px solid var(--bd-1)' : 'none' }}>
                    <td style={tdStyle}>
                      <span className="mono" style={{ color: 'var(--fg-3)' }}>
                        {new Date(r.createdAt).toLocaleString('pt-BR')}
                      </span>
                    </td>
                    <td style={tdStyle}>{r.usuarioEmail ?? '—'}</td>
                    <td style={tdStyle}>
                      <Badge tone={ACAO_TONE[r.acao] ?? 'neutral'} dot>{ACAO_LABEL[r.acao] ?? r.acao}</Badge>
                    </td>
                    <td style={tdStyle}><Badge tone="neutral">{r.modulo}</Badge></td>
                    <td style={{ ...tdStyle, color: 'var(--fg-1)' }}>{r.descricao ?? '—'}</td>
                    <td style={tdStyle}><span className="mono" style={{ color: 'var(--fg-3)' }}>{r.ip ?? '—'}</span></td>
                    <td style={{ ...tdStyle, textAlign: 'right' }}>
                      {(r.antes || r.depois) ? (
                        <button
                          onClick={() => setExpandido(expandido === r.id ? null : r.id)}
                          style={{ background: 'transparent', border: 'none', color: 'var(--accent)', cursor: 'pointer', fontSize: 11.5 }}
                        >
                          {expandido === r.id ? 'Ocultar' : 'Ver'}
                        </button>
                      ) : '—'}
                    </td>
                  </tr>
                  {expandido === r.id && (
                    <tr>
                      <td colSpan={7} style={{ padding: 12, background: 'var(--bg-0)', borderBottom: '1px solid var(--bd-1)' }}>
                        <div style={{ display: 'flex', gap: 16 }}>
                          <DiffBox titulo="Antes" dados={r.antes} />
                          <DiffBox titulo="Depois" dados={r.depois} />
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}

function DiffBox({ titulo, dados }: { titulo: string; dados: unknown }) {
  if (!dados) return null;
  return (
    <div style={{ flex: 1, minWidth: 0 }}>
      <div style={{ fontSize: 10.5, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 4 }}>{titulo}</div>
      <pre style={{ margin: 0, fontSize: 11, color: 'var(--fg-1)', background: 'var(--bg-1)', border: '1px solid var(--bd-1)', borderRadius: 6, padding: 10, overflowX: 'auto', maxHeight: 220 }}>
        {JSON.stringify(dados, null, 2)}
      </pre>
    </div>
  );
}

function Empty({ texto }: { texto: string }) {
  return (
    <Card padding={48}>
      <div style={{ textAlign: 'center', color: 'var(--fg-3)', fontSize: 12 }}>
        <Icons.shield size={22} style={{ opacity: 0.4, marginBottom: 8 }} />
        <div>{texto}</div>
      </div>
    </Card>
  );
}
