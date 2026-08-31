import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Badge, Button, Card, KPI, PageHeader } from '../ui/primitives';
import { Icons } from '../ui/icons';
import { formatarMoeda } from '@perseu/shared';
import { api, downloadPdf } from '../lib/api';
import { useAuth } from '../auth/AuthContext';

interface EstoqueKpis {
  totalItens: number;
  quantidadeEstoques: number;
  baixoEstoque: number;
  movimentacoes7d: number;
  valorInventariado: number;
}

interface ResumoEstoque {
  tipo: string;
  label: string;
  icone: string;
  corHex: string | null;
  total: number;
  baixoEstoque: number;
  ocupacaoPct: number;
}

interface Fatia {
  nome: string;
  percentual: number;
}

export function Inventario() {
  const { empresaSelecionada } = useAuth();
  const empresaId = empresaSelecionada?.id ?? '';
  const navigate = useNavigate();

  const kpis = useQuery({
    queryKey: ['estoque', 'kpis', empresaId],
    queryFn: async () => (await api.get<EstoqueKpis>('/estoque/kpis', { params: { empresaId } })).data,
    enabled: !!empresaId,
  });

  const resumo = useQuery({
    queryKey: ['estoque', 'resumo', empresaId],
    queryFn: async () => (await api.get<ResumoEstoque[]>('/estoque/resumo', { params: { empresaId } })).data,
    enabled: !!empresaId,
  });

  const maisMovimentados = useQuery({
    queryKey: ['estoque', 'mais-movimentados', empresaId],
    queryFn: async () => (await api.get<Fatia[]>('/estoque/itens-mais-movimentados', { params: { empresaId } })).data,
    enabled: !!empresaId,
  });

  const k = kpis.data;
  // Este botão existia sem handler — parecia clicável e não fazia nada. A rota
  // /export/inventario.pdf foi criada junto (não existia no backend).
  const [erroExport, setErroExport] = useState<string | null>(null);
  const exportarPdf = async () => {
    try { await downloadPdf('/export/inventario.pdf', { empresaId }); setErroExport(null); }
    catch { setErroExport('Falha ao exportar PDF.'); }
  };

  return (
    <div className="fade-in">
      <PageHeader
        icon={<Icons.layers size={19} />}
        title="Inventário"
        subtitle="Visão consolidada dos estoques do grupo"
        actions={
          <>
            <Button icon={<Icons.download size={13} />} onClick={exportarPdf}>Exportar PDF</Button>
            {/* O inventário é a visão consolidada; cadastrar item pertence ao
                estoque do tipo, que é onde os campos do tipo existem. */}
            <Button icon={<Icons.plus size={13} />} variant="primary" onClick={() => navigate('/estoque')}>
              Novo item
            </Button>
          </>
        }
      />

      <div className="grid-4" style={{ gap: 10, marginBottom: 12 }}>
        <KPI label="Total de itens" value={k?.totalItens ?? '—'} sub={k ? `em ${k.quantidadeEstoques} estoques` : ''} icon={<Icons.layers size={13} />} tone="info" />
        <KPI label="Baixo estoque" value={k?.baixoEstoque ?? '—'} sub="requerem atenção" icon={<Icons.trendingDown size={13} />} tone="danger" />
        <KPI label="Movimentações 7d" value={k?.movimentacoes7d ?? '—'} sub="últimos 7 dias" icon={<Icons.trending size={13} />} tone="accent" />
        <KPI label="Valor inventariado" value={k ? formatarMoeda(k.valorInventariado) : '—'} sub="custo total" icon={<Icons.dollar size={13} />} tone="success" />
      </div>

      <div className="grid-2" style={{ gap: 10 }}>
        <Card padding={0}>
          <CardHeader title="Itens mais movimentados" subtitle="Saídas dos últimos 7 dias" />
          <div style={{ padding: 16 }}>
            <DonutItens data={maisMovimentados.data ?? []} loading={maisMovimentados.isLoading} />
          </div>
        </Card>

        <Card padding={0}>
          <CardHeader title="Resumo por estoque" subtitle="Itens cadastrados e ocupação" />
          <div style={{ padding: 8 }}>
            {resumo.isLoading && <Empty texto="Carregando…" />}
            {resumo.data && resumo.data.length === 0 && <Empty texto="Sem estoques" />}
            {resumo.data?.map((r) => {
              const IconC = (r.icone && (r.icone in Icons) ? Icons[r.icone as keyof typeof Icons] : Icons.package);
              return (
              <div
                key={r.tipo}
                onClick={() => navigate(`/estoque/${r.tipo}`)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  padding: '12px 12px',
                  borderRadius: 6,
                  cursor: 'pointer',
                }}
                onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--bg-2)')}
                onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
              >
                <span
                  style={{
                    width: 30,
                    height: 30,
                    borderRadius: 6,
                    background: r.corHex ? `${r.corHex}22` : 'var(--bg-2)',
                    color: r.corHex ?? 'var(--fg-1)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <IconC size={14} />
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="truncar" title={r.label} style={{ fontSize: 14, fontWeight: 500 }}>{r.label}</div>
                  <div className="truncar" style={{ fontSize: 13, color: 'var(--fg-3)' }}>{r.total} itens</div>
                </div>
                {r.baixoEstoque > 0 && (
                  <Badge tone="danger" dot>
                    {r.baixoEstoque} baixo
                  </Badge>
                )}
                <div style={{ width: 90, flexShrink: 1, minWidth: 40 }}>
                  <div style={{ height: 4, background: 'var(--bg-3)', borderRadius: 2, overflow: 'hidden' }}>
                    <div
                      style={{
                        width: `${r.ocupacaoPct}%`,
                        height: '100%',
                        background: r.ocupacaoPct < 50 ? 'var(--danger)' : r.ocupacaoPct < 80 ? 'var(--warning)' : 'var(--success)',
                      }}
                    />
                  </div>
                </div>
                <span className="mono tabular" style={{ fontSize: 13, color: 'var(--fg-2)', minWidth: 32, textAlign: 'right' }}>
                  {r.ocupacaoPct}%
                </span>
                <Icons.chevRight size={12} style={{ color: 'var(--fg-3)' }} />
              </div>
              );
            })}
          </div>
        </Card>
      </div>
    </div>
  );
}

