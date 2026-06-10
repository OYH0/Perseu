import { useState, type ReactNode } from 'react';
import { Button, Input, Select } from '../../ui/primitives';
import type { EmpresaResumo } from '../../auth/AuthContext';

export interface ConviteFormValues {
  email: string;
  papel: 'master' | 'admin' | 'staff';
  empresaId: string;
  modulos: string[];
}

interface Props {
  empresas: EmpresaResumo[];
  papelDeQuemConvida: 'master' | 'admin' | 'staff';
  onCancel: () => void;
  onSubmit: (v: ConviteFormValues) => Promise<void> | void;
  submitting?: boolean;
}

const MODULOS = ['estoque', 'pedidos', 'financeiro', 'crm', 'rh', 'alertas'];

export function ConviteForm({ empresas, papelDeQuemConvida, onCancel, onSubmit, submitting }: Props) {
  const [email, setEmail] = useState('');
  const [papel, setPapel] = useState<'admin' | 'staff'>('staff');
  const [empresaId, setEmpresaId] = useState(empresas[0]?.id ?? '');
  const [modulos, setModulos] = useState<string[]>(['estoque', 'pedidos']);
  const [erro, setErro] = useState<string | null>(null);

  const podeMaster = papelDeQuemConvida === 'master';

  const toggleModulo = (m: string) => {
    setModulos((arr) => (arr.includes(m) ? arr.filter((x) => x !== m) : [...arr, m]));
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setErro(null);
    if (!email.includes('@')) {
      setErro('E-mail inválido');
      return;
    }
    if (!empresaId) {
      setErro('Selecione uma empresa');
      return;
    }
    if (papel === 'staff' && modulos.length === 0) {
      setErro('Selecione ao menos um módulo para staff');
      return;
    }

    const permissoes =
      papel === 'admin'
        ? [{ modulo: '*', acoes: ['visualizar', 'criar', 'editar', 'excluir', 'exportar'] }]
        : modulos.map((m) => ({ modulo: m, acoes: ['visualizar', 'criar', 'editar'] }));

    void onSubmit({
      email,
      papel,
      empresaId,
      modulos,
    });
    void permissoes;
  };

  return (
    <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <Field label="E-mail">
        <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required style={{ width: '100%' }} />
      </Field>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <Field label="Papel">
          <Select
            value={papel}
            options={podeMaster ? ['admin', 'staff'] : ['staff']}
            onChange={(v) => setPapel(v as 'admin' | 'staff')}
            style={{ width: '100%' }}
          />
        </Field>
        <Field label="Empresa">
          <Select
            value={empresas.find((e) => e.id === empresaId)?.nome ?? ''}
            options={empresas.map((e) => e.nome)}
            onChange={(nome) => {
              const e = empresas.find((x) => x.nome === nome);
              setEmpresaId(e?.id ?? '');
            }}
            style={{ width: '100%' }}
          />
        </Field>
      </div>

      {papel === 'staff' && (
        <div>
          <div style={{ fontSize: 10.5, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 500, marginBottom: 6 }}>
            Módulos permitidos
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {MODULOS.map((m) => {
              const active = modulos.includes(m);
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => toggleModulo(m)}
                  style={{
                    padding: '4px 10px',
                    fontSize: 12,
                    borderRadius: 4,
                    border: '1px solid var(--bd-1)',
                    background: active ? 'var(--accent-soft)' : 'var(--bg-1)',
                    color: active ? 'var(--accent)' : 'var(--fg-2)',
                    fontWeight: 500,
                    cursor: 'pointer',
                  }}
                >
                  {m}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {erro && (
        <div style={{ padding: '8px 10px', borderRadius: 6, background: 'var(--danger-soft)', color: 'var(--danger)', fontSize: 12 }}>
          {erro}
        </div>
      )}

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
        <Button variant="ghost" onClick={onCancel} type="button" disabled={submitting}>
          Cancelar
        </Button>
        <Button variant="primary" type="submit" disabled={submitting}>
          {submitting ? 'Enviando…' : 'Enviar convite'}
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
