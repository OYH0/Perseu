import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, Input, Select } from '../../ui/primitives';
import { Icons } from '../../ui/icons';
import { api, type Paginated } from '../../lib/api';
import { formatarMoeda } from '@churrascaria/shared';

type Tipo = 'Compra' | 'Venda' | 'Transferência';

export interface PedidoItemForm {
  produtoId: string;
  produtoNome: string;
  quantidade: string;
  precoUnitario: string;
}

export interface PedidoFormValues {
  tipo: Tipo;
  data: string;
  clienteId?: string;
  fornecedorId?: string;
  itens: PedidoItemForm[];
  observacoes?: string;
}

interface Props {
  empresaId: string;
  onCancel: () => void;
  onSubmit: (v: PedidoFormValues) => Promise<void> | void;
  submitting?: boolean;
}

interface OptBase {
  id: string;
  nome: string;
}

export function PedidoForm({ empresaId, onCancel, onSubmit, submitting }: Props) {
  const [tipo, setTipo] = useState<Tipo>('Compra');
  const [data, setData] = useState(() => new Date().toISOString().slice(0, 10));
  const [clienteId, setClienteId] = useState<string | undefined>();
  const [fornecedorId, setFornecedorId] = useState<string | undefined>();
  const [observacoes, setObservacoes] = useState('');
  const [itens, setItens] = useState<PedidoItemForm[]>([
    { produtoId: '', produtoNome: '', quantidade: '', precoUnitario: '' },
  ]);
  const [erro, setErro] = useState<string | null>(null);

  const clientesQ = useQuery({
    queryKey: ['clientes-opt', empresaId],
    queryFn: async () =>
      (await api.get<Paginated<OptBase>>('/clientes', { params: { empresaId, pageSize: 200 } })).data,
    enabled: !!empresaId,
  });
  const fornecedoresQ = useQuery({
    queryKey: ['fornecedores-opt', empresaId],
    queryFn: async () =>
      (await api.get<Paginated<OptBase>>('/fornecedores', { params: { empresaId, pageSize: 200 } })).data,
    enabled: !!empresaId,
  });
  const produtosQ = useQuery({
    queryKey: ['produtos-opt', empresaId],
    queryFn: async () =>
      (await api.get<Paginated<OptBase>>('/estoque/itens', { params: { empresaId, pageSize: 500 } })).data,
    enabled: !!empresaId,
  });

  const adicionarItem = () =>
    setItens((arr) => [...arr, { produtoId: '', produtoNome: '', quantidade: '', precoUnitario: '' }]);
  const removerItem = (i: number) => setItens((arr) => arr.filter((_, x) => x !== i));
  const atualizarItem = (i: number, patch: Partial<PedidoItemForm>) =>
    setItens((arr) => arr.map((it, x) => (x === i ? { ...it, ...patch } : it)));

  const total = itens.reduce(
    (s, it) => s + (Number(it.quantidade.replace(',', '.')) || 0) * (Number(it.precoUnitario.replace(',', '.')) || 0),
    0,
  );

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setErro(null);

    if (tipo === 'Compra' && !fornecedorId) {
      setErro('Selecione um fornecedor para pedidos de compra');
      return;
    }
    if (tipo === 'Venda' && !clienteId) {
      setErro('Selecione um cliente para pedidos de venda');
      return;
    }
    const itensValidos = itens.filter((it) => it.produtoId && Number(it.quantidade) > 0);
    if (itensValidos.length === 0) {
      setErro('Adicione pelo menos um item ao pedido');
      return;
    }
    for (const it of itensValidos) {
      if (Number(it.quantidade) <= 0) {
        setErro('Quantidade deve ser maior que zero');
        return;
      }
    }

    void onSubmit({
      tipo,
      data,
      clienteId: tipo === 'Venda' ? clienteId : undefined,
      fornecedorId: tipo === 'Compra' ? fornecedorId : undefined,
      itens: itensValidos,
      observacoes: observacoes || undefined,
    });
  };

  return (
    <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
        <Field label="Tipo">
          <Select
            value={tipo}
            options={['Compra', 'Venda', 'Transferência']}
            onChange={(v) => setTipo(v as Tipo)}
            style={{ width: '100%' }}
          />
        </Field>
        <Field label="Data">
          <Input type="date" value={data} onChange={(e) => setData(e.target.value)} style={{ width: '100%' }} required />
        </Field>
        {tipo === 'Compra' && (
          <Field label="Fornecedor">
            <Select
              value={fornecedoresQ.data?.data.find((f) => f.id === fornecedorId)?.nome ?? ''}
              options={['', ...(fornecedoresQ.data?.data.map((f) => f.nome) ?? [])]}
              onChange={(nome) => {
                const f = fornecedoresQ.data?.data.find((x) => x.nome === nome);
                setFornecedorId(f?.id);
              }}
              style={{ width: '100%' }}
            />
          </Field>
        )}
        {tipo === 'Venda' && (
          <Field label="Cliente">
            <Select
              value={clientesQ.data?.data.find((c) => c.id === clienteId)?.nome ?? ''}
              options={['', ...(clientesQ.data?.data.map((c) => c.nome) ?? [])]}
              onChange={(nome) => {
                const c = clientesQ.data?.data.find((x) => x.nome === nome);
                setClienteId(c?.id);
              }}
              style={{ width: '100%' }}
            />
          </Field>
        )}
      </div>

      <div>
        <div
          style={{
            fontSize: 10.5,
            color: 'var(--fg-3)',
            textTransform: 'uppercase',
            letterSpacing: '0.05em',
            fontWeight: 500,
            marginBottom: 6,
          }}
        >
          Itens
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {itens.map((it, i) => (
            <div key={i} style={{ display: 'grid', gridTemplateColumns: '2fr 80px 100px 28px', gap: 6 }}>
              <Select
                value={produtosQ.data?.data.find((p) => p.id === it.produtoId)?.nome ?? ''}
                options={['Selecione…', ...(produtosQ.data?.data.map((p) => p.nome) ?? [])]}
                onChange={(nome) => {
                  const p = produtosQ.data?.data.find((x) => x.nome === nome);
                  atualizarItem(i, { produtoId: p?.id ?? '', produtoNome: p?.nome ?? '' });
                }}
                style={{ width: '100%' }}
              />
              <Input
                placeholder="Qtd"
                inputMode="decimal"
                value={it.quantidade}
                onChange={(e) => atualizarItem(i, { quantidade: e.target.value })}
                style={{ width: '100%' }}
              />
              <Input
                placeholder="R$ unit."
                inputMode="decimal"
                value={it.precoUnitario}
                onChange={(e) => atualizarItem(i, { precoUnitario: e.target.value })}
                style={{ width: '100%' }}
              />
              <Button variant="ghost" size="iconSm" onClick={() => removerItem(i)} type="button" title="Remover">
                <Icons.trash size={12} />
              </Button>
            </div>
          ))}
          <Button variant="ghost" size="sm" onClick={adicionarItem} type="button" icon={<Icons.plus size={11} />}>
            Adicionar item
          </Button>
        </div>
      </div>

      <Field label="Observações (opcional)">
        <Input value={observacoes} onChange={(e) => setObservacoes(e.target.value)} style={{ width: '100%' }} />
      </Field>

      <div
        style={{
          padding: '8px 12px',
          background: 'var(--bg-2)',
          borderRadius: 6,
          display: 'flex',
          justifyContent: 'space-between',
          fontSize: 13,
        }}
      >
        <span style={{ color: 'var(--fg-2)' }}>Total</span>
        <span className="mono tabular" style={{ fontWeight: 600 }}>
          {formatarMoeda(total)}
        </span>
      </div>

      {erro && (
        <div
          style={{
            padding: '8px 10px',
            borderRadius: 6,
            background: 'var(--danger-soft)',
            color: 'var(--danger)',
            fontSize: 12,
          }}
        >
          {erro}
        </div>
      )}

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
        <Button variant="ghost" onClick={onCancel} type="button" disabled={submitting}>
          Cancelar
        </Button>
        <Button variant="primary" type="submit" disabled={submitting}>
          {submitting ? 'Criando…' : 'Criar pedido'}
        </Button>
      </div>
    </form>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <span
        style={{
          fontSize: 10.5,
          color: 'var(--fg-3)',
          textTransform: 'uppercase',
          letterSpacing: '0.05em',
          fontWeight: 500,
        }}
      >
        {label}
      </span>
      {children}
    </label>
  );
}