function CardHeader({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--bd-1)' }}>
      <div style={{ fontSize: 15, fontWeight: 600 }}>{title}</div>
      <div style={{ fontSize: 13, color: 'var(--fg-3)' }}>{subtitle}</div>
    </div>
  );
}

function Empty({ texto }: { texto: string }) {
  return (
    <div style={{ padding: '24px 12px', textAlign: 'center', color: 'var(--fg-3)', fontSize: 14 }}>{texto}</div>
  );
}

function DonutItens({ data, loading }: { data: Fatia[]; loading: boolean }) {
  if (loading) return <Empty texto="Carregando…" />;
  if (data.length === 0) return <Empty texto="Sem saídas no período" />;

  const CORES = ['var(--accent)', 'var(--violet)', 'var(--info)', 'var(--success)', 'var(--warning)', 'var(--fg-3)'];
  const R = 56;
  const C = 2 * Math.PI * R;
  let cum = 0;

  return (
    <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
      <svg width={140} height={140} viewBox="0 0 140 140">
        <circle cx={70} cy={70} r={R} fill="none" stroke="var(--bg-2)" strokeWidth={14} />
        {data.map((f, i) => {
          const len = (f.percentual / 100) * C - 2;
          const offset = -cum;
          cum += (f.percentual / 100) * C;
          return (
            <circle
              key={i}
              cx={70}
              cy={70}
              r={R}
              fill="none"
              stroke={CORES[i] ?? 'var(--accent)'}
              strokeWidth={14}
              strokeDasharray={`${len} ${C - len}`}
              strokeDashoffset={offset}
              transform="rotate(-90 70 70)"
            />
          );
        })}
      </svg>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>
        {data.map((f, i) => (
          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
            <span style={{ width: 8, height: 8, borderRadius: 8, background: CORES[i] ?? 'var(--accent)' }} />
            <span style={{ flex: 1, color: 'var(--fg-1)' }}>{f.nome}</span>
            <span className="mono tabular" style={{ color: 'var(--fg-2)', fontWeight: 500 }}>
              {f.percentual}%
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
