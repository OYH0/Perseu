import { useEffect, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, Input, PageHeader, Select } from '../ui/primitives';
import { Icons } from '../ui/icons';
import { api } from '../lib/api';
import { useAuth } from '../auth/AuthContext';
import { validarSenhaForte } from '@churrascaria/shared';

interface Preferences {
  pushNotifications: boolean;
  emailAlerts: boolean;
  lembreteVencimento: boolean;
  diasAntecedenciaAlerta: number;
  fusoHorario: string;
  empresaPadraoId: string | null;
  unidadePadraoId: string | null;
  temaPreferido: 'dark' | 'light';
  densidadePreferida: 'compact' | 'comfortable';
}

export function Configuracoes() {
  const { usuario } = useAuth();
  const qc = useQueryClient();

  const prefsQuery = useQuery({
    queryKey: ['settings', 'preferences'],
    queryFn: async () => (await api.get<Preferences>('/settings/preferences')).data,
  });

  const updatePrefs = useMutation({
    mutationFn: async (patch: Partial<Preferences>) =>
      (await api.patch<Preferences>('/settings/preferences', patch)).data,
    onSuccess: (data) => {
      qc.setQueryData(['settings', 'preferences'], data);
    },
  });

  const p = prefsQuery.data;

  return (
    <div className="fade-in" style={{ maxWidth: 760 }}>
      <PageHeader icon={<Icons.settings size={19} />} title="Configurações" subtitle="Preferências do usuário e sistema" />

      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {/* Perfil */}
        <Card padding={0}>
          <CardHeader title="Perfil do usuário" subtitle="Informações pessoais" />
          <PerfilForm />
        </Card>

        {/* Notificações */}
        <Card padding={0}>
          <CardHeader title="Notificações" subtitle="Quando e como avisar" />
          <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <ToggleRow
              label="Notificações push"
              hint="Receber notificações no navegador"
              value={p?.pushNotifications ?? false}
              onChange={(v) => updatePrefs.mutate({ pushNotifications: v })}
              disabled={!p}
            />
            <ToggleRow
              label="Lembrete de despesas próximas ao vencimento"
              hint="Aviso por padrão N dias antes"
              value={p?.lembreteVencimento ?? false}
              onChange={(v) => updatePrefs.mutate({ lembreteVencimento: v })}
              disabled={!p}
            />
            {p?.lembreteVencimento && (
              <Row indent label="Dias de antecedência">
                <Select
                  value={String(p?.diasAntecedenciaAlerta ?? 3)}
                  options={['1', '3', '7', '15']}
                  onChange={(v) => updatePrefs.mutate({ diasAntecedenciaAlerta: parseInt(v) })}
                  style={{ width: 80 }}
                />
                <span style={{ fontSize: 12, color: 'var(--fg-3)' }}>dia(s) antes</span>
              </Row>
            )}
            <ToggleRow
              label="Alertas por email"
              hint="Despesas atrasadas e vencimentos críticos"
              value={p?.emailAlerts ?? false}
              onChange={(v) => updatePrefs.mutate({ emailAlerts: v })}
              disabled={!p}
            />
          </div>
        </Card>

        {/* Aparência */}
        <Card padding={0}>
          <CardHeader title="Aparência" subtitle="Tema e densidade" />
          <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <Row label="Tema preferido">
              <Select
                value={p?.temaPreferido ?? 'dark'}
                options={['dark', 'light']}
                onChange={(v) => updatePrefs.mutate({ temaPreferido: v as 'dark' | 'light' })}
                style={{ width: 130 }}
              />
            </Row>
            <Row label="Densidade">
              <Select
                value={p?.densidadePreferida ?? 'compact'}
                options={['compact', 'comfortable']}
                onChange={(v) => updatePrefs.mutate({ densidadePreferida: v as 'compact' | 'comfortable' })}
                style={{ width: 150 }}
              />
            </Row>
            <Row label="Empresa padrão">
              <Select
                value={p?.empresaPadraoId ?? ''}
                options={(usuario?.empresas ?? []).map((e) => e.nome)}
                onChange={(nome) => {
                  const e = usuario?.empresas.find((x) => x.nome === nome);
                  if (e) updatePrefs.mutate({ empresaPadraoId: e.id });
                }}
                style={{ width: 220 }}
              />
            </Row>
          </div>
        </Card>

        {/* Segurança */}
        <Card padding={0}>
          <CardHeader title="Segurança" subtitle="Senha e autenticação" />
          <AlterarSenhaForm />
        </Card>
      </div>
    </div>
  );
}

function CardHeader({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--bd-1)' }}>
      <div style={{ fontSize: 13, fontWeight: 600 }}>{title}</div>
      <div style={{ fontSize: 11.5, color: 'var(--fg-3)' }}>{subtitle}</div>
    </div>
  );
}

function Row({ label, children, indent }: { label: string; children: ReactNode; indent?: boolean }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, paddingLeft: indent ? 18 : 0 }}>
      <span style={{ flex: 1, fontSize: 12.5, color: 'var(--fg-1)' }}>{label}</span>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>{children}</div>
    </div>
  );
}

