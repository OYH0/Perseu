/* Inventory screens: Câmara Fria, Refrigerada, Estoque Seco, Bebidas, ABC, Pedidos */

/* ============================================================
   INVENTORY OVERVIEW (Visão Geral)
============================================================ */
const ScreenInventory = () => {
  return (
    <div className="fade-in">
      <PageHeader
        icon={<Icons.layers size={19} />}
        title="Inventário"
        subtitle="Visão geral consolidada do estoque"
        actions={
          <>
            <Select value="Todos" options={['Todos', 'FOR', 'JN']} onChange={() => {}} style={{ width: 130 }} icon={<Icons.building size={13} />} />
            <Button icon={<Icons.qr size={13} />}>QR Code</Button>
            <Button icon={<Icons.download size={13} />} variant="default">Exportar PDF</Button>
            <Button icon={<Icons.plus size={13} />} variant="primary">Novo Item</Button>
          </>
        }
      />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 12 }}>
        <KPI label="Total de itens" value="138" sub="em 4 estoques" icon={<Icons.box size={14} />} tone="info" />
        <KPI label="Baixo estoque" value="31" sub="requerem atenção" icon={<Icons.alertTri size={14} />} tone="danger" />
        <KPI label="Movimentações 7d" value="122" trend={{ dir: 'up', value: '+18%' }} icon={<Icons.refresh size={14} />} tone="accent" />
        <KPI label="Valor inventariado" value="R$ 1.24M" sub="custo estimado" icon={<Icons.dollar size={14} />} tone="success" />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
        <Card style={{ padding: 16 }}>
          <div style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 13, fontWeight: 600 }}>Carnes mais utilizadas</div>
            <div style={{ fontSize: 11.5, color: 'var(--fg-3)' }}>Saídas nos últimos 7 dias</div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <Donut data={DATA.carnesUsadas} size={140} thickness={18} />
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
              {DATA.carnesUsadas.map(c => (
                <div key={c.name} style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 11.5 }}>
                  <span style={{ width: 7, height: 7, borderRadius: 7, background: c.color, flexShrink: 0 }} />
                  <span style={{ flex: 1, color: 'var(--fg-1)' }}>{c.name}</span>
                  <span className="mono tabular" style={{ color: 'var(--fg-2)', fontWeight: 500 }}>{c.pct}%</span>
                </div>
              ))}
            </div>
          </div>
        </Card>

        <Card style={{ padding: 16 }}>
          <div style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 13, fontWeight: 600 }}>Movimentações (7 dias)</div>
            <div style={{ fontSize: 11.5, color: 'var(--fg-3)' }}>Entradas vs Saídas</div>
          </div>
          <AreaChart
            data={[8, 22, 6, 16, 18, 14, 22]}
            dual={[2, 4, 1, 5, 3, 6, 4]}
            labels={DATA.movimentacoesDias}
            color="var(--danger)"
            secondColor="var(--success)"
            height={180}
          />
          <div style={{ display: 'flex', gap: 14, marginTop: 8, fontSize: 11, color: 'var(--fg-2)' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <span style={{ width: 8, height: 8, borderRadius: 2, background: 'var(--success)' }} />Entradas
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <span style={{ width: 8, height: 8, borderRadius: 2, background: 'var(--danger)' }} />Saídas
            </span>
          </div>
        </Card>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 12 }}>
        <Card style={{ padding: 0 }}>
          <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--bd-1)' }}>
            <div style={{ fontSize: 13, fontWeight: 600 }}>Itens mais movimentados</div>
            <div style={{ fontSize: 11.5, color: 'var(--fg-3)' }}>Maior fluxo de entrada e saída</div>
          </div>
          {DATA.itensMov.map((it, i) => (
            <div key={i} style={{
              display: 'flex', alignItems: 'center', gap: 12,
              padding: '10px 16px',
              borderBottom: i < DATA.itensMov.length - 1 ? '1px solid var(--bd-1)' : 'none',
            }}>
              <div style={{
                width: 24, height: 24, borderRadius: 6,
                background: 'var(--bg-2)', color: 'var(--fg-2)',
                display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 11, fontWeight: 600, fontFamily: "'Geist Mono', monospace",
              }}>{it.rank}</div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 12.5, fontWeight: 500 }}>{it.name}</div>
                <div style={{ fontSize: 11, color: 'var(--fg-3)' }}>
                  <span style={{ color: 'var(--success)' }}>↑ {it.in}</span>
                  <span style={{ margin: '0 8px' }}>·</span>
                  <span style={{ color: 'var(--danger)' }}>↓ {it.out}</span>
                </div>
              </div>
              <Spark data={[it.in * 0.3, it.in * 0.6, it.out * 0.7, it.out, it.out * 0.8]} width={70} color="var(--accent)" />
              <div className="mono tabular" style={{ fontSize: 13, fontWeight: 600, minWidth: 50, textAlign: 'right' }}>{it.total}</div>
            </div>
          ))}
        </Card>

        <Card style={{ padding: 0 }}>
          <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--bd-1)' }}>
            <div style={{ fontSize: 13, fontWeight: 600 }}>Resumo por estoque</div>
          </div>
          {[
            { name: 'Câmara Fria', count: 38, color: 'var(--info)', icon: 'snowflake' },
            { name: 'Câmara Refrigerada', count: 100, color: 'var(--violet)', icon: 'thermometer' },
            { name: 'Estoque Seco', count: 0, color: 'var(--warning)', icon: 'package' },
            { name: 'Bebidas', count: 0, color: 'var(--accent)', icon: 'bottle' },
          ].map((s, i) => {
            const Ic = Icons[s.icon];
            return (
              <div key={i} style={{
                display: 'flex', alignItems: 'center', gap: 12,
                padding: '12px 16px',
                borderBottom: i < 3 ? '1px solid var(--bd-1)' : 'none',
                cursor: 'pointer',
              }}>
                <div style={{
                  width: 30, height: 30, borderRadius: 7,
                  background: `${s.color}25`, color: s.color,
                  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                }}><Ic size={15} /></div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 500 }}>{s.name}</div>
                  <div style={{ fontSize: 11, color: 'var(--fg-3)' }}>{s.count} {s.count === 1 ? 'item' : 'itens'}</div>
                </div>
                <div style={{
                  width: 60, height: 4, background: 'var(--bg-2)', borderRadius: 4, overflow: 'hidden',
                }}>
                  <div style={{ height: '100%', width: `${Math.min(100, s.count / 1.4)}%`, background: s.color }} />
                </div>
              </div>
            );
          })}
        </Card>
      </div>
    </div>
  );
};

