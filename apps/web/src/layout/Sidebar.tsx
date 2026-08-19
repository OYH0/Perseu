import { useMemo, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { Icons } from '../ui/icons';
import { Avatar, Badge } from '../ui/primitives';
import { buildNav, type NavItem } from '../nav';
import { ABRIR_BUSCA } from './CommandPalette';
import { useAuth } from '../auth/AuthContext';
import { useGrupo } from '../grupo/GrupoContext';

interface SidebarProps {
  collapsed: boolean;
  onToggle: () => void;
  userName: string;
  /** Drawer aberto em telas pequenas (o CSS em responsive.css faz a transição). */
  mobileOpen?: boolean;
  /** Chamado ao navegar — fecha o drawer no celular. */
  onNavigate?: () => void;
}

function SidebarItem({ item, collapsed, onNavigate }: { item: NavItem; collapsed: boolean; onNavigate?: () => void }) {
  const IconC = Icons[item.icon];
  return (
    <NavLink
      to={item.path}
      end={item.path === '/'}
      onClick={onNavigate}
      title={collapsed ? item.label : undefined}
      style={({ isActive }) => ({
        position: 'relative',
        display: 'flex',
        alignItems: 'center',
        gap: 9,
        height: 30,
        padding: collapsed ? 0 : '0 10px',
        borderRadius: 6,
        background: isActive ? 'var(--bg-3)' : 'transparent',
        color: isActive ? 'var(--fg-0)' : 'var(--fg-2)',
        fontSize: 12.5,
        fontWeight: isActive ? 500 : 400,
        textDecoration: 'none',
        justifyContent: collapsed ? 'center' : 'flex-start',
        transition: 'background 0.1s, color 0.1s',
      })}
    >
      {({ isActive }) => (
        <>
          {isActive && (
            <span
              style={{
                position: 'absolute',
                left: -8,
                top: 6,
                bottom: 6,
                width: 2,
                background: 'var(--accent)',
                borderRadius: 2,
              }}
            />
          )}
          <span
            style={{
              display: 'inline-flex',
              color: isActive ? 'var(--accent)' : item.iconColor ?? 'inherit',
              flexShrink: 0,
            }}
          >
            <IconC size={15} strokeWidth={isActive ? 2 : 1.75} />
          </span>
          {!collapsed && (
            <>
              <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {item.label}
              </span>
              {item.badge && (
                <Badge tone={item.badge.tone} style={{ height: 17, padding: '0 5px', fontSize: 10, fontWeight: 600 }}>
                  {item.badge.text}
                </Badge>
              )}
            </>
          )}
        </>
      )}
    </NavLink>
  );
}

export function Sidebar({ collapsed, onToggle, userName, mobileOpen = false, onNavigate }: SidebarProps) {
  const { usuario, empresaSelecionada, podeModulo } = useAuth();
  const { grupo } = useGrupo();

  // Papel real do usuário na empresa ativa (DEV = plataforma) — para o rodapé.
  const papelAtivo: 'master' | 'admin' | 'staff' | 'dev' =
    usuario?.papelSistema === 'dev' ? 'dev' : (empresaSelecionada?.papel ?? 'staff');
  const PAPEL_LABEL: Record<typeof papelAtivo, string> = { master: 'MASTER', admin: 'ADMIN', staff: 'STAFF', dev: 'DEV' };
  const PAPEL_TONE: Record<typeof papelAtivo, 'warning' | 'info' | 'neutral' | 'accent'> = { master: 'warning', admin: 'info', staff: 'neutral', dev: 'accent' };

  const navGroups = useMemo(
    () =>
      buildNav({
        modulosAtivos: grupo?.modulosAtivos,
        tiposEstoque: grupo?.tiposEstoque,
        papel: usuario?.papel,
        podeModulo,
      }),
    // empresaSelecionada entra nas deps: trocar de empresa muda as permissões efetivas.
    [grupo?.modulosAtivos, grupo?.tiposEstoque, usuario?.papel, podeModulo, empresaSelecionada?.id],
  );

  const grupoNome = grupo?.nome ?? '';
  const empresaAtiva = empresaSelecionada?.nome ?? '';

  const [openGroups, setOpenGroups] = useState(
    () => new Set(['home', 'pdv', 'financeiro', 'estoque', 'crm', 'sistema', 'fin-fluxo', 'fin-cadastros', 'fin-relatorios']),
  );

  const toggleGroup = (id: string) => {
    setOpenGroups((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const width = collapsed ? 56 : 224;

  return (
    <aside
      className="app-sidebar"
      data-mobile-open={mobileOpen}
      style={{
        width,
        flexShrink: 0,
        height: '100vh',
        background: 'var(--bg-0)',
        borderRight: '1px solid var(--bd-1)',
        display: 'flex',
        flexDirection: 'column',
        transition: 'width 0.18s ease',
        position: 'relative',
      }}
    >
      {/* Brand */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 9,
          padding: collapsed ? '14px 0' : '14px 14px',
          borderBottom: '1px solid var(--bd-1)',
          height: 56,
          justifyContent: collapsed ? 'center' : 'space-between',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 9, overflow: 'hidden' }}>
          {grupo?.logoUrl ? (
            <div
              style={{
                width: 28,
                height: 28,
                borderRadius: 7,
                background: 'var(--bg-2)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                overflow: 'hidden',
                flexShrink: 0,
              }}
            >
              <img
                src={grupo.logoUrl.startsWith('http') ? grupo.logoUrl : `/api${grupo.logoUrl}`}
                alt={grupo.nome}
                style={{ width: '100%', height: '100%', objectFit: 'contain' }}
              />
            </div>
          ) : (
            <div
              style={{
                width: 28,
                height: 28,
                borderRadius: 7,
                background: 'linear-gradient(135deg, var(--accent), oklch(0.58 0.18 30))',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#fff',
                flexShrink: 0,
                boxShadow: '0 2px 6px oklch(0.72 0.18 50 / 0.3)',
              }}
            >
              <Icons.flame size={15} strokeWidth={2.2} />
            </div>
          )}
          {!collapsed && (
            <div style={{ overflow: 'hidden' }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--fg-0)', lineHeight: 1.1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {empresaAtiva || 'Sistema'}
              </div>
              <div style={{ fontSize: 10.5, color: 'var(--fg-3)', lineHeight: 1.2 }}>{grupoNome || '—'}</div>
            </div>
          )}
        </div>
        {!collapsed && (
          <button
            onClick={onToggle}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--fg-3)',
              padding: 4,
              borderRadius: 4,
              display: 'inline-flex',
            }}
            title="Recolher sidebar"
          >
            <Icons.sidebar size={15} />
          </button>
        )}
      </div>

      {/* Search */}
      {!collapsed && (
        <div style={{ padding: '10px 10px 6px' }}>
          <div
            role="button"
            tabIndex={0}
            onClick={() => window.dispatchEvent(new Event(ABRIR_BUSCA))}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') window.dispatchEvent(new Event(ABRIR_BUSCA)); }}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 7,
              background: 'var(--bg-1)',
              border: '1px solid var(--bd-1)',
              borderRadius: 6,
              padding: '0 9px',
              height: 28,
              color: 'var(--fg-3)',
              fontSize: 12,
              cursor: 'pointer',
            }}
          >
            <Icons.search size={13} />
            <span>Buscar</span>
            <span style={{ marginLeft: 'auto' }}>
              <kbd
                style={{
                  fontFamily: "'Geist Mono', monospace",
                  fontSize: 10,
                  padding: '1px 4px',
                  background: 'var(--bg-2)',
                  border: '1px solid var(--bd-1)',
                  borderRadius: 3,
                  color: 'var(--fg-3)',
                }}
              >
                ⌘K
              </kbd>
            </span>
          </div>
        </div>
      )}

      {/* Nav */}
      <nav style={{ flex: 1, overflowY: 'auto', padding: collapsed ? '10px 8px' : '6px 10px' }}>
        {navGroups.map((g) => {
          const isOpen = openGroups.has(g.id);
          return (
            <div key={g.id} style={{ marginBottom: 8 }}>
              {g.label && !collapsed && (
                <button
                  onClick={() => toggleGroup(g.id)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    width: '100%',
                    padding: '4px 10px',
                    background: 'transparent',
                    border: 'none',
                    color: 'var(--fg-3)',
                    fontSize: 10.5,
                    fontWeight: 600,
                    textTransform: 'uppercase',
                    letterSpacing: '0.06em',
                    marginBottom: 2,
                  }}
                >
                  <span>{g.label}</span>
                  <Icons.chevDown
                    size={11}
                    style={{
                      transform: isOpen ? 'rotate(0deg)' : 'rotate(-90deg)',
                      transition: 'transform 0.15s',
                    }}
                  />
                </button>
              )}
              {g.label && collapsed && (
                <div style={{ height: 1, background: 'var(--bd-1)', margin: '12px 8px 8px' }} />
              )}
              {(isOpen || collapsed) && (
                g.subgroups && g.subgroups.length > 0 ? (
                  collapsed ? (
                    // sidebar recolhida: itens de topo + das subseções em lista plana (só ícones)
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                      {[...g.items, ...g.subgroups.flatMap((sg) => sg.items)].map((it) => (
                        <SidebarItem key={it.id} item={it} collapsed={collapsed} />
                      ))}
                    </div>
                  ) : (
                    <>
                      {/* itens de uso diário, fora das subseções */}
                      {g.items.length > 0 && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 1, marginBottom: g.items.length ? 4 : 0 }}>
                          {g.items.map((it) => (
                            <SidebarItem key={it.id} item={it} collapsed={collapsed} />
                          ))}
                        </div>
                      )}
                      {g.subgroups.map((sg) => {
                      const sgOpen = openGroups.has(sg.id);
                      return (
                        <div key={sg.id} style={{ marginBottom: 3 }}>
                          <button
                            onClick={() => toggleGroup(sg.id)}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              width: '100%',
                              padding: '3px 10px 3px 12px',
                              background: 'transparent',
                              border: 'none',
                              color: 'var(--fg-3)',
                              fontSize: 10,
                              fontWeight: 500,
                              letterSpacing: '0.03em',
                            }}
                          >
                            <span>{sg.label}</span>
                            <Icons.chevDown
                              size={10}
                              style={{ transform: sgOpen ? 'rotate(0deg)' : 'rotate(-90deg)', transition: 'transform 0.15s', opacity: 0.7 }}
                            />
                          </button>
                          {sgOpen && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                              {sg.items.map((it) => (
                                <SidebarItem key={it.id} item={it} collapsed={collapsed} />
                              ))}
                            </div>
                          )}
                        </div>
                      );
                      })}
                    </>
                  )
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                    {g.items.map((it) => (
                      <SidebarItem key={it.id} item={it} collapsed={collapsed} />
                    ))}
                  </div>
                )
              )}
            </div>
          );
        })}
      </nav>

      {/* User */}
      <div style={{ borderTop: '1px solid var(--bd-1)', padding: 10 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 9,
            padding: 6,
            borderRadius: 6,
            background: 'var(--bg-1)',
            border: '1px solid var(--bd-1)',
            justifyContent: collapsed ? 'center' : 'flex-start',
          }}
        >
          <Avatar name={userName} size={26} role={papelAtivo === 'dev' ? 'master' : papelAtivo} />
          {!collapsed && (
            <>
              <div style={{ flex: 1, overflow: 'hidden' }}>
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 500,
                    color: 'var(--fg-0)',
                    lineHeight: 1.2,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {userName}
                </div>
                <div style={{ marginTop: 1 }}>
                  <Badge tone={PAPEL_TONE[papelAtivo]} style={{ height: 14, padding: '0 4px', fontSize: 9, fontWeight: 600 }}>
                    {PAPEL_LABEL[papelAtivo]}
                  </Badge>
                </div>
              </div>
              <button
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--fg-3)',
                  padding: 4,
                  borderRadius: 4,
                  display: 'inline-flex',
                }}
                title="Sair"
              >
                <Icons.logout size={14} />
              </button>
            </>
          )}
        </div>
      </div>

      {collapsed && (
        <button
          onClick={onToggle}
          style={{
            position: 'absolute',
            top: 18,
            right: -11,
            zIndex: 5,
            width: 22,
            height: 22,
            borderRadius: 22,
            background: 'var(--bg-2)',
            border: '1px solid var(--bd-1)',
            color: 'var(--fg-2)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
          title="Expandir"
        >
          <Icons.chevRight size={12} />
        </button>
      )}
    </aside>
  );
}
