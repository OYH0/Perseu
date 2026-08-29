import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Avatar, Badge, Button, Card, KPI, PageHeader, tdStyle, thStyle } from '../ui/primitives';
import { Modal } from '../ui/Modal';
import { Icons } from '../ui/icons';
import { api } from '../lib/api';
import { useAuth } from '../auth/AuthContext';
import { Navigate } from 'react-router-dom';
import { ConviteForm, type ConviteFormValues } from './admin/ConviteForm';
import { BrandingTab } from './admin/personalizar/BrandingTab';
import { EstruturaTab } from './admin/personalizar/EstruturaTab';
import { AuditoriaTab } from './admin/AuditoriaTab';
import { OperadoresTab } from './admin/OperadoresTab';

// "Grupos" saiu daqui: é função de PLATAFORMA (🌎 /plataforma, só DEV) — ADR-013.
type AbaMaster = 'visao' | 'operadores' | 'estrutura' | 'branding' | 'auditoria';

interface UsuarioAdmin {
  id: string;
  nome: string;
  email: string;
  ultimoLoginEm: string | null;
  twoFactorEnabled: boolean;
  empresas: { id: string; nome: string; papel: 'master' | 'admin' | 'staff'; permissoes: unknown }[];
}

interface EstruturaResp {
  empresas: { id: string; nome: string; cnpj: string | null; unidades: { id: string; nome: string; codigo: string; cidade: string }[]; usuariosCount: number }[];
  modulos: string[];
  kpis: {
    totalUsuarios: number;
    ativos30d: number;
    masters: number;
    convitesAbertos: number;
  };
}

interface ConvitePendente { id: string; email: string; papel: string; expiresAt: string }

const PAPEL_TONE: Record<string, 'warning' | 'info' | 'neutral'> = {
  master: 'warning',
  admin: 'info',
  staff: 'neutral',
};

