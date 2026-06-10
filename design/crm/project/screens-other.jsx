/* Other screens: Clientes, Fornecedores, RH, Alertas, Descartáveis */

/* ============================================================
   CLIENTES
============================================================ */
const ScreenClientes = () => {
  const [search, setSearch] = useState('');
  const filtered = DATA.clientes.filter(c => !search || c.name.toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="fade-in">
      <PageHeader
        icon={<Icons.users size={19} />}
        title="Clientes"
        subtitle="Base de clientes pessoa física e jurídica"
        actions={
          <>
            <Button icon={<Icons.download size={13} />}>Exportar</Button>
            <Button icon={<Icons.plus size={13} />} variant="primary">Novo cliente</Button>
          </>
        }
      />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, marginBottom: 12 }}>
        <KPI label="Clientes ativos" value={DATA.clientes.length} sub="cadastrados" icon={<Icons.users size={13} />} tone="info" />
        <KPI label="Pessoa Física" value={DATA.clientes.filter(c => c.segmento === 'PF').length} sub="PF" icon={<Icons.user size={13} />} tone="success" />
        <KPI label="Pessoa Jurídica" value={DATA.clientes.filter(c => c.segmento === 'PJ').length} sub="PJ" icon={<Icons.building size={13} />} tone="accent" />
        <KPI label="Ticket médio" value={`R$ ${Math.round(DATA.clientes.reduce((s, c) => s + c.ticket, 0) / DATA.clientes.length)}`} sub="por cliente" icon={<Icons.dollar size={13} />} tone="warning" />
      </div>

      <Card style={{ padding: 0 }}>
        <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--bd-1)', display: 'flex', gap: 10 }}>
          <Input icon={<Icons.search size={13} />} placeholder="Buscar cliente..." value={search} onChange={(e) => setSearch(e.target.value)} style={{ flex: 1 }} />
          <Select value="Todos" options={['Todos', 'PF', 'PJ']} onChange={() => {}} style={{ width: 110 }} icon={<Icons.filter size={13} />} />
          <Select value="Ticket médio" options={['Ticket médio', 'Nome', 'Última compra']} onChange={() => {}} style={{ width: 150 }} />
        </div>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
          <thead>
            <tr style={{ background: 'var(--bg-0)', borderBottom: '1px solid var(--bd-1)' }}>
              <th style={thStyle}>Cliente</th>
              <th style={thStyle}>Segmento</th>
              <th style={thStyle}>Contato</th>
              <th style={{ ...thStyle, textAlign: 'right' }}>Ticket médio</th>
              <th style={thStyle}>Última compra</th>
              <th style={{ ...thStyle, textAlign: 'right' }}>Ações</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((c, i) => (
              <tr key={i} style={{ borderBottom: i < filtered.length - 1 ? '1px solid var(--bd-1)' : 'none' }}>
                <td style={tdStyle}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                    <Avatar name={c.name} size={26} />
                    <div>
                      <div style={{ fontSize: 12.5, fontWeight: 500 }}>{c.name}</div>
                      <div style={{ fontSize: 11, color: 'var(--fg-3)' }}>{c.email}</div>
                    </div>
                  </div>
                </td>
                <td style={tdStyle}>
                  <Badge tone={c.segmento === 'PF' ? 'success' : 'accent'} dot>{c.segmento}</Badge>
                </td>
                <td style={tdStyle}><span className="mono">{c.tel}</span></td>
                <td style={{ ...tdStyle, textAlign: 'right' }}>
                  <span className="mono tabular" style={{ fontWeight: 600 }}>R$ {c.ticket.toLocaleString('pt-BR')}</span>
                </td>
                <td style={tdStyle}><span className="mono">{c.ultima}</span></td>
                <td style={{ ...tdStyle, textAlign: 'right' }}>
                  <Button variant="ghost" size="iconSm"><Icons.eye size={12} /></Button>
                  <Button variant="ghost" size="iconSm"><Icons.edit size={12} /></Button>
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
   FORNECEDORES
============================================================ */
const ScreenFornecedores = () => {
  return (
    <div className="fade-in">
      <PageHeader
        icon={<Icons.truck size={19} />}
        title="Fornecedores"
        subtitle="Cadastro e gestão de fornecedores"
        actions={
          <>
            <Button icon={<Icons.download size={13} />}>Exportar</Button>
            <Button icon={<Icons.plus size={13} />} variant="primary">Novo fornecedor</Button>
          </>
        }
      />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, marginBottom: 12 }}>
        <KPI label="Fornecedores" value={DATA.fornecedores.length} sub="ativos" icon={<Icons.truck size={13} />} tone="info" />
        <KPI label="Volume 30d" value={`R$ ${(DATA.fornecedores.reduce((s,f)=>s+f.volume,0)/1000).toFixed(1)}k`} sub="total comprado" icon={<Icons.dollar size={13} />} tone="success" />
        <KPI label="Crédito A" value={DATA.fornecedores.filter(f => f.credit === 'A').length} sub="alta confiança" icon={<Icons.star size={13} />} tone="warning" />
        <KPI label="Categorias" value="5" sub="diferentes" icon={<Icons.layers size={13} />} tone="accent" />
      </div>

      <Card style={{ padding: 0 }}>
        <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--bd-1)', display: 'flex', gap: 10 }}>
          <Input icon={<Icons.search size={13} />} placeholder="Buscar fornecedor..." style={{ flex: 1 }} />
          <Select value="Todas" options={['Todas', 'Carnes', 'Embutidos', 'Bebidas', 'Padaria']} onChange={() => {}} style={{ width: 150 }} />
        </div>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
          <thead>
            <tr style={{ background: 'var(--bg-0)', borderBottom: '1px solid var(--bd-1)' }}>
              <th style={thStyle}>Fornecedor</th>
              <th style={thStyle}>Categoria</th>
              <th style={thStyle}>Cidade</th>
              <th style={thStyle}>Score</th>
              <th style={thStyle}>Último pedido</th>
              <th style={{ ...thStyle, textAlign: 'right' }}>Volume 30d</th>
              <th style={{ ...thStyle, textAlign: 'right' }}>Ações</th>
            </tr>
          </thead>
          <tbody>
            {DATA.fornecedores.map((f, i) => (
              <tr key={i} style={{ borderBottom: i < DATA.fornecedores.length - 1 ? '1px solid var(--bd-1)' : 'none' }}>
                <td style={tdStyle}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                    <div style={{
                      width: 28, height: 28, borderRadius: 6,
                      background: 'var(--bg-2)', color: 'var(--fg-2)',
                      display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                    }}><Icons.truck size={14} /></div>
                    <div style={{ fontSize: 12.5, fontWeight: 500 }}>{f.name}</div>
                  </div>
                </td>
                <td style={tdStyle}><Badge tone="neutral">{f.cat}</Badge></td>
                <td style={tdStyle}>{f.cidade}</td>
                <td style={tdStyle}>
                  <Badge tone={f.credit === 'A' ? 'success' : f.credit === 'B' ? 'warning' : 'danger'} dot>Crédito {f.credit}</Badge>
                </td>
                <td style={tdStyle}><span className="mono">{f.last}</span></td>
                <td style={{ ...tdStyle, textAlign: 'right' }}>
                  <span className="mono tabular" style={{ fontWeight: 600 }}>R$ {f.volume.toLocaleString('pt-BR')}</span>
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
    </div>
  );
};

/* ============================================================
   RH
============================================================ */
const ScreenRH = () => {
  const team = [
    { name: 'Felipe Alves', cargo: 'Gerente Geral', unidade: 'Fortaleza', salario: 8500, since: '03/2022', status: 'ativo' },
    { name: 'Raphael Sarmento', cargo: 'Chef de Cozinha', unidade: 'Fortaleza', salario: 6200, since: '07/2023', status: 'ativo' },
    { name: 'Yarla Souza', cargo: 'Atendente', unidade: 'Juazeiro', salario: 2400, since: '01/2024', status: 'ativo' },
    { name: 'Thainá Correia', cargo: 'Caixa', unidade: 'Juazeiro', salario: 2200, since: '09/2024', status: 'ativo' },
    { name: 'Silvanira Jovita', cargo: 'Auxiliar de RH', unidade: 'Fortaleza', salario: 3100, since: '11/2021', status: 'ativo' },
    { name: 'Ribamar Pinheiro', cargo: 'Auxiliar de Cozinha', unidade: 'Fortaleza', salario: 2000, since: '02/2025', status: 'férias' },
  ];

  return (
    <div className="fade-in">
      <PageHeader
        icon={<Icons.briefcase size={19} />}
        title="RH / Equipe"
        subtitle="Gestão de pessoal, folha de pagamento e jornadas"
        actions={
          <>
            <Button icon={<Icons.download size={13} />}>Exportar folha</Button>
            <Button icon={<Icons.plus size={13} />} variant="primary">Contratar</Button>
          </>
        }
      />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, marginBottom: 12 }}>
        <KPI label="Funcionários" value={team.length} sub="no quadro atual" icon={<Icons.users size={13} />} tone="info" />
        <KPI label="Folha mensal" value={`R$ ${(team.reduce((s,t)=>s+t.salario,0)).toLocaleString('pt-BR')}`} icon={<Icons.dollar size={13} />} tone="warning" />
        <KPI label="Em férias" value={team.filter(t => t.status === 'férias').length} sub="agora" icon={<Icons.calendar size={13} />} tone="accent" />
        <KPI label="Turnover 12m" value="8.2%" sub="abaixo da média" trend={{ dir: 'down', value: '-2.1pp' }} icon={<Icons.trendingDown size={13} />} tone="success" />
      </div>

      <Card style={{ padding: 0 }}>
        <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--bd-1)' }}>
          <div style={{ fontSize: 13, fontWeight: 600 }}>Equipe</div>
          <div style={{ fontSize: 11.5, color: 'var(--fg-3)' }}>{team.length} colaboradores ativos</div>
        </div>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
          <thead>
            <tr style={{ background: 'var(--bg-0)', borderBottom: '1px solid var(--bd-1)' }}>
              <th style={thStyle}>Colaborador</th>
              <th style={thStyle}>Cargo</th>
              <th style={thStyle}>Unidade</th>
              <th style={thStyle}>Desde</th>
              <th style={thStyle}>Status</th>
              <th style={{ ...thStyle, textAlign: 'right' }}>Salário</th>
              <th style={{ ...thStyle, textAlign: 'right' }}>Ações</th>
            </tr>
          </thead>
          <tbody>
            {team.map((t, i) => (
              <tr key={i} style={{ borderBottom: i < team.length - 1 ? '1px solid var(--bd-1)' : 'none' }}>
                <td style={tdStyle}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                    <Avatar name={t.name} size={28} />
                    <div style={{ fontSize: 12.5, fontWeight: 500 }}>{t.name}</div>
                  </div>
                </td>
                <td style={tdStyle}>{t.cargo}</td>
                <td style={tdStyle}><Badge tone="info" dot>{t.unidade}</Badge></td>
                <td style={tdStyle}><span className="mono">{t.since}</span></td>
                <td style={tdStyle}>
                  <Badge tone={t.status === 'ativo' ? 'success' : 'warning'} dot>{t.status === 'ativo' ? 'Ativo' : 'Em férias'}</Badge>
                </td>
                <td style={{ ...tdStyle, textAlign: 'right' }}>
                  <span className="mono tabular">R$ {t.salario.toLocaleString('pt-BR')}</span>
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
    </div>
  );
};

/* ============================================================
   ALERTAS DE VENCIMENTO
============================================================ */
const ScreenAlertas = () => {
  const items = [
    { name: 'BACALHAU', tipo: 'Câmara Fria', dias: 0, val: '14/05/2026', sev: 'danger', qty: 2 },
    { name: 'CAMARÃO GG', tipo: 'Câmara Fria', dias: 2, val: '16/05/2026', sev: 'warning', qty: 8 },
    { name: 'CAPA DE FILÉ', tipo: 'Câmara Refrigerada', dias: 3, val: '17/05/2026', sev: 'warning', qty: 5 },
    { name: 'CORAÇÃO DE FRANGO', tipo: 'Câmara Fria', dias: 5, val: '19/05/2026', sev: 'info', qty: 10 },
    { name: 'LE CREUSET — fatura', tipo: 'Despesa', dias: -42, val: '01/02/2026', sev: 'danger', qty: 'R$ 4.951' },
    { name: 'BRISA — fatura', tipo: 'Despesa', dias: -24, val: '20/02/2026', sev: 'danger', qty: 'R$ 102' },
  ];

  return (
    <div className="fade-in">
      <PageHeader
        icon={<Icons.bell size={19} />}
        title="Alertas de Vencimento"
        subtitle="Produtos próximos da validade e faturas em atraso"
        accent="var(--warning)"
        actions={
          <>
            <Button icon={<Icons.settings size={13} />} variant="ghost">Regras de alerta</Button>
            <Button icon={<Icons.check size={13} />} variant="primary">Marcar todos lidos</Button>
          </>
        }
      />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, marginBottom: 12 }}>
        <KPI label="Críticos" value={items.filter(i => i.sev === 'danger').length} sub="ação imediata" icon={<Icons.alertTri size={13} />} tone="danger" />
        <KPI label="Atenção" value={items.filter(i => i.sev === 'warning').length} sub="próximos dias" icon={<Icons.alert size={13} />} tone="warning" />
        <KPI label="Informativos" value={items.filter(i => i.sev === 'info').length} sub="acompanhar" icon={<Icons.info size={13} />} tone="info" />
        <KPI label="Total" value={items.length} sub="alertas ativos" icon={<Icons.bell size={13} />} tone="neutral" />
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {items.map((it, i) => (
          <Card key={i} style={{ padding: 0, overflow: 'hidden' }}>
            <div style={{
              padding: '12px 16px',
              display: 'flex', alignItems: 'center', gap: 14,
              borderLeft: `3px solid var(--${it.sev})`,
            }}>
              <div style={{
                width: 36, height: 36, borderRadius: 8,
                background: `var(--${it.sev}-soft)`,
                color: `var(--${it.sev})`,
                display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
              }}>
                {it.tipo === 'Despesa' ? <Icons.dollar size={17} /> : <Icons.snowflake size={17} />}
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 2 }}>
                  <span style={{ fontSize: 13, fontWeight: 600 }}>{it.name}</span>
                  <Badge tone={it.sev} dot>
                    {it.sev === 'danger' ? 'Crítico' : it.sev === 'warning' ? 'Atenção' : 'Info'}
                  </Badge>
                  <Badge tone="neutral">{it.tipo}</Badge>
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--fg-3)' }}>
                  {it.dias < 0 ? `Vencido há ${Math.abs(it.dias)} dias` : it.dias === 0 ? 'Vence hoje' : `Vence em ${it.dias} dias`}
                  <span style={{ margin: '0 6px' }}>·</span>
                  <span className="mono">{it.val}</span>
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div className="mono tabular" style={{ fontSize: 14, fontWeight: 600 }}>{it.qty}</div>
                <div style={{ fontSize: 10.5, color: 'var(--fg-3)' }}>{typeof it.qty === 'number' ? 'unidades' : 'valor'}</div>
              </div>
              <Button variant="ghost" size="sm">Ver detalhes</Button>
              <Button variant="ghost" size="iconSm"><Icons.x size={13} /></Button>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
};

/* ============================================================
   DESCARTÁVEIS
============================================================ */
const ScreenDescartaveis = () => {
  const items = [
    { name: 'Guardanapo Branco', cat: 'Higiene', qty: 8400, min: 2000, status: 'ok' },
    { name: 'Copo Plástico 200ml', cat: 'Embalagem', qty: 1200, min: 1500, status: 'baixo' },
    { name: 'Sacola Plástica 60L', cat: 'Limpeza', qty: 320, min: 200, status: 'ok' },
    { name: 'Embalagem Marmita G', cat: 'Embalagem', qty: 480, min: 300, status: 'ok' },
    { name: 'Talher Plástico Faca', cat: 'Talher', qty: 0, min: 500, status: 'baixo' },
    { name: 'Toalha Mesa Papel', cat: 'Higiene', qty: 1800, min: 1000, status: 'ok' },
  ];
  return (
    <ScreenSimpleStock
      title="Descartáveis"
      icon={<Icons.trash size={19} />}
      subtitle="Embalagens, utensílios e materiais de uso único"
      accent="var(--violet)"
      items={items}
    />
  );
};

Object.assign(window, {
  ScreenClientes, ScreenFornecedores, ScreenRH, ScreenAlertas, ScreenDescartaveis,
});
