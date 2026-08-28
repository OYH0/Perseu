import { useMemo, useState, useRef, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Icons } from '../ui/icons';
import { Avatar, Badge, Button } from '../ui/primitives';
import { buildNav, resolveCrumbs } from '../nav';
import { useAuth } from '../auth/AuthContext';
import { useGrupo } from '../grupo/GrupoContext';
import { api } from '../lib/api';

interface TopbarProps {
  /** Abre/fecha o drawer da sidebar (só aparece em telas pequenas). */
  onOpenMenu?: () => void;
  userName: string;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onSignOut?: () => void;
}

export function Topbar({ onOpenMenu, userName, theme, onToggleTheme, onSignOut }: TopbarProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { usuario, empresaSelecionada, setEmpresa, podeModulo } = useAuth();
  const { grupo } = useGrupo();
  const navGroups = useMemo(
    () =>
      buildNav({
        modulosAtivos: grupo?.modulosAtivos,
        tiposEstoque: grupo?.tiposEstoque,
        papel: usuario?.papel,
      }),
    [grupo?.modulosAtivos, grupo?.tiposEstoque, usuario?.papel],
  );
  const { group, label } = resolveCrumbs(location.pathname, navGroups, grupo?.tiposEstoque);
  const qc = useQueryClient();

  return (
    <header
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 14,
        padding: '0 18px',
        height: 48,
        borderBottom: '1px solid var(--bd-1)',
        background: 'var(--bg-0)',
        flexShrink: 0,
        overflow: 'hidden',
      }}
    >
      {/* Hambúrguer: abre o drawer da sidebar. Só existe em telas pequenas (CSS). */}
      <button
        className="only-mobile"
        onClick={onOpenMenu}
        aria-label="Abrir menu"
        style={{
          alignItems: 'center',
          justifyContent: 'center',
          width: 32,
          height: 32,
          marginLeft: -6,
          borderRadius: 6,
          border: '1px solid var(--bd-1)',
          background: 'transparent',
          color: 'var(--fg-1)',
          cursor: 'pointer',
          flexShrink: 0,
        }}
      >
        <Icons.sidebar size={15} />
      </button>
      <div className="hide-mobile" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 14 }}>
        <span style={{ color: 'var(--fg-3)' }}>{group}</span>
        <span style={{ color: 'var(--fg-4)' }}>/</span>
        <span style={{ color: 'var(--fg-0)', fontWeight: 500 }}>{label}</span>
      </div>

      <div style={{ flex: 1 }} />

      {usuario && usuario.empresas.length > 0 && (
        <EmpresaSwitcher
          empresas={usuario.empresas}
          selecionadaId={empresaSelecionada?.id}
          onTrocar={async (id) => {
            setEmpresa(id);
            // persiste no backend
            try {
              await api.patch('/settings/preferences', { empresaPadraoId: id });
            } catch {
              /* não bloqueia se falhar */
            }
            // invalida TODAS as queries — empresa mudou, dados mudam
            qc.invalidateQueries();
          }}
        />
      )}

      <Button
        variant="ghost"
        size="icon"
        title={theme === 'light' ? 'Modo escuro' : 'Modo claro'}
        onClick={onToggleTheme}
      >
        {theme === 'light' ? <Icons.moon size={14} /> : <Icons.sun size={14} />}
      </Button>

      {podeModulo('alertas') && (
        <Button variant="ghost" size="icon" title="Alertas" onClick={() => navigate('/alertas')}>
          <span style={{ position: 'relative', display: 'inline-flex' }}>
            <Icons.bell size={14} />
            <span
              style={{
                position: 'absolute',
                top: -2,
                right: -2,
                width: 7,
                height: 7,
                borderRadius: 7,
                background: 'var(--danger)',
                border: '1.5px solid var(--bg-0)',
              }}
            />
          </span>
        </Button>
      )}

      <div className="hide-mobile" style={{ height: 18, width: 1, background: 'var(--bd-1)' }} />

      {/* O selo do plano é o item menos essencial da barra: no celular ele era o
          que empurrava a linha para fora da tela e cortava o usuário à direita. */}
      <span className="hide-mobile"><Badge tone="warning">Enterprise</Badge></span>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '3px 9px 3px 3px',
          background: 'var(--bg-1)',
          border: '1px solid var(--bd-1)',
          borderRadius: 7,
        }}
      >
        <Avatar name={userName} size={22} role="master" />
        {/* No celular fica só o avatar: o nome era o que sobrava cortado na borda. */}
        <span className="hide-mobile" style={{ fontSize: 14, fontWeight: 500 }}>{userName.split(' ')[0]}</span>
        {onSignOut && (
          <Button variant="ghost" size="iconSm" title="Sair" onClick={onSignOut}>
            <Icons.logout size={12} />
          </Button>
        )}
      </div>
    </header>
  );
}

