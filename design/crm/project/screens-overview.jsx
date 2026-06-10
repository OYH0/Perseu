/* Dashboard home + Painel Master + Settings */

/* ============ DonutChart ============ */
const Donut = ({ data, size = 160, thickness = 22, gap = 2 }) => {
  const total = data.reduce((a, b) => a + b.pct, 0);
  const r = size / 2 - thickness / 2 - 2;
  const cx = size / 2, cy = size / 2;
  const circ = 2 * Math.PI * r;
  let offset = 0;
  return (
    <svg width={size} height={size} style={{ display: 'block', transform: 'rotate(-90deg)' }}>
      <circle cx={cx} cy={cy} r={r} fill="none" stroke="var(--bg-2)" strokeWidth={thickness} />
      {data.map((d, i) => {
        const len = (d.pct / total) * circ;
        const dash = `${Math.max(0, len - gap)} ${circ}`;
        const el = (
          <circle key={i} cx={cx} cy={cy} r={r} fill="none"
            stroke={d.color} strokeWidth={thickness}
            strokeDasharray={dash} strokeDashoffset={-offset}
            strokeLinecap="butt" />
        );
        offset += len;
        return el;
      })}
    </svg>
  );
};

/* ============ AreaChart (simple) ============ */
const AreaChart = ({ data, labels, height = 200, color = 'var(--accent)', secondColor = 'var(--success)', dual }) => {
  const width = 600;
  const padding = { l: 30, r: 10, t: 10, b: 22 };
  const w = width - padding.l - padding.r;
  const h = height - padding.t - padding.b;
  const max = Math.max(...(dual ? [...data, ...dual] : data), 1);
  const stepX = w / (data.length - 1);

  const buildPath = (values, close) => {
    const pts = values.map((v, i) => [padding.l + i * stepX, padding.t + h - (v / max) * h]);
    const line = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
    if (!close) return line;
    return `${line} L ${padding.l + w} ${padding.t + h} L ${padding.l} ${padding.t + h} Z`;
  };

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map(t => {
    const value = Math.round(max * (1 - t));
    const y = padding.t + h * t;
    return { y, value };
  });

  return (
    <svg viewBox={`0 0 ${width} ${height}`} style={{ width: '100%', height, display: 'block' }} preserveAspectRatio="none">
      {yTicks.map((t, i) => (
        <g key={i}>
          <line x1={padding.l} y1={t.y} x2={padding.l + w} y2={t.y}
            stroke="var(--bd-1)" strokeWidth="1" strokeDasharray="2 4" />
          <text x={padding.l - 4} y={t.y + 3} fill="var(--fg-3)" fontSize="9" textAnchor="end" fontFamily="'Geist Mono', monospace">
            {t.value >= 1000 ? `${(t.value / 1000).toFixed(0)}k` : t.value}
          </text>
        </g>
      ))}
      <path d={buildPath(data, true)} fill={color} opacity="0.18" />
      <path d={buildPath(data)} fill="none" stroke={color} strokeWidth="1.75" strokeLinejoin="round" />
      {dual && (
        <>
          <path d={buildPath(dual, true)} fill={secondColor} opacity="0.18" />
          <path d={buildPath(dual)} fill="none" stroke={secondColor} strokeWidth="1.75" strokeLinejoin="round" />
        </>
      )}
      {labels && labels.map((lab, i) => (
        <text key={i} x={padding.l + i * stepX} y={height - 6}
          fill="var(--fg-3)" fontSize="10" textAnchor="middle"
          fontFamily="'Geist', sans-serif">{lab}</text>
      ))}
    </svg>
  );
};

