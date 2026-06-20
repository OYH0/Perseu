import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { Badge, Button, Card, Input, PageHeader, Select, tdStyle, thStyle } from '../ui/primitives';
import { Modal, ConfirmDialog } from '../ui/Modal';
import { Icons } from '../ui/icons';
import { formatarMoeda } from '@churrascaria/shared';
import { useAuth } from '../auth/AuthContext';
import { useCategorias } from '../grupo/useCategorias';

interface RecorrenciaRow {
  id: string;
  tipo: 'despesa' | 'receita';
  descricao: string;
  categoria: string;
  valor: number;
  diaVencimento: number;
  ativa: boolean;
  proximaGeracao: string;
  ultimaGeracao: string | null;
}

export function Recorrencias() {
  const { empresaSelecionada, podeAcao } = useAuth();
  const empresaId = empresaSelecionada?.id ?? '';
  const qc = useQueryClient();
  const [novo, setNovo] = useState(false);
  const [excluir, setExcluir] = useState<RecorrenciaRow | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const listQuery = useQuery({
    queryKey: ['recorrencias', empresaId],
    queryFn: async () => (await api.get<RecorrenciaRow[]>('/recorrencias', { params: { empresaId } })).data,
    enabled: !!empresaId,
    retry: false,
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['recorrencias'] });
    qc.invalidateQueries({ queryKey: ['despesas'] });
    qc.invalidateQueries({ queryKey: ['receitas'] });
  };

  const criar = useMutation({
    mutationFn: async (v: NovaRecorrencia) => (await api.post('/recorrencias', { empresaId, ...v })).data,
    onSuccess: () => { setNovo(false); invalidate(); setFeedback('Recorrência criada'); },
    onError: (e: unknown) => alert((e as { response?: { data?: { error?: string } } }).response?.data?.error ?? 'Erro'),
  });

  const alternar = useMutation({
    mutationFn: async ({ id, ativa }: { id: string; ativa: boolean }) => (await api.put(`/recorrencias/${id}`, { ativa })).data,
    onSuccess: invalidate,
  });

  const remover = useMutation({
    mutationFn: async (id: string) => (await api.delete(`/recorrencias/${id}`)).data,
    onSuccess: () => { setExcluir(null); invalidate(); setFeedback('Recorrência excluída'); },
  });

  const rodarAgora = useMutation({
    mutationFn: async () => (await api.post('/recorrencias/rodar-agora', {})).data,
    onSuccess: (r: { gerados: number }) => { invalidate(); setFeedback(`Geração executada: ${r.gerados} lançamento(s) criado(s)`); },
    onError: (e: unknown) => alert((e as { response?: { data?: { error?: string } } }).response?.data?.error ?? 'Erro'),
  });

  const recs = listQuery.data ?? [];

  return (
    <div className="fade-in">
      <PageHeader
        icon={<Icons.calendar size={19} />}
        title="Recorrências"
        subtitle="Despesas e receitas fixas lançadas automaticamente todo mês"
        actions={
          <>
            <Button icon={<Icons.calendar size={13} />} onClick={() => rodarAgora.mutate()} disabled={rodarAgora.isPending}>
              Gerar agora
            </Button>
            <Button icon={<Icons.plus size={13} />} variant="primary" onClick={() => setNovo(true)}>Nova recorrência</Button>
          </>
        }
      />

      {feedback && (
        <div style={{ marginBottom: 12, padding: '10px 14px', background: 'var(--success-soft)', color: 'var(--success)', borderRadius: 6, fontSize: 12.5, display: 'flex', alignItems: 'center', gap: 10 }}>
          <Icons.check size={14} /><span style={{ flex: 1 }}>{feedback}</span>
          <Button variant="ghost" size="iconSm" onClick={() => setFeedback(null)}><Icons.x size={12} /></Button>
        </div>
      )}

      <Card padding={0}>
        {listQuery.isLoading && <Empty texto="Carregando…" />}
        {listQuery.data && recs.length === 0 && <Empty texto="Nenhuma recorrência. Cadastre aluguel, energia, salários e o sistema lança sozinho todo mês." />}
        {recs.length > 0 && (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
            <thead>
              <tr style={{ background: 'var(--bg-0)', borderBottom: '1px solid var(--bd-1)' }}>
                <th style={thStyle}>Descrição</th>
                <th style={thStyle}>Tipo</th>
                <th style={thStyle}>Categoria</th>
                <th style={thStyle}>Vencimento</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Valor</th>
                <th style={thStyle}>Próx. geração</th>
                <th style={thStyle}>Ativa</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Ações</th>
              </tr>
            </thead>
            <tbody>
              {recs.map((r, i) => (
                <tr key={r.id} style={{ borderBottom: i < recs.length - 1 ? '1px solid var(--bd-1)' : 'none', opacity: r.ativa ? 1 : 0.55 }}>
                  <td style={{ ...tdStyle, fontWeight: 500 }}>{r.descricao}</td>
                  <td style={tdStyle}><Badge tone={r.tipo === 'receita' ? 'success' : 'danger'}>{r.tipo === 'receita' ? 'Receita' : 'Despesa'}</Badge></td>
                  <td style={tdStyle}><Badge tone="neutral">{r.categoria}</Badge></td>
                  <td style={tdStyle}>dia <span className="mono">{r.diaVencimento}</span></td>
                  <td style={{ ...tdStyle, textAlign: 'right' }}><span className="mono tabular" style={{ fontWeight: 600 }}>{formatarMoeda(Number(r.valor))}</span></td>
                  <td style={tdStyle}><span className="mono" style={{ color: 'var(--fg-3)' }}>{r.proximaGeracao.slice(0, 10).split('-').reverse().join('/')}</span></td>
                  <td style={tdStyle}>
                    {podeAcao('financeiro', 'editar') ? (
                      <button
                        onClick={() => alternar.mutate({ id: r.id, ativa: !r.ativa })}
                        style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: r.ativa ? 'var(--success)' : 'var(--fg-3)' }}
                        title={r.ativa ? 'Pausar' : 'Reativar'}
                      >
                        <Badge tone={r.ativa ? 'success' : 'neutral'} dot>{r.ativa ? 'Ativa' : 'Pausada'}</Badge>
                      </button>
                    ) : (
                      <Badge tone={r.ativa ? 'success' : 'neutral'} dot>{r.ativa ? 'Ativa' : 'Pausada'}</Badge>
                    )}
                  </td>
                  <td style={{ ...tdStyle, textAlign: 'right' }}>
                    {podeAcao('financeiro', 'excluir') && (
                      <Button variant="ghost" size="iconSm" title="Excluir" onClick={() => setExcluir(r)}><Icons.trash size={12} /></Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <Modal open={novo} onClose={() => setNovo(false)} title="Nova recorrência" subtitle="Lançamento automático mensal">
        <RecorrenciaForm onCancel={() => setNovo(false)} submitting={criar.isPending} onSubmit={(v) => criar.mutate(v)} />
      </Modal>

      <ConfirmDialog
        open={!!excluir}
        title="Excluir recorrência"
        description={excluir ? `Confirmar exclusão de "${excluir.descricao}"? Lançamentos já gerados não são afetados.` : ''}
        onConfirm={() => { if (excluir) remover.mutate(excluir.id); }}
        onClose={() => setExcluir(null)}
      />
    </div>
  );
}

interface NovaRecorrencia {
  tipo: string; descricao: string; categoria: string; valor: number; diaVencimento: number;
}

function RecorrenciaForm({ onCancel, onSubmit, submitting }: { onCancel: () => void; onSubmit: (v: NovaRecorrencia) => void; submitting?: boolean }) {
  const [tipo, setTipo] = useState<'despesa' | 'receita'>('despesa');
  const { nomes: categorias } = useCategorias(tipo);
  const [descricao, setDescricao] = useState('');
  const [categoria, setCategoria] = useState('');
  const [valor, setValor] = useState('');
  const [dia, setDia] = useState('5');
  const [erro, setErro] = useState<string | null>(null);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!descricao.trim()) return setErro('Descrição é obrigatória');
        const v = Number(valor.replace(',', '.'));
        if (!Number.isFinite(v) || v <= 0) return setErro('Valor deve ser maior que zero');
        const d = parseInt(dia);
        if (d < 1 || d > 31) return setErro('Dia deve ser entre 1 e 31');
        onSubmit({ tipo, descricao: descricao.trim(), categoria: categoria || categorias[0] || 'Fixas', valor: v, diaVencimento: d });
      }}
      style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
    >
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <Field label="Tipo">
          <Select value={tipo === 'despesa' ? 'Despesa' : 'Receita'} options={['Despesa', 'Receita']} onChange={(v) => { setTipo(v === 'Receita' ? 'receita' : 'despesa'); setCategoria(''); }} style={{ width: '100%' }} />
        </Field>
        <Field label="Dia do vencimento">
          <Input type="number" value={dia} onChange={(e) => setDia(e.target.value)} style={{ width: '100%' }} />
        </Field>
      </div>
      <Field label="Descrição"><Input value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="Ex: Aluguel, Energia, Salário..." required style={{ width: '100%' }} /></Field>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <Field label="Categoria">
          <Select value={categoria || categorias[0] || ''} options={categorias} onChange={setCategoria} style={{ width: '100%' }} />
        </Field>
        <Field label="Valor (R$)"><Input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="0,00" style={{ width: '100%' }} /></Field>
      </div>
      {erro && <div style={{ padding: '8px 10px', borderRadius: 6, background: 'var(--danger-soft)', color: 'var(--danger)', fontSize: 12 }}>{erro}</div>}
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
        <Button variant="ghost" type="button" onClick={onCancel}>Cancelar</Button>
        <Button variant="primary" type="submit" disabled={submitting}>{submitting ? 'Salvando…' : 'Criar recorrência'}</Button>
      </div>
    </form>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <span style={{ fontSize: 11, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{label}</span>
      {children}
    </label>
  );
}

function Empty({ texto }: { texto: string }) {
  return <Card padding={48}><div style={{ textAlign: 'center', color: 'var(--fg-3)', fontSize: 12 }}>{texto}</div></Card>;
}
