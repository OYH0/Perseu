import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Card, Input } from '../ui/primitives';
import { Icons } from '../ui/icons';
import { useAuth } from '../auth/AuthContext';

export function Login() {
  const navigate = useNavigate();
  const { signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [needs2FA, setNeeds2FA] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErro(null);
    setCarregando(true);
    try {
      const res = await signIn(email, senha, totpCode || undefined);
      if (res.requires2FA) {
        setNeeds2FA(true);
        setCarregando(false);
        return;
      }
      navigate('/', { replace: true });
    } catch (err: unknown) {
      const e = err as { response?: { data?: { error?: string }; status?: number } };
      setErro(e.response?.data?.error ?? 'Não foi possível fazer login');
      setCarregando(false);
    }
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 18,
        background: 'var(--bg-0)',
      }}
    >
      <Card style={{ width: 380 }} padding={24}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 18 }}>
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: 8,
              background: 'linear-gradient(135deg, var(--accent), oklch(0.58 0.18 30))',
              color: '#fff',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 2px 6px oklch(0.72 0.18 50 / 0.3)',
            }}
          >
            <Icons.flame size={18} strokeWidth={2.2} />
          </div>
          <div>
            <div style={{ fontSize: 15, fontWeight: 600 }}>Companhia</div>
            <div style={{ fontSize: 11, color: 'var(--fg-3)' }}>Grupo Camerino — CRM</div>
          </div>
        </div>

        <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <Label>E-mail</Label>
          <Input
            type="email"
            placeholder="seu@email.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            disabled={needs2FA}
            style={{ width: '100%' }}
          />

          <Label>Senha</Label>
          <Input
            type="password"
            placeholder="••••••••"
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            required
            disabled={needs2FA}
            style={{ width: '100%' }}
          />

          {needs2FA && (
            <>
              <Label>Código TOTP</Label>
              <Input
                type="text"
                placeholder="000000"
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                required
                style={{ width: '100%' }}
                maxLength={6}
              />
            </>
          )}

          {erro && (
            <div
              style={{
                fontSize: 12,
                color: 'var(--danger)',
                background: 'var(--danger-soft)',
                padding: '8px 10px',
                borderRadius: 6,
              }}
            >
              {erro}
            </div>
          )}

          <Button type="submit" variant="primary" size="lg" disabled={carregando} style={{ marginTop: 6 }}>
            {carregando ? 'Entrando…' : needs2FA ? 'Validar código' : 'Entrar'}
          </Button>
        </form>

        <div style={{ marginTop: 18, fontSize: 11, color: 'var(--fg-3)', textAlign: 'center' }}>
          dev: <span className="mono">lucas@grupocamerino.com.br</span> / <span className="mono">Churrasco@2026</span>
        </div>
      </Card>
    </div>
  );
}

function Label({ children }: { children: string }) {
  return (
    <span
      style={{
        fontSize: 11,
        color: 'var(--fg-2)',
        textTransform: 'uppercase',
        letterSpacing: '0.05em',
        fontWeight: 500,
      }}
    >
      {children}
    </span>
  );
}