/* ============================================================
   CÂMARA FRIA — Card grid
============================================================ */
const ScreenCamaraFria = () => {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('Todos');

  const items = DATA.camaraFria.filter(i =>
    (!search || i.name.toLowerCase().includes(search.toLowerCase())) &&
    (filter === 'Todos' || (filter === 'Baixo' && i.status === 'baixo'))
  );

  const totalTipos = DATA.camaraFria.length;
  const baixo = DATA.camaraFria.filter(i => i.status === 'baixo').length;

  return (
    <div className="fade-in">
      <PageHeader
        icon={<Icons.snowflake size={19} />}
        title="Câmara Fria"
        subtitle="Estoque de congelados — Fortaleza / Juazeiro do Norte"
        accent="var(--info)"
        actions={
          <>
            <Button icon={<Icons.qr size={13} />}>Escanear QR</Button>
            <Button icon={<Icons.send size={13} />}>Transferir Itens</Button>
            <Button icon={<Icons.history size={13} />} variant="ghost">Histórico</Button>
            <Button icon={<Icons.plus size={13} />} variant="primary">Novo item</Button>
          </>
        }
      />

      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
        <Badge tone="info" dot style={{ height: 26, padding: '0 9px', fontSize: 12 }}>{totalTipos} tipos</Badge>
        <Badge tone="danger" dot style={{ height: 26, padding: '0 9px', fontSize: 12 }}>{baixo} baixo estoque</Badge>
        <div style={{ flex: 1 }} />
        <Input
          icon={<Icons.search size={13} />}
          placeholder="Buscar itens..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ width: 280 }}
        />
        <Select value={filter} options={['Todos', 'Baixo', 'Bovina', 'Aves', 'Embutidos']} onChange={setFilter} style={{ width: 140 }} icon={<Icons.filter size={13} />} />
      </div>

      <Card style={{ padding: 0, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
          <thead>
            <tr style={{ background: 'var(--bg-0)', borderBottom: '1px solid var(--bd-1)' }}>
              <th style={thStyle}>Item</th>
              <th style={thStyle}>Categoria</th>
              <th style={thStyle}>Local</th>
              <th style={{ ...thStyle, textAlign: 'right' }}>Quantidade</th>
              <th style={{ ...thStyle, textAlign: 'right' }}>Mínimo</th>
              <th style={thStyle}>Status</th>
              <th style={thStyle}>Estoque</th>
              <th style={{ ...thStyle, textAlign: 'right' }}>Ações</th>
            </tr>
          </thead>
          <tbody>
            {items.map((it, i) => (
              <tr key={i} style={{
                borderBottom: i < items.length - 1 ? '1px solid var(--bd-1)' : 'none',
              }}
              onMouseEnter={(e) => e.currentTarget.style.background = 'var(--bg-2)'}
              onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
              >
                <td style={tdStyle}>
                  <div style={{ fontSize: 12.5, fontWeight: 500, color: 'var(--fg-0)' }}>{it.name}</div>
                </td>
                <td style={tdStyle}>
                  <Badge tone={
                    it.cat === 'Bovina' ? 'danger' :
                    it.cat === 'Aves' ? 'warning' :
                    it.cat === 'Embutidos' ? 'success' : 'neutral'
                  }>{it.cat}</Badge>
                </td>
                <td style={tdStyle}><Badge tone="info" dot>{it.loc}</Badge></td>
                <td style={{ ...tdStyle, textAlign: 'right' }}>
                  <span className="mono tabular" style={{
                    fontSize: 13, fontWeight: 600,
                    color: it.qty === 0 ? 'var(--danger)' : it.qty < it.min ? 'var(--warning)' : 'var(--fg-0)',
                  }}>{it.qty}</span>
                </td>
                <td style={{ ...tdStyle, textAlign: 'right' }}>
                  <span className="mono tabular" style={{ color: 'var(--fg-3)' }}>{it.min}</span>
                </td>
                <td style={tdStyle}>
                  {it.status === 'baixo'
                    ? <Badge tone="danger" dot>Baixo</Badge>
                    : <Badge tone="success" dot>OK</Badge>}
                </td>
                <td style={tdStyle}>
                  <div style={{ width: 80 }}>
                    <Progress
                      value={it.qty}
                      max={Math.max(it.min * 2, it.qty)}
                      color={it.qty === 0 ? 'var(--danger)' : it.qty < it.min ? 'var(--warning)' : 'var(--success)'}
                    />
                  </div>
                </td>
                <td style={{ ...tdStyle, textAlign: 'right' }}>
                  <div style={{ display: 'inline-flex', gap: 4 }}>
                    <Button variant="ghost" size="iconSm" title="Editar"><Icons.edit size={12} /></Button>
                    {it.actions.includes('descongelar') && (
                      <Button variant="ghost" size="iconSm" title="Descongelar" style={{ color: 'var(--warning)' }}>
                        <Icons.thermometer size={12} />
                      </Button>
                    )}
                    <Button variant="ghost" size="iconSm" title="Excluir"><Icons.trash size={12} /></Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
};

/* ============================================================
   CÂMARA REFRIGERADA
============================================================ */
const ScreenRefrigerada = () => {
  const [items, setItems] = useState(DATA.refrigerada);

  const desc = items.filter(i => i.status === 'descongelando').length;
  const ready = items.filter(i => i.status === 'pronto').length;

  const markReady = (idx) => {
    setItems(prev => prev.map((it, i) => i === idx ? { ...it, status: 'pronto' } : it));
  };

  return (
    <div className="fade-in">
      <PageHeader
        icon={<Icons.thermometer size={19} />}
        title="Câmara Refrigerada"
        subtitle="Processo de descongelamento — acompanhamento em tempo real"
        accent="var(--warning)"
        actions={
          <>
            <Button icon={<Icons.history size={13} />} variant="ghost">Histórico</Button>
            <Button icon={<Icons.refresh size={13} />}>Atualizar</Button>
          </>
        }
      />

      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 12 }}>
        <Badge tone="info" dot style={{ height: 26, padding: '0 9px', fontSize: 12 }}>{items.length} itens</Badge>
        <Badge tone="warning" dot style={{ height: 26, padding: '0 9px', fontSize: 12 }}>{desc} descongelando</Badge>
        <Badge tone="success" dot style={{ height: 26, padding: '0 9px', fontSize: 12 }}>{ready} prontos</Badge>
        <div style={{ flex: 1 }} />
        <Button variant="success" size="sm" icon={<Icons.check size={12} />}>Marcar todas prontas</Button>
        <Button variant="danger" size="sm" icon={<Icons.logout size={12} />}>Retirar todas</Button>
      </div>

      <Card style={{ padding: 0, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
          <thead>
            <tr style={{ background: 'var(--bg-0)', borderBottom: '1px solid var(--bd-1)' }}>
              <th style={thStyle}>Item</th>
              <th style={thStyle}>Local</th>
              <th style={{ ...thStyle, textAlign: 'right' }}>Quantidade</th>
              <th style={thStyle}>Início</th>
              <th style={thStyle}>Status</th>
              <th style={{ ...thStyle, textAlign: 'right' }}>Ações</th>
            </tr>
          </thead>
          <tbody>
            {items.map((it, i) => (
              <tr key={i} style={{
                borderBottom: i < items.length - 1 ? '1px solid var(--bd-1)' : 'none',
              }}
              onMouseEnter={(e) => e.currentTarget.style.background = 'var(--bg-2)'}
              onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
              >
                <td style={tdStyle}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                    <div style={{
                      width: 26, height: 26, borderRadius: 6,
                      background: it.status === 'pronto' ? 'var(--success-soft)' : 'var(--warning-soft)',
                      color: it.status === 'pronto' ? 'var(--success)' : 'var(--warning)',
                      display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                    }}>
                      {it.status === 'pronto'
                        ? <Icons.check size={13} />
                        : <Icons.snowflake size={13} className="pulse-dot" />}
                    </div>
                    <div style={{ fontSize: 12.5, fontWeight: 500, color: 'var(--fg-0)' }}>{it.name}</div>
                  </div>
                </td>
                <td style={tdStyle}><Badge tone="info" dot>{it.loc}</Badge></td>
                <td style={{ ...tdStyle, textAlign: 'right' }}>
                  <span className="mono tabular" style={{
                    fontSize: 13, fontWeight: 600,
                    color: it.status === 'pronto' ? 'var(--success)' : 'var(--warning)',
                  }}>{it.qty}</span>
                </td>
                <td style={tdStyle}>
                  <span className="mono" style={{ color: 'var(--fg-2)' }}>{it.startedAt}</span>
                </td>
                <td style={tdStyle}>
                  <Badge tone={it.status === 'pronto' ? 'success' : 'warning'} dot>
                    {it.status === 'pronto' ? 'Pronto' : 'Descongelando'}
                  </Badge>
                </td>
                <td style={{ ...tdStyle, textAlign: 'right' }}>
                  <div style={{ display: 'inline-flex', gap: 4 }}>
                    {it.status !== 'pronto' ? (
                      <Button variant="ghost" size="iconSm" title="Marcar como Pronto" style={{ color: 'var(--success)' }} onClick={() => markReady(i)}>
                        <Icons.check size={12} />
                      </Button>
                    ) : (
                      <Button variant="ghost" size="iconSm" title="Retirar"><Icons.arrowRight size={12} /></Button>
                    )}
                    <Button variant="ghost" size="iconSm" title="Mais"><Icons.more size={12} /></Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
};

/* ============================================================
   ESTOQUE SECO / BEBIDAS (generic table)
============================================================ */
const ScreenSimpleStock = ({ title, icon, subtitle, accent, items, addLabel = 'Novo Item' }) => {
  const [search, setSearch] = useState('');
  const baixo = items.filter(i => i.status === 'baixo').length;

  const filtered = items.filter(i => !search || i.name.toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="fade-in">
      <PageHeader
        icon={icon}
        title={title}
        subtitle={subtitle}
        accent={accent}
        actions={
          <>
            <Button icon={<Icons.qr size={13} />}>QR Code</Button>
            <Button icon={<Icons.history size={13} />} variant="ghost">Histórico</Button>
            <Button icon={<Icons.plus size={13} />} variant="primary">{addLabel}</Button>
          </>
        }
      />

      <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
        <Badge tone="info" dot style={{ height: 26, padding: '0 9px', fontSize: 12 }}>{items.length} tipos</Badge>
        {baixo > 0 && <Badge tone="danger" dot style={{ height: 26, padding: '0 9px', fontSize: 12 }}>{baixo} baixo estoque</Badge>}
        <div style={{ flex: 1 }} />
        <Input icon={<Icons.search size={13} />} placeholder="Buscar..." value={search} onChange={(e) => setSearch(e.target.value)} style={{ width: 280 }} />
        <Select value="Todos" options={['Todos', 'Baixo estoque']} onChange={() => {}} style={{ width: 160 }} icon={<Icons.filter size={13} />} />
      </div>

      <Card style={{ padding: 0, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
          <thead>
            <tr style={{ background: 'var(--bg-0)', borderBottom: '1px solid var(--bd-1)' }}>
              <th style={thStyle}>Item</th>
              <th style={thStyle}>Categoria</th>
              {items[0]?.loc && <th style={thStyle}>Local</th>}
              <th style={{ ...thStyle, textAlign: 'right' }}>Quantidade</th>
              <th style={{ ...thStyle, textAlign: 'right' }}>Mínimo</th>
              <th style={thStyle}>Status</th>
              <th style={thStyle}>Estoque</th>
              <th style={{ ...thStyle, textAlign: 'right' }}>Ações</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((it, i) => (
              <tr key={i} style={{
                borderBottom: i < filtered.length - 1 ? '1px solid var(--bd-1)' : 'none',
              }}
              onMouseEnter={(e) => e.currentTarget.style.background = 'var(--bg-2)'}
              onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
              >
                <td style={tdStyle}>
                  <div style={{ fontSize: 12.5, fontWeight: 500, color: 'var(--fg-0)' }}>{it.name}</div>
                </td>
                <td style={tdStyle}>
                  <Badge tone="neutral">{it.cat}</Badge>
                </td>
                {it.loc && <td style={tdStyle}><Badge tone="info" dot>{it.loc}</Badge></td>}
                <td style={{ ...tdStyle, textAlign: 'right' }}>
                  <span className="mono tabular" style={{
                    fontSize: 13, fontWeight: 600,
                    color: it.qty === 0 ? 'var(--danger)' : it.qty < it.min ? 'var(--warning)' : 'var(--fg-0)',
                  }}>{it.qty}</span>
                </td>
                <td style={{ ...tdStyle, textAlign: 'right' }}>
                  <span className="mono tabular" style={{ color: 'var(--fg-3)' }}>{it.min}</span>
                </td>
                <td style={tdStyle}>
                  {it.status === 'baixo'
                    ? <Badge tone="danger" dot>Baixo</Badge>
                    : <Badge tone="success" dot>OK</Badge>}
                </td>
                <td style={tdStyle}>
                  <div style={{ width: 80 }}>
                    <Progress
                      value={it.qty}
                      max={Math.max(it.min * 2, it.qty)}
                      color={it.qty === 0 ? 'var(--danger)' : it.qty < it.min ? 'var(--warning)' : 'var(--success)'}
                    />
                  </div>
                </td>
                <td style={{ ...tdStyle, textAlign: 'right' }}>
                  <div style={{ display: 'inline-flex', gap: 4 }}>
                    <Button variant="ghost" size="iconSm"><Icons.edit size={12} /></Button>
                    <Button variant="ghost" size="iconSm"><Icons.trash size={12} /></Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
};

const ScreenEstoqueSeco = () => (
  <ScreenSimpleStock
    title="Estoque Seco"
    icon={<Icons.package size={19} />}
    subtitle="Insumos não perecíveis e materiais de uso geral"
    accent="var(--warning)"
    items={DATA.estoqueSeco}
  />
);

const ScreenBebidas = () => (
  <ScreenSimpleStock
    title="Bebidas"
    icon={<Icons.bottle size={19} />}
    subtitle="Cervejas, sucos, refrigerantes, vinhos e águas"
    accent="var(--accent)"
    items={DATA.bebidas}
  />
);

/* ============================================================
   ANÁLISE ABC
============================================================ */
const ScreenABC = () => {
  const [tab, setTab] = useState('visao');

  return (
    <div className="fade-in">
      <PageHeader
        icon={<Icons.barChart size={19} />}
        title="Análise ABC de Inventário"
        subtitle="Classificação de produtos baseada no Princípio de Pareto (80/20)"
        accent="var(--violet)"
        actions={
          <>
            <Button icon={<Icons.refresh size={13} />}>Atualizar</Button>
            <Button icon={<Icons.zap size={13} />} variant="primary">Classificar agora</Button>
          </>
        }
      />

      <Tabs
        tabs={[
          { id: 'visao', label: 'Visão Geral', icon: <Icons.chart size={13} /> },
          { id: 'produtos', label: 'Produtos', icon: <Icons.box size={13} />, count: DATA.abcProducts.length },
          { id: 'recomendacoes', label: 'Recomendações', icon: <Icons.info size={13} /> },
          { id: 'config', label: 'Configurações', icon: <Icons.settings size={13} /> },
        ]}
        active={tab}
        onChange={setTab}
      />

      <div style={{ marginTop: 16 }}>
        {tab === 'visao' && <ABCOverview />}
        {tab === 'produtos' && <ABCProducts />}
        {tab === 'recomendacoes' && <ABCRecommendations />}
        {tab === 'config' && <ABCConfig />}
      </div>
    </div>
  );
};

const ABCOverview = () => {
  const tiers = ['A', 'B', 'C'];
  const tones = { A: 'var(--danger)', B: 'var(--warning)', C: 'var(--success)' };
  const counts = tiers.map(t => DATA.abcProducts.filter(p => p.tier === t).length);
  const values = tiers.map(t => DATA.abcProducts.filter(p => p.tier === t).reduce((s, p) => s + p.value, 0));
  const totalValue = values.reduce((a, b) => a + b, 0);

  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, marginBottom: 12 }}>
        {tiers.map((t, i) => (
          <Card key={t} style={{ padding: 16, borderTop: `2px solid ${tones[t]}` }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <div style={{ fontSize: 11, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Classe {t}</div>
                <div className="mono tabular" style={{ fontSize: 28, fontWeight: 700, color: tones[t] }}>{counts[i]}</div>
                <div style={{ fontSize: 12, color: 'var(--fg-2)' }}>produtos · R$ {(values[i]/1000).toFixed(1)}k</div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div className="mono tabular" style={{ fontSize: 22, fontWeight: 700 }}>{((values[i]/totalValue) * 100).toFixed(0)}%</div>
                <div style={{ fontSize: 11, color: 'var(--fg-3)' }}>do valor total</div>
              </div>
            </div>
            <div style={{ marginTop: 12 }}>
              <Progress value={(values[i]/totalValue) * 100} color={tones[t]} height={4} />
            </div>
          </Card>
        ))}
      </div>

      <Card style={{ padding: 18 }}>
        <div style={{ marginBottom: 14 }}>
          <div style={{ fontSize: 13, fontWeight: 600 }}>Gráfico de Pareto</div>
          <div style={{ fontSize: 11.5, color: 'var(--fg-3)' }}>Concentração de valor por produto, ordenado decrescente</div>
        </div>
        <ParetoChart />
      </Card>
    </>
  );
};

const ParetoChart = () => {
  const sorted = [...DATA.abcProducts].sort((a, b) => b.value - a.value);
  const total = sorted.reduce((s, p) => s + p.value, 0);
  const maxVal = sorted[0].value;
  const w = 800, h = 220, pad = { l: 36, r: 30, t: 10, b: 26 };
  const cw = w - pad.l - pad.r, ch = h - pad.t - pad.b;
  const barW = cw / sorted.length * 0.65;
  const stepX = cw / sorted.length;

  let cum = 0;
  const cumPts = sorted.map((p, i) => {
    cum += p.value;
    return [pad.l + i * stepX + stepX / 2, pad.t + ch - (cum / total) * ch];
  });
  const cumLine = cumPts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');

  return (
    <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: 'auto' }} preserveAspectRatio="none">
      {[0, 0.25, 0.5, 0.75, 1].map((t, i) => (
        <line key={i} x1={pad.l} y1={pad.t + ch * t} x2={pad.l + cw} y2={pad.t + ch * t}
          stroke="var(--bd-1)" strokeWidth="1" strokeDasharray="2 4" />
      ))}
      <text x={pad.l - 4} y={pad.t + 4} fill="var(--fg-3)" fontSize="9" textAnchor="end" fontFamily="'Geist Mono', monospace">100%</text>
      <text x={pad.l - 4} y={pad.t + ch + 3} fill="var(--fg-3)" fontSize="9" textAnchor="end" fontFamily="'Geist Mono', monospace">0%</text>

      {sorted.map((p, i) => {
        const bh = (p.value / maxVal) * ch * 0.9;
        const tone = p.tier === 'A' ? 'var(--danger)' : p.tier === 'B' ? 'var(--warning)' : 'var(--success)';
        return (
          <g key={i}>
            <rect x={pad.l + i * stepX + (stepX - barW) / 2} y={pad.t + ch - bh}
              width={barW} height={bh} fill={tone} opacity="0.75" rx="2" />
            <text x={pad.l + i * stepX + stepX / 2} y={h - 8}
              fill="var(--fg-3)" fontSize="9" textAnchor="middle">{p.name.slice(0, 10)}</text>
          </g>
        );
      })}

      <path d={cumLine} fill="none" stroke="var(--accent)" strokeWidth="2" />
      {cumPts.map((p, i) => (
        <circle key={i} cx={p[0]} cy={p[1]} r="3" fill="var(--bg-0)" stroke="var(--accent)" strokeWidth="1.5" />
      ))}
    </svg>
  );
};

const ABCProducts = () => {
  const [filterTier, setFilterTier] = useState('Todas');
  const items = DATA.abcProducts.filter(p => filterTier === 'Todas' || p.tier === filterTier);
  const tones = { A: 'danger', B: 'warning', C: 'success' };

  return (
    <Card style={{ padding: 0 }}>
      <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--bd-1)', display: 'flex', alignItems: 'center', gap: 10 }}>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 13, fontWeight: 600 }}>Produtos por Categoria ABC</div>
          <div style={{ fontSize: 11.5, color: 'var(--fg-3)' }}>Listagem completa com classificação</div>
        </div>
        <Input icon={<Icons.search size={13} />} placeholder="Buscar produto..." style={{ width: 220 }} />
        <Select value={filterTier} options={['Todas', 'A', 'B', 'C']} onChange={setFilterTier} style={{ width: 110 }} />
        <Select value="Valor" options={['Valor', 'Demanda', 'Nome']} onChange={() => {}} style={{ width: 120 }} />
      </div>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
        <thead>
          <tr style={{ background: 'var(--bg-0)', borderBottom: '1px solid var(--bd-1)' }}>
            <th style={thStyle}>Produto</th>
            <th style={thStyle}>Classe</th>
            <th style={{ ...thStyle, textAlign: 'right' }}>Custo unitário</th>
            <th style={{ ...thStyle, textAlign: 'right' }}>Demanda anual</th>
            <th style={{ ...thStyle, textAlign: 'right' }}>Valor total</th>
            <th style={thStyle}>Distribuição</th>
            <th style={{ ...thStyle, textAlign: 'right' }}>Ações</th>
          </tr>
        </thead>
        <tbody>
          {items.map((p, i) => (
            <tr key={i} style={{ borderBottom: i < items.length - 1 ? '1px solid var(--bd-1)' : 'none' }}>
              <td style={tdStyle}><span style={{ fontWeight: 500 }}>{p.name}</span></td>
              <td style={tdStyle}><Badge tone={tones[p.tier]} dot>Classe {p.tier}</Badge></td>
              <td style={{ ...tdStyle, textAlign: 'right' }}><span className="mono tabular">R$ {p.cost.toFixed(2)}</span></td>
              <td style={{ ...tdStyle, textAlign: 'right' }}><span className="mono tabular">{p.demand.toLocaleString('pt-BR')}</span></td>
              <td style={{ ...tdStyle, textAlign: 'right' }}>
                <span className="mono tabular" style={{ fontWeight: 600 }}>R$ {p.value.toLocaleString('pt-BR')}</span>
              </td>
              <td style={tdStyle}>
                <div style={{ width: 100 }}>
                  <Progress value={p.value} max={DATA.abcProducts[0].value} color={`var(--${tones[p.tier]})`} height={4} />
                </div>
              </td>
              <td style={{ ...tdStyle, textAlign: 'right' }}>
                <Button variant="ghost" size="iconSm"><Icons.eye size={12} /></Button>
                <Button variant="ghost" size="iconSm"><Icons.edit size={12} /></Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
};

const ABCRecommendations = () => (
  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
    {DATA.abcRecs.map((r) => (
      <Card key={r.tier} style={{ padding: 0, borderTop: `2px solid var(--${r.tone})` }}>
        <div style={{ padding: '14px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div>
            <div style={{ fontSize: 14, fontWeight: 700, color: `var(--${r.tone})` }}>Categoria {r.tier}</div>
            <div style={{ fontSize: 11.5, color: 'var(--fg-2)', marginTop: 1 }}>{r.desc}</div>
          </div>
          <Badge tone={r.tone}>{r.title}</Badge>
        </div>
        <div style={{ padding: '0 16px 14px', display: 'flex', flexDirection: 'column', gap: 8 }}>
          {[
            { label: 'Frequência de Pedido', value: r.freq, icon: 'clock' },
            { label: 'Safety Stock', value: r.safety, icon: 'box' },
            { label: 'Prioridade', value: r.priority, icon: 'trending' },
          ].map(s => {
            const Ic = Icons[s.icon];
            return (
              <div key={s.label} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
                <span style={{ color: `var(--${r.tone})` }}><Ic size={13} /></span>
                <span style={{ flex: 1, color: 'var(--fg-2)' }}>{s.label}</span>
                <span style={{ color: 'var(--fg-0)', fontWeight: 500 }}>{s.value}</span>
              </div>
            );
          })}
        </div>
        <div style={{ padding: '12px 16px', borderTop: '1px solid var(--bd-1)' }}>
          <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 8 }}>Ações recomendadas</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {r.actions.map((a, j) => (
              <div key={j} style={{ display: 'flex', alignItems: 'flex-start', gap: 7, fontSize: 11.5, color: 'var(--fg-1)' }}>
                <span style={{ color: `var(--${r.tone})`, marginTop: 1, flexShrink: 0 }}><Icons.check size={11} strokeWidth={3} /></span>
                <span>{a}</span>
              </div>
            ))}
          </div>
        </div>
      </Card>
    ))}
  </div>
);

const ABCConfig = () => (
  <Card style={{ padding: 18 }}>
    <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 4 }}>Parâmetros de Classificação</div>
    <div style={{ fontSize: 11.5, color: 'var(--fg-3)', marginBottom: 18 }}>Defina os pontos de corte para cada classe</div>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
      <Field label="Classe A (valor cumulativo)">
        <Input defaultValue="0% — 80%" />
      </Field>
      <Field label="Classe B (valor cumulativo)">
        <Input defaultValue="80% — 95%" />
      </Field>
      <Field label="Classe C (valor cumulativo)">
        <Input defaultValue="95% — 100%" />
      </Field>
    </div>
    <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--bd-1)', display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
      <Button variant="ghost">Restaurar padrões</Button>
      <Button variant="primary">Salvar configuração</Button>
    </div>
  </Card>
);

/* ============================================================
   PEDIDOS
============================================================ */
const ScreenPedidos = () => {
  const [tab, setTab] = useState('todos');
  const [search, setSearch] = useState('');

  const counts = {
    todos: DATA.pedidos.length,
    rascunhos: 0,
    pendentes: DATA.pedidos.filter(p => p.status === 'pendente').length,
    aprovados: DATA.pedidos.filter(p => p.status === 'aprovado').length,
    processando: DATA.pedidos.filter(p => p.status === 'processando').length,
    enviados: DATA.pedidos.filter(p => p.status === 'enviado').length,
    entregues: DATA.pedidos.filter(p => p.status === 'entregue').length,
  };
  const filtered = DATA.pedidos.filter(p =>
    (tab === 'todos' || p.status === tab.replace(/s$/, ''))
    && (!search || p.num.toLowerCase().includes(search.toLowerCase()) || p.parte.toLowerCase().includes(search.toLowerCase()))
  );

  const statusTone = { cancelado: 'danger', aprovado: 'success', entregue: 'success', processando: 'info', enviado: 'accent', pendente: 'warning' };
  const pagTone = { pago: 'success', naopago: 'danger', naoaplica: 'neutral' };
  const pagLabel = { pago: 'Pago', naopago: 'Não pago', naoaplica: 'N/A' };

  const totalRev = DATA.pedidos.filter(p => p.pag === 'pago').reduce((s, p) => s + p.total, 0);

  return (
    <div className="fade-in">
      <PageHeader
        icon={<Icons.cart size={19} />}
        title="Gerenciamento de Pedidos"
        subtitle="Pedidos de compra, venda e transferência"
        actions={
          <>
            <Button icon={<Icons.download size={13} />}>Exportar</Button>
            <Button icon={<Icons.plus size={13} />} variant="primary">Novo pedido</Button>
          </>
        }
      />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 10, marginBottom: 14 }}>
        <KPI label="Pendentes" value={counts.pendentes} sub="aguardando" icon={<Icons.clock size={13} />} tone="warning" />
        <KPI label="Processando" value={counts.processando} sub="em separação" icon={<Icons.box size={13} />} tone="info" />
        <KPI label="Enviados" value={counts.enviados} sub="em trânsito" icon={<Icons.truck size={13} />} tone="accent" />
        <KPI label="Entregues" value={counts.entregues} sub="concluídos" icon={<Icons.check size={13} />} tone="success" />
        <KPI label="Receita total" value={`R$ ${(totalRev/1000).toFixed(1)}k`} sub="aprovados" icon={<Icons.dollar size={13} />} tone="success" />
        <KPI label="Receita hoje" value="R$ 0" sub="0 pedidos" icon={<Icons.calendar size={13} />} tone="neutral" />
      </div>

      <Card style={{ padding: 0 }}>
        <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--bd-1)', display: 'flex', alignItems: 'center', gap: 10, justifyContent: 'space-between' }}>
          <Tabs
            tabs={[
              { id: 'todos', label: 'Todos', count: counts.todos },
              { id: 'rascunhos', label: 'Rascunhos', count: counts.rascunhos },
              { id: 'pendentes', label: 'Pendentes', count: counts.pendentes },
              { id: 'aprovados', label: 'Aprovados', count: counts.aprovados },
              { id: 'processando', label: 'Processando', count: counts.processando },
              { id: 'enviados', label: 'Enviados', count: counts.enviados },
              { id: 'entregues', label: 'Entregues', count: counts.entregues },
            ]}
            active={tab}
            onChange={setTab}
          />
          <Input icon={<Icons.search size={13} />} placeholder="Buscar pedido..." value={search} onChange={(e) => setSearch(e.target.value)} style={{ width: 220 }} />
        </div>

        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
          <thead>
            <tr style={{ background: 'var(--bg-0)', borderBottom: '1px solid var(--bd-1)' }}>
              <th style={thStyle}>Número</th>
              <th style={thStyle}>Tipo</th>
              <th style={thStyle}>Cliente / Fornecedor</th>
              <th style={thStyle}>Data</th>
              <th style={thStyle}>Status</th>
              <th style={thStyle}>Pagamento</th>
              <th style={{ ...thStyle, textAlign: 'right' }}>Total</th>
              <th style={{ ...thStyle, textAlign: 'right' }}>Ações</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((p, i) => (
              <tr key={i} style={{ borderBottom: i < filtered.length - 1 ? '1px solid var(--bd-1)' : 'none' }}>
                <td style={tdStyle}>
                  <span className="mono" style={{ fontSize: 12, fontWeight: 500, color: 'var(--fg-0)' }}>{p.num}</span>
                </td>
                <td style={tdStyle}>
                  <Badge tone={p.tipo === 'Compra' ? 'info' : p.tipo === 'Venda' ? 'success' : 'accent'}>{p.tipo}</Badge>
                </td>
                <td style={tdStyle}>{p.parte}</td>
                <td style={tdStyle}><span className="mono">{p.data}</span></td>
                <td style={tdStyle}>
                  <Badge tone={statusTone[p.status]} dot>{p.status[0].toUpperCase() + p.status.slice(1)}</Badge>
                </td>
                <td style={tdStyle}><Badge tone={pagTone[p.pag]}>{pagLabel[p.pag]}</Badge></td>
                <td style={{ ...tdStyle, textAlign: 'right' }}>
                  <span className="mono tabular" style={{ fontWeight: 600 }}>R$ {p.total.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                </td>
                <td style={{ ...tdStyle, textAlign: 'right' }}>
                  <div style={{ display: 'inline-flex', gap: 4 }}>
                    <Button variant="ghost" size="iconSm"><Icons.eye size={12} /></Button>
                    <Button variant="ghost" size="iconSm"><Icons.more size={12} /></Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
};

Object.assign(window, {
  ScreenInventory, ScreenCamaraFria, ScreenRefrigerada, ScreenEstoqueSeco, ScreenBebidas,
  ScreenABC, ScreenPedidos,
});
