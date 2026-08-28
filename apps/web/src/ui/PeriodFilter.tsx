import { useEffect, useRef, useState } from 'react';
import { usePeriodo, type PeriodoModo } from '../periodo/PeriodoContext';
import { Icons } from './icons';

/**
 * Filtro de período GLOBAL (#70) — segmentado Hoje / Mês / Semestre / Ano + Período
 * personalizado. Lê/escreve o PeriodoContext, então a escolha vale em todas as telas
 * financeiras e persiste. Use no topo de qualquer tela que dependa de período.
 */
const OPCOES: { modo: Exclude<PeriodoModo, 'personalizado'>; label: string }[] = [
  { modo: 'hoje', label: 'Hoje' },
  { modo: 'mes', label: 'Mês' },
  { modo: 'semestre', label: 'Semestre' },
  { modo: 'ano', label: 'Ano' },
];

export function PeriodFilter() {
  const p = usePeriodo();
  const [aberto, setAberto] = useState(false);
  const [ini, setIni] = useState(p.customInicio);
  const [fim, setFim] = useState(p.customFim);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const fora = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setAberto(false); };
    if (aberto) document.addEventListener('mousedown', fora);
    return () => document.removeEventListener('mousedown', fora);
  }, [aberto]);

  const aplicar = () => { if (ini && fim) { p.setPersonalizado(ini, fim); setAberto(false); } };

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
      <div style={{ display: 'inline-flex', flexWrap: 'wrap', padding: 3, gap: 2, background: 'var(--bg-1)', border: '1px solid var(--bd-1)', borderRadius: 7, maxWidth: '100%' }}>
        {OPCOES.map((o) => {
          const ativo = p.modo === o.modo;
          return (
            <button
              key={o.modo}
              onClick={() => p.setModo(o.modo)}
              style={{
                height: 28, padding: '0 12px', fontSize: 14, border: 'none', borderRadius: 5, cursor: 'pointer',
                background: ativo ? 'var(--bg-3)' : 'transparent', color: ativo ? 'var(--fg-0)' : 'var(--fg-2)', fontWeight: ativo ? 500 : 400,
              }}
            >
              {o.label}
            </button>
          );
        })}
        <div ref={ref} style={{ position: 'relative' }}>
          <button
            onClick={() => setAberto((v) => !v)}
            style={{
              height: 28, padding: '0 10px', fontSize: 14, border: 'none', borderRadius: 5, cursor: 'pointer',
              display: 'inline-flex', alignItems: 'center', gap: 6,
              background: p.modo === 'personalizado' ? 'var(--bg-3)' : 'transparent', color: p.modo === 'personalizado' ? 'var(--fg-0)' : 'var(--fg-2)',
            }}
          >
            <Icons.calendar size={13} /> Período <Icons.chevDown size={11} />
          </button>
          {aberto && (
            <div style={{ position: 'absolute', top: 'calc(100% + 6px)', right: 0, zIndex: 50, width: 250, background: 'var(--bg-1)', border: '1px solid var(--bd-2)', borderRadius: 10, boxShadow: '0 12px 32px rgba(0,0,0,0.4)', padding: 14 }}>
              <Campo label="Data inicial"><input type="date" value={ini} onChange={(e) => setIni(e.target.value)} style={inp} /></Campo>
              <div style={{ height: 10 }} />
              <Campo label="Data final"><input type="date" value={fim} onChange={(e) => setFim(e.target.value)} style={inp} /></Campo>
              <button onClick={aplicar} disabled={!ini || !fim} style={{ width: '100%', marginTop: 12, height: 32, borderRadius: 7, border: 'none', background: 'var(--accent)', color: '#fff', fontSize: 14, fontWeight: 600, cursor: ini && fim ? 'pointer' : 'not-allowed', opacity: ini && fim ? 1 : 0.6 }}>
                Aplicar
              </button>
            </div>
          )}
        </div>
      </div>
      <span style={{ fontSize: 14, color: 'var(--fg-3)' }}>{p.label}</span>
    </div>
  );
}

function Campo({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <span style={{ fontSize: 12, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 500 }}>{label}</span>
      {children}
    </label>
  );
}

const inp: React.CSSProperties = { width: '100%', height: 32, padding: '0 10px', borderRadius: 7, border: '1px solid var(--bd-1)', background: 'var(--bg-0)', color: 'var(--fg-0)', fontSize: 14 };
