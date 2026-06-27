import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Button, Card, Input } from '../ui/primitives';
import { Icons } from '../ui/icons';
import { api } from '../lib/api';

interface ConviteInfo { email: string; empresa: string; papel: string; expiresAt: string }
type Fase = 'carregando' | 'formulario' | 'invalido';

const PAPEL_LABEL: Record<string, string> = { master: 'Master', admin: 'Administrador', staff: 'Operacional' };

/**
 * Tela PÚBLICA de aceitação de convite (RBAC-01). Lê o token da URL, mostra para
 * onde o convite leva (empresa/papel), e cria a conta — fechando a jornada que o
 * e-mail de convite inicia. Fora do <Protected>: o convidado ainda não tem login.
 */
export function AceitarConvite() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';

  const [fase, setFase] = useState<Fase>('carregando');
  const [info, setInfo] = useState<ConviteInfo | null>(null);
  const [erroPagina, setErroPagina] = useState<string | null>(null);

  const [nome, setNome] = useState('');
  const [senha, setSenha] = useState('');
  const [confirmar, setConfirmar] = useState('');
  const [erroForm, setErroForm] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    if (!token) { setFase('invalido'); setErroPagina('Convite inválido — link sem token.'); return; }
    let vivo = true;
    (async () => {
      try {
        const { data } = await api.get<ConviteInfo>(`/convites/info/${token}`);
        if (!vivo) return;
        setInfo(data);
        setFase('formulario');
      } catch (e) {
        if (!vivo) return;
        const err = e as { response?: { status?: number; data?: { error?: string } } };
        // 404 = inexistente; 410 = já usado / expirado — o backend já manda a mensagem certa.
        setErroPagina(err.response?.data?.error ?? 'Não foi possível validar este convite.');
        setFase('invalido');
      }
    })();
    return () => { vivo = false; };
  }, [token]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErroForm(null);
    if (senha !== confirmar) { setErroForm('As senhas não conferem.'); return; }
    setEnviando(true);
    try {
      await api.post('/convites/aceitar', { token, nome, senha });
      navigate('/login', { replace: true, state: { mensagem: 'Convite aceito! Faça login com seu e-mail e a senha que você acabou de criar.' } });
    } catch (e) {
      const err = e as { response?: { data?: { error?: string } } };
      setErroForm(err.response?.data?.error ?? 'Não foi possível concluir o cadastro.');
      setEnviando(false);
    }
  }

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 18, background: 'var(--bg-0)' }}>
      <Card style={{ width: 400 }} padding={24}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 18 }}>
          <div style={{ width: 36, height: 36, borderRadius: 8, background: 'linear-gradient(135deg, var(--accent), oklch(0.58 0.18 30))', color: '#fff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 2px 6px oklch(0.72 0.18 50 / 0.3)' }}>
            <Icons.flame size={18} strokeWidth={2.2} />
          </div>
          <div>
            <div style={{ fontSize: 15, fontWeight: 600 }}>Aceitar convite</div>
            <div style={{ fontSize: 11, color: 'var(--fg-3)' }}>Crie sua conta para acessar o sistema</div>
          </div>
        </div>

        {fase === 'carregando' && (
          <div style={{ padding: '24px 0', textAlign: 'center', color: 'var(--fg-3)', fontSize: 12.5 }}>Validando convite…</div>
        )}

        {fase === 'invalido' && (
          <>
            <div style={{ fontSize: 12.5, color: 'var(--danger)', background: 'var(--danger-soft)', padding: '10px 12px', borderRadius: 6 }}>
              {erroPagina}
            </div>
            <Button variant="ghost" size="lg" onClick={() => navigate('/login', { replace: true })} style={{ marginTop: 14, width: '100%' }}>
              Ir para o login
            </Button>
          </>
        )}

        {fase === 'formulario' && info && (
          <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ fontSize: 12.5, color: 'var(--fg-2)', background: 'var(--bg-1)', border: '1px solid var(--bd-1)', borderRadius: 6, padding: '10px 12px', lineHeight: 1.6 }}>
              Convite para <strong style={{ color: 'var(--fg-0)' }}>{info.empresa}</strong> como{' '}
              <strong style={{ color: 'var(--fg-0)' }}>{PAPEL_LABEL[info.papel] ?? info.papel}</strong>.
              <div style={{ fontSize: 11, color: 'var(--fg-3)', marginTop: 2 }}>{info.email}</div>
            </div>

            <Label>Seu nome</Label>
            <Input type="text" placeholder="Nome completo" value={nome} onChange={(e) => setNome(e.target.value)} required maxLength={120} style={{ width: '100%' }} />

            <Label>Senha</Label>
            <Input type="password" placeholder="mín. 8 — maiúscula, número e símbolo" value={senha} onChange={(e) => setSenha(e.target.value)} required minLength={8} style={{ width: '100%' }} />

            <Label>Confirmar senha</Label>
            <Input type="password" placeholder="repita a senha" value={confirmar} onChange={(e) => setConfirmar(e.target.value)} required style={{ width: '100%' }} />

            {erroForm && (
              <div style={{ fontSize: 12, color: 'var(--danger)', background: 'var(--danger-soft)', padding: '8px 10px', borderRadius: 6 }}>{erroForm}</div>
            )}

            <Button type="submit" variant="primary" size="lg" disabled={enviando} style={{ marginTop: 6 }}>
              {enviando ? 'Criando conta…' : 'Aceitar e criar conta'}
            </Button>
          </form>
        )}
      </Card>
    </div>
  );
}

function Label({ children }: { children: string }) {
  return (
    <span style={{ fontSize: 11, color: 'var(--fg-2)', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 500 }}>{children}</span>
  );
}