/* ============ BarChart ============ */
const BarChart = ({ data, height = 200, colors }) => {
  const width = 600;
  const padding = { l: 36, r: 8, t: 10, b: 22 };
  const w = width - padding.l - padding.r;
  const h = height - padding.t - padding.b;
  const max = Math.max(...data.flatMap(d => [d.rec || 0, d.desp || 0]), 1);
  const groupW = w / data.length;
  const barW = Math.min(groupW * 0.35, 12);

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map(t => ({
    y: padding.t + h * t,
    value: Math.round(max * (1 - t)),
  }));

  return (
    <svg viewBox={`0 0 ${width} ${height}`} style={{ width: '100%', height, display: 'block' }} preserveAspectRatio="none">
      {yTicks.map((t, i) => (
        <g key={i}>
          <line x1={padding.l} y1={t.y} x2={padding.l + w} y2={t.y}
            stroke="var(--bd-1)" strokeWidth="1" strokeDasharray="2 4" />
          <text x={padding.l - 4} y={t.y + 3} fill="var(--fg-3)" fontSize="9" textAnchor="end" fontFamily="'Geist Mono', monospace">
            {t.value >= 1000 ? `${(t.value / 1000).toFixed(0)}k` : t.value}
          </text>
        </g>
      ))}
      {data.map((d, i) => {
        const cx = padding.l + i * groupW + groupW / 2;
        const recH = (d.rec / max) * h;
        const despH = (d.desp / max) * h;
        return (
          <g key={i}>
            <rect x={cx - barW - 1} y={padding.t + h - recH} width={barW} height={recH}
              fill="var(--success)" rx="1" />
            <rect x={cx + 1} y={padding.t + h - despH} width={barW} height={despH}
              fill="var(--danger)" rx="1" />
            <text x={cx} y={height - 6} fill="var(--fg-3)" fontSize="9.5"
              textAnchor="middle" fontFamily="'Geist', sans-serif">{d.m}</text>
          </g>
        );
      })}
    </svg>
  );
};

