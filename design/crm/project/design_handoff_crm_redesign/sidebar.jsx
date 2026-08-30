/* Sidebar with grouped navigation */

const NAV_GROUPS = [
  {
    id: 'home',
    items: [
      { id: 'dashboard', label: 'Visão Geral', icon: 'home' },
    ],
  },
  {
    id: 'financeiro',
    label: 'Financeiro',
    items: [
      { id: 'despesas', label: 'Despesas', icon: 'trendingDown', badge: { tone: 'danger', text: '5' } },
      { id: 'receitas', label: 'Receitas', icon: 'trending' },
      { id: 'relatorios', label: 'Relatórios', icon: 'chart' },
      { id: 'companhia', label: 'Cia. Churrasco', icon: 'building' },
      { id: 'aurora-norte', label: 'Aurora Norte', icon: 'building' },
      { id: 'johnny', label: 'Johnny Rockets', icon: 'building' },
    ],
  },
  {
    id: 'estoque',
    label: 'Estoque',
    items: [
      { id: 'inventory', label: 'Inventário', icon: 'layers' },
      { id: 'camara-fria', label: 'Câmara Fria', icon: 'snowflake', badge: { tone: 'danger', text: '31' } },
      { id: 'camara-refrigerada', label: 'Câmara Refrigerada', icon: 'thermometer', badge: { tone: 'warning', text: '99' } },
      { id: 'estoque-seco', label: 'Estoque Seco', icon: 'package' },
      { id: 'bebidas', label: 'Bebidas', icon: 'bottle' },
      { id: 'descartaveis', label: 'Descartáveis', icon: 'trash' },
      { id: 'pedidos', label: 'Pedidos', icon: 'cart', badge: { tone: 'accent', text: '6' } },
      { id: 'abc', label: 'Análise ABC', icon: 'barChart' },
      { id: 'alertas', label: 'Alertas', icon: 'bell', badge: { tone: 'warning', text: '5' } },
    ],
  },
  {
    id: 'crm',
    label: 'CRM',
    items: [
      { id: 'clientes', label: 'Clientes', icon: 'users' },
      { id: 'fornecedores', label: 'Fornecedores', icon: 'truck' },
      { id: 'rh', label: 'RH / Equipe', icon: 'briefcase' },
    ],
  },
  {
    id: 'sistema',
    label: 'Sistema',
    items: [
      { id: 'settings', label: 'Configurações', icon: 'settings' },
      { id: 'master', label: 'Painel Master', icon: 'shield', badge: { tone: 'accent', text: 'PRO' } },
    ],
  },
];

const NavItem = ({ item, active, collapsed, onClick }) => {
  const isActive = active === item.id;
  const IconC = Icons[item.icon];
  return (
    <button
      onClick={() => onClick(item.id)}
      title={collapsed ? item.label : undefined}
      style={{
        display: 'flex', alignItems: 'center', gap: 9,
        width: '100%',
        padding: collapsed ? '0' : '0 10px',
        height: 30,
        background: isActive ? 'var(--bg-3)' : 'transparent',
        border: 'none',
        borderRadius: 6,
        color: isActive ? 'var(--fg-0)' : 'var(--fg-2)',
        fontSize: 12.5, fontWeight: isActive ? 500 : 400,
        textAlign: 'left',
        cursor: 'pointer',
        transition: 'background 0.1s, color 0.1s',
        position: 'relative',
        justifyContent: collapsed ? 'center' : 'flex-start',
      }}
      onMouseEnter={(e) => {
        if (!isActive) {
          e.currentTarget.style.background = 'var(--bg-2)';
          e.currentTarget.style.color = 'var(--fg-1)';
        }
      }}
      onMouseLeave={(e) => {
        if (!isActive) {
          e.currentTarget.style.background = 'transparent';
          e.currentTarget.style.color = 'var(--fg-2)';
        }
      }}
    >
      {isActive && (
        <span style={{
          position: 'absolute', left: -8, top: 6, bottom: 6, width: 2,
          background: 'var(--accent)', borderRadius: 2,
        }} />
      )}
      <span style={{ display: 'inline-flex', color: isActive ? 'var(--accent)' : 'inherit', flexShrink: 0 }}>
        <IconC size={15} strokeWidth={isActive ? 2 : 1.75} />
      </span>
      {!collapsed && (
        <>
          <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.label}</span>
          {item.badge && (
            <Badge tone={item.badge.tone} style={{ height: 17, padding: '0 5px', fontSize: 10, fontWeight: 600 }}>
              {item.badge.text}
            </Badge>
          )}
        </>
      )}
    </button>
  );
};

const NavGroup = ({ group, active, collapsed, onClick, openGroups, toggleGroup }) => {
  const isOpen = openGroups.has(group.id);
  return (
    <div style={{ marginBottom: 8 }}>
      {group.label && !collapsed && (
        <button
          onClick={() => toggleGroup(group.id)}
          style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            width: '100%', padding: '4px 10px 4px 10px',
            background: 'transparent', border: 'none',
            color: 'var(--fg-3)',
            fontSize: 10.5, fontWeight: 600,
            textTransform: 'uppercase', letterSpacing: '0.06em',
            cursor: 'pointer',
            marginBottom: 2,
          }}
        >
          <span>{group.label}</span>
          <Icons.chevDown size={11} style={{ transform: isOpen ? 'rotate(0deg)' : 'rotate(-90deg)', transition: 'transform 0.15s' }} />
        </button>
      )}
      {group.label && collapsed && (
        <div style={{ height: 1, background: 'var(--bd-1)', margin: '12px 8px 8px' }} />
      )}
      {(isOpen || collapsed) && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
          {group.items.map(item => (
            <NavItem key={item.id} item={item} active={active} collapsed={collapsed} onClick={onClick} />
          ))}
        </div>
      )}
    </div>
  );
};

