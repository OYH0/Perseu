/* Main app — router + tweaks */

const SCREENS = {
  dashboard: ScreenDashboard,
  inventory: ScreenInventory,
  'camara-fria': ScreenCamaraFria,
  'camara-refrigerada': ScreenRefrigerada,
  'estoque-seco': ScreenEstoqueSeco,
  bebidas: ScreenBebidas,
  descartaveis: ScreenDescartaveis,
  pedidos: ScreenPedidos,
  abc: ScreenABC,
  alertas: ScreenAlertas,
  clientes: ScreenClientes,
  fornecedores: ScreenFornecedores,
  rh: ScreenRH,
  settings: ScreenSettings,
  master: ScreenMaster,
  despesas: ScreenDespesas,
  receitas: ScreenReceitas,
  relatorios: ScreenRelatorios,
  companhia: ScreenCompanhia,
  auroraNorte: ScreenAuroraNorte,
  johnny: ScreenJohnny,
};

const TWEAK_DEFAULTS = /*EDITMODE-BEGIN*/{
  "accent": "orange",
  "density": "compact",
  "fontFamily": "Geist",
  "sidebarCollapsed": false,
  "theme": "dark"
}/*EDITMODE-END*/;

const ACCENT_PALETTES = {
  orange: { val: 'oklch(0.72 0.175 50)', hover: 'oklch(0.78 0.175 50)', soft: 'oklch(0.72 0.175 50 / 0.15)', fg: 'oklch(0.16 0.01 50)' },
  red: { val: 'oklch(0.65 0.22 25)', hover: 'oklch(0.72 0.22 25)', soft: 'oklch(0.65 0.22 25 / 0.18)', fg: 'oklch(0.99 0.005 25)' },
  amber: { val: 'oklch(0.80 0.16 80)', hover: 'oklch(0.86 0.16 80)', soft: 'oklch(0.80 0.16 80 / 0.18)', fg: 'oklch(0.16 0.01 80)' },
  emerald: { val: 'oklch(0.70 0.15 155)', hover: 'oklch(0.76 0.15 155)', soft: 'oklch(0.70 0.15 155 / 0.18)', fg: 'oklch(0.16 0.01 155)' },
};

