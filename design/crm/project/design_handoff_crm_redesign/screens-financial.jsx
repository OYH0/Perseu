/* Financial screens: Despesas, Receitas, Relatórios, per-empresa */

/* ============================================================
   DESPESAS
============================================================ */
const ScreenDespesas = () => {
  const [showFilters, setShowFilters] = useState(true);
  const [empresa, setEmpresa] = useState('Todas');
  const [cat, setCat] = useState('Todas');
  const [status, setStatus] = useState('Todos');

  const totals = useMemo(() => {
    const items = DATA.despesas;
    const sum = items.reduce((s, i) => s + i.valor, 0);
    const pagas = items.filter(i => i.status === 'pago').reduce((s, i) => s + i.valor, 0);
    const atrasadas = items.filter(i => i.status === 'atrasado').reduce((s, i) => s + i.valor, 0);
    const pendentes = items.filter(i => i.status === 'pendente').reduce((s, i) => s + i.valor, 0);
    return { sum, pagas, atrasadas, pendentes };
  }, []);

  const statusTone = { pago: 'success', pendente: 'warning', atrasado: 'danger' };

  return (
    <div className="fade-in">
      <PageHeader
        icon={<Icons.trendingDown size={19} />}
        title="Despesas"
        subtitle="Todas as saídas financeiras do grupo"
        accent="var(--danger)"
        actions={
          <>
            <Button icon={<Icons.filter size={13} />} variant={showFilters ? 'outline' : 'ghost'} onClick={() => setShowFilters(s => !s)}>
              Filtros
            </Button>
            <Button icon={<Icons.download size={13} />}>Exportar PDF</Button>
            <Button icon={<Icons.plus size={13} />} variant="primary">Nova despesa</Button>
          </>
        }
      />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 10, marginBottom: 12 }}>
        <KPI label="Total" value={`R$ ${totals.sum.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`} sub={`${DATA.despesas.length} registros`} icon={<Icons.dollar size={13} />} tone="neutral" />
        <KPI label="Pagas" value={`R$ ${(totals.pagas/1000).toFixed(1)}k`} sub={`${DATA.despesas.filter(d=>d.status==='pago').length} despesas`} icon={<Icons.check size={13} />} tone="success" />
        <KPI label="Pendentes" value={`R$ ${totals.pendentes.toFixed(2)}`} sub={`${DATA.despesas.filter(d=>d.status==='pendente').length} despesas`} icon={<Icons.clock size={13} />} tone="warning" />
        <KPI label="Atrasadas" value={`R$ ${totals.atrasadas.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`} sub={`${DATA.despesas.filter(d=>d.status==='atrasado').length} despesas`} icon={<Icons.alertTri size={13} />} tone="danger" />
        <KPI label="Juros aplicados" value="R$ 399,81" sub="em atrasos" icon={<Icons.trending size={13} />} tone="warning" />
      </div>

      {showFilters && (
        <Card style={{ padding: 12, marginBottom: 12 }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <Icons.filter size={14} style={{ color: 'var(--fg-3)' }} />
            <span style={{ fontSize: 11.5, fontWeight: 500, color: 'var(--fg-2)' }}>Filtros</span>
            <div style={{ height: 18, width: 1, background: 'var(--bd-1)', margin: '0 4px' }} />
            <Input icon={<Icons.search size={13} />} placeholder="Buscar despesas..." style={{ flex: 1 }} />
            <Select value={empresa} options={['Todas', ...DATA.empresas]} onChange={setEmpresa} style={{ width: 180 }} icon={<Icons.building size={13} />} />
            <Select value={cat} options={['Todas', 'Fixas', 'Variáveis', 'Insumos', 'Retiradas']} onChange={setCat} style={{ width: 150 }} />
            <Select value={status} options={['Todos', 'Pago', 'Pendente', 'Atrasado']} onChange={setStatus} style={{ width: 140 }} />
          </div>
        </Card>
      )}

      {/* Alert banner */}
      <Card style={{
        padding: 14, marginBottom: 12,
        background: 'var(--danger-soft)',
        borderColor: 'oklch(0.68 0.20 25 / 0.3)',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Icons.alertTri size={18} style={{ color: 'var(--danger)' }} />
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--danger)' }}>5 despesas atrasadas de meses anteriores</div>
            <div style={{ fontSize: 11.5, color: 'var(--fg-1)' }}>R$ 10.293,84 em débito pendente — Le Creuset, Brisa, Unimed, e mais 2</div>
          </div>
          <Button variant="danger" size="sm" icon={<Icons.eye size={12} />}>Ver atrasadas</Button>
        </div>
      </Card>

      <Card style={{ padding: 0, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
          <thead>
            <tr style={{ background: 'var(--bg-0)', borderBottom: '1px solid var(--bd-1)' }}>
              <th style={thStyle}>Data</th>
              <th style={thStyle}>Descrição</th>
              <th style={thStyle}>Empresa</th>
              <th style={thStyle}>Categoria</th>
              <th style={thStyle}>NF</th>
              <th style={thStyle}>Status</th>
              <th style={{ ...thStyle, textAlign: 'right' }}>Valor</th>
              <th style={{ ...thStyle, textAlign: 'right' }}>Ações</th>
            </tr>
          </thead>
          <tbody>
            {DATA.despesas.map((d, i) => (
              <tr key={i} style={{ borderBottom: i < DATA.despesas.length - 1 ? '1px solid var(--bd-1)' : 'none' }}>
                <td style={tdStyle}><span className="mono">{d.date}</span></td>
                <td style={tdStyle}><span style={{ fontWeight: 500 }}>{d.desc}</span></td>
                <td style={tdStyle}>
                  <Badge tone={d.empresa.includes('Cariri') ? 'accent' : d.empresa.includes('Fortaleza') ? 'info' : d.empresa.includes('Aurora Norte') ? 'success' : 'violet'} dot>
                    {d.empresa}
                  </Badge>
                </td>
                <td style={tdStyle}>
                  <Badge tone={d.cat === 'Fixas' ? 'violet' : d.cat === 'Insumos' ? 'danger' : 'success'}>{d.cat}</Badge>
                </td>
                <td style={tdStyle}>
                  {d.nf ? <span className="mono" style={{ fontSize: 11, color: 'var(--fg-3)' }}>{d.nf}</span> : <span style={{ color: 'var(--fg-4)' }}>—</span>}
                </td>
                <td style={tdStyle}>
                  <Badge tone={statusTone[d.status]} dot>{d.status === 'atrasado' ? 'Atrasado' : d.status === 'pago' ? 'Pago' : 'Pendente'}</Badge>
                </td>
                <td style={{ ...tdStyle, textAlign: 'right' }}>
                  <span className="mono tabular" style={{ fontWeight: 600 }}>R$ {d.valor.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                </td>
                <td style={{ ...tdStyle, textAlign: 'right' }}>
                  <div style={{ display: 'inline-flex', gap: 4 }}>
                    <Button variant="ghost" size="iconSm" title="Editar"><Icons.edit size={12} /></Button>
                    <Button variant="ghost" size="iconSm" title="Anexar"><Icons.paperclip size={12} /></Button>
                    {d.status !== 'pago' && <Button variant="ghost" size="iconSm" title="Marcar como pago"><Icons.check size={12} /></Button>}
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
   RECEITAS
============================================================ */
const ScreenReceitas = () => {
  const total = DATA.receitas.reduce((s, r) => s + r.valor, 0);

  return (
    <div className="fade-in">
      <PageHeader
        icon={<Icons.trending size={19} />}
        title="Receitas"
        subtitle="Todas as entradas financeiras do grupo"
        accent="var(--success)"
        actions={
          <>
            <Button icon={<Icons.download size={13} />}>Exportar</Button>
            <Button icon={<Icons.plus size={13} />} variant="primary">Nova receita</Button>
          </>
        }
      />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, marginBottom: 12 }}>
        <KPI label="Total do período" value={`R$ ${total.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`} sub={`${DATA.receitas.length} receitas`} icon={<Icons.dollar size={13} />} tone="success" />
        <KPI label="Receita hoje" value="R$ 6.002" trend={{ dir: 'up', value: '+12%' }} icon={<Icons.calendar size={13} />} tone="success" />
        <KPI label="Ticket médio" value={`R$ ${(total/DATA.receitas.length).toFixed(0)}`} sub="por venda" icon={<Icons.receipt size={13} />} tone="info" />
        <KPI label="Cresc. mensal" value="+18.4%" sub="vs. mês anterior" trend={{ dir: 'up', value: '' }} icon={<Icons.zap size={13} />} tone="accent" />
      </div>

      <Card style={{ padding: 12, marginBottom: 12 }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <Icons.filter size={14} style={{ color: 'var(--fg-3)' }} />
          <span style={{ fontSize: 11.5, fontWeight: 500, color: 'var(--fg-2)' }}>Filtros</span>
          <div style={{ height: 18, width: 1, background: 'var(--bd-1)', margin: '0 4px' }} />
          <Input icon={<Icons.search size={13} />} placeholder="Buscar..." style={{ flex: 1 }} />
          <Select value="Todas empresas" options={['Todas empresas', ...DATA.empresas]} onChange={() => {}} style={{ width: 180 }} icon={<Icons.building size={13} />} />
          <Select value="Todas categorias" options={['Todas categorias', 'Vendas Diárias', 'Eventos']} onChange={() => {}} style={{ width: 180 }} />
        </div>
      </Card>

      <Card style={{ padding: 0 }}>
        <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--bd-1)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div style={{ fontSize: 13, fontWeight: 600 }}>Lista de receitas</div>
            <div style={{ fontSize: 11.5, color: 'var(--fg-3)' }}>{DATA.receitas.length} receita(s) — mês atual</div>
          </div>
          <Button variant="ghost" size="sm" icon={<Icons.history size={13} />}>Histórico</Button>
        </div>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
          <thead>
            <tr style={{ background: 'var(--bg-0)', borderBottom: '1px solid var(--bd-1)' }}>
              <th style={thStyle}>Data</th>
              <th style={thStyle}>Empresa</th>
              <th style={thStyle}>Categoria</th>
              <th style={{ ...thStyle, textAlign: 'right' }}>Valor</th>
              <th style={thStyle}>Recebido em</th>
              <th style={{ ...thStyle, textAlign: 'right' }}>Ações</th>
            </tr>
          </thead>
          <tbody>
            {DATA.receitas.map((r, i) => (
              <tr key={i} style={{ borderBottom: i < DATA.receitas.length - 1 ? '1px solid var(--bd-1)' : 'none' }}>
                <td style={tdStyle}><span className="mono">{r.date}</span></td>
                <td style={tdStyle}>
                  <Badge tone={r.empresa.includes('Cariri') ? 'accent' : r.empresa.includes('Fortaleza') ? 'info' : r.empresa.includes('Aurora Norte') ? 'success' : 'violet'} dot>
                    {r.empresa}
                  </Badge>
                </td>
                <td style={tdStyle}><Badge tone="success">{r.cat}</Badge></td>
                <td style={{ ...tdStyle, textAlign: 'right' }}>
                  <span className="mono tabular" style={{ fontWeight: 600, color: 'var(--success)' }}>+ R$ {r.valor.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                </td>
                <td style={tdStyle}>
                  <Badge tone="success" dot><span className="mono">{r.date}</span></Badge>
                </td>
                <td style={{ ...tdStyle, textAlign: 'right' }}>
                  <Button variant="ghost" size="iconSm"><Icons.edit size={12} /></Button>
                  <Button variant="ghost" size="iconSm"><Icons.trash size={12} /></Button>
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
   RELATÓRIOS
============================================================ */
const ScreenRelatorios = () => {
  return (
    <div className="fade-in">
      <PageHeader
        icon={<Icons.fileText size={19} />}
        title="Relatórios"
        subtitle="Análises e relatórios financeiros consolidados"
        actions={
          <>
            <Select value="Este Mês" options={['Esta Semana', 'Este Mês', 'Trimestre', 'Este Ano']} onChange={() => {}} style={{ width: 140 }} icon={<Icons.calendar size={13} />} />
            <Select value="Relatório Geral" options={['Relatório Geral', 'Por Empresa', 'Por Categoria', 'DRE Simplificado']} onChange={() => {}} style={{ width: 200 }} />
            <Button icon={<Icons.download size={13} />} variant="primary">Exportar PDF</Button>
          </>
        }
      />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, marginBottom: 12 }}>
        <KPI label="Total Receitas" value="R$ 7.02M" sub="acumulado" icon={<Icons.trending size={13} />} tone="success" trend={{ dir: 'up', value: '+8.4%' }} />
        <KPI label="Total Despesas" value="R$ 6.25M" sub="acumulado" icon={<Icons.trendingDown size={13} />} tone="danger" trend={{ dir: 'up', value: '+4.1%' }} />
        <KPI label="Lucro Líquido" value="R$ 769.6k" sub="acumulado" icon={<Icons.zap size={13} />} tone="accent" trend={{ dir: 'up', value: '+32%' }} />
        <KPI label="Margem de Lucro" value="11.0%" sub="margem operacional" icon={<Icons.chart size={13} />} tone="info" trend={{ dir: 'up', value: '+1.8pp' }} />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 12, marginBottom: 12 }}>
        <Card style={{ padding: 18 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
            <div>
              <div style={{ fontSize: 13, fontWeight: 600 }}>Evolução Mensal</div>
              <div style={{ fontSize: 11.5, color: 'var(--fg-3)' }}>Receitas, despesas e lucro mês a mês — 2026</div>
            </div>
            <div style={{ display: 'flex', gap: 14, fontSize: 11, color: 'var(--fg-2)' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><span style={{ width: 8, height: 8, borderRadius: 2, background: 'var(--success)' }} />Receitas</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><span style={{ width: 8, height: 8, borderRadius: 2, background: 'var(--danger)' }} />Despesas</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><span style={{ width: 8, height: 8, borderRadius: 2, background: 'var(--accent)' }} />Lucro</span>
            </div>
          </div>
          <ThreeLineChart />
        </Card>

        <Card style={{ padding: 18 }}>
          <div style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 13, fontWeight: 600 }}>Distribuição de Despesas</div>
            <div style={{ fontSize: 11.5, color: 'var(--fg-3)' }}>Por categoria</div>
          </div>
          <Donut
            data={[
              { name: 'Insumos', pct: 42, color: 'var(--danger)' },
              { name: 'Fixas', pct: 38, color: 'var(--violet)' },
              { name: 'Variáveis', pct: 12, color: 'var(--warning)' },
              { name: 'Retiradas', pct: 8, color: 'var(--success)' },
            ]}
            size={140}
            thickness={18}
          />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 14 }}>
            {[
              { n: 'Insumos', p: 42, c: 'var(--danger)' },
              { n: 'Fixas', p: 38, c: 'var(--violet)' },
              { n: 'Variáveis', p: 12, c: 'var(--warning)' },
              { n: 'Retiradas', p: 8, c: 'var(--success)' },
            ].map(d => (
              <div key={d.n} style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 11.5 }}>
                <span style={{ width: 7, height: 7, borderRadius: 7, background: d.c }} />
                <span style={{ flex: 1 }}>{d.n}</span>
                <span className="mono tabular" style={{ fontWeight: 500 }}>{d.p}%</span>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <Card style={{ padding: 0 }}>
          <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--bd-1)' }}>
            <div style={{ fontSize: 13, fontWeight: 600 }}>Receitas por empresa</div>
            <div style={{ fontSize: 11.5, color: 'var(--fg-3)' }}>Distribuição das receitas no período</div>
          </div>
          {Object.entries(DATA.empresasFin).map(([key, e], i) => {
            const total = Object.values(DATA.empresasFin).reduce((s, x) => s + x.receita, 0);
            const pct = total ? (e.receita / total) * 100 : 0;
            return (
              <div key={key} style={{ padding: '12px 16px', borderBottom: i < 2 ? '1px solid var(--bd-1)' : 'none' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 6 }}>
                  <span style={{ width: 8, height: 8, borderRadius: 8, background: e.cor }} />
                  <span style={{ flex: 1, fontSize: 12.5, fontWeight: 500 }}>{key === 'CiaChurrasco' ? 'Cia. do Churrasco' : key}</span>
                  <span className="mono tabular" style={{ fontSize: 13, fontWeight: 600 }}>R$ {e.receita.toLocaleString('pt-BR')}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 9, fontSize: 11, color: 'var(--fg-3)' }}>
                  <div style={{ flex: 1 }}>
                    <Progress value={pct} color={e.cor} height={4} />
                  </div>
                  <span className="mono tabular" style={{ minWidth: 40, textAlign: 'right' }}>{pct.toFixed(1)}%</span>
                </div>
              </div>
            );
          })}
        </Card>

        <Card style={{ padding: 0 }}>
          <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--bd-1)' }}>
            <div style={{ fontSize: 13, fontWeight: 600 }}>Indicadores do período</div>
            <div style={{ fontSize: 11.5, color: 'var(--fg-3)' }}>Principais KPIs</div>
          </div>
          {[
            { label: 'Saldo do período', value: 'R$ 769.600,86', tone: 'success' },
            { label: 'Total recebido', value: 'R$ 7.022.815,53', tone: 'neutral' },
            { label: 'Total pago', value: 'R$ 6.253.214,67', tone: 'neutral' },
            { label: 'A receber', value: 'R$ 142.580,00', tone: 'warning' },
            { label: 'A pagar', value: 'R$ 56.420,00', tone: 'danger' },
            { label: 'ROI estimado', value: '12.3%', tone: 'success' },
          ].map((r, i) => (
            <div key={i} style={{
              display: 'flex', justifyContent: 'space-between', alignItems: 'center',
              padding: '11px 16px', borderBottom: i < 5 ? '1px solid var(--bd-1)' : 'none',
            }}>
              <span style={{ fontSize: 12.5, color: 'var(--fg-2)' }}>{r.label}</span>
              <span className="mono tabular" style={{ fontSize: 13, fontWeight: 600, color: `var(--${r.tone})` }}>{r.value}</span>
            </div>
          ))}
        </Card>
      </div>
    </div>
  );
};

const ThreeLineChart = () => {
  const w = 800, h = 220, pad = { l: 40, r: 12, t: 10, b: 26 };
  const cw = w - pad.l - pad.r, ch = h - pad.t - pad.b;
  const data = DATA.evolucaoMensal;
  const allValues = data.flatMap(d => [d.rec, d.desp, d.rec - d.desp]);
  const max = Math.max(...allValues);
  const min = Math.min(0, Math.min(...allValues));
  const range = max - min;
  const stepX = cw / (data.length - 1);

  const buildLine = (key, transform) => data.map((d, i) => {
    const v = transform ? transform(d) : d[key];
    return [pad.l + i * stepX, pad.t + ch - ((v - min) / range) * ch];
  });

  const lineToPath = (pts) => pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');

  const rec = buildLine('rec');
  const desp = buildLine('desp');
  const lucro = buildLine(null, d => d.rec - d.desp);

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map(t => ({
    y: pad.t + ch * t,
    value: Math.round(max * (1 - t) + min * t),
  }));

  return (
    <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: 'auto' }} preserveAspectRatio="none">
      {yTicks.map((t, i) => (
        <g key={i}>
          <line x1={pad.l} y1={t.y} x2={pad.l + cw} y2={t.y} stroke="var(--bd-1)" strokeWidth="1" strokeDasharray="2 4" />
          <text x={pad.l - 4} y={t.y + 3} fill="var(--fg-3)" fontSize="9" textAnchor="end" fontFamily="'Geist Mono', monospace">
            {t.value >= 1000 ? `${(t.value / 1000).toFixed(0)}k` : t.value}
          </text>
        </g>
      ))}
      <path d={lineToPath(rec)} fill="none" stroke="var(--success)" strokeWidth="2" />
      <path d={lineToPath(desp)} fill="none" stroke="var(--danger)" strokeWidth="2" />
      <path d={lineToPath(lucro)} fill="none" stroke="var(--accent)" strokeWidth="2" strokeDasharray="4 3" />
      {rec.map((p, i) => (<circle key={'r'+i} cx={p[0]} cy={p[1]} r="2.5" fill="var(--success)" />))}
      {desp.map((p, i) => (<circle key={'d'+i} cx={p[0]} cy={p[1]} r="2.5" fill="var(--danger)" />))}
      {data.map((d, i) => (
        <text key={'l'+i} x={pad.l + i * stepX} y={h - 8}
          fill="var(--fg-3)" fontSize="10" textAnchor="middle">{d.m}</text>
      ))}
    </svg>
  );
};

/* ============================================================
   PER-EMPRESA DASHBOARD
============================================================ */
const ScreenEmpresa = ({ key: empresaKey, name, primaryColor, badge, allUnits, multiUnit }) => {
  const [unit, setUnit] = useState(allUnits ? allUnits[0] : null);
  const [period, setPeriod] = useState('mes');
  const [view, setView] = useState('relatorio');
  const e = DATA.empresasFin[empresaKey] || { receita: 0, despesa: 0, lucro: 0, margem: 0 };

  return (
    <div className="fade-in">
      <PageHeader
        icon={<Icons.building size={19} />}
        title={name}
        subtitle={multiUnit ? `Análise financeira — ${unit}` : 'Análise financeira detalhada'}
        accent={primaryColor}
        actions={
          multiUnit ? (
            <div style={{ display: 'inline-flex', padding: 3, background: 'var(--bg-1)', border: '1px solid var(--bd-1)', borderRadius: 8, gap: 2 }}>
              {allUnits.map(u => (
                <button key={u} onClick={() => setUnit(u)} style={{
                  height: 26, padding: '0 14px',
                  background: u === unit ? primaryColor : 'transparent',
                  color: u === unit ? '#fff' : 'var(--fg-2)',
                  border: 'none', borderRadius: 5,
                  fontSize: 12, fontWeight: 500, cursor: 'pointer',
                }}>{u}</button>
              ))}
            </div>
          ) : null
        }
      />

      <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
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
        <Button icon={<Icons.calendar size={13} />} variant="default">Personalizado</Button>
      </div>

      <div style={{ display: 'flex', gap: 4, marginBottom: 14 }}>
        {[
          { id: 'relatorio', label: 'Relatório Mensal' },
          { id: 'custos', label: 'Análise de Custos' },
          { id: 'projecoes', label: 'Projeções' },
          { id: 'comparativo', label: 'Comparativo' },
        ].map(v => (
          <button key={v.id} onClick={() => setView(v.id)} style={{
            flex: 1, height: 36,
            background: view === v.id ? primaryColor : 'var(--bg-1)',
            border: '1px solid ' + (view === v.id ? primaryColor : 'var(--bd-1)'),
            borderRadius: 8,
            color: view === v.id ? '#fff' : 'var(--fg-2)',
            fontSize: 12.5, fontWeight: 500,
            cursor: 'pointer', transition: 'all 0.15s',
          }}>{v.label}</button>
        ))}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 10, marginBottom: 12 }}>
        <KPI label="Receita Total" value={`R$ ${(e.receita/1000).toFixed(1)}k`} icon={<Icons.trending size={13} />} tone="success" trend={{ dir: 'up', value: '+8.4%' }} />
        <KPI label="Saldo anterior" value="R$ 0,00" sub="sem saldo" icon={<Icons.history size={13} />} tone="warning" />
        <KPI label="Despesas" value={`R$ ${(e.despesa/1000).toFixed(1)}k`} sub={`${Math.round(e.despesa/100)} desp.`} icon={<Icons.trendingDown size={13} />} tone="danger" />
        <KPI label="Pagas" value={`R$ ${(e.despesa * 0.85 /1000).toFixed(1)}k`} sub={`${Math.round(e.despesa/100 * 0.85)} pagas`} icon={<Icons.check size={13} />} tone="success" />
        <KPI label="Lucro Líquido" value={`R$ ${(e.lucro/1000).toFixed(1)}k`} sub={`${e.margem.toFixed(1)}% margem`} icon={<Icons.zap size={13} />} tone={e.lucro >= 0 ? 'accent' : 'danger'} />
        <KPI label="CMV (Insumos)" value={`${(e.receita ? (e.despesa * 0.4 / e.receita * 100) : 0).toFixed(1)}%`} sub="das vendas" icon={<Icons.box size={13} />} tone="info" />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 12 }}>
        <Card style={{ padding: 18 }}>
          <div style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 13, fontWeight: 600 }}>Evolução Mensal</div>
            <div style={{ fontSize: 11.5, color: 'var(--fg-3)' }}>Performance financeira mês a mês — 2026</div>
          </div>
          <BarChart data={DATA.evolucaoMensal.slice(0, 6).map(m => ({ ...m, rec: m.rec * (e.receita/600000 || 0.4), desp: m.desp * (e.despesa/600000 || 0.4) }))} />
          <div style={{ display: 'flex', gap: 14, marginTop: 10, fontSize: 11, color: 'var(--fg-2)', justifyContent: 'center' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><span style={{ width: 8, height: 8, borderRadius: 2, background: 'var(--success)' }} />Receitas</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><span style={{ width: 8, height: 8, borderRadius: 2, background: 'var(--danger)' }} />Despesas</span>
          </div>
        </Card>

        <Card style={{ padding: 18 }}>
          <div style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 13, fontWeight: 600 }}>Distribuição de Despesas</div>
            <div style={{ fontSize: 11.5, color: 'var(--fg-3)' }}>Por categoria — período</div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 12 }}>
            <Donut
              data={[
                { name: 'Fixas', pct: 50, color: 'var(--violet)' },
                { name: 'Insumos', pct: 30, color: 'var(--danger)' },
                { name: 'Variáveis', pct: 14, color: 'var(--warning)' },
                { name: 'Retiradas', pct: 6, color: 'var(--success)' },
              ]}
              size={160}
            />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            {[
              { n: 'Fixas', v: e.despesa * 0.5, c: 'var(--violet)' },
              { n: 'Insumos', v: e.despesa * 0.3, c: 'var(--danger)' },
              { n: 'Variáveis', v: e.despesa * 0.14, c: 'var(--warning)' },
              { n: 'Retiradas', v: e.despesa * 0.06, c: 'var(--success)' },
            ].map(d => (
              <div key={d.n} style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 11.5 }}>
                <span style={{ width: 7, height: 7, borderRadius: 7, background: d.c }} />
                <span style={{ flex: 1 }}>{d.n}</span>
                <span className="mono tabular">R$ {(d.v).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
};

const ScreenCompanhia = () => (
  <ScreenEmpresa
    key="CiaChurrasco"
    name="Companhia do Churrasco"
    primaryColor="var(--accent)"
    multiUnit
    allUnits={['Cariri', 'Fortaleza']}
  />
);
const ScreenAuroraNorte = () => (
  <ScreenEmpresa key="Aurora Norte" name="Aurora Norte" primaryColor="var(--info)" />
);
const ScreenJohnny = () => (
  <ScreenEmpresa key="Johnny" name="Johnny Rockets" primaryColor="var(--violet)" />
);

Object.assign(window, { ScreenDespesas, ScreenReceitas, ScreenRelatorios, ScreenCompanhia, ScreenAuroraNorte, ScreenJohnny, ThreeLineChart });