interface EmpresaSwitcherProps {
  empresas: { id: string; nome: string; papel: 'master' | 'admin' | 'staff' }[];
  selecionadaId?: string;
  onTrocar: (id: string) => void;
}

function EmpresaSwitcher({ empresas, selecionadaId, onTrocar }: EmpresaSwitcherProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onClickFora = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    if (open) document.addEventListener('mousedown', onClickFora);
    return () => document.removeEventListener('mousedown', onClickFora);
  }, [open]);

  const ativa = empresas.find((e) => e.id === selecionadaId) ?? empresas[0];
  if (!ativa) return null;

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button
        onClick={() => setOpen(!open)}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 7,
          padding: '0 10px',
          height: 28,
          background: 'var(--bg-1)',
          border: '1px solid var(--bd-1)',
          borderRadius: 6,
          color: 'var(--fg-1)',
          fontSize: 14,
          fontWeight: 500,
          cursor: 'pointer',
        }}
        title="Trocar empresa ativa"
      >
        <Icons.building size={12} />
        {/* Trunca em vez de empurrar: no celular o nome longo da empresa era o que
            estourava a barra e cortava os controles da direita. */}
        <span className="nome-empresa" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {ativa.nome}
        </span>
        <Icons.chevDown size={11} style={{ color: 'var(--fg-3)' }} />
      </button>

      {open && (
        <div
          style={{
            position: 'absolute',
            top: 'calc(100% + 6px)',
            right: 0,
            minWidth: 240,
            background: 'var(--bg-1)',
            border: '1px solid var(--bd-2)',
            borderRadius: 8,
            boxShadow: '0 12px 32px rgba(0,0,0,0.4)',
            padding: 4,
            zIndex: 50,
          }}
        >
          <div
            style={{
              padding: '6px 10px',
              fontSize: 12,
              color: 'var(--fg-3)',
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
              fontWeight: 600,
            }}
          >
            Empresa ativa
          </div>
          {empresas.map((e) => {
            const isActive = e.id === selecionadaId;
            return (
              <button
                key={e.id}
                onClick={() => {
                  onTrocar(e.id);
                  setOpen(false);
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  width: '100%',
                  padding: '8px 10px',
                  borderRadius: 6,
                  border: 'none',
                  background: isActive ? 'var(--bg-3)' : 'transparent',
                  color: 'var(--fg-1)',
                  fontSize: 14,
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
                onMouseEnter={(ev) => {
                  if (!isActive) (ev.currentTarget as HTMLButtonElement).style.background = 'var(--bg-2)';
                }}
                onMouseLeave={(ev) => {
                  if (!isActive) (ev.currentTarget as HTMLButtonElement).style.background = 'transparent';
                }}
              >
                <Icons.building size={13} style={{ color: isActive ? 'var(--accent)' : 'var(--fg-3)' }} />
                <span style={{ flex: 1, fontWeight: isActive ? 500 : 400 }}>{e.nome}</span>
                <Badge tone={e.papel === 'master' ? 'warning' : e.papel === 'admin' ? 'info' : 'neutral'}>
                  {e.papel}
                </Badge>
                {isActive && <Icons.check size={12} style={{ color: 'var(--accent)' }} />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
