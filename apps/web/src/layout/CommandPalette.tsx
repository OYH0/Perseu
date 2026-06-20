import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icons } from '../ui/icons';
import { buildNav } from '../nav';
import { useAuth } from '../auth/AuthContext';
import { useGrupo } from '../grupo/GrupoContext';

/** Evento global para abrir a paleta (disparado pela caixa "Buscar" da sidebar). */
export const ABRIR_BUSCA = 'perseu:abrir-busca';

interface ItemBusca {
  id: string;
  label: string;
  path: string;
  icon: keyof typeof Icons;
  grupo: string;
}

/**
 * Command palette (⌘K / Ctrl+K): navegação rápida entre as telas que o usuário
 * pode acessar. Respeita o RBAC (usa o mesmo buildNav filtrado por permissão).
 */
export function CommandPalette() {
  const [aberto, setAberto] = useState(false);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const navigate = useNavigate();
  const { usuario, empresaSelecionada, podeModulo } = useAuth();
  const { grupo } = useGrupo();

  const itens = useMemo<ItemBusca[]>(() => {
    const groups = buildNav({
      modulosAtivos: grupo?.modulosAtivos,
      tiposEstoque: grupo?.tiposEstoque,
      papel: usuario?.papel,
      podeModulo,
    });
    return groups.flatMap((g) =>
      [...g.items, ...(g.subgroups ?? []).flatMap((s) => s.items)].map((it) => ({
        id: it.id, label: it.label, path: it.path, icon: it.icon, grupo: g.label ?? 'Geral',
      })),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grupo?.modulosAtivos, grupo?.tiposEstoque, usuario?.papel, empresaSelecionada?.id]);

  const filtrados = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return itens;
    return itens.filter((i) => i.label.toLowerCase().includes(t) || i.grupo.toLowerCase().includes(t));
  }, [q, itens]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setAberto((o) => !o); }
      else if (e.key === 'Escape') setAberto(false);
    };
    const onAbrir = () => setAberto(true);
    window.addEventListener('keydown', onKey);
    window.addEventListener(ABRIR_BUSCA, onAbrir);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener(ABRIR_BUSCA, onAbrir); };
  }, []);

  useEffect(() => { if (aberto) { setQ(''); setSel(0); } }, [aberto]);
  useEffect(() => { setSel(0); }, [q]);

  if (!aberto) return null;

  const ir = (path: string) => { setAberto(false); navigate(path); };

  const onKeyLista = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(s + 1, filtrados.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); const it = filtrados[sel]; if (it) ir(it.path); }
  };

  return (
    <div
      onMouseDown={() => setAberto(false)}
      style={{ position: 'fixed', inset: 0, zIndex: 200, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', paddingTop: '12vh' }}
    >
      <div
        onMouseDown={(e) => e.stopPropagation()}
        style={{ width: 'min(560px, 92vw)', background: 'var(--bg-1)', border: '1px solid var(--bd-2)', borderRadius: 10, boxShadow: '0 24px 64px rgba(0,0,0,0.5)', overflow: 'hidden' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 9, padding: '12px 14px', borderBottom: '1px solid var(--bd-1)' }}>
          <Icons.search size={15} style={{ color: 'var(--fg-3)' }} />
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onKeyLista}
            placeholder="Buscar telas… (ex.: pedidos, DRE, fornecedores)"
            style={{ flex: 1, background: 'transparent', border: 'none', outline: 'none', color: 'var(--fg-0)', fontSize: 14 }}
          />
          <kbd style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10, padding: '2px 5px', background: 'var(--bg-2)', border: '1px solid var(--bd-1)', borderRadius: 4, color: 'var(--fg-3)' }}>ESC</kbd>
        </div>
        <div style={{ maxHeight: '50vh', overflowY: 'auto', padding: 6 }}>
          {filtrados.length === 0 ? (
            <div style={{ padding: 24, textAlign: 'center', color: 'var(--fg-3)', fontSize: 12.5 }}>Nada encontrado para “{q}”.</div>
          ) : (
            filtrados.map((it, i) => {
              const IconC = Icons[it.icon];
              const ativo = i === sel;
              return (
                <button
                  key={it.id}
                  onMouseEnter={() => setSel(i)}
                  onClick={() => ir(it.path)}
                  style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '9px 10px', borderRadius: 7, border: 'none', background: ativo ? 'var(--bg-3)' : 'transparent', color: 'var(--fg-0)', fontSize: 13, cursor: 'pointer', textAlign: 'left' }}
                >
                  <span style={{ display: 'inline-flex', color: ativo ? 'var(--accent)' : 'var(--fg-3)' }}><IconC size={15} /></span>
                  <span style={{ flex: 1 }}>{it.label}</span>
                  <span style={{ fontSize: 11, color: 'var(--fg-3)' }}>{it.grupo}</span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
