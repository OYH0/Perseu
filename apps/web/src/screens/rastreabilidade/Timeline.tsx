import { Icons } from '../../ui/icons';

export interface RastroEtapa { etapa: string; ok: boolean; detalhe: string }
export interface DerivadoGrupo { titulo: string; itens: { k: string; esq: string; dir: string }[] }

/**
 * Timeline de rastreabilidade (Documento Único de Origem) — reutilizada por
 * Compras (NF) e Pedidos (Venda PDV): uma origem, tudo nasce dela.
 */
export function RastreabilidadeTimeline({ etapas, derivados, titulo = 'Rastreabilidade — uma origem, tudo nasce dela' }: { etapas?: RastroEtapa[]; derivados?: DerivadoGrupo[]; titulo?: string }) {
  if (!etapas) return <div style={{ color: 'var(--fg-3)', fontSize: 12 }}>Carregando rastreabilidade…</div>;
  return (
    <div style={{ border: '1px solid var(--bd-1)', borderRadius: 8, padding: 14, background: 'var(--bg-0)' }}>
      <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 12 }}>{titulo}</div>
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        {etapas.map((e, i) => (
          <div key={e.etapa} style={{ display: 'flex', gap: 11, alignItems: 'stretch' }}>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
              <span style={{ width: 22, height: 22, borderRadius: 11, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: e.ok ? 'var(--success)' : 'var(--bg-2)', color: e.ok ? 'var(--bg-0)' : 'var(--fg-3)', flexShrink: 0 }}>
                {e.ok ? <Icons.check size={13} /> : <Icons.x size={11} />}
              </span>
              {i < etapas.length - 1 && <span style={{ width: 2, flex: 1, minHeight: 16, background: e.ok ? 'var(--success)' : 'var(--bd-1)' }} />}
            </div>
            <div style={{ paddingBottom: i < etapas.length - 1 ? 12 : 0 }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--fg-0)' }}>{e.etapa}</div>
              <div style={{ fontSize: 12, color: 'var(--fg-2)' }}>{e.detalhe}</div>
            </div>
          </div>
        ))}
      </div>
      {(derivados ?? []).filter((g) => g.itens.length > 0).map((g) => (
        <div key={g.titulo} style={{ marginTop: 12 }}>
          <div style={{ fontSize: 10.5, fontWeight: 600, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 5 }}>{g.titulo}</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {g.itens.map((it) => (
              <div key={it.k} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 12, padding: '6px 10px', background: 'var(--bg-1)', border: '1px solid var(--bd-1)', borderRadius: 6 }}>
                <span style={{ color: 'var(--fg-1)' }}>{it.esq}</span>
                <span className="tabular" style={{ color: 'var(--fg-2)', whiteSpace: 'nowrap' }}>{it.dir}</span>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
