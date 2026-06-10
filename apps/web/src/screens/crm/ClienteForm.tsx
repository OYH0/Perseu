import { useState, type ReactNode } from 'react';
import { Button, Input, Select } from '../../ui/primitives';

export interface ClienteFormValues {
  nome: string;
  email?: string;
  telefone?: string;
  segmento: 'PF' | 'PJ';
  cpfCnpj?: string;
}

interface Props {
  initial?: Partial<ClienteFormValues>;
  onCancel: () => void;
  onSubmit: (v: ClienteFormValues) => Promise<void> | void;
  submitting?: boolean;
}

export function ClienteForm({ initial, onCancel, onSubmit, submitting }: Props) {
  const [values, setValues] = useState<ClienteFormValues>({
    nome: initial?.nome ?? '',
    email: initial?.email ?? '',
    telefone: initial?.telefone ?? '',
    segmento: initial?.segmento ?? 'PF',
    cpfCnpj: initial?.cpfCnpj ?? '',
  });
  const [erro, setErro] = useState<string | null>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setErro(null);
    if (!values.nome.trim()) {
      setErro('Nome é obrigatório');
      return;
    }
    void onSubmit(values);
  };

  return (
    <form onSubmit={submit} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
      <div style={{ gridColumn: '1 / span 2' }}>
        <Field label="Nome">
          <Input value={values.nome} onChange={(e) => setValues({ ...values, nome: e.target.value })} required style={{ width: '100%' }} />
        </Field>
      </div>
      <Field label="Segmento">
        <Select
          value={values.segmento}
          options={['PF', 'PJ']}
          onChange={(v) => setValues({ ...values, segmento: v as 'PF' | 'PJ' })}
          style={{ width: '100%' }}
        />
      </Field>
      <Field label={values.segmento === 'PF' ? 'CPF' : 'CNPJ'}>
        <Input value={values.cpfCnpj ?? ''} onChange={(e) => setValues({ ...values, cpfCnpj: e.target.value })} style={{ width: '100%' }} />
      </Field>
      <Field label="E-mail (opcional)">
        <Input type="email" value={values.email ?? ''} onChange={(e) => setValues({ ...values, email: e.target.value })} style={{ width: '100%' }} />
      </Field>
      <Field label="Telefone (opcional)">
        <Input value={values.telefone ?? ''} onChange={(e) => setValues({ ...values, telefone: e.target.value })} style={{ width: '100%' }} />
      </Field>

      {erro && (
        <div style={{ gridColumn: '1 / span 2', padding: '8px 10px', borderRadius: 6, background: 'var(--danger-soft)', color: 'var(--danger)', fontSize: 12 }}>
          {erro}
        </div>
      )}

      <div style={{ gridColumn: '1 / span 2', display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
        <Button variant="ghost" onClick={onCancel} type="button" disabled={submitting}>
          Cancelar
        </Button>
        <Button variant="primary" type="submit" disabled={submitting}>
          {submitting ? 'Salvando…' : 'Salvar'}
        </Button>
      </div>
    </form>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <span style={{ fontSize: 10.5, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 500 }}>
        {label}
      </span>
      {children}
    </label>
  );
}
