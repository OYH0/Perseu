import { useQuery } from '@tanstack/react-query';
import { montarArvoreCentros, type CentroBase } from '@churrascaria/shared';
import { api } from '../../lib/api';

export interface Centro extends CentroBase {
  id: string;
  paiId: string | null;
  nome: string;
  codigo?: string | null;
  ativo?: boolean;
  ordem?: number;
}

/** Busca os centros de custo (lista plana) de uma empresa. */
export function useCentros(empresaId?: string) {
  return useQuery({
    queryKey: ['centros-custo', empresaId],
    queryFn: async () => (await api.get<Centro[]>('/financeiro/centros-custo', { params: { empresaId } })).data,
    enabled: !!empresaId,
  });
}

/** Achata a árvore em opções com indentação por nível (para um <select>). */
export function opcoesIndentadas(centros: Centro[]): { id: string; label: string }[] {
  const arv = montarArvoreCentros(centros.filter((c) => c.ativo !== false));
  const out: { id: string; label: string }[] = [];
  const walk = (nodes: ReturnType<typeof montarArvoreCentros<Centro>>) => {
    for (const n of nodes) {
      out.push({ id: n.centro.id, label: '  '.repeat(n.nivel) + (n.nivel > 0 ? '└ ' : '') + n.centro.nome });
      walk(n.filhos);
    }
  };
  walk(arv);
  return out;
}

const selStyle: React.CSSProperties = {
  height: 30,
  width: '100%',
  padding: '0 28px 0 10px',
  background: 'var(--bg-1)',
  border: '1px solid var(--bd-1)',
  borderRadius: 6,
  color: 'var(--fg-0)',
  fontSize: 12.5,
  appearance: 'none',
  backgroundImage:
    "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%23888' stroke-width='2'><path d='m6 9 6 6 6-6'/></svg>\")",
  backgroundRepeat: 'no-repeat',
  backgroundPosition: 'right 8px center',
};

interface Props {
  empresaId?: string;
  value: string | null;
  onChange: (id: string | null) => void;
  /** Rótulo da opção vazia. Default: "— sem centro —". Use "Todos os centros" em filtros. */
  vazioLabel?: string;
}

export function CentroCustoSelect({ empresaId, value, onChange, vazioLabel = '— sem centro —' }: Props) {
  const { data } = useCentros(empresaId);
  const ops = opcoesIndentadas(data ?? []);
  return (
    <select value={value ?? ''} onChange={(e) => onChange(e.target.value || null)} style={selStyle}>
      <option value="">{vazioLabel}</option>
      {ops.map((o) => (
        <option key={o.id} value={o.id}>{o.label}</option>
      ))}
    </select>
  );
}
