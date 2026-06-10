import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, Input, Select } from '../../ui/primitives';
import { Modal } from '../../ui/Modal';
import { Icons } from '../../ui/icons';
import { api } from '../../lib/api';
import { formatarMoeda } from '@churrascaria/shared';

const MOTIVOS: { value: string; label: string; tipo: 'entrada' | 'saida' }[] = [
  { value: 'perda', label: 'Perda', tipo: 'saida' },
  { value: 'quebra', label: 'Quebra / Avaria', tipo: 'saida' },
  { value: 'validade', label: 'Vencimento', tipo: 'saida' },
  { value: 'consumo_interno', label: 'Consumo interno', tipo: 'saida' },
  { value: 'ajuste', label: 'Ajuste de contagem', tipo: 'saida' },
  { value: 'devolucao', label: 'Devolução (entrada)', tipo: 'entrada' },
  { value: 'entrada_nf', label: 'Entrada por NF', tipo: 'entrada' },
];

interface ItemRef {
  id: string;
  nome: string;
}

/** Modal para registrar uma perda/ajuste. Staff cria pendente; admin debita na hora. */
export function AjusteModal({
  item,
  onClose,
}: {
  item: ItemRef | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [motivo, setMotivo] = useState('perda');
  const [quantidade, setQuantidade] = useState('');
  const [justificativa, setJustificativa] = useState('');
  const [erro, setErro] = useState<string | null>(null);

  const motivoSel = MOTIVOS.find((m) => m.value === motivo)!;

  const criar = useMutation({
    mutationFn: async () =>
      (
        await api.post('/estoque/ajustes', {
          itemId: item!.id,
          tipo: motivoSel.tipo,
          motivo,
          quantidade: Number(quantidade.replace(',', '.')),
          justificativa: justificativa.trim(),
        })
      ).data,
    onSuccess: (data: { status: string }) => {
      qc.invalidateQueries({ queryKey: ['estoque'] });
      qc.invalidateQueries({ queryKey: ['ajustes'] });
      onClose();
      if (data.status === 'pendente') {
        alert('Ajuste enviado para aprovação do gestor.');
      }
    },
    onError: (e: unknown) => {
      const err = e as { response?: { data?: { error?: string } } };
      setErro(err.response?.data?.error ?? 'Não foi possível registrar o ajuste.');
    },
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setErro(null);
    const q = Number(quantidade.replace(',', '.'));
    if (!Number.isFinite(q) || q <= 0) return setErro('Quantidade deve ser maior que zero.');
    if (justificativa.trim().length < 3) return setErro('Descreva o motivo do ajuste.');
    criar.mutate();
  };

  return (
    <Modal open={!!item} onClose={onClose} title={item ? `Registrar perda/ajuste — ${item.nome}` : ''}>
      <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <Field label="Motivo">
          <Select
            value={motivoSel.label}
            options={MOTIVOS.map((m) => m.label)}
            onChange={(label) => setMotivo(MOTIVOS.find((m) => m.label === label)!.value)}
            style={{ width: '100%' }}
          />
        </Field>
        <Field label={`Quantidade (${motivoSel.tipo === 'entrada' ? 'somar ao' : 'debitar do'} estoque)`}>
          <Input
            inputMode="decimal"
            placeholder="0"
            value={quantidade}
            onChange={(e) => setQuantidade(e.target.value)}
            style={{ width: '100%' }}
          />
        </Field>
        <Field label="Justificativa (auditoria)">
          <Input
            placeholder="Ex: caiu no chão, venceu o lote 123…"
            value={justificativa}
            onChange={(e) => setJustificativa(e.target.value)}
            style={{ width: '100%' }}
          />
        </Field>
        {erro && (
          <div style={{ padding: '8px 10px', borderRadius: 6, background: 'var(--danger-soft)', color: 'var(--danger)', fontSize: 12 }}>
            {erro}
          </div>
        )}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <Button variant="ghost" type="button" onClick={onClose}>Cancelar</Button>
          <Button variant="primary" type="submit" disabled={criar.isPending}>
            {criar.isPending ? 'Registrando…' : 'Registrar'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

interface MovExtrato {
  id: string;
  tipo: string;
  // null = movimentação simples (entrada/saída comum, transferência, pedido);
  // só vem preenchido em ajustes manuais (referenceType === 'ajuste').
  motivo: string | null;
  referenceType: string | null;
  quantidade: number;
  custoUnitario: number | null;
  status: string;
  observacao: string | null;
  createdAt: string;
  createdBy?: { nome: string; email: string } | null;
  aprovadoPor?: { nome: string } | null;
}

const MOTIVO_LABEL: Record<string, string> = {
  venda: 'Venda', perda: 'Perda', quebra: 'Quebra', consumo_interno: 'Consumo interno',
  validade: 'Vencimento', ajuste: 'Ajuste', producao: 'Produção', transferencia: 'Transferência',
  entrada_nf: 'Entrada NF', devolucao: 'Devolução',
};

/** Drawer/modal com o histórico completo (auditoria) de um item. */
export function ExtratoModal({ item, onClose }: { item: ItemRef | null; onClose: () => void }) {
  const { data, isLoading } = useQuery({
    queryKey: ['estoque', 'extrato', item?.id],
    queryFn: async () => (await api.get<{ data: MovExtrato[] }>(`/estoque/itens/${item!.id}/extrato`)).data,
    enabled: !!item,
  });

  const movs = data?.data ?? [];

  return (
    <Modal open={!!item} onClose={onClose} title={item ? `Extrato — ${item.nome}` : ''} width={620}>
      {isLoading && <div style={{ padding: 24, color: 'var(--fg-3)', fontSize: 12, textAlign: 'center' }}>Carregando…</div>}
      {!isLoading && movs.length === 0 && (
        <div style={{ padding: 24, color: 'var(--fg-3)', fontSize: 12, textAlign: 'center' }}>Sem movimentações registradas.</div>
      )}
      {movs.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: '60vh', overflowY: 'auto' }}>
          {movs.map((m) => {
            const entrada = m.tipo === 'entrada';
            const statusTone = m.status === 'aprovada' ? 'success' : m.status === 'pendente' ? 'warning' : 'danger';
            // Só é "ajuste/perda" de verdade quando referenceType === 'ajuste'.
            // Movimentação simples não tem motivo (null) → rotula pelo tipo.
            const titulo = m.referenceType === 'ajuste' && m.motivo
              ? (MOTIVO_LABEL[m.motivo] ?? m.motivo)
              : entrada ? 'Entrada' : 'Saída';
            return (
              <div key={m.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', border: '1px solid var(--bd-1)', borderRadius: 8 }}>
                <span style={{ width: 28, height: 28, borderRadius: 7, background: entrada ? 'var(--success-soft)' : 'var(--danger-soft)', color: entrada ? 'var(--success)' : 'var(--danger)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                  {entrada ? <Icons.trending size={14} /> : <Icons.trendingDown size={14} />}
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 500 }}>
                    {titulo}
                    <span className="mono" style={{ marginLeft: 8, color: entrada ? 'var(--success)' : 'var(--danger)' }}>
                      {entrada ? '+' : '−'}{Number(m.quantidade)}
                    </span>
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--fg-3)' }}>
                    {m.createdBy?.nome ?? m.createdBy?.email ?? 'sistema'} · {new Date(m.createdAt).toLocaleString('pt-BR')}
                    {m.observacao ? ` · ${m.observacao}` : ''}
                  </div>
                </div>
                <Badge tone={statusTone} dot>{m.status}</Badge>
              </div>
            );
          })}
        </div>
      )}
    </Modal>
  );
}

/** Lista pendente + ações de aprovar/recusar (para o painel do dono). */
export function FilaAprovacao({ empresaId }: { empresaId: string }) {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ['ajustes', 'pendentes', empresaId],
    queryFn: async () =>
      (await api.get<AjustePendente[]>('/estoque/ajustes', { params: { empresaId, status: 'pendente' } })).data,
    enabled: !!empresaId,
  });

  const aprovar = useMutation({
    mutationFn: async (id: string) => (await api.patch(`/estoque/ajustes/${id}/aprovar`)).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ajustes'] });
      qc.invalidateQueries({ queryKey: ['estoque'] });
    },
    onError: (e: unknown) => alert((e as { response?: { data?: { error?: string } } }).response?.data?.error ?? 'Erro'),
  });
  const recusar = useMutation({
    mutationFn: async (id: string) => {
      const motivoRecusa = prompt('Motivo da recusa (opcional):') ?? undefined;
      return (await api.patch(`/estoque/ajustes/${id}/recusar`, { motivoRecusa })).data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['ajustes'] }),
  });

  const pendentes = data ?? [];

  if (isLoading) return <div style={{ padding: 24, color: 'var(--fg-3)', fontSize: 12 }}>Carregando…</div>;
  if (pendentes.length === 0) {
    return <div style={{ padding: 32, color: 'var(--fg-3)', fontSize: 12, textAlign: 'center' }}>Nenhum ajuste aguardando aprovação. 🎉</div>;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {pendentes.map((a) => (
        <div key={a.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', border: '1px solid var(--bd-1)', borderRadius: 8 }}>
          <span style={{ width: 32, height: 32, borderRadius: 8, background: 'var(--warning-soft)', color: 'var(--warning)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
            <Icons.bell size={15} />
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 600 }}>
              {a.item.nome}
              <span className="mono" style={{ marginLeft: 8, color: 'var(--danger)' }}>
                {a.tipo === 'entrada' ? '+' : '−'}{Number(a.quantidade)}
              </span>
              <Badge tone="neutral" style={{ marginLeft: 8 }}>{MOTIVO_LABEL[a.motivo] ?? a.motivo}</Badge>
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--fg-3)', marginTop: 2 }}>
              {a.createdBy?.nome ?? a.createdBy?.email ?? '—'} · {new Date(a.createdAt).toLocaleString('pt-BR')}
              {a.observacao ? ` · "${a.observacao}"` : ''}
              {a.custoUnitario ? ` · prejuízo ${formatarMoeda(Number(a.custoUnitario) * Number(a.quantidade))}` : ''}
            </div>
          </div>
          <Button size="sm" variant="primary" onClick={() => aprovar.mutate(a.id)} disabled={aprovar.isPending}>Aprovar</Button>
          <Button size="sm" variant="ghost" onClick={() => recusar.mutate(a.id)} disabled={recusar.isPending}>Recusar</Button>
        </div>
      ))}
    </div>
  );
}

interface AjustePendente {
  id: string;
  tipo: string;
  motivo: string;
  quantidade: number;
  custoUnitario: number | null;
  observacao: string | null;
  createdAt: string;
  item: { id: string; nome: string };
  createdBy?: { nome: string; email: string } | null;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <span style={{ fontSize: 11, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{label}</span>
      {children}
    </label>
  );
}
