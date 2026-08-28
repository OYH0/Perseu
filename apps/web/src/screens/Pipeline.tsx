import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { Badge, Button, Input, PageHeader, Select } from '../ui/primitives';
import { Modal } from '../ui/Modal';
import { Icons } from '../ui/icons';
import { formatarMoeda } from '@churrascaria/shared';
import { useAuth } from '../auth/AuthContext';

interface Oportunidade {
  id: string;
  titulo: string;
  etapa: string;
  valorEstimado: number;
  probabilidade: number;
  lead?: { nome: string } | null;
  cliente?: { nome: string } | null;
}

const ETAPAS: { id: string; label: string; tone: string }[] = [
  { id: 'novo', label: 'Novo', tone: 'var(--info)' },
  { id: 'contato', label: 'Contato', tone: 'var(--accent)' },
  { id: 'proposta', label: 'Proposta', tone: 'var(--warning)' },
  { id: 'negociacao', label: 'Negociação', tone: 'var(--violet)' },
  { id: 'fechado_ganho', label: 'Ganho', tone: 'var(--success)' },
  { id: 'fechado_perdido', label: 'Perdido', tone: 'var(--danger)' },
];

export function Pipeline() {
  const { empresaSelecionada, podeAcao } = useAuth();
  const empresaId = empresaSelecionada?.id ?? '';
  const qc = useQueryClient();
  const [novo, setNovo] = useState(false);
  const [arrastando, setArrastando] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['oportunidades', empresaId],
    queryFn: async () => (await api.get<Oportunidade[]>('/oportunidades', { params: { empresaId } })).data,
    enabled: !!empresaId,
    retry: false,
  });

  const invalidate = () => qc.invalidateQueries({ queryKey: ['oportunidades'] });

  const mover = useMutation({
    mutationFn: async ({ id, etapa }: { id: string; etapa: string }) =>
      (await api.patch(`/oportunidades/${id}/etapa`, { etapa })).data,
    onSuccess: invalidate,
    onError: (e: unknown) => alert((e as { response?: { data?: { error?: string } } }).response?.data?.error ?? 'Erro'),
  });

  const criar = useMutation({
    mutationFn: async (v: { titulo: string; valorEstimado: number; probabilidade: number; etapa: string }) =>
      (await api.post('/oportunidades', { empresaId, ...v })).data,
    onSuccess: () => { setNovo(false); invalidate(); },
    onError: (e: unknown) => alert((e as { response?: { data?: { error?: string } } }).response?.data?.error ?? 'Erro'),
  });

  const ops = data ?? [];
  const totalPipeline = ops.filter((o) => !o.etapa.startsWith('fechado')).reduce((s, o) => s + Number(o.valorEstimado), 0);

  const onDrop = (etapa: string) => {
    if (arrastando) {
      const op = ops.find((o) => o.id === arrastando);
      if (op && op.etapa !== etapa) mover.mutate({ id: arrastando, etapa });
    }
    setArrastando(null);
  };

  return (
    <div className="fade-in">
      <PageHeader
        icon={<Icons.barChart size={19} />}
        title="Pipeline de vendas"
        subtitle={`Funil comercial · ${formatarMoeda(totalPipeline)} em aberto`}
        actions={podeAcao('crm', 'criar') ? <Button icon={<Icons.plus size={13} />} variant="primary" onClick={() => setNovo(true)}>Nova oportunidade</Button> : undefined}
      />

      {isLoading && <div style={{ padding: 48, textAlign: 'center', color: 'var(--fg-3)', fontSize: 14 }}>Carregando…</div>}

      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${ETAPAS.length}, minmax(180px, 1fr))`, gap: 10, overflowX: 'auto', paddingBottom: 8 }}>
        {ETAPAS.map((et) => {
          const colOps = ops.filter((o) => o.etapa === et.id);
          const totalCol = colOps.reduce((s, o) => s + Number(o.valorEstimado), 0);
          return (
            <div
              key={et.id}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => onDrop(et.id)}
              style={{ background: 'var(--bg-1)', border: '1px solid var(--bd-1)', borderRadius: 8, display: 'flex', flexDirection: 'column', minHeight: 200 }}
            >
              <div style={{ padding: '10px 12px', borderBottom: '1px solid var(--bd-1)', display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ width: 8, height: 8, borderRadius: 8, background: et.tone }} />
                <span style={{ fontSize: 14, fontWeight: 600, flex: 1 }}>{et.label}</span>
                <Badge tone="neutral">{colOps.length}</Badge>
              </div>
              <div style={{ padding: 8, display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>
                {colOps.map((o) => (
                  <div
                    key={o.id}
                    draggable
                    onDragStart={() => setArrastando(o.id)}
                    onDragEnd={() => setArrastando(null)}
                    style={{
                      background: 'var(--bg-2)', border: '1px solid var(--bd-1)', borderRadius: 6, padding: 10,
                      cursor: 'grab', opacity: arrastando === o.id ? 0.5 : 1,
                    }}
                  >
                    <div style={{ fontSize: 14, fontWeight: 500, marginBottom: 4 }}>{o.titulo}</div>
                    {(o.cliente?.nome || o.lead?.nome) && (
                      <div style={{ fontSize: 13, color: 'var(--fg-3)', marginBottom: 4 }}>{o.cliente?.nome ?? o.lead?.nome}</div>
                    )}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span className="mono tabular" style={{ fontSize: 14, fontWeight: 600, color: 'var(--fg-0)' }}>{formatarMoeda(Number(o.valorEstimado))}</span>
                      <span style={{ fontSize: 12, color: 'var(--fg-3)' }}>{o.probabilidade}%</span>
                    </div>
                  </div>
                ))}
                {colOps.length > 0 && (
                  <div style={{ fontSize: 12, color: 'var(--fg-3)', textAlign: 'right', paddingTop: 4 }}>
                    {formatarMoeda(totalCol)}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <p style={{ fontSize: 13, color: 'var(--fg-3)', marginTop: 10 }}>
        <Icons.list size={13} style={{ verticalAlign: -2, marginRight: 6 }} />
        Arraste os cards entre as colunas para mover a oportunidade no funil.
      </p>

      <Modal open={novo} onClose={() => setNovo(false)} title="Nova oportunidade">
        <OportunidadeForm onCancel={() => setNovo(false)} submitting={criar.isPending} onSubmit={(v) => criar.mutate(v)} />
      </Modal>
    </div>
  );
}

function OportunidadeForm({ onCancel, onSubmit, submitting }: { onCancel: () => void; onSubmit: (v: { titulo: string; valorEstimado: number; probabilidade: number; etapa: string }) => void; submitting?: boolean }) {
  const [titulo, setTitulo] = useState('');
  const [valor, setValor] = useState('');
  const [prob, setProb] = useState('50');
  const [etapa, setEtapa] = useState('novo');
  const [erro, setErro] = useState<string | null>(null);
  const etapaLabel = (id: string) => ETAPAS.find((e) => e.id === id)?.label ?? id;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!titulo.trim()) return setErro('Título é obrigatório');
        onSubmit({ titulo: titulo.trim(), valorEstimado: Number(valor.replace(',', '.')) || 0, probabilidade: Number(prob) || 0, etapa });
      }}
      style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
    >
      <Field label="Título"><Input value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Ex: Evento corporativo 200 pax" required style={{ width: '100%' }} /></Field>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <Field label="Valor estimado (R$)"><Input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="0,00" style={{ width: '100%' }} /></Field>
        <Field label="Probabilidade (%)"><Input type="number" value={prob} onChange={(e) => setProb(e.target.value)} style={{ width: '100%' }} /></Field>
      </div>
      <Field label="Etapa inicial">
        <Select value={etapaLabel(etapa)} options={ETAPAS.map((e) => e.label)} onChange={(lbl) => setEtapa(ETAPAS.find((e) => e.label === lbl)!.id)} style={{ width: '100%' }} />
      </Field>
      {erro && <div style={{ padding: '8px 10px', borderRadius: 6, background: 'var(--danger-soft)', color: 'var(--danger)', fontSize: 14 }}>{erro}</div>}
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
        <Button variant="ghost" type="button" onClick={onCancel}>Cancelar</Button>
        <Button variant="primary" type="submit" disabled={submitting}>{submitting ? 'Salvando…' : 'Criar'}</Button>
      </div>
    </form>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <span style={{ fontSize: 13, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{label}</span>
      {children}
    </label>
  );
}