export function PainelMaster() {
  const { usuario } = useAuth();
  const podeAcessar = !!usuario && usuario.papel === 'master';

  const qc = useQueryClient();
  const [aba, setAba] = useState<AbaMaster>('visao');
  const [convidar, setConvidar] = useState(false);
  const [conviteEnviado, setConviteEnviado] = useState<{ email: string; link: string } | null>(null);

  const usuariosQuery = useQuery({
    queryKey: ['admin', 'usuarios'],
    queryFn: async () => (await api.get<UsuarioAdmin[]>('/admin/usuarios')).data,
    enabled: podeAcessar,
  });

  const criarConvite = useMutation({
    mutationFn: async (v: ConviteFormValues) => {
      const permissoes =
        v.papel === 'admin'
          ? [{ modulo: '*', acoes: ['visualizar', 'criar', 'editar', 'excluir', 'exportar'] }]
          : v.modulos.map((m) => ({ modulo: m, acoes: ['visualizar', 'criar', 'editar'] }));
      return (
        await api.post<{ email: string; link: string }>('/convites', {
          email: v.email,
          papel: v.papel,
          empresaId: v.empresaId,
          permissoes,
        })
      ).data;
    },
    onSuccess: (data) => {
      setConvidar(false);
      setConviteEnviado({ email: data.email, link: data.link });
      qc.invalidateQueries({ queryKey: ['admin'] });
    },
    onError: (err) => {
      const e = err as { response?: { data?: { error?: string } } };
      alert(e.response?.data?.error ?? 'Erro ao criar convite');
    },
  });

  const estruturaQuery = useQuery({
    queryKey: ['admin', 'estrutura'],
    queryFn: async () => (await api.get<EstruturaResp>('/admin/estrutura')).data,
    enabled: podeAcessar,
  });

  const convitesQuery = useQuery({
    queryKey: ['admin', 'convites'],
    queryFn: async () => (await api.get<ConvitePendente[]>('/convites')).data,
    enabled: podeAcessar,
  });
  const cancelarConvite = useMutation({
    mutationFn: async (id: string) => (await api.delete(`/convites/${id}`)).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin'] }), // refaz usuários/estrutura(KPI)/convites
    onError: (err) => { const e = err as { response?: { data?: { error?: string } } }; alert(e.response?.data?.error ?? 'Erro ao cancelar convite'); },
  });

  // §19.1: bloqueado para staff — após todos os hooks
  if (!podeAcessar) {
    return <Navigate to="/" replace />;
  }

  const usuarios = usuariosQuery.data ?? [];
  const convites = convitesQuery.data ?? [];
  const k = estruturaQuery.data?.kpis;

  return (
    <div className="fade-in">
      <PageHeader
        icon={<Icons.shield size={19} />}
        title="Administração do Grupo"
        subtitle="Usuários, operadores, estrutura e identidade do seu grupo"
        actions={
          aba === 'visao' ? (
            <Button icon={<Icons.plus size={13} />} variant="primary" onClick={() => setConvidar(true)}>
              Convidar usuário
            </Button>
          ) : undefined
        }
      />

      <MasterTabs aba={aba} onChange={setAba} />

      {aba === 'operadores' && <OperadoresTab />}
      {aba === 'estrutura' && <EstruturaTab />}
      {aba === 'branding' && <BrandingTab />}
      {aba === 'auditoria' && <AuditoriaTab />}

      {aba === 'visao' && <>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, marginBottom: 12 }}>
        <KPI label="Total usuários" value={k?.totalUsuarios ?? '—'} sub="cadastrados" icon={<Icons.users size={13} />} tone="info" />
        <KPI label="Masters" value={k?.masters ?? '—'} sub="acesso total" icon={<Icons.crown size={13} />} tone="warning" />
        <KPI label="Convites abertos" value={k?.convitesAbertos ?? '—'} sub="aguardando aceite" icon={<Icons.calendar size={13} />} tone="accent" />
        <KPI label="Ativos 30d" value={k?.ativos30d ?? '—'} sub="login recente" icon={<Icons.check size={13} />} tone="success" />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 280px', gap: 10 }}>
        <Card padding={0}>
          <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--bd-1)' }}>
            <div style={{ fontSize: 15, fontWeight: 600 }}>Usuários</div>
            <div style={{ fontSize: 13, color: 'var(--fg-3)' }}>{usuarios.length} cadastrados</div>
          </div>
          {usuariosQuery.isLoading && (
            <div style={{ padding: 48, textAlign: 'center', color: 'var(--fg-3)', fontSize: 14 }}>Carregando…</div>
          )}
          {usuariosQuery.data && usuarios.length === 0 && (
            <div style={{ padding: 48, textAlign: 'center', color: 'var(--fg-3)', fontSize: 14 }}>Nenhum usuário.</div>
          )}
          {usuarios.length > 0 && (
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
              <thead>
                <tr style={{ background: 'var(--bg-0)', borderBottom: '1px solid var(--bd-1)' }}>
                  <th style={thStyle}>Usuário</th>
                  <th style={thStyle}>Empresas</th>
                  <th style={thStyle}>Papel</th>
                  <th style={thStyle}>Último login</th>
                  <th style={thStyle}>2FA</th>
                  <th style={{ ...thStyle, textAlign: 'right' }}>Ações</th>
                </tr>
              </thead>
              <tbody>
                {usuarios.map((u, i) => {
                  const papelPrincipal = (u.empresas[0]?.papel ?? 'staff') as 'master' | 'admin' | 'staff';
                  return (
                    <tr
                      key={u.id}
                      style={{ borderBottom: i < usuarios.length - 1 ? '1px solid var(--bd-1)' : 'none' }}
                    >
                      <td style={tdStyle}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                          <Avatar name={u.nome} size={28} role={papelPrincipal} />
                          <div>
                            <div style={{ fontSize: 14, fontWeight: 500 }}>{u.nome}</div>
                            <div style={{ fontSize: 13, color: 'var(--fg-3)' }}>{u.email}</div>
                          </div>
                        </div>
                      </td>
                      <td style={tdStyle}>
                        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                          {u.empresas.length === 0 && <span style={{ color: 'var(--fg-3)' }}>—</span>}
                          {u.empresas.slice(0, 3).map((e) => (
                            <Badge key={e.id} tone="info">
                              {e.nome}
                            </Badge>
                          ))}
                          {u.empresas.length > 3 && (
                            <span style={{ fontSize: 13, color: 'var(--fg-3)' }}>
                              +{u.empresas.length - 3}
                            </span>
                          )}
                        </div>
                      </td>
                      <td style={tdStyle}>
                        <Badge tone={PAPEL_TONE[papelPrincipal]}>{papelPrincipal}</Badge>
                      </td>
                      <td style={tdStyle}>
                        <span className="mono" style={{ color: 'var(--fg-3)', fontSize: 13 }}>
                          {u.ultimoLoginEm ? new Date(u.ultimoLoginEm).toLocaleDateString('pt-BR') : '—'}
                        </span>
                      </td>
                      <td style={tdStyle}>
                        {u.twoFactorEnabled ? (
                          <Badge tone="success" dot>
                            ON
                          </Badge>
                        ) : (
                          <Badge tone="neutral">OFF</Badge>
                        )}
                      </td>
                      <td style={{ ...tdStyle, textAlign: 'right' }}>
                        {/* Editar dados do usuário não tem rota; o que existe é
                            ajustar permissões, em Configurações › Usuários. */}
                        <Button variant="ghost" size="iconSm" disabled title="Edição de usuário fica em Configurações › Usuários">
                          <Icons.edit size={12} />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </Card>

        <Card padding={0}>
          <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--bd-1)' }}>
            <div style={{ fontSize: 15, fontWeight: 600 }}>Estrutura do grupo</div>
            <div style={{ fontSize: 13, color: 'var(--fg-3)' }}>Empresas, unidades e módulos</div>
          </div>
          <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 16 }}>
            <Secao label="Empresas">
              {(estruturaQuery.data?.empresas ?? []).map((e) => (
                <Badge key={e.id} tone="info">
                  {e.nome}
                </Badge>
              ))}
            </Secao>
            <Secao label="Unidades">
              {(estruturaQuery.data?.empresas ?? [])
                .flatMap((e) => e.unidades.map((u) => ({ ...u, empresa: e.nome })))
                .map((u) => (
                  <Badge key={u.id} tone="success">
                    {u.codigo} · {u.cidade}
                  </Badge>
                ))}
            </Secao>
            <Secao label="Módulos">
              {(estruturaQuery.data?.modulos ?? []).map((m) => (
                <Badge key={m} tone="accent">
                  {m}
                </Badge>
              ))}
            </Secao>
            <Secao label="Plano">
              <Badge tone="warning">
                <Icons.crown size={10} /> Enterprise
              </Badge>
            </Secao>
          </div>
        </Card>
      </div>

      {convites.length > 0 && (
        <Card padding={0} style={{ marginTop: 10 }}>
          <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--bd-1)' }}>
            <div style={{ fontSize: 15, fontWeight: 600 }}>Convites pendentes</div>
            <div style={{ fontSize: 13, color: 'var(--fg-3)' }}>{convites.length} aguardando aceite</div>
          </div>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
            <thead>
              <tr style={{ background: 'var(--bg-0)', borderBottom: '1px solid var(--bd-1)' }}>
                <th style={thStyle}>E-mail</th>
                <th style={thStyle}>Papel</th>
                <th style={thStyle}>Expira</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Ações</th>
              </tr>
            </thead>
            <tbody>
              {convites.map((c, i) => (
                <tr key={c.id} style={{ borderBottom: i < convites.length - 1 ? '1px solid var(--bd-1)' : 'none' }}>
                  <td style={tdStyle}>{c.email}</td>
                  <td style={tdStyle}><Badge tone={PAPEL_TONE[c.papel] ?? 'neutral'}>{c.papel}</Badge></td>
                  <td style={tdStyle}><span className="mono" style={{ color: 'var(--fg-3)', fontSize: 13 }}>{new Date(c.expiresAt).toLocaleDateString('pt-BR')}</span></td>
                  <td style={{ ...tdStyle, textAlign: 'right' }}>
                    <Button variant="ghost" onClick={() => { if (window.confirm(`Cancelar o convite de ${c.email}?`)) cancelarConvite.mutate(c.id); }} disabled={cancelarConvite.isPending} style={{ color: 'var(--danger)' }}>
                      Cancelar
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      </>}

      <Modal open={convidar} onClose={() => setConvidar(false)} title="Convidar usuário" subtitle="Enviar link de ativação (válido por 48h)">
        <ConviteForm
          empresas={usuario.empresas}
          papelDeQuemConvida={usuario.papel}
          onCancel={() => setConvidar(false)}
          submitting={criarConvite.isPending}
          onSubmit={async (v) => {
            await criarConvite.mutateAsync(v);
          }}
        />
      </Modal>

      <Modal
        open={!!conviteEnviado}
        onClose={() => setConviteEnviado(null)}
        title="Convite criado"
        subtitle={conviteEnviado?.email}
        footer={
          <Button variant="primary" onClick={() => setConviteEnviado(null)}>
            Fechar
          </Button>
        }
      >
        <div style={{ fontSize: 14, color: 'var(--fg-1)', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <p style={{ margin: 0 }}>
            O link de ativação foi gerado e é válido por 48 horas. Em produção, ele será enviado por e-mail automaticamente.
          </p>
          <div
            style={{
              padding: 10,
              background: 'var(--bg-2)',
              borderRadius: 6,
              fontFamily: "'Geist Mono', monospace",
              fontSize: 13,
              wordBreak: 'break-all',
              color: 'var(--fg-1)',
            }}
          >
            {conviteEnviado?.link}
          </div>
          <Button
            size="sm"
            variant="default"
            onClick={() => {
              if (conviteEnviado?.link) {
                void navigator.clipboard?.writeText(conviteEnviado.link);
              }
            }}
          >
            Copiar link
          </Button>
        </div>
      </Modal>
    </div>
  );
}

function MasterTabs({ aba, onChange }: { aba: AbaMaster; onChange: (a: AbaMaster) => void }) {
  const items: { id: AbaMaster; label: string; icon: keyof typeof Icons }[] = [
    { id: 'visao', label: 'Visão geral', icon: 'shield' },
    { id: 'operadores', label: 'Operadores PDV', icon: 'users' },
    { id: 'estrutura', label: 'Estrutura', icon: 'building' },
    { id: 'branding', label: 'Identidade', icon: 'flame' },
    { id: 'auditoria', label: 'Auditoria', icon: 'eye' },
  ];
  return (
    <div
      style={{
        display: 'inline-flex',
        flexWrap: 'wrap', // celular: quebra em vez de esconder as últimas abas
        maxWidth: '100%',
        padding: 3,
        gap: 2,
        background: 'var(--bg-1)',
        border: '1px solid var(--bd-1)',
        borderRadius: 6,
        marginBottom: 14,
      }}
    >
      {items.map((it) => {
        const active = it.id === aba;
        const IconC = Icons[it.icon];
        return (
          <button
            key={it.id}
            onClick={() => onChange(it.id)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              height: 28,
              padding: '0 12px',
              fontSize: 14,
              border: 'none',
              borderRadius: 4,
              background: active ? 'var(--bg-3)' : 'transparent',
              color: active ? 'var(--fg-0)' : 'var(--fg-2)',
              fontWeight: active ? 500 : 400,
              cursor: 'pointer',
            }}
          >
            <IconC size={12} />
            {it.label}
          </button>
        );
      })}
    </div>
  );
}

function Secao({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div
        style={{
          fontSize: 12,
          fontWeight: 600,
          color: 'var(--fg-3)',
          textTransform: 'uppercase',
          letterSpacing: '0.05em',
          marginBottom: 6,
        }}
      >
        {label}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>{children}</div>
    </div>
  );
}
