import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, Input, Select } from '../../ui/primitives';
import { api } from '../../lib/api';

export interface ItemEstoqueFormValues {
  nome: string;
  categoria: string;
  unidadeId?: string;
  quantidadeAtual: string;
  quantidadeMinima: string;
  custoUnitario: string;
  dataValidade?: string;
  codigoQr?: string;
  // Identificadores universais (#68) — usados no matching de compras.
  gtin?: string;
  sku?: string;
  unidadeMedida?: string;
  marca?: string;
}

interface Unidade {
  id: string;
  codigo: string;
  nome: string;
}

interface Props {
  empresaId: string;
  tipoEstoque: string;
  initial?: Partial<ItemEstoqueFormValues>;
  exibirLocal?: boolean;
  exibirValidade?: boolean;
  categorias: string[];
  onCancel: () => void;
  onSubmit: (v: ItemEstoqueFormValues) => Promise<void> | void;
  submitting?: boolean;
}

export function ItemEstoqueForm({
  empresaId,
  tipoEstoque,
  initial,
  exibirLocal,
  exibirValidade,
  categorias,
  onCancel,
  onSubmit,
  submitting,
}: Props) {
  const [values, setValues] = useState<ItemEstoqueFormValues>({
    nome: initial?.nome ?? '',
    categoria: initial?.categoria ?? categorias[0] ?? '',
    unidadeId: initial?.unidadeId,
    quantidadeAtual: initial?.quantidadeAtual ?? '0',
    quantidadeMinima: initial?.quantidadeMinima ?? '0',
    custoUnitario: initial?.custoUnitario ?? '0',
    dataValidade: initial?.dataValidade ?? '',
    codigoQr: initial?.codigoQr ?? '',
    gtin: initial?.gtin ?? '',
    sku: initial?.sku ?? '',
    unidadeMedida: initial?.unidadeMedida ?? '',
    marca: initial?.marca ?? '',
  });
  const [erro, setErro] = useState<string | null>(null);

  const unidadesQ = useQuery({
    queryKey: ['unidades', empresaId],
    queryFn: async () => (await api.get<Unidade[]>(`/empresas/${empresaId}/unidades`)).data,
    enabled: !!empresaId && !!exibirLocal,
    retry: false,
  });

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
    const qtd = Number(values.quantidadeAtual.replace(',', '.'));
    const min = Number(values.quantidadeMinima.replace(',', '.'));
    const custo = Number(values.custoUnitario.replace(',', '.'));
    if (!Number.isFinite(qtd) || qtd < 0) {
      setErro('Quantidade deve ser ≥ 0');
      return;
    }
    if (!Number.isFinite(min) || min < 0) {
      setErro('Mínimo deve ser ≥ 0');
      return;
    }
    if (!Number.isFinite(custo) || custo < 0) {
      setErro('Custo unitário deve ser ≥ 0');
      return;
    }
    void onSubmit({
      ...values,
      quantidadeAtual: String(qtd),
      quantidadeMinima: String(min),
      custoUnitario: String(custo),
    });
  };
  void tipoEstoque;

  return (
    <form onSubmit={submit} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
      <div style={{ gridColumn: '1 / span 2' }}>
        <Field label="Nome">
          <Input
            value={values.nome}
            onChange={(e) => setValues({ ...values, nome: e.target.value })}
            style={{ width: '100%' }}
            required
          />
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
      {exibirLocal && (
        <Field label="Unidade">
          <Select
            value={unidadesQ.data?.find((u) => u.id === values.unidadeId)?.codigo ?? ''}
            options={['', ...(unidadesQ.data?.map((u) => u.codigo) ?? [])]}
            onChange={(codigo) => {
              const u = unidadesQ.data?.find((x) => x.codigo === codigo);
              setValues({ ...values, unidadeId: u?.id });
            }}
            style={{ width: '100%' }}
          />
        </Field>
      )}
      <Field label="Quantidade atual">
        <Input
          inputMode="decimal"
          value={values.quantidadeAtual}
          onChange={(e) => setValues({ ...values, quantidadeAtual: e.target.value })}
          style={{ width: '100%' }}
        />
      </Field>
      <Field label="Quantidade mínima">
        <Input
          inputMode="decimal"
          value={values.quantidadeMinima}
          onChange={(e) => setValues({ ...values, quantidadeMinima: e.target.value })}
          style={{ width: '100%' }}
        />
      </Field>
      <Field label="Custo unitário (R$)">
        <Input
          inputMode="decimal"
          value={values.custoUnitario}
          onChange={(e) => setValues({ ...values, custoUnitario: e.target.value })}
          style={{ width: '100%' }}
        />
      </Field>
      <Field label="Unidade (un, kg, l, m…)">
        <Input
          value={values.unidadeMedida ?? ''}
          onChange={(e) => setValues({ ...values, unidadeMedida: e.target.value })}
          placeholder="un"
          style={{ width: '100%' }}
        />
      </Field>
      <Field label="Código de barras (GTIN/EAN)">
        <Input
          inputMode="numeric"
          value={values.gtin ?? ''}
          onChange={(e) => setValues({ ...values, gtin: e.target.value.replace(/\D/g, '') })}
          placeholder="7891234567895"
          style={{ width: '100%' }}
        />
      </Field>
      <Field label="SKU (código interno)">
        <Input
          value={values.sku ?? ''}
          onChange={(e) => setValues({ ...values, sku: e.target.value })}
          style={{ width: '100%' }}
        />
      </Field>
      <Field label="Marca">
        <Input
          value={values.marca ?? ''}
          onChange={(e) => setValues({ ...values, marca: e.target.value })}
          style={{ width: '100%' }}
        />
      </Field>
      {exibirValidade && (
        <Field label="Validade (opcional)">
          <Input
            type="date"
            value={values.dataValidade ?? ''}
            onChange={(e) => setValues({ ...values, dataValidade: e.target.value })}
            style={{ width: '100%' }}
          />
        </Field>
      )}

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