const App = () => {
  const [tweaks, setTweak] = useTweaks(TWEAK_DEFAULTS);
  const [route, setRoute] = useState('dashboard');
  const [collapsed, setCollapsed] = useState(false);

  // Apply theme
  useEffect(() => {
    document.documentElement.dataset.theme = tweaks.theme === 'light' ? 'light' : 'dark';
  }, [tweaks.theme]);

  // Apply accent palette
  useEffect(() => {
    const p = ACCENT_PALETTES[tweaks.accent] || ACCENT_PALETTES.orange;
    const root = document.documentElement;
    root.style.setProperty('--accent', p.val);
    root.style.setProperty('--accent-hover', p.hover);
    root.style.setProperty('--accent-soft', p.soft);
    root.style.setProperty('--accent-fg', p.fg);
  }, [tweaks.accent]);

  // Apply density
  useEffect(() => {
    document.documentElement.dataset.density = tweaks.density || 'compact';
  }, [tweaks.density]);

  // Apply font
  useEffect(() => {
    document.body.style.fontFamily = `'${tweaks.fontFamily}', -apple-system, BlinkMacSystemFont, sans-serif`;
  }, [tweaks.fontFamily]);

  const Screen = SCREENS[route] || ScreenDashboard;

  // Find current item for breadcrumbs
  let currentLabel = 'Visão Geral';
  let currentGroup = '';
  for (const g of NAV_GROUPS) {
    const found = g.items.find(i => i.id === route);
    if (found) { currentLabel = found.label; currentGroup = g.label || 'Home'; break; }
  }

  return (
    <div style={{ display: 'flex', height: '100vh', overflow: 'hidden' }}>
      <Sidebar
        active={route}
        onNavigate={setRoute}
        collapsed={collapsed}
        onToggle={() => setCollapsed(c => !c)}
      />

      <main style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        {/* Top bar */}
        <header style={{
          display: 'flex', alignItems: 'center', gap: 14,
          padding: '0 18px',
          height: 48,
          borderBottom: '1px solid var(--bd-1)',
          background: 'var(--bg-0)',
          flexShrink: 0,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
            <span style={{ color: 'var(--fg-3)' }}>{currentGroup}</span>
            <span style={{ color: 'var(--fg-4)' }}>/</span>
            <span style={{ color: 'var(--fg-0)', fontWeight: 500 }}>{currentLabel}</span>
          </div>

          <div style={{ flex: 1 }} />

          <div style={{
            display: 'flex', alignItems: 'center', gap: 7,
            padding: '0 10px',
            height: 28,
            background: 'var(--bg-1)',
            border: '1px solid var(--bd-1)',
            borderRadius: 6,
            color: 'var(--fg-3)',
            fontSize: 11.5,
            cursor: 'pointer',
            minWidth: 220,
          }}>
            <Icons.search size={12} />
            <span>Buscar em tudo</span>
            <span style={{ marginLeft: 'auto', display: 'flex', gap: 2 }}>
              <kbd style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10, padding: '1px 4px', background: 'var(--bg-2)', border: '1px solid var(--bd-1)', borderRadius: 3 }}>⌘K</kbd>
            </span>
          </div>

          <Button variant="ghost" size="icon" title={tweaks.theme === 'light' ? 'Modo escuro' : 'Modo claro'} onClick={() => setTweak('theme', tweaks.theme === 'light' ? 'dark' : 'light')}>
            {tweaks.theme === 'light' ? <Icons.moon size={14} /> : <Icons.sun size={14} />}
          </Button>

          <Button variant="ghost" size="icon" title="Notificações">
            <span style={{ position: 'relative', display: 'inline-flex' }}>
              <Icons.bell size={14} />
              <span style={{
                position: 'absolute', top: -2, right: -2,
                width: 7, height: 7, borderRadius: 7,
                background: 'var(--danger)',
                border: '1.5px solid var(--bg-0)',
              }} />
            </span>
          </Button>

          <div style={{ height: 18, width: 1, background: 'var(--bd-1)' }} />

          <Badge tone="warning"><Icons.crown size={10} strokeWidth={2.5} />Enterprise</Badge>

          <div style={{
            display: 'flex', alignItems: 'center', gap: 8,
            padding: '3px 9px 3px 3px',
            background: 'var(--bg-1)',
            border: '1px solid var(--bd-1)',
            borderRadius: 7,
            cursor: 'pointer',
          }}>
            <Avatar name={DATA.user.name} size={22} role="master" />
            <span style={{ fontSize: 12, fontWeight: 500 }}>{DATA.user.name.split(' ')[0]}</span>
            <Icons.chevDown size={12} style={{ color: 'var(--fg-3)' }} />
          </div>
        </header>

        {/* Scrollable content area */}
        <div style={{ flex: 1, overflow: 'auto', padding: 18 }}>
          <Screen />
        </div>
      </main>

      <TweaksPanel title="Tweaks">
        <TweakSection label="Tema" />
        <TweakRadio
          label="Aparência"
          value={tweaks.theme}
          options={['dark', 'light']}
          onChange={(v) => setTweak('theme', v)}
        />
        <TweakSection label="Cor de destaque" />
        <TweakColor
          label="Accent"
          value={tweaks.accent === 'orange' ? '#F97316' : tweaks.accent === 'red' ? '#DC2626' : tweaks.accent === 'amber' ? '#F59E0B' : '#10B981'}
          options={['#F97316', '#DC2626', '#F59E0B', '#10B981']}
          onChange={(v) => {
            const map = { '#F97316': 'orange', '#DC2626': 'red', '#F59E0B': 'amber', '#10B981': 'emerald' };
            setTweak('accent', map[v] || 'orange');
          }}
        />
        <TweakSection label="Layout" />
        <TweakRadio
          label="Densidade"
          value={tweaks.density}
          options={['compact', 'comfortable']}
          onChange={(v) => setTweak('density', v)}
        />
        <TweakRadio
          label="Sidebar"
          value={collapsed ? 'recolhida' : 'expandida'}
          options={['expandida', 'recolhida']}
          onChange={(v) => setCollapsed(v === 'recolhida')}
        />
        <TweakSection label="Tipografia" />
        <TweakSelect
          label="Família"
          value={tweaks.fontFamily}
          options={['Geist', 'Inter', 'Manrope']}
          onChange={(v) => setTweak('fontFamily', v)}
        />
      </TweaksPanel>
    </div>
  );
};

ReactDOM.createRoot(document.getElementById('root')).render(<App />);
