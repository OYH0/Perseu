import { useEffect, useState, type ReactNode } from 'react';
import { Button, Input, Select } from '../../ui/primitives';
import { useCategorias } from '../../grupo/useCategorias';

export interface FornecedorFormValues {
  nome: string;
  email?: string;
  telefone?: string;
  cnpj?: string;
  categoria: string;
}

interface Props {
  initial?: Partial<FornecedorFormValues>;
  onCancel: () => void;
  onSubmit: (v: FornecedorFormValues) => Promise<void> | void;
  submitting?: boolean;
}

export function FornecedorForm({ initial, onCancel, onSubmit, submitting }: Props) {
  const { nomes: categorias } = useCategorias('fornecedor');
  const [values, setValues] = useState<FornecedorFormValues>({
    nome: initial?.nome ?? '',
    email: initial?.email ?? '',
    telefone: initial?.telefone ?? '',
    cnpj: initial?.cnpj ?? '',
    categoria: initial?.categoria ?? categorias[0] ?? '',
  });
  useEffect(() => {
    if (!values.categoria && categorias.length > 0) {
      setValues((v) => ({ ...v, categoria: categorias[0]! }));
    }
  }, [categorias, values.categoria]);
  const [erro, setErro] = useState<string | null>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setErro(null);
    if (!values.nome.trim()) {
      setErro('Nome é obrigatório');
      return;
    }
    if (!values.categoria) {
      setErro('Categoria é obrigatória');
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
      <Field label="Categoria">
        <Select
          value={values.categoria}
          options={categorias}
          onChange={(v) => setValues({ ...values, categoria: v })}
          style={{ width: '100%' }}
        />
      </Field>
      <Field label="CNPJ (opcional)">
        <Input value={values.cnpj ?? ''} onChange={(e) => setValues({ ...values, cnpj: e.target.value })} style={{ width: '100%' }} />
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
