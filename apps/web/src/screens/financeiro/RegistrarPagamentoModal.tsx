import { useState, type ReactNode } from 'react';
import { Modal } from '../../ui/Modal';
import { Button, Input, Select } from '../../ui/primitives';
import { FORMAS_PAGAMENTO, formatarMoeda, calcularValorPago } from '@churrascaria/shared';

export interface PagamentoInput {
  valor: number;
  data: string;
  formaPagamento?: string;
  juros?: number;
  multa?: number;
  desconto?: number;
  observacao?: string;
}

interface Props {
  open: boolean;
  onClose: () => void;
  tipo: 'pagar' | 'receber';
  descricao: string;
  valorTotal: number;
  jaPago: number;
  onConfirm: (input: PagamentoInput) => Promise<void>;
  submitting?: boolean;
}

const num = (s: string) => Number((s ?? '').toString().replace(',', '.')) || 0;

/** Modal de pagamento/recebimento PARCIAL ou total — reutilizado por Contas a Pagar/Receber. */
export function RegistrarPagamentoModal({ open, onClose, tipo, descricao, valorTotal, jaPago, onConfirm, submitting }: Props) {
  const saldo = Math.max(0, Math.round((valorTotal - jaPago) * 100) / 100);
  const ehPagar = tipo === 'pagar';
  const [valor, setValor] = useState(String(saldo));
  const [data, setData] = useState(new Date().toISOString().slice(0, 10));
  const [forma, setForma] = useState<string>('PIX');
  const [juros, setJuros] = useState('');
  const [multa, setMulta] = useState('');
  const [desconto, setDesconto] = useState('');
  const [obs, setObs] = useState('');
  const [erro, setErro] = useState<string | null>(null);

  const v = num(valor);
  const efetivo = ehPagar ? calcularValorPago(v, num(juros), num(multa), num(desconto)) : v;
  const saldoApos = Math.max(0, Math.round((saldo - v) * 100) / 100);

  const submit = async () => {
    setErro(null);
    if (v <= 0) return setErro('Informe um valor positivo.');
    if (v > saldo + 0.0049) return setErro(`Valor excede o saldo (${formatarMoeda(saldo)}).`);
    try {
      await onConfirm({
        valor: v, data, formaPagamento: forma,
        ...(ehPagar && { juros: num(juros), multa: num(multa), desconto: num(desconto) }),
        observacao: obs.trim() || undefined,
      });
    } catch (e) {
      setErro((e as Error).message);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={ehPagar ? 'Registrar pagamento' : 'Registrar recebimento'} subtitle={descricao}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10, marginBottom: 14 }}>
        <Resumo label="Valor total" valor={valorTotal} />
        <Resumo label={ehPagar ? 'Já pago' : 'Já recebido'} valor={jaPago} />
        <Resumo label="Saldo" valor={saldo} tone="warning" />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <Field label={ehPagar ? 'Valor do pagamento' : 'Valor do recebimento'}>
          <Input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} style={{ width: '100%' }} />
        </Field>
        <Field label="Data">
          <Input type="date" value={data} onChange={(e) => setData(e.target.value)} style={{ width: '100%' }} />
        </Field>
        <Field label="Forma">
          <Select value={forma} options={[...FORMAS_PAGAMENTO]} onChange={setForma} style={{ width: '100%' }} />
        </Field>
        {ehPagar && (
          <>
            <Field label="Juros (R$)"><Input inputMode="decimal" placeholder="0,00" value={juros} onChange={(e) => setJuros(e.target.value)} style={{ width: '100%' }} /></Field>
            <Field label="Multa (R$)"><Input inputMode="decimal" placeholder="0,00" value={multa} onChange={(e) => setMulta(e.target.value)} style={{ width: '100%' }} /></Field>
            <Field label="Desconto (R$)"><Input inputMode="decimal" placeholder="0,00" value={desconto} onChange={(e) => setDesconto(e.target.value)} style={{ width: '100%' }} /></Field>
          </>
        )}
        <div style={{ gridColumn: '1 / span 3' }}>
          <Field label="Observação (opcional)"><Input value={obs} onChange={(e) => setObs(e.target.value)} style={{ width: '100%' }} /></Field>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 10, marginTop: 14, padding: '10px 12px', background: 'var(--bg-0)', borderRadius: 8, border: '1px solid var(--bd-1)', fontSize: 12.5 }}>
        <span style={{ color: 'var(--fg-2)' }}>{ehPagar ? 'Sai do caixa:' : 'Entra no caixa:'} <strong className="mono tabular" style={{ color: 'var(--fg-0)' }}>{formatarMoeda(efetivo)}</strong></span>
        <span style={{ marginLeft: 'auto', color: 'var(--fg-2)' }}>Saldo após: <strong className="mono tabular" style={{ color: saldoApos > 0 ? 'var(--warning)' : 'var(--success)' }}>{formatarMoeda(saldoApos)}</strong> {saldoApos > 0 ? '(Parcial)' : ehPagar ? '(Pago)' : '(Recebido)'}</span>
      </div>

      {erro && <div style={{ marginTop: 10, padding: '8px 10px', borderRadius: 6, background: 'var(--danger-soft)', color: 'var(--danger)', fontSize: 12 }}>{erro}</div>}

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 14 }}>
        <Button variant="ghost" onClick={onClose} disabled={submitting}>Cancelar</Button>
        <Button variant="primary" onClick={submit} disabled={submitting}>{submitting ? 'Salvando…' : 'Confirmar'}</Button>
      </div>
    </Modal>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <span style={{ fontSize: 10.5, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 500 }}>{label}</span>
      {children}
    </label>
  );
}

function Resumo({ label, valor, tone }: { label: string; valor: number; tone?: 'warning' }) {
  return (
    <div style={{ padding: '8px 10px', borderRadius: 6, background: 'var(--bg-0)', border: '1px solid var(--bd-1)' }}>
      <div style={{ fontSize: 10.5, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{label}</div>
      <div className="mono tabular" style={{ fontSize: 14, fontWeight: 600, marginTop: 2, color: tone === 'warning' ? 'var(--warning)' : 'var(--fg-0)' }}>{formatarMoeda(valor)}</div>
    </div>
  );
}
