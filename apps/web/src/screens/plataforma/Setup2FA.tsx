import { useState } from 'react';
import { api } from '../../lib/api';
import { Button, Card, Input } from '../../ui/primitives';

/** Setup obrigatório de 2FA da conta Root (#63). Ao concluir, força re-login (claim novo). */
export function Setup2FA({ onConcluido }: { onConcluido: () => void }) {
  const [qr, setQr] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function iniciar() {
    setBusy(true); setErro(null);
    try { const r = await api.post<{ qr: string }>('/auth/2fa/setup'); setQr(r.data.qr); }
    catch { setErro('Não foi possível gerar o QR.'); }
    setBusy(false);
  }
  async function ativar() {
    setBusy(true); setErro(null);
    try { const r = await api.post<{ backupCodes: string[] }>('/auth/2fa/activate', { code: code.trim() }); setBackupCodes(r.data.backupCodes); }
    catch (e) { setErro((e as { response?: { data?: { error?: string } } }).response?.data?.error ?? 'Código inválido.'); }
    setBusy(false);
  }

  return (
    <div style={{ maxWidth: 520, margin: '40px auto' }}>
      <Card>
        <div style={{ padding: 8, textAlign: 'center' }}>
          <div style={{ fontSize: 28 }}>🔐</div>
          <div style={{ fontSize: 15, fontWeight: 700, margin: '8px 0 4px' }}>2FA obrigatório para a conta Root</div>
          <div style={{ fontSize: 12.5, color: 'var(--fg-3)', marginBottom: 16 }}>
            A plataforma só libera com autenticação em duas etapas ativa (app autenticador: Google Authenticator, 1Password, Authy…).
          </div>

          {backupCodes ? (
            <>
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--warning)', marginBottom: 8 }}>
                Guarde seus backup codes — não serão exibidos de novo:
              </div>
              <div className="mono" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, background: 'var(--bg-0)', border: '1px solid var(--bd-1)', borderRadius: 8, padding: 14, fontSize: 13, marginBottom: 14 }}>
                {backupCodes.map((c) => <span key={c}>{c}</span>)}
              </div>
              <Button variant="primary" size="lg" onClick={onConcluido}>
                Concluir e entrar de novo (com 2FA)
              </Button>
            </>
          ) : qr ? (
            <>
              <img src={qr} alt="QR Code 2FA" style={{ width: 190, height: 190, borderRadius: 8, background: '#fff', padding: 8 }} />
              <div style={{ fontSize: 12, color: 'var(--fg-3)', margin: '10px 0' }}>Escaneie no app e digite o código de 6 dígitos:</div>
              <div style={{ display: 'flex', justifyContent: 'center' }}>
                <Input
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  maxLength={6}
                  placeholder="000000"
                  style={{ width: 140, textAlign: 'center' }}
                />
              </div>
              {erro && <div style={{ color: 'var(--danger)', fontSize: 12, marginTop: 8 }}>{erro}</div>}
              <div style={{ marginTop: 12 }}>
                <Button variant="primary" size="lg" onClick={ativar} disabled={busy || code.length !== 6}>
                  {busy ? 'Ativando…' : 'Ativar 2FA'}
                </Button>
              </div>
            </>
          ) : (
            <>
              {erro && <div style={{ color: 'var(--danger)', fontSize: 12, marginBottom: 8 }}>{erro}</div>}
              <Button variant="primary" size="lg" onClick={iniciar} disabled={busy}>
                {busy ? 'Gerando…' : 'Configurar 2FA agora'}
              </Button>
            </>
          )}
        </div>
      </Card>
    </div>
  );
}
