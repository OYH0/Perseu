import { useEffect, useState, type ReactNode } from 'react';
import { Button, Input, Select } from '../../ui/primitives';
import { useCategorias } from '../../grupo/useCategorias';

export interface DespesaFormValues {
  dataVencimento: string;
  descricao: string;
  categoria: string;
  subcategoria?: string;
  valor: string;
  numeronf?: string;
  observacoes?: string;
}

interface Props {
  initial?: Partial<DespesaFormValues>;
  onCancel: () => void;
  onSubmit: (v: DespesaFormValues) => Promise<void> | void;
  submitting?: boolean;
}

export function DespesaForm({ initial, onCancel, onSubmit, submitting }: Props) {
  const { nomes: categorias, subcategoriasDe } = useCategorias('despesa');
  const [values, setValues] = useState<DespesaFormValues>({
    dataVencimento: initial?.dataVencimento ?? new Date().toISOString().slice(0, 10),
    descricao: initial?.descricao ?? '',
    categoria: initial?.categoria ?? categorias[0] ?? '',
    subcategoria: initial?.subcategoria ?? '',
    valor: initial?.valor ?? '',
    numeronf: initial?.numeronf ?? '',
    observacoes: initial?.observacoes ?? '',
  });

  // se categorias chegam depois (loading), inicializa quando disponível
  useEffect(() => {
    if (!values.categoria && categorias.length > 0) {
      setValues((v) => ({ ...v, categoria: categorias[0]! }));
    }
  }, [categorias, values.categoria]);

  const subcategorias = subcategoriasDe(values.categoria);
  const SEM_SUB = '— sem subcategoria —';
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  // Aviso para data > 2 anos atrás (spec §4.4) — não bloqueia
  useEffect(() => {
    const dois = new Date();
    dois.setFullYear(dois.getFullYear() - 2);
    const data = new Date(values.dataVencimento + 'T00:00:00');
    setAviso(data < dois ? 'Data de vencimento muito antiga — confirma?' : null);
  }, [values.dataVencimento]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setErro(null);
    if (!values.descricao.trim()) {
      setErro('Descrição é obrigatória');
      return;
    }
    if (values.descricao.length > 200) {
      setErro('Descrição não pode ultrapassar 200 caracteres');
      return;
    }
    const valor = Number(values.valor.replace(',', '.'));
    if (!Number.isFinite(valor) || valor <= 0) {
      setErro('Valor deve ser um número positivo');
      return;
    }
    void onSubmit({
      ...values,
      subcategoria: values.subcategoria && values.subcategoria !== SEM_SUB ? values.subcategoria : undefined,
      valor: String(valor),
    });
  };

  return (
    <form onSubmit={submit} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
      <Field label="Data de vencimento">
        <Input
          type="date"
          value={values.dataVencimento}
          onChange={(e) => setValues({ ...values, dataVencimento: e.target.value })}
          style={{ width: '100%' }}
          required
        />
      </Field>
      <Field label="Categoria">
        <Select
          value={values.categoria}
          options={categorias}
          onChange={(v) => setValues({ ...values, categoria: v, subcategoria: '' })}
          style={{ width: '100%' }}
        />
      </Field>
      {subcategorias.length > 0 && (
        <div style={{ gridColumn: '1 / span 2' }}>
          <Field label="Subcategoria">
            <Select
              value={values.subcategoria || SEM_SUB}
              options={[SEM_SUB, ...subcategorias]}
              onChange={(v) => setValues({ ...values, subcategoria: v === SEM_SUB ? '' : v })}
              style={{ width: '100%' }}
            />
          </Field>
        </div>
      )}
      <div style={{ gridColumn: '1 / span 2' }}>
        <Field label="Descrição">
          <Input
            value={values.descricao}
            onChange={(e) => setValues({ ...values, descricao: e.target.value })}
            maxLength={200}
            style={{ width: '100%' }}
            required
          />
        </Field>
      </div>
      <Field label="Valor (R$)">
        <Input
          inputMode="decimal"
          placeholder="0,00"
          value={values.valor}
          onChange={(e) => setValues({ ...values, valor: e.target.value })}
          style={{ width: '100%' }}
          required
        />
      </Field>
      <Field label="Número NF (opcional)">
        <Input
          value={values.numeronf ?? ''}
          onChange={(e) => setValues({ ...values, numeronf: e.target.value })}
          style={{ width: '100%' }}
        />
      </Field>
      <div style={{ gridColumn: '1 / span 2' }}>
        <Field label="Observações (opcional)">
          <Input
            value={values.observacoes ?? ''}
            onChange={(e) => setValues({ ...values, observacoes: e.target.value })}
            style={{ width: '100%' }}
          />
        </Field>
      </div>

      {aviso && <Hint texto={aviso} tone="warning" />}
      {erro && <Hint texto={erro} tone="danger" />}

      <div
        style={{
          gridColumn: '1 / span 2',
          display: 'flex',
          justifyContent: 'flex-end',
          gap: 8,
          marginTop: 4,
        }}
      >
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
      <span
        style={{
          fontSize: 10.5,
          color: 'var(--fg-3)',
          textTransform: 'uppercase',
          letterSpacing: '0.05em',
          fontWeight: 500,
        }}
      >
        {label}
      </span>
      {children}
    </label>
  );
}

function Hint({ texto, tone }: { texto: string; tone: 'warning' | 'danger' }) {
  return (
    <div
      style={{
        gridColumn: '1 / span 2',
        padding: '8px 10px',
        borderRadius: 6,
        background: `var(--${tone}-soft)`,
        color: `var(--${tone})`,
        fontSize: 12,
      }}
    >
      {texto}
    </div>
  );
}
