/**
 * Avisos flutuantes — o canto inferior direito da tela.
 *
 * Não é o banner de sucesso das telas de cadastro: aquele responde a uma ação que
 * o usuário acabou de fazer e vive dentro do formulário. Este é o oposto — chega
 * sem ninguém pedir, porque o servidor descobriu um problema crítico enquanto a
 * pessoa fazia outra coisa. Por isso é fixo na viewport, sobrepõe o conteúdo e
 * some sozinho.
 *
 * Fica só enquanto a janela está em primeiro plano. Com o app atrás, quem avisa é
 * o sistema operacional (ver useAvisosCriticos).
 */
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Icons } from './icons';

export interface Toast {
  id: string;
  titulo: string;
  descricao?: string | undefined;
  tom: 'danger' | 'warning' | 'info' | 'success';
  /** Rota para abrir ao clicar. Sem isso o toast é só informativo. */
  href?: string | undefined;
}

const Ctx = createContext<{ mostrar: (t: Omit<Toast, 'id'>) => void }>({ mostrar: () => undefined });

/** Dispara um aviso flutuante de qualquer lugar da árvore. */
export function useToasts() {
  return useContext(Ctx);
}

const DURACAO = 8000; // crítico merece mais que os 3-4s de um "salvo com sucesso"

export function ToastProvider({ children }: { children: ReactNode }) {
  const [itens, setItens] = useState<Toast[]>([]);
  // Timers guardados para poder cancelar no unmount — senão um setState cai numa
  // árvore desmontada quando o usuário sai da página logo após um aviso.
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const fechar = useCallback((id: string) => {
    setItens((xs) => xs.filter((x) => x.id !== id));
    const t = timers.current[id];
    if (t) { clearTimeout(t); delete timers.current[id]; }
  }, []);

  const mostrar = useCallback((t: Omit<Toast, 'id'>) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setItens((xs) => [...xs.slice(-2), { ...t, id }]); // no máximo 3 na tela
    timers.current[id] = setTimeout(() => fechar(id), DURACAO);
  }, [fechar]);

  useEffect(() => () => { Object.values(timers.current).forEach(clearTimeout); }, []);

  return (
    <Ctx.Provider value={{ mostrar }}>
      {children}
      <div
        aria-live="polite"
        style={{
          position: 'fixed', right: 16, bottom: 16, zIndex: 3000,
          display: 'flex', flexDirection: 'column', gap: 8,
          width: 'min(360px, calc(100vw - 32px))', pointerEvents: 'none',
        }}
      >
        {itens.map((t) => (
          <div
            key={t.id}
            data-testid="toast"
            className="fade-in"
            onClick={() => { if (t.href) window.location.hash = ''; if (t.href) window.location.assign(t.href); fechar(t.id); }}
            style={{
              pointerEvents: 'auto',
              cursor: t.href ? 'pointer' : 'default',
              background: 'var(--bg-1)',
              border: '1px solid var(--bd-1)',
              borderLeft: `3px solid var(--${t.tom})`,
              borderRadius: 10,
              boxShadow: '0 8px 24px rgba(0,0,0,.28)',
              padding: '11px 12px',
              display: 'flex', alignItems: 'flex-start', gap: 10,
            }}
          >
            <span style={{ color: `var(--${t.tom})`, flexShrink: 0, marginTop: 1 }}>
              <Icons.bell size={15} />
            </span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--fg-1)' }}>{t.titulo}</div>
              {t.descricao && (
                <div style={{ fontSize: 13, color: 'var(--fg-3)', marginTop: 2 }}>{t.descricao}</div>
              )}
            </div>
            <button
              onClick={(e) => { e.stopPropagation(); fechar(t.id); }}
              aria-label="Fechar aviso"
              style={{ background: 'none', border: 'none', color: 'var(--fg-3)', cursor: 'pointer', padding: 2, lineHeight: 0 }}
            >
              <Icons.x size={13} />
            </button>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
