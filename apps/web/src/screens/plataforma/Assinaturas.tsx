import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { Badge, Button, Card, PageHeader, thStyle, tdStyle } from '../../ui/primitives';
import { Modal } from '../../ui/Modal';
import { Icons } from '../../ui/icons';
import { type AssinaturasResp, type AssinaturaRow, type DashboardResp, STATUS_TONE, fmtLimite, fmtData, fmtPreco } from './types';

const STATUS = ['trial', 'ativo', 'inadimplente', 'suspenso', 'cortesia'] as const;

interface HistoricoItem { id: string; createdAt: string; usuarioEmail: string | null; descricao: string | null }

interface FormAssinatura {
  planoId: string;
  status: string;
  trialAte: string;       // yyyy-mm-dd ou ''
  proximaCobranca: string;
  expiraEm: string;
  observacoes: string;
}

/** Converte input date (yyyy-mm-dd) para ISO ao meio-dia — evita pulo de dia por fuso. */
const dataParaIso = (d: string) => (d ? new Date(`${d}T12:00:00`).toISOString() : null);
const isoParaData = (iso: string | null) => (iso ? iso.slice(0, 10) : '');

/** Assinaturas: plano/status/limites por grupo + gerenciamento completo (DEV). */
export function AssinaturasPlataforma({ focoGrupo, onConsumirFoco }: { focoGrupo: string | null; onConsumirFoco: () => void }) {
  const qc = useQueryClient();
  const [editando, setEditando] = useState<AssinaturaRow | null>(null);
  const [form, setForm] = useState<FormAssinatura | null>(null);

  const q = useQuery({
    queryKey: ['plataforma', 'assinaturas'],
    queryFn: async () => (await api.get<AssinaturasResp>('/admin/plataforma/assinaturas')).data,
    retry: false,
  });
  const dash = useQuery({
    queryKey: ['plataforma', 'dashboard'],
    queryFn: async () => (await api.get<DashboardResp>('/admin/plataforma/dashboard')).data,
    retry: false,
  });

  // Veio da tela de Grupos com um grupo em foco? Abre direto o gerenciamento.
  useEffect(() => {
    if (!focoGrupo || !q.data) return;
    const alvo = q.data.assinaturas.find((a) => a.grupoId === focoGrupo);
    if (alvo) abrirGerenciar(alvo);
    onConsumirFoco();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focoGrupo, q.data]);

  const historico = useQuery({
    queryKey: ['plataforma', 'assinatura-historico', editando?.grupoId],
    queryFn: async () => (await api.get<{ itens: HistoricoItem[] }>(`/admin/plataforma/assinaturas/${editando!.grupoId}/historico`)).data,
    enabled: !!editando,
    retry: false,
  });

  const salvar = useMutation({
    mutationFn: async (p: { grupoId: string; body: Record<string, unknown> }) =>
      (await api.put(`/admin/plataforma/assinaturas/${p.grupoId}`, p.body)).data,
    onSuccess: () => {
      setEditando(null);
      setForm(null);
      qc.invalidateQueries({ queryKey: ['plataforma'] });
    },
  });

  function abrirGerenciar(a: AssinaturaRow) {
    setEditando(a);
    setForm({
      planoId: a.planoId,
      status: a.status,
      trialAte: isoParaData(a.trialAte),
      proximaCobranca: isoParaData(a.proximaCobranca),
      expiraEm: isoParaData(a.expiraEm),
      observacoes: a.observacoes ?? '',
    });
  }

  function submeter() {
    if (!editando || !form) return;
    salvar.mutate({
      grupoId: editando.grupoId,
      body: {
        planoId: form.planoId,
        status: form.status,
        trialAte: dataParaIso(form.trialAte),
        proximaCobranca: dataParaIso(form.proximaCobranca),
        expiraEm: dataParaIso(form.expiraEm),
        observacoes: form.observacoes.trim() || null,
      },
    });
  }

  const linhas = q.data?.assinaturas ?? [];
  const planos = q.data?.planos ?? [];
  const dist = dash.data?.distribuicaoPorPlano ?? {};

  return (
    <div>
      <PageHeader
        icon={<Icons.creditCard size={18} />}
        title="Assinaturas"
        subtitle="Plano, status e limites de cada grupo — cobrança manual até o gateway entrar"
      />

      {/* Receita estimada + distribuição por plano */}
      <Card style={{ marginBottom: 14 }} padding={14}>
        <div style={{ display: 'flex', gap: 22, alignItems: 'center', flexWrap: 'wrap' }}>
          <div>
            <div style={{ fontSize: 10.5, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 500 }}>
              Receita mensal estimada
            </div>
            <div className="mono tabular" style={{ fontSize: 20, fontWeight: 600, color: 'var(--success)' }}>
              R$ {dash.data?.receitaMensalEstimada ?? 0}
            </div>
          </div>
          <div style={{ height: 30, width: 1, background: 'var(--bd-1)' }} />
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {Object.keys(dist).length === 0 && <span style={{ fontSize: 12, color: 'var(--fg-3)' }}>Sem grupos ainda</span>}
            {Object.entries(dist).map(([plano, n]) => (
              <Badge key={plano} tone="neutral">{plano}: {n}</Badge>
            ))}
          </div>
        </div>
      </Card>

      <Card padding={0}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ borderBottom: '1px solid var(--bd-1)' }}>
              <th style={thStyle}>Grupo</th>
              <th style={thStyle}>Plano</th>
              <th style={thStyle}>Status</th>
              <th style={thStyle}>Trial até</th>
              <th style={thStyle}>Próx. cobrança</th>
              <th style={thStyle}>Expira</th>
              <th style={thStyle}>Uso</th>
              <th style={{ ...thStyle, textAlign: 'right' }}>Ações</th>
            </tr>
          </thead>
          <tbody>
            {q.isLoading && <tr><td style={{ ...tdStyle, color: 'var(--fg-3)' }} colSpan={8}>Carregando…</td></tr>}
            {!q.isLoading && linhas.length === 0 && (
              <tr><td style={{ ...tdStyle, color: 'var(--fg-3)' }} colSpan={8}>Nenhuma assinatura — os grupos criados aparecem aqui.</td></tr>
            )}
            {linhas.map((a) => (
              <tr key={a.grupoId} style={{ borderBottom: '1px solid var(--bd-1)' }}>
                <td style={tdStyle}>
                  <div style={{ fontWeight: 600, color: 'var(--fg-0)' }}>{a.grupoNome}</div>
                  {a.observacoes && <div style={{ fontSize: 10.5, color: 'var(--fg-3)', maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={a.observacoes}>{a.observacoes}</div>}
                </td>
                <td style={tdStyle}>
                  <div>{a.planoNome}</div>
                  <div style={{ fontSize: 10.5, color: 'var(--fg-3)' }}>{fmtPreco(a.precoMensal)}</div>
                </td>
                <td style={tdStyle}>
                  <Badge tone={STATUS_TONE[a.statusEfetivo] ?? 'neutral'} dot>{a.statusEfetivo}</Badge>
                  {a.statusEfetivo !== a.status && <div style={{ fontSize: 10, color: 'var(--fg-3)', marginTop: 2 }}>cadastrado: {a.status}</div>}
                </td>
                <td style={tdStyle}>{fmtData(a.trialAte)}</td>
                <td style={tdStyle}>{fmtData(a.proximaCobranca)}</td>
                <td style={tdStyle}>{a.expiraEm ? fmtData(a.expiraEm) : 'Nunca'}</td>
                <td style={{ ...tdStyle, fontSize: 11 }}>
                  <span title="empresas">🏢 {fmtLimite(a.uso.empresas)}</span>{' · '}
                  <span title="tipos de estoque">📦 {fmtLimite(a.uso.tiposEstoque)}</span>
                </td>
                <td style={{ ...tdStyle, textAlign: 'right' }}>
                  <Button size="sm" onClick={() => abrirGerenciar(a)}>Gerenciar</Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      {/* Modal gerenciar assinatura */}
      <Modal
        open={!!editando && !!form}
        onClose={() => { setEditando(null); setForm(null); }}
        title={`Assinatura — ${editando?.grupoNome ?? ''}`}
        subtitle="Alterações são auditadas e aplicadas na hora"
        width={560}
        footer={
          <>
            <Button onClick={() => { setEditando(null); setForm(null); }}>Cancelar</Button>
            <Button variant="primary" onClick={submeter} disabled={salvar.isPending}>
              {salvar.isPending ? 'Salvando…' : 'Salvar alterações'}
            </Button>
          </>
        }
      >
        {editando && form && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {/* Atalhos de cortesia */}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {form.status !== 'cortesia' ? (
                <Button
                  size="sm"
                  variant="success"
                  icon={<Icons.star size={12} />}
                  onClick={() => setForm({ ...form, status: 'cortesia', expiraEm: '' })}
                  title="Acesso completo, sem cobrança — clientes beta, parceiros, testes internos"
                >
                  Ativar cortesia
                </Button>
              ) : (
                <Button size="sm" onClick={() => setForm({ ...form, status: 'ativo' })}>
                  Encerrar cortesia
                </Button>
              )}
              {editando.liberadoPor && (
                <span style={{ fontSize: 11, color: 'var(--fg-3)', alignSelf: 'center' }}>
                  última alteração por {editando.liberadoPor}
                </span>
              )}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <Campo label="Plano">
                <select value={form.planoId} onChange={(e) => setForm({ ...form, planoId: e.target.value })} style={selectStyle}>
                  {planos.map((p) => (
                    <option key={p.id} value={p.id}>{p.nome}{p.precoMensal != null ? ` — R$ ${p.precoMensal}/mês` : ' — sob consulta'}</option>
                  ))}
                </select>
              </Campo>
              <Campo label="Status">
                <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} style={selectStyle}>
                  {STATUS.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </Campo>
              <Campo label="Trial até">
                <input type="date" value={form.trialAte} onChange={(e) => setForm({ ...form, trialAte: e.target.value })} style={selectStyle} />
              </Campo>
              <Campo label="Próxima cobrança">
                <input type="date" value={form.proximaCobranca} onChange={(e) => setForm({ ...form, proximaCobranca: e.target.value })} style={selectStyle} />
              </Campo>
              <Campo label="Expira em (vazio = nunca)">
                <input type="date" value={form.expiraEm} onChange={(e) => setForm({ ...form, expiraEm: e.target.value })} style={selectStyle} />
              </Campo>
            </div>

            <Campo label="Observações (negociação, contexto da cortesia…)">
              <textarea
                value={form.observacoes}
                onChange={(e) => setForm({ ...form, observacoes: e.target.value })}
                rows={3}
                maxLength={2000}
                style={{ ...selectStyle, resize: 'vertical', fontFamily: 'inherit' }}
              />
            </Campo>

            {/* Uso vs limites */}
            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 11.5, color: 'var(--fg-3)', padding: '8px 10px', background: 'var(--bg-0)', border: '1px solid var(--bd-1)', borderRadius: 7 }}>
              <span>Empresas <b style={{ color: 'var(--fg-1)' }}>{fmtLimite(editando.uso.empresas)}</b></span>
              <span>Tipos estoque <b style={{ color: 'var(--fg-1)' }}>{fmtLimite(editando.uso.tiposEstoque)}</b></span>
              <span>Usuários CRM <b style={{ color: 'var(--fg-1)' }}>{fmtLimite(editando.uso.usuariosCrm)}</b></span>
              <span>Operadores PDV <b style={{ color: 'var(--fg-1)' }}>{fmtLimite(editando.uso.operadoresPdv)}</b></span>
            </div>

            {/* Histórico de alterações */}
            <div>
              <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 6 }}>
                Histórico de alterações
              </div>
              {historico.isLoading && <div style={{ fontSize: 12, color: 'var(--fg-3)' }}>Carregando…</div>}
              {!historico.isLoading && (historico.data?.itens ?? []).length === 0 && (
                <div style={{ fontSize: 12, color: 'var(--fg-3)' }}>Nenhuma alteração registrada ainda.</div>
              )}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 160, overflowY: 'auto' }}>
                {(historico.data?.itens ?? []).map((h) => (
                  <div key={h.id} style={{ fontSize: 11.5, padding: '6px 8px', background: 'var(--bg-0)', border: '1px solid var(--bd-1)', borderRadius: 6 }}>
                    <span style={{ color: 'var(--fg-3)' }}>{new Date(h.createdAt).toLocaleString('pt-BR')}</span>
                    {h.usuarioEmail && <span style={{ color: 'var(--fg-3)' }}> · {h.usuarioEmail}</span>}
                    <div style={{ color: 'var(--fg-1)', marginTop: 2 }}>{h.descricao}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

function Campo({ label, children, style }: { label: string; children: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 5, ...style }}>
      <label style={{ fontSize: 11, color: 'var(--fg-3)', fontWeight: 600 }}>{label}</label>
      {children}
    </div>
  );
}
const selectStyle = { width: '100%', padding: '8px 10px', borderRadius: 7, border: '1px solid var(--bd-1)', background: 'var(--bg-0)', color: 'var(--fg-0)', fontSize: 12.5 } as const;
