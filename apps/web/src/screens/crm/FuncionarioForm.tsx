import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, Input, Select } from '../../ui/primitives';
import { api } from '../../lib/api';

export interface FuncionarioFormValues {
  nome: string;
  cargo: string;
  unidadeId: string;
  status: 'Ativo' | 'Em férias' | 'Afastado' | 'Desligado';
  salario: string;
  dataAdmissao: string;
}

interface Props {
  empresaId: string;
  initial?: Partial<FuncionarioFormValues>;
  onCancel: () => void;
  onSubmit: (v: FuncionarioFormValues) => Promise<void> | void;
  submitting?: boolean;
}

interface Unidade {
  id: string;
  nome: string;
  codigo: string;
}

export function FuncionarioForm({ empresaId, initial, onCancel, onSubmit, submitting }: Props) {
  const [values, setValues] = useState<FuncionarioFormValues>({
    nome: initial?.nome ?? '',
    cargo: initial?.cargo ?? '',
    unidadeId: initial?.unidadeId ?? '',
    status: initial?.status ?? 'Ativo',
    salario: initial?.salario ?? '0',
    dataAdmissao: initial?.dataAdmissao ?? new Date().toISOString().slice(0, 10),
  });
  const [erro, setErro] = useState<string | null>(null);

  const unidadesQ = useQuery({
    queryKey: ['unidades', empresaId],
    queryFn: async () => (await api.get<Unidade[]>(`/empresas/${empresaId}/unidades`)).data,
    enabled: !!empresaId,
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setErro(null);
    if (!values.nome.trim() || !values.cargo.trim()) {
      setErro('Nome e cargo são obrigatórios');
      return;
    }
    if (!values.unidadeId) {
      setErro('Selecione a unidade');
      return;
    }
    const sal = Number(values.salario.replace(',', '.'));
    if (!Number.isFinite(sal) || sal < 0) {
      setErro('Salário deve ser ≥ 0');
      return;
    }
    void onSubmit({ ...values, salario: String(sal) });
  };

  return (
    <form onSubmit={submit} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
      <div style={{ gridColumn: '1 / span 2' }}>
        <Field label="Nome">
          <Input value={values.nome} onChange={(e) => setValues({ ...values, nome: e.target.value })} required style={{ width: '100%' }} />
        </Field>
      </div>
      <Field label="Cargo">
        <Input value={values.cargo} onChange={(e) => setValues({ ...values, cargo: e.target.value })} required style={{ width: '100%' }} />
      </Field>
      <Field label="Unidade">
        <Select
          value={unidadesQ.data?.find((u) => u.id === values.unidadeId)?.nome ?? ''}
          options={['', ...(unidadesQ.data?.map((u) => u.nome) ?? [])]}
          onChange={(nome) => {
            const u = unidadesQ.data?.find((x) => x.nome === nome);
            setValues({ ...values, unidadeId: u?.id ?? '' });
          }}
          style={{ width: '100%' }}
        />
      </Field>
      <Field label="Status">
        <Select
          value={values.status}
          options={['Ativo', 'Em férias', 'Afastado', 'Desligado']}
          onChange={(v) => setValues({ ...values, status: v as FuncionarioFormValues['status'] })}
          style={{ width: '100%' }}
        />
      </Field>
      <Field label="Salário (R$)">
        <Input
          inputMode="decimal"
          value={values.salario}
          onChange={(e) => setValues({ ...values, salario: e.target.value })}
          style={{ width: '100%' }}
        />
      </Field>
      <div style={{ gridColumn: '1 / span 2' }}>
        <Field label="Data de admissão">
          <Input
            type="date"
            value={values.dataAdmissao}
            onChange={(e) => setValues({ ...values, dataAdmissao: e.target.value })}
            style={{ width: '100%' }}
          />
        </Field>
      </div>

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
