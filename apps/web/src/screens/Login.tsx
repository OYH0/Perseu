import { useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Button, Card, Input } from '../ui/primitives';
import { Icons } from '../ui/icons';
import { useAuth } from '../auth/AuthContext';
import { api } from '../lib/api';

export function Login() {
  const navigate = useNavigate();
  const location = useLocation();
  // Mensagem de sucesso vinda de outro fluxo (ex.: aceitar convite → /login).
  const mensagem = (location.state as { mensagem?: string } | null)?.mensagem ?? null;
  const { signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [needs2FA, setNeeds2FA] = useState(false);
  // #63: conta com senha inicial (seed/reset) — login devolve 428 e exige troca.
  const [trocarSenha, setTrocarSenha] = useState(false);
  const [novaSenha, setNovaSenha] = useState('');
  const [confirmar, setConfirmar] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErro(null);
    setCarregando(true);

    // Modo troca de senha obrigatória (1º login)
    if (trocarSenha) {
      if (novaSenha !== confirmar) { setErro('As senhas não conferem.'); setCarregando(false); return; }
      try {
        await api.post('/auth/trocar-senha-inicial', { email, senhaAtual: senha, novaSenha });
        const res = await signIn(email, novaSenha);
        if (!res.requires2FA) navigate('/', { replace: true });
        else { setTrocarSenha(false); setSenha(novaSenha); setNeeds2FA(true); setCarregando(false); }
      } catch (err: unknown) {
        const e = err as { response?: { data?: { error?: string } } };
        setErro(e.response?.data?.error ?? 'Não foi possível trocar a senha');
        setCarregando(false);
      }
      return;
    }

    try {
      const res = await signIn(email, senha, totpCode || undefined);
      if (res.requires2FA) {
        setNeeds2FA(true);
        setCarregando(false);
        return;
      }
      navigate('/', { replace: true });
    } catch (err: unknown) {
      const e = err as { response?: { data?: { error?: string; code?: string }; status?: number } };
      if (e.response?.status === 428) {
        setTrocarSenha(true);
        setErro('Primeiro acesso: defina uma nova senha (mín. 10 caracteres).');
        setCarregando(false);
        return;
      }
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
            <div style={{ fontSize: 16, fontWeight: 600 }}>Companhia</div>
            <div style={{ fontSize: 13, color: 'var(--fg-3)' }}>Grupo Camerino — CRM</div>
          </div>
        </div>

        {mensagem && (
          <div style={{ fontSize: 14, color: 'var(--success)', background: 'var(--success-soft)', padding: '10px 12px', borderRadius: 6, marginBottom: 12 }}>
            {mensagem}
          </div>
        )}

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
              <Label>Código TOTP ou backup code</Label>
              <Input
                type="text"
                placeholder="000000"
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                required
                style={{ width: '100%' }}
                maxLength={8}
              />
            </>
          )}

          {trocarSenha && (
            <>
              <Label>Nova senha</Label>
              <Input type="password" placeholder="mín. 10 caracteres" value={novaSenha} onChange={(e) => setNovaSenha(e.target.value)} required minLength={10} style={{ width: '100%' }} />
              <Label>Confirmar nova senha</Label>
              <Input type="password" placeholder="repita a nova senha" value={confirmar} onChange={(e) => setConfirmar(e.target.value)} required style={{ width: '100%' }} />
            </>
          )}

          {erro && (
            <div
              style={{
                fontSize: 14,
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
            {carregando ? 'Entrando…' : trocarSenha ? 'Definir nova senha' : needs2FA ? 'Validar código' : 'Entrar'}
          </Button>
        </form>

        {/* As credenciais de demonstração aparecem SÓ em desenvolvimento. Estavam
            fixas na tela em qualquer ambiente — e-mail e senha do cliente de
            origem, em texto puro, para qualquer visitante da página de login. */}
        {import.meta.env.DEV && (
          <div style={{ marginTop: 18, fontSize: 13, color: 'var(--fg-3)', textAlign: 'center' }}>
            demo: <span className="mono">master@techcell.test</span> / <span className="mono">Perseu@2026</span>
          </div>
        )}
      </Card>
    </div>
  );
}

function Label({ children }: { children: string }) {
  return (
    <span
      style={{
        fontSize: 13,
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
