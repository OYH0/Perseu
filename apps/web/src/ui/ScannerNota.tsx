import { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Modal } from './Modal';
import { Button, Input } from './primitives';
import { Icons } from './icons';
import { extrairChaveNFe, parseChaveNFe, type ChaveNFe } from '@churrascaria/shared';

/**
 * Leitor de chave de acesso (QR da DANFE, imagem ou digitação).
 *
 * Vivia em `screens/despesas/` e servia só ao lançamento de despesa. Subiu para
 * `ui/` quando Compras passou a receber documento por chave (ADR-016): a chave
 * não é assunto de uma tela, é uma forma de entrada do sistema.
 */

type Modo = 'camera' | 'imagem' | 'manual';

interface Props {
  open: boolean;
  onClose: () => void;
  /** Chamado quando uma chave válida é confirmada pelo usuário. */
  onConfirmar: (chave: ChaveNFe) => void;
}

const REGION_CAMERA = 'qr-region-camera';
const REGION_FILE = 'qr-region-file';

export function ScannerNota({ open, onClose, onConfirmar }: Props) {
  const [modo, setModo] = useState<Modo>('camera');
  const [erro, setErro] = useState<string | null>(null);
  const [parsed, setParsed] = useState<ChaveNFe | null>(null);
  const [manual, setManual] = useState('');
  const [cameraOk, setCameraOk] = useState(false);
  const scannerRef = useRef<Html5Qrcode | null>(null);

  // Reinicia tudo ao fechar
  useEffect(() => {
    if (!open) {
      setModo('camera');
      setErro(null);
      setParsed(null);
      setManual('');
      setCameraOk(false);
    }
  }, [open]);

  /** Valida e, se ok, guarda o resultado para o usuário confirmar. */
  function processar(conteudo: string): boolean {
    const chave = extrairChaveNFe(conteudo);
    if (!chave) {
      setErro('Não reconheci uma chave de NF-e/NFC-e nesse conteúdo.');
      return false;
    }
    const p = parseChaveNFe(chave);
    if (!p || !p.dvValido) {
      setErro('Chave encontrada, mas o dígito verificador não confere — confira a leitura.');
      return false;
    }
    setErro(null);
    setParsed(p);
    return true;
  }

  // Ciclo de vida da câmera
  useEffect(() => {
    if (!open || modo !== 'camera' || parsed) return;
    const el = document.getElementById(REGION_CAMERA);
    if (!el) return;

    let cancelado = false;
    const scanner = new Html5Qrcode(REGION_CAMERA, { verbose: false });
    scannerRef.current = scanner;
    setErro(null);

    scanner
      .start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 240, height: 240 } },
        (decoded) => {
          if (cancelado) return;
          if (processar(decoded)) {
            cancelado = true;
            scanner.stop().catch(() => undefined);
          }
        },
        () => undefined, // erros por frame são esperados, ignorar
      )
      .then(() => {
        if (!cancelado) setCameraOk(true);
      })
      .catch(() => {
        setCameraOk(false);
        setErro('Sem acesso à câmera. Use "Enviar imagem" ou digite a chave manualmente.');
      });

    return () => {
      cancelado = true;
      const s = scannerRef.current;
      scannerRef.current = null;
      setCameraOk(false);
      if (s) {
        try {
          s.stop()
            .then(() => s.clear())
            .catch(() => undefined);
        } catch {
          /* já parado */
        }
      }
    };
  }, [open, modo, parsed]);

  async function onArquivo(file: File | undefined) {
    if (!file) return;
    setErro(null);
    const scanner = new Html5Qrcode(REGION_FILE, { verbose: false });
    try {
      const decoded = await scanner.scanFile(file, false);
      processar(decoded);
    } catch {
      setErro('Não encontrei um QR Code legível nessa imagem. Tente outra foto ou digite a chave.');
    } finally {
      try {
        scanner.clear();
      } catch {
        /* noop */
      }
    }
  }

  const trocarModo = (m: Modo) => {
    setErro(null);
    setModo(m);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Escanear nota fiscal"
      subtitle="NF-e / NFC-e — lê o QR Code ou a chave de 44 dígitos"
      width={460}
    >
      {!parsed && (
        <>
          {/* seletor de modo */}
          <div style={{ display: 'flex', gap: 6, marginBottom: 14 }}>
            <ModoBtn ativo={modo === 'camera'} onClick={() => trocarModo('camera')} icon={<Icons.eye size={13} />} label="Câmera" />
            <ModoBtn ativo={modo === 'imagem'} onClick={() => trocarModo('imagem')} icon={<Icons.download size={13} />} label="Enviar imagem" />
            <ModoBtn ativo={modo === 'manual'} onClick={() => trocarModo('manual')} icon={<Icons.edit size={13} />} label="Digitar chave" />
          </div>

          {modo === 'camera' && (
            <div>
              <div
                id={REGION_CAMERA}
                style={{
                  width: '100%',
                  minHeight: 240,
                  borderRadius: 8,
                  overflow: 'hidden',
                  background: 'var(--bg-0)',
                  border: '1px solid var(--bd-1)',
                }}
              />
              <p style={{ fontSize: 13, color: 'var(--fg-3)', marginTop: 8 }}>
                {cameraOk
                  ? 'Aponte para o QR Code impresso no cupom/nota.'
                  : 'Iniciando câmera… autorize o acesso quando solicitado.'}
              </p>
            </div>
          )}

          {modo === 'imagem' && (
            <div>
              <label
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  padding: '32px 16px',
                  border: '1.5px dashed var(--bd-2)',
                  borderRadius: 8,
                  background: 'var(--bg-0)',
                  cursor: 'pointer',
                  textAlign: 'center',
                }}
              >
                <Icons.download size={22} />
                <span style={{ fontSize: 14, fontWeight: 500 }}>Selecionar foto do cupom</span>
                <span style={{ fontSize: 13, color: 'var(--fg-3)' }}>
                  Tire/escolha uma foto onde o QR Code apareça nítido
                </span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  style={{ display: 'none' }}
                  onChange={(e) => onArquivo(e.target.files?.[0])}
                />
              </label>
              {/* região exigida pela lib para decodificar o arquivo */}
              <div id={REGION_FILE} style={{ display: 'none' }} />
            </div>
          )}

          {modo === 'manual' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                processar(manual);
              }}
              style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
            >
              <span style={{ fontSize: 13, color: 'var(--fg-3)' }}>
                Cole a chave de acesso (44 dígitos) ou o link do QR Code da nota:
              </span>
              <Input
                value={manual}
                onChange={(e) => setManual(e.target.value)}
                placeholder="0000 0000 0000 0000 0000 0000 0000 0000 0000 0000 0000"
                style={{ width: '100%' }}
                autoFocus
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <Button variant="primary" type="submit" disabled={manual.trim().length < 44}>
                  Verificar chave
                </Button>
              </div>
            </form>
          )}

          {erro && (
            <div
              style={{
                marginTop: 12,
                padding: '8px 10px',
                borderRadius: 6,
                background: 'var(--danger-soft)',
                color: 'var(--danger)',
                fontSize: 14,
              }}
            >
              {erro}
            </div>
          )}

          <div
            style={{
              marginTop: 14,
              paddingTop: 12,
              borderTop: '1px solid var(--bd-1)',
              fontSize: 13,
              color: 'var(--fg-3)',
              lineHeight: 1.5,
            }}
          >
            <Icons.shield size={11} style={{ verticalAlign: '-1px', marginRight: 4 }} />
            A chave traz emitente, número e data da nota. O <strong>valor (R$)</strong> não vem no QR Code —
            você confirma na próxima etapa.
          </div>
        </>
      )}

      {parsed && (
        <div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '8px 10px',
              borderRadius: 6,
              background: 'var(--success-soft)',
              color: 'var(--success)',
              fontSize: 14,
              fontWeight: 500,
              marginBottom: 14,
            }}
          >
            <Icons.check size={14} />
            Nota reconhecida e validada (dígito verificador OK)
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <Campo label="Documento" valor={parsed.modelo} />
            <Campo label="UF" valor={parsed.uf} />
            <Campo label="Número" valor={String(parsed.numeroInt)} />
            <Campo label="Série" valor={parsed.serie} />
            <Campo label="Emitente (CNPJ)" valor={parsed.cnpjFormatado} mono />
            <Campo label="Emissão" valor={`${String(parsed.mes).padStart(2, '0')}/${parsed.ano}`} />
            <div style={{ gridColumn: '1 / span 2' }}>
              <Campo label="Chave de acesso" valor={parsed.chave} mono />
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginTop: 18 }}>
            <Button variant="ghost" onClick={() => setParsed(null)}>
              Escanear outra
            </Button>
            <Button variant="primary" icon={<Icons.plus size={13} />} onClick={() => onConfirmar(parsed)}>
              Lançar despesa
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

function ModoBtn({
  ativo,
  onClick,
  icon,
  label,
}: {
  ativo: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        flex: 1,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        padding: '8px 6px',
        borderRadius: 7,
        border: `1px solid ${ativo ? 'var(--accent)' : 'var(--bd-1)'}`,
        background: ativo ? 'var(--accent-soft)' : 'transparent',
        color: ativo ? 'var(--accent)' : 'var(--fg-2)',
        fontSize: 13,
        fontWeight: 500,
        cursor: 'pointer',
      }}
    >
      {icon}
      {label}
    </button>
  );
}

function Campo({ label, valor, mono }: { label: string; valor: string; mono?: boolean }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      <span
        style={{
          fontSize: 12,
          color: 'var(--fg-3)',
          textTransform: 'uppercase',
          letterSpacing: '0.05em',
          fontWeight: 500,
        }}
      >
        {label}
      </span>
      <span className={mono ? 'mono' : undefined} style={{ fontSize: 14, color: 'var(--fg-0)', wordBreak: 'break-all' }}>
        {valor}
      </span>
    </div>
  );
}