/* ============================================================
   DASHBOARD HOME
============================================================ */
const ScreenDashboard = () => {
  const [period, setPeriod] = useState('hoje');

  return (
    <div className="fade-in">
      <PageHeader
        title="Visão Geral"
        subtitle={`Bom dia, ${DATA.user.name.split(' ')[0]} — quinta-feira, 14 de maio`}
        actions={
          <>
            <Tabs
              tabs={[
                { id: 'hoje', label: 'Hoje' },
                { id: 'semana', label: 'Semana' },
                { id: 'mes', label: 'Mês' },
                { id: 'ano', label: 'Ano' },
              ]}
              active={period}
              onChange={setPeriod}
            />
            <Button icon={<Icons.calendar size={13} />}>14 mai 2026</Button>
            <Button icon={<Icons.refresh size={13} />} variant="ghost" size="icon" title="Atualizar" />
          </>
        }
      />

      {/* Financial KPIs */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 12 }}>
        <KPI label="Receita Hoje" value="R$ 39.680" sub="vs. ontem" trend={{ dir: 'up', value: '+12.4%' }} icon={<Icons.dollar size={14} />} tone="success" />
        <KPI label="Despesas Hoje" value="R$ 8.420" sub="vs. ontem" trend={{ dir: 'down', value: '−3.1%' }} icon={<Icons.trendingDown size={14} />} tone="danger" />
        <KPI label="Lucro Líquido" value="R$ 31.260" sub="margem 78.8%" trend={{ dir: 'up', value: '+18.2%' }} icon={<Icons.zap size={14} />} tone="accent" />
        <KPI label="Pedidos Abertos" value="6" sub="3 pendem aprovação" icon={<Icons.cart size={14} />} tone="info" />
      </div>

      {/* Mid row */}
      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 12, marginBottom: 12 }}>
        <Card style={{ padding: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 14 }}>
            <div>
              <div style={{ fontSize: 13, fontWeight: 600 }}>Movimentação financeira</div>
              <div style={{ fontSize: 11.5, color: 'var(--fg-3)' }}>Receitas vs Despesas — últimos 12 meses</div>
            </div>
            <div style={{ display: 'flex', gap: 12, fontSize: 11, color: 'var(--fg-2)' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <span style={{ width: 8, height: 8, borderRadius: 2, background: 'var(--success)' }} />Receitas
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <span style={{ width: 8, height: 8, borderRadius: 2, background: 'var(--danger)' }} />Despesas
              </span>
            </div>
          </div>
          <BarChart data={DATA.evolucaoMensal} />
        </Card>

        <Card style={{ padding: 16 }}>
          <div style={{ marginBottom: 14 }}>
            <div style={{ fontSize: 13, fontWeight: 600 }}>Carnes mais utilizadas</div>
            <div style={{ fontSize: 11.5, color: 'var(--fg-3)' }}>Saídas nos últimos 7 dias</div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <Donut data={DATA.carnesUsadas} size={140} thickness={18} />
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
              {DATA.carnesUsadas.map(c => (
                <div key={c.name} style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 11.5 }}>
                  <span style={{ width: 7, height: 7, borderRadius: 7, background: c.color, flexShrink: 0 }} />
                  <span style={{ flex: 1, color: 'var(--fg-1)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name}</span>
                  <span className="mono tabular" style={{ color: 'var(--fg-2)', fontWeight: 500 }}>{c.pct}%</span>
                </div>
              ))}
            </div>
          </div>
        </Card>
      </div>

      {/* Bottom row */}
      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 12 }}>
        <Card style={{ padding: 0 }}>
          <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--bd-1)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ fontSize: 13, fontWeight: 600 }}>Itens mais movimentados</div>
              <div style={{ fontSize: 11.5, color: 'var(--fg-3)' }}>Produtos com maior fluxo de entrada e saída</div>
            </div>
            <Button variant="ghost" size="sm" suffix={<Icons.chevRight size={13} />}>Ver todos</Button>
          </div>
          <div>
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
                  <div style={{ fontSize: 12.5, fontWeight: 500, color: 'var(--fg-0)' }}>{it.name}</div>
                  <div style={{ fontSize: 11, color: 'var(--fg-3)', display: 'flex', gap: 10, marginTop: 1 }}>
                    <span><span style={{ color: 'var(--success)' }}>↑</span> {it.in} entr</span>
                    <span><span style={{ color: 'var(--danger)' }}>↓</span> {it.out} saíd</span>
                  </div>
                </div>
                <Spark data={[it.in * 0.3, it.in * 0.6, it.in * 0.5, it.out * 0.7, it.out, it.out * 0.8]} width={70} height={28} color="var(--accent)" />
                <div style={{ textAlign: 'right', minWidth: 70 }}>
                  <div className="mono tabular" style={{ fontSize: 13, fontWeight: 600, color: 'var(--fg-0)' }}>{it.total}</div>
                  <div style={{ fontSize: 10.5, color: 'var(--fg-3)' }}>movim.</div>
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card style={{ padding: 0 }}>
          <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--bd-1)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ fontSize: 13, fontWeight: 600 }}>Alertas recentes</div>
              <div style={{ fontSize: 11.5, color: 'var(--fg-3)' }}>{DATA.alertas.length} no total</div>
            </div>
            <Badge tone="danger" dot>2 críticos</Badge>
          </div>
          <div>
            {DATA.alertas.map((a, i) => (
              <div key={i} style={{
                display: 'flex', alignItems: 'flex-start', gap: 10,
                padding: '10px 16px',
                borderBottom: i < DATA.alertas.length - 1 ? '1px solid var(--bd-1)' : 'none',
                cursor: 'pointer',
              }}
              onMouseEnter={(e) => e.currentTarget.style.background = 'var(--bg-2)'}
              onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
              >
                <span style={{
                  width: 26, height: 26, borderRadius: 6,
                  background: `var(--${a.sev}-soft)`, color: `var(--${a.sev})`,
                  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                }}>
                  {a.sev === 'danger' ? <Icons.alertTri size={13} /> : a.sev === 'warning' ? <Icons.alert size={13} /> : <Icons.info size={13} />}
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--fg-0)' }}>{a.title}</div>
                  <div style={{ fontSize: 11, color: 'var(--fg-3)', marginTop: 1 }}>{a.desc}</div>
                </div>
                <span style={{ fontSize: 10.5, color: 'var(--fg-3)', flexShrink: 0 }}>{a.when}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
};

/* ============================================================
   PAINEL MASTER
============================================================ */
const ScreenMaster = () => {
  const [tab, setTab] = useState('usuarios');
  const [search, setSearch] = useState('');

  const filtered = DATA.users.filter(u =>
    !search || u.name.toLowerCase().includes(search.toLowerCase()) || u.email.includes(search.toLowerCase())
  );

  return (
    <div className="fade-in">
      <PageHeader
        icon={<Icons.shield size={19} />}
        title="Painel Master"
        subtitle="Grupo Camerino — administração global do CRM"
        actions={
          <>
            <Button variant="default" icon={<Icons.download size={13} />}>Exportar</Button>
            <Button variant="primary" icon={<Icons.plus size={13} />}>Convidar usuário</Button>
          </>
        }
      />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 16 }}>
        <KPI label="Total Usuários" value="8" sub="ativos no sistema" icon={<Icons.users size={14} />} tone="info" />
        <KPI label="Master" value="1" sub="acesso completo" icon={<Icons.crown size={14} />} tone="warning" />
        <KPI label="Aguardando" value="0" sub="convites pendentes" icon={<Icons.clock size={14} />} tone="neutral" />
        <KPI label="Ativos (30d)" value="7" sub="logins recentes" icon={<Icons.zap size={14} />} tone="success" />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 280px', gap: 12 }}>
        <Card style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '12px 14px', borderBottom: '1px solid var(--bd-1)', display: 'flex', alignItems: 'center', gap: 10, justifyContent: 'space-between' }}>
            <Tabs
              tabs={[
                { id: 'usuarios', label: 'Usuários', icon: <Icons.users size={13} />, count: 8 },
                { id: 'permissoes', label: 'Permissões', icon: <Icons.shield size={13} /> },
                { id: 'estatisticas', label: 'Estatísticas', icon: <Icons.barChart size={13} /> },
              ]}
              active={tab}
              onChange={setTab}
            />
            <Input
              icon={<Icons.search size={13} />}
              placeholder="Buscar por nome ou email..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ width: 240 }}
            />
          </div>

          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
            <thead>
              <tr style={{ background: 'var(--bg-0)', borderBottom: '1px solid var(--bd-1)' }}>
                <th style={thStyle}>Usuário</th>
                <th style={thStyle}>Empresas</th>
                <th style={thStyle}>Unidades</th>
                <th style={thStyle}>Módulos</th>
                <th style={thStyle}>Papel</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Ações</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((u, i) => (
                <tr key={i} style={{
                  borderBottom: i < filtered.length - 1 ? '1px solid var(--bd-1)' : 'none',
                  transition: 'background 0.1s',
                }}
                onMouseEnter={(e) => e.currentTarget.style.background = 'var(--bg-2)'}
                onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                >
                  <td style={tdStyle}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                      <Avatar name={u.name} size={26} role={u.role} />
                      <div>
                        <div style={{ fontSize: 12.5, fontWeight: 500, color: 'var(--fg-0)' }}>{u.name}</div>
                        <div style={{ fontSize: 11, color: 'var(--fg-3)' }}>{u.email}</div>
                      </div>
                    </div>
                  </td>
                  <td style={tdStyle}>
                    <Badge tone={u.empresas === 'Todos' ? 'success' : 'neutral'} dot>{u.empresas}</Badge>
                  </td>
                  <td style={tdStyle}>
                    <Badge tone={u.unidades === 'Todos' ? 'success' : 'neutral'} dot>{u.unidades}</Badge>
                  </td>
                  <td style={tdStyle}>
                    <Badge tone={u.modulos === 'Todos' ? 'success' : 'neutral'} dot>{u.modulos}</Badge>
                  </td>
                  <td style={tdStyle}>
                    <Badge tone={u.role === 'master' ? 'warning' : u.role === 'admin' ? 'accent' : 'info'}>
                      {u.role === 'master' ? '👑 Master' : u.role === 'admin' ? 'Admin' : 'Staff'}
                    </Badge>
                  </td>
                  <td style={{ ...tdStyle, textAlign: 'right' }}>
                    <div style={{ display: 'inline-flex', gap: 4 }}>
                      <Button variant="ghost" size="iconSm" title="Editar"><Icons.edit size={13} /></Button>
                      <Button variant="ghost" size="iconSm" title="Remover"><Icons.trash size={13} /></Button>
                      <Button variant="ghost" size="iconSm" title="Mais"><Icons.more size={13} /></Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        <Card style={{ padding: 16 }}>
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 4 }}>Estrutura do Grupo</div>
          <div style={{ fontSize: 11.5, color: 'var(--fg-3)', marginBottom: 14 }}>Visão hierárquica da organização</div>

          <div style={{ marginBottom: 14 }}>
            <div style={{ fontSize: 10.5, fontWeight: 600, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 7 }}>Empresas</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
              {DATA.empresas.map(e => <Badge key={e} tone="info" dot>{e}</Badge>)}
            </div>
          </div>

          <div style={{ marginBottom: 14 }}>
            <div style={{ fontSize: 10.5, fontWeight: 600, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 7 }}>Unidades Físicas</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
              {DATA.unidades.map(u => <Badge key={u} tone="success" dot>{u}</Badge>)}
            </div>
          </div>

          <div>
            <div style={{ fontSize: 10.5, fontWeight: 600, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 7 }}>Módulos Ativos</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
              {DATA.modulos.map(m => <Badge key={m} tone="accent" dot>{m}</Badge>)}
            </div>
          </div>

          <div style={{ height: 1, background: 'var(--bd-1)', margin: '16px 0' }} />

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
              <span style={{ color: 'var(--fg-2)' }}>Plano atual</span>
              <Badge tone="warning"><Icons.crown size={10} strokeWidth={2.5} />Enterprise</Badge>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
              <span style={{ color: 'var(--fg-2)' }}>Próx. cobrança</span>
              <span className="mono" style={{ color: 'var(--fg-0)' }}>14 jun 2026</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
              <span style={{ color: 'var(--fg-2)' }}>Uso de armazenamento</span>
              <span className="mono" style={{ color: 'var(--fg-0)' }}>42 / 200 GB</span>
            </div>
            <Progress value={42} max={200} />
          </div>
        </Card>
      </div>
    </div>
  );
};