function ToggleRow({
  label,
  hint,
  value,
  onChange,
  disabled,
}: {
  label: string;
  hint?: string;
  value: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
      <div style={{ flex: 1 }}>
        <div style={{ fontSize: 12.5, color: 'var(--fg-1)', fontWeight: 500 }}>{label}</div>
        {hint && <div style={{ fontSize: 11, color: 'var(--fg-3)' }}>{hint}</div>}
      </div>
      <button
        role="switch"
        aria-checked={value}
        disabled={disabled}
        onClick={() => onChange(!value)}
        style={{
          width: 32,
          height: 18,
          padding: 0,
          background: value ? 'var(--accent)' : 'var(--bg-3)',
          border: 'none',
          borderRadius: 12,
          position: 'relative',
          transition: 'background 0.15s',
          cursor: disabled ? 'not-allowed' : 'pointer',
          opacity: disabled ? 0.5 : 1,
        }}
      >
        <span
          style={{
            position: 'absolute',
            top: 2,
            left: value ? 16 : 2,
            width: 14,
            height: 14,
            borderRadius: '50%',
            background: '#fff',
            transition: 'left 0.15s',
          }}
        />
      </button>
    </div>
  );
}

function PerfilForm() {
  const { usuario } = useAuth();
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [feedback, setFeedback] = useState<{ tipo: 'sucesso' | 'erro'; msg: string } | null>(null);

  useEffect(() => {
    if (usuario) {
      setNome(usuario.nome);
      setEmail(usuario.email);
    }
  }, [usuario]);

  const salvar = async () => {
    if (!nome.trim()) {
      setFeedback({ tipo: 'erro', msg: 'Nome é obrigatório' });
      return;
    }
    setSalvando(true);
    setFeedback(null);
    try {
      await api.put('/auth/perfil', { nome, email });
      setFeedback({ tipo: 'sucesso', msg: 'Perfil atualizado' });
    } catch (err) {
      const e = err as { response?: { data?: { error?: string } } };
      setFeedback({ tipo: 'erro', msg: e.response?.data?.error ?? 'Erro ao salvar' });
    }
    setSalvando(false);
  };

  return (
    <div style={{ padding: 16, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
      <Field label="Nome completo">
        <Input value={nome} onChange={(e) => setNome(e.target.value)} style={{ width: '100%' }} />
      </Field>
      <Field label="E-mail">
        <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} style={{ width: '100%' }} />
      </Field>
      <div style={{ gridColumn: '1 / span 2', display: 'flex', alignItems: 'center', gap: 10 }}>
        <Button variant="primary" onClick={salvar} disabled={salvando}>
          {salvando ? 'Salvando…' : 'Atualizar perfil'}
        </Button>
        {feedback && (
          <span
            style={{
              fontSize: 12,
              color: feedback.tipo === 'sucesso' ? 'var(--success)' : 'var(--danger)',
              padding: '4px 10px',
              background: feedback.tipo === 'sucesso' ? 'var(--success-soft)' : 'var(--danger-soft)',
              borderRadius: 6,
            }}
          >
            {feedback.msg}
          </span>
        )}
      </div>
    </div>
  );
}

function AlterarSenhaForm() {
  const [atual, setAtual] = useState('');
  const [nova, setNova] = useState('');
  const [conf, setConf] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [feedback, setFeedback] = useState<{ tipo: 'sucesso' | 'erro'; msg: string } | null>(null);

  const submit = async () => {
    if (nova !== conf) {
      setFeedback({ tipo: 'erro', msg: 'As senhas não coincidem' });
      return;
    }
    const v = validarSenhaForte(nova);
    if (!v.valida) {
      setFeedback({ tipo: 'erro', msg: v.erros[0] ?? 'Senha fraca' });
      return;
    }
    setSalvando(true);
    setFeedback(null);
    try {
      await api.post('/auth/senha', { senhaAtual: atual, novaSenha: nova });
      setFeedback({ tipo: 'sucesso', msg: 'Senha alterada. Faça login novamente.' });
      setAtual('');
      setNova('');
      setConf('');
    } catch (err) {
      const e = err as { response?: { data?: { error?: string } } };
      setFeedback({ tipo: 'erro', msg: e.response?.data?.error ?? 'Erro ao alterar senha' });
    }
    setSalvando(false);
  };

  return (
    <div style={{ padding: 16, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
      <Field label="Senha atual">
        <Input type="password" value={atual} onChange={(e) => setAtual(e.target.value)} style={{ width: '100%' }} />
      </Field>
      <div />
      <Field label="Nova senha">
        <Input type="password" value={nova} onChange={(e) => setNova(e.target.value)} style={{ width: '100%' }} />
      </Field>
      <Field label="Confirmar nova senha">
        <Input type="password" value={conf} onChange={(e) => setConf(e.target.value)} style={{ width: '100%' }} />
      </Field>
      <div style={{ gridColumn: '1 / span 2', fontSize: 11, color: 'var(--fg-3)' }}>
        Mínimo 8 caracteres · 1 maiúscula · 1 número · 1 caractere especial (!@#$%...)
      </div>
      <div style={{ gridColumn: '1 / span 2', display: 'flex', alignItems: 'center', gap: 10 }}>
        <Button variant="primary" onClick={submit} disabled={salvando || !atual || !nova || !conf}>
          {salvando ? 'Salvando…' : 'Alterar senha'}
        </Button>
        {feedback && (
          <span
            style={{
              fontSize: 12,
              color: feedback.tipo === 'sucesso' ? 'var(--success)' : 'var(--danger)',
              padding: '4px 10px',
              background: feedback.tipo === 'sucesso' ? 'var(--success-soft)' : 'var(--danger-soft)',
              borderRadius: 6,
            }}
          >
            {feedback.msg}
          </span>
        )}
      </div>
    </div>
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
