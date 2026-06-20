import { useEffect, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, Input, Select } from '../../ui/primitives';
import { api, type Paginated } from '../../lib/api';
import { useCategorias } from '../../grupo/useCategorias';
import { CentroCustoSelect } from '../financeiro/CentroCustoSelect';

export interface ReceitaFormValues {
  data: string;
  descricao: string;
  categoria: string;
  subcategoria?: string;
  valor: string;
  clienteId?: string;
  centroCustoId?: string;
  observacoes?: string;
}

interface Props {
  initial?: Partial<ReceitaFormValues>;
  empresaId: string;
  onCancel: () => void;
  onSubmit: (v: ReceitaFormValues) => Promise<void> | void;
  submitting?: boolean;
}

interface ClienteOpt {
  id: string;
  nome: string;
}

export function ReceitaForm({ initial, empresaId, onCancel, onSubmit, submitting }: Props) {
  const { nomes: categorias, subcategoriasDe } = useCategorias('receita');
  const [values, setValues] = useState<ReceitaFormValues>({
    data: initial?.data ?? new Date().toISOString().slice(0, 10),
    descricao: initial?.descricao ?? '',
    categoria: initial?.categoria ?? categorias[0] ?? '',
    subcategoria: initial?.subcategoria ?? '',
    valor: initial?.valor ?? '',
    clienteId: initial?.clienteId,
    centroCustoId: initial?.centroCustoId ?? '',
    observacoes: initial?.observacoes ?? '',
  });
  const SEM_SUB = '— sem subcategoria —';
  useEffect(() => {
    if (!values.categoria && categorias.length > 0) {
      setValues((v) => ({ ...v, categoria: categorias[0]! }));
    }
  }, [categorias, values.categoria]);
  const [erro, setErro] = useState<string | null>(null);

  const clientesQ = useQuery({
    queryKey: ['clientes', 'opcoes', empresaId],
    queryFn: async () =>
      (
        await api.get<Paginated<ClienteOpt>>('/clientes', {
          params: { empresaId, pageSize: 200 },
        })
      ).data,
    enabled: !!empresaId,
  });

  const opcoesNomes = ['—', ...(clientesQ.data?.data.map((c) => c.nome) ?? [])];

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setErro(null);
    if (!values.descricao.trim()) {
      setErro('Descrição é obrigatória');
      return;
    }
    const valor = Number(values.valor.replace(',', '.'));
    if (!Number.isFinite(valor) || valor <= 0) {
      setErro('Valor deve ser maior que zero');
      return;
    }
    void onSubmit({
      ...values,
      subcategoria: values.subcategoria && values.subcategoria !== SEM_SUB ? values.subcategoria : undefined,
      centroCustoId: values.centroCustoId || undefined,
      valor: String(valor),
    });
  };

  const subcategorias = subcategoriasDe(values.categoria);

  return (
    <form onSubmit={submit} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
      <Field label="Data">
        <Input
          type="date"
          value={values.data}
          onChange={(e) => setValues({ ...values, data: e.target.value })}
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
      <Field label="Cliente (opcional)">
        <Select
          value={
            clientesQ.data?.data.find((c) => c.id === values.clienteId)?.nome ?? '—'
          }
          options={opcoesNomes}
          onChange={(nome) => {
            const c = clientesQ.data?.data.find((x) => x.nome === nome);
            setValues({ ...values, clienteId: c?.id });
          }}
          style={{ width: '100%' }}
        />
      </Field>
      <Field label="Centro de custo (opcional)">
        <CentroCustoSelect
          empresaId={empresaId}
          value={values.centroCustoId ?? ''}
          onChange={(id) => setValues({ ...values, centroCustoId: id ?? '' })}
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

      {erro && (
        <div
          style={{
            gridColumn: '1 / span 2',
            padding: '8px 10px',
            borderRadius: 6,
            background: 'var(--danger-soft)',
            color: 'var(--danger)',
            fontSize: 12,
          }}
        >
          {erro}
        </div>
      )}

      <div
        style={{
          gridColumn: '1 / span 2',
          display: 'flex',
          justifyContent: 'flex-end',
          gap: 8,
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
