import { useLargura } from '../../ui/useLargura';
export interface DiaFluxo { data: string; entradas: number; saidas: number; saldoDia: number; saldoAcumulado: number }

const ddmm = (iso: string) => iso.slice(5, 10).split('-').reverse().join('/');

/** Gráfico SVG do fluxo: barras de entradas/saídas + linha de saldo acumulado. */
export function FluxoChart({ dias, saldoInicial }: { dias: DiaFluxo[]; saldoInicial: number }) {
  const HEIGHT = 200;
  const PAD_L = 44, PAD_R = 8, PAD_B = 26, PAD_T = 8;
  const n = dias.length;

  // Desenhado no tamanho real do container. Antes o viewBox tinha largura
  // derivada do NÚMERO DE DIAS e era esticado por `preserveAspectRatio="none"`:
  // um período curto (poucas colunas) virava um gráfico deformado, ocupando a
  // tela toda com barras enormes. Ver ui/useLargura.ts.
  const [ref, largura] = useLargura<HTMLDivElement>();
  const totalW = Math.max(largura, 320);
  const colW = Math.max(4, (totalW - PAD_L - PAD_R) / Math.max(1, n));

  const maxBar = Math.max(1, ...dias.flatMap((d) => [d.entradas, d.saidas]));
  const saldos = [saldoInicial, ...dias.map((d) => d.saldoAcumulado)];
  const maxSaldo = Math.max(0, ...saldos);
  const minSaldo = Math.min(0, ...saldos);
  const rangeSaldo = maxSaldo - minSaldo || 1;
  const yBar = (v: number) => (PAD_T + (HEIGHT - PAD_T - PAD_B)) - (v / maxBar) * (HEIGHT - PAD_T - PAD_B) * 0.92;
  const ySaldo = (v: number) => PAD_T + ((maxSaldo - v) / rangeSaldo) * (HEIGHT - PAD_T - PAD_B);
  const base = PAD_T + (HEIGHT - PAD_T - PAD_B);
  const zeroY = ySaldo(0);

  const pts = dias.map((d, i) => `${PAD_L + i * colW + colW / 2},${ySaldo(d.saldoAcumulado)}`).join(' ');

  return (
    <div ref={ref} style={{ width: '100%' }}>
    {largura > 0 && (
    <svg width={totalW} height={HEIGHT + 18} viewBox={`0 0 ${totalW} ${HEIGHT + 18}`} style={{ display: 'block', maxWidth: '100%' }}>
      <line x1={PAD_L} x2={totalW - PAD_R} y1={base} y2={base} stroke="var(--bd-1)" />
      {minSaldo < 0 && <line x1={PAD_L} x2={totalW - PAD_R} y1={zeroY} y2={zeroY} stroke="var(--danger)" strokeDasharray="2 4" opacity={0.6} />}
      {dias.map((d, i) => {
        const x = PAD_L + i * colW;
        const eH = base - yBar(d.entradas);
        const sH = base - yBar(d.saidas);
        const bw = Math.max(3, colW / 2 - 2);
        return (
          <g key={d.data}>
            {d.entradas > 0 && <rect x={x + 2} y={base - eH} width={bw} height={eH} rx={1} fill="var(--success)" opacity={0.85} />}
            {d.saidas > 0 && <rect x={x + 2 + bw} y={base - sH} width={bw} height={sH} rx={1} fill="var(--danger)" opacity={0.85} />}
            {(i === 0 || i === n - 1 || i === Math.floor(n / 2)) && (
              <text x={x + colW / 2} y={HEIGHT - PAD_B + 16} fontSize={9} textAnchor="middle" fill="var(--fg-3)">{ddmm(d.data)}</text>
            )}
          </g>
        );
      })}
      <polyline points={pts} fill="none" stroke="var(--accent)" strokeWidth={1.8} />
      {dias.map((d, i) => (
        <circle key={d.data} cx={PAD_L + i * colW + colW / 2} cy={ySaldo(d.saldoAcumulado)} r={2.2} fill={d.saldoAcumulado < 0 ? 'var(--danger)' : 'var(--accent)'} />
      ))}
      <g transform={`translate(${PAD_L}, ${HEIGHT + 12})`}>
        <rect width={8} height={8} fill="var(--success)" rx={1} /><text x={12} y={7} fontSize={10} fill="var(--fg-2)">Entradas</text>
        <rect x={78} width={8} height={8} fill="var(--danger)" rx={1} /><text x={90} y={7} fontSize={10} fill="var(--fg-2)">Saídas</text>
        <rect x={150} width={8} height={8} fill="var(--accent)" rx={1} /><text x={162} y={7} fontSize={10} fill="var(--fg-2)">Saldo acumulado</text>
      </g>
    </svg>
    )}
    </div>
  );
}