const thStyle = {
  textAlign: 'left',
  padding: '8px 14px',
  fontSize: 10.5, fontWeight: 600,
  color: 'var(--fg-3)',
  textTransform: 'uppercase',
  letterSpacing: '0.05em',
};
const tdStyle = {
  padding: '10px 14px',
  color: 'var(--fg-1)',
  verticalAlign: 'middle',
};

/* ============================================================
   SETTINGS
============================================================ */
const ScreenSettings = () => {
  const [pushNotif, setPushNotif] = useState(true);
  const [expiryReminder, setExpiryReminder] = useState(true);
  const [emailAlerts, setEmailAlerts] = useState(false);
  const [twofa, setTwofa] = useState(true);
  const [section, setSection] = useState('perfil');

  return (
    <div className="fade-in">
      <PageHeader
        icon={<Icons.settings size={19} />}
        title="Configurações"
        subtitle="Gerencie as configurações do sistema"
      />

      <div style={{ display: 'grid', gridTemplateColumns: '200px 1fr', gap: 16 }}>
        <nav style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {[
            { id: 'perfil', label: 'Perfil', icon: <Icons.user size={14} /> },
            { id: 'notif', label: 'Notificações', icon: <Icons.bell size={14} /> },
            { id: 'seguranca', label: 'Segurança', icon: <Icons.shield size={14} /> },
            { id: 'empresas', label: 'Empresas', icon: <Icons.building size={14} /> },
            { id: 'integracoes', label: 'Integrações', icon: <Icons.link size={14} /> },
            { id: 'fatura', label: 'Faturamento', icon: <Icons.receipt size={14} /> },
            { id: 'avancado', label: 'Avançado', icon: <Icons.settings size={14} /> },
          ].map(s => (
            <button key={s.id} onClick={() => setSection(s.id)} style={{
              display: 'flex', alignItems: 'center', gap: 8,
              padding: '8px 10px',
              background: section === s.id ? 'var(--bg-2)' : 'transparent',
              border: 'none',
              borderRadius: 6,
              color: section === s.id ? 'var(--fg-0)' : 'var(--fg-2)',
              fontSize: 12.5, fontWeight: section === s.id ? 500 : 400,
              textAlign: 'left',
              cursor: 'pointer',
            }}>
              {s.icon}{s.label}
            </button>
          ))}
        </nav>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <Card style={{ padding: 0 }}>
            <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--bd-1)' }}>
              <div style={{ fontSize: 13.5, fontWeight: 600 }}>Perfil do Usuário</div>
              <div style={{ fontSize: 11.5, color: 'var(--fg-3)' }}>Informações da sua conta</div>
            </div>
            <div style={{ padding: 18, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
              <Field label="Email">
                <Input value="lucas@grupocamerino.com.br" readOnly />
              </Field>
              <Field label="Nome completo">
                <Input defaultValue="Lucas Camerino" />
              </Field>
              <Field label="Empresa principal">
                <Select value="Cia. Churrasco" options={DATA.empresas} onChange={() => {}} icon={<Icons.building size={13} />} />
              </Field>
              <Field label="Fuso horário">
                <Select value="America/Fortaleza" options={['America/Fortaleza', 'America/Sao_Paulo']} onChange={() => {}} icon={<Icons.clock size={13} />} />
              </Field>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, padding: '12px 18px', borderTop: '1px solid var(--bd-1)' }}>
              <Button variant="ghost">Descartar</Button>
              <Button variant="primary">Atualizar perfil</Button>
            </div>
          </Card>

          <Card style={{ padding: 0 }}>
            <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--bd-1)' }}>
              <div style={{ fontSize: 13.5, fontWeight: 600 }}>Notificações</div>
              <div style={{ fontSize: 11.5, color: 'var(--fg-3)' }}>Configure suas preferências</div>
            </div>
            <div>
              <Row title="Notificações Push" desc="Receba notificações no navegador">
                <Toggle checked={pushNotif} onChange={setPushNotif} />
              </Row>
              <Row title="Lembrete de despesas próximas ao vencimento" desc="Aviso por padrão 3 dias antes do vencimento">
                <Toggle checked={expiryReminder} onChange={setExpiryReminder} />
              </Row>
              <Row title="Dias de antecedência" desc="Quando o sistema deve te avisar" indent>
                <Select value="3 dias antes" options={['1 dia antes', '3 dias antes', '7 dias antes', '14 dias antes']} onChange={() => {}} style={{ width: 180 }} />
              </Row>
              <Row title="Alertas por email" desc="Receba alertas importantes por email">
                <Toggle checked={emailAlerts} onChange={setEmailAlerts} />
              </Row>
            </div>
          </Card>

          <Card style={{ padding: 0 }}>
            <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--bd-1)' }}>
              <div style={{ fontSize: 13.5, fontWeight: 600 }}>Segurança</div>
              <div style={{ fontSize: 11.5, color: 'var(--fg-3)' }}>Acesso e autenticação</div>
            </div>
            <Row title="Autenticação em duas etapas (2FA)" desc="Camada extra de segurança no login">
              <Toggle checked={twofa} onChange={setTwofa} />
            </Row>
            <Row title="Sessões ativas" desc="3 dispositivos conectados">
              <Button variant="outline" size="sm">Gerenciar</Button>
            </Row>
            <Row title="Senha" desc="Última alteração há 47 dias">
              <Button variant="outline" size="sm">Alterar senha</Button>
            </Row>
          </Card>
        </div>
      </div>
    </div>
  );
};

const Field = ({ label, children }) => (
  <div>
    <label style={{ display: 'block', fontSize: 11.5, fontWeight: 500, color: 'var(--fg-2)', marginBottom: 5 }}>{label}</label>
    {children}
  </div>
);

const Row = ({ title, desc, children, indent }) => (
  <div style={{
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    padding: indent ? '12px 18px 12px 38px' : '14px 18px',
    borderBottom: '1px solid var(--bd-1)',
    background: indent ? 'var(--bg-0)' : 'transparent',
  }}>
    <div>
      <div style={{ fontSize: 12.5, fontWeight: 500, color: 'var(--fg-0)' }}>{title}</div>
      {desc && <div style={{ fontSize: 11.5, color: 'var(--fg-3)', marginTop: 1 }}>{desc}</div>}
    </div>
    {children}
  </div>
);

Object.assign(window, { ScreenDashboard, ScreenMaster, ScreenSettings, Donut, AreaChart, BarChart, Field, Row });
