import { useQuery } from '@tanstack/react-query';
import { Modal } from '../../ui/Modal';
import { Badge } from '../../ui/primitives';
import { formatarMoeda } from '@churrascaria/shared';
import { api } from '../../lib/api';

interface Movimento {
  id: string;
  valor: number;
  data: string;
  formaPagamento?: string | null;
  observacao?: string | null;
}
interface HistoricoResp {
  pagamentos?: Movimento[];
  recebimentos?: Movimento[];
  saldoPendente: number;
  status: string;
}

interface Props {
  open: boolean;
  onClose: () => void;
  descricao: string;
  /** Ex.: `/despesas/:id/pagamentos` ou `/receitas/:id/recebimentos` */
  url: string | null;
  valorTotal: number;
}

/** Histórico Financeiro — lista os pagamentos/recebimentos do ledger de uma conta. */
export function HistoricoModal({ open, onClose, descricao, url, valorTotal }: Props) {
  const q = useQuery({
    queryKey: ['historico-financeiro', url],
    queryFn: async () => (await api.get<HistoricoResp>(url!)).data,
    enabled: open && !!url,
  });

  const movs = q.data?.pagamentos ?? q.data?.recebimentos ?? [];
  const fmtData = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/');
  const statusTone = q.data?.status === 'Pago' || q.data?.status === 'Recebida' ? 'success' : q.data?.status === 'Parcial' ? 'warning' : 'neutral';

  return (
    <Modal open={open} onClose={onClose} title="Histórico financeiro" subtitle={descricao}>
      <div style={{ display: 'flex', gap: 16, marginBottom: 12, fontSize: 12.5 }}>
        <span style={{ color: 'var(--fg-2)' }}>Total: <strong className="mono tabular" style={{ color: 'var(--fg-0)' }}>{formatarMoeda(valorTotal)}</strong></span>
        {q.data && <span style={{ color: 'var(--fg-2)' }}>Saldo: <strong className="mono tabular" style={{ color: q.data.saldoPendente > 0 ? 'var(--warning)' : 'var(--success)' }}>{formatarMoeda(q.data.saldoPendente)}</strong></span>}
        {q.data && <Badge tone={statusTone} dot>{q.data.status}</Badge>}
      </div>

      {q.isLoading && <div style={{ padding: 24, textAlign: 'center', color: 'var(--fg-3)', fontSize: 12 }}>Carregando…</div>}
      {q.data && movs.length === 0 && <div style={{ padding: 24, textAlign: 'center', color: 'var(--fg-3)', fontSize: 12 }}>Nenhum movimento registrado ainda.</div>}

      {movs.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {movs.map((m, i) => {
            const total = q.data!.saldoPendente;
            const quitacao = i === movs.length - 1 && total <= 0.0049;
            return (
              <div key={m.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '9px 12px', background: 'var(--bg-0)', border: '1px solid var(--bd-1)', borderRadius: 6 }}>
                <span style={{ width: 24, height: 24, borderRadius: 6, background: 'var(--success-soft)', color: 'var(--success)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 600 }}>{i + 1}</span>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 500, color: 'var(--fg-0)' }}>{quitacao ? 'Quitação' : 'Pagamento parcial'}{m.formaPagamento ? ` · ${m.formaPagamento}` : ''}</div>
                  {m.observacao && <div style={{ fontSize: 11, color: 'var(--fg-3)', marginTop: 1 }}>{m.observacao}</div>}
                </div>
                <span className="mono" style={{ fontSize: 11.5, color: 'var(--fg-3)' }}>{fmtData(m.data)}</span>
                <span className="mono tabular" style={{ fontSize: 13, fontWeight: 600, color: 'var(--fg-0)', minWidth: 90, textAlign: 'right' }}>{formatarMoeda(Number(m.valor))}</span>
              </div>
            );
          })}
        </div>
      )}
    </Modal>
  );
}