const Sidebar = ({ active, onNavigate, collapsed, onToggle }) => {
  const [openGroups, setOpenGroups] = useState(new Set(['home', 'financeiro', 'estoque', 'crm', 'sistema']));
  const toggleGroup = (id) => {
    setOpenGroups(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const width = collapsed ? 56 : 224;

  return (
    <aside style={{
      width, flexShrink: 0,
      height: '100vh',
      background: 'var(--bg-0)',
      borderRight: '1px solid var(--bd-1)',
      display: 'flex', flexDirection: 'column',
      transition: 'width 0.18s ease',
      position: 'relative',
    }}>
      {/* Brand */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 9,
        padding: collapsed ? '14px 0' : '14px 14px',
        borderBottom: '1px solid var(--bd-1)',
        height: 56,
        justifyContent: collapsed ? 'center' : 'space-between',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 9, overflow: 'hidden' }}>
          <div style={{
            width: 28, height: 28, borderRadius: 7,
            background: 'linear-gradient(135deg, var(--accent), oklch(0.58 0.18 30))',
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
            color: '#fff', flexShrink: 0,
            boxShadow: '0 2px 6px oklch(0.72 0.18 50 / 0.3)',
          }}>
            <Icons.flame size={15} strokeWidth={2.2} />
          </div>
          {!collapsed && (
            <div style={{ overflow: 'hidden' }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--fg-0)', lineHeight: 1.1 }}>Companhia</div>
              <div style={{ fontSize: 10.5, color: 'var(--fg-3)', lineHeight: 1.2 }}>Grupo Aurora</div>
            </div>
          )}
        </div>
        {!collapsed && (
          <button onClick={onToggle} style={{
            background: 'transparent', border: 'none', color: 'var(--fg-3)',
            padding: 4, borderRadius: 4, display: 'inline-flex', cursor: 'pointer',
          }} title="Recolher sidebar">
            <Icons.sidebar size={15} />
          </button>
        )}
      </div>

      {/* Search */}
      {!collapsed && (
        <div style={{ padding: '10px 10px 6px' }}>
          <div style={{
            display: 'flex', alignItems: 'center', gap: 7,
            background: 'var(--bg-1)',
            border: '1px solid var(--bd-1)',
            borderRadius: 6,
            padding: '0 9px',
            height: 28,
            color: 'var(--fg-3)',
            fontSize: 12,
            cursor: 'text',
          }}>
            <Icons.search size={13} />
            <span>Buscar</span>
            <span style={{ marginLeft: 'auto', display: 'flex', gap: 2 }}>
              <kbd style={{
                fontFamily: "'Geist Mono', monospace",
                fontSize: 10, padding: '1px 4px',
                background: 'var(--bg-2)', border: '1px solid var(--bd-1)',
                borderRadius: 3, color: 'var(--fg-3)',
              }}>⌘K</kbd>
            </span>
          </div>
        </div>
      )}

      {/* Nav */}
      <nav style={{
        flex: 1, overflowY: 'auto',
        padding: collapsed ? '10px 8px' : '6px 10px',
      }}>
        {NAV_GROUPS.map(g => (
          <NavGroup key={g.id} group={g} active={active} collapsed={collapsed}
            onClick={onNavigate} openGroups={openGroups} toggleGroup={toggleGroup} />
        ))}
      </nav>

      {/* User */}
      <div style={{
        borderTop: '1px solid var(--bd-1)',
        padding: collapsed ? 10 : 10,
      }}>
        <div style={{
          display: 'flex', alignItems: 'center', gap: 9,
          padding: 6,
          borderRadius: 6,
          background: 'var(--bg-1)',
          border: '1px solid var(--bd-1)',
          cursor: 'pointer',
          justifyContent: collapsed ? 'center' : 'flex-start',
        }}>
          <Avatar name={DATA.user.name} size={26} role="master" />
          {!collapsed && (
            <>
              <div style={{ flex: 1, overflow: 'hidden' }}>
                <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--fg-0)', lineHeight: 1.2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {DATA.user.name.split(' ')[0]} {DATA.user.name.split(' ')[1]}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 1 }}>
                  <Badge tone="warning" style={{ height: 14, padding: '0 4px', fontSize: 9, fontWeight: 600, gap: 3 }}>
                    <Icons.crown size={8} strokeWidth={3} />MASTER
                  </Badge>
                </div>
              </div>
              <button style={{
                background: 'transparent', border: 'none', color: 'var(--fg-3)',
                padding: 4, borderRadius: 4, display: 'inline-flex', cursor: 'pointer',
              }} title="Sair">
                <Icons.logout size={14} />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Collapsed expander */}
      {collapsed && (
        <button onClick={onToggle} style={{
          position: 'absolute', top: 18, right: -11, zIndex: 5,
          width: 22, height: 22, borderRadius: 22,
          background: 'var(--bg-2)',
          border: '1px solid var(--bd-1)',
          color: 'var(--fg-2)',
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          cursor: 'pointer',
        }} title="Expandir">
          <Icons.chevRight size={12} />
        </button>
      )}
    </aside>
  );
};

window.Sidebar = Sidebar;
window.NAV_GROUPS = NAV_GROUPS;
