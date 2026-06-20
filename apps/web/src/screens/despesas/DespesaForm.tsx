import { useEffect, useState, type ReactNode } from 'react';
import { Button, Input, Select } from '../../ui/primitives';
import { useCategorias } from '../../grupo/useCategorias';
import { CentroCustoSelect } from '../financeiro/CentroCustoSelect';
import { FORMAS_PAGAMENTO, calcularValorPago, formatarMoeda } from '@churrascaria/shared';

export type DespesaStatus = 'Pendente' | 'Pago' | 'Parcelado' | 'Atrasado' | 'Cancelado';

export interface DespesaFormValues {
  dataVencimento: string;
  descricao: string;
  categoria: string;
  subcategoria?: string;
  centroCusto?: string;
  centroCustoId?: string;
  fornecedorId?: string;
  valor: string;
  status: DespesaStatus;
  numeronf?: string;
  observacoes?: string;
  // Pagamento (status = Pago)
  dataPagamento?: string;
  formaPagamento?: string;
  contaBanco?: string;
  juros?: string;
  multa?: string;
  desconto?: string;
  // Parcelamento (status = Parcelado)
  parcelas?: string;
}

interface Props {
  initial?: Partial<DespesaFormValues>;
  fornecedores?: { id: string; nome: string }[];
  /** Empresa ativa — habilita o seletor hierárquico de centro de custo. */
  empresaId?: string;
  /** Edição: parcelamento só vale na criação (não re-parcela uma despesa existente). */
  modoEdicao?: boolean;
  onCancel: () => void;
  onSubmit: (v: DespesaFormValues) => Promise<void> | void;
  submitting?: boolean;
}

const SEM_FORNECEDOR = '— sem fornecedor —';
const num = (s?: string) => Number((s ?? '').toString().replace(',', '.')) || 0;

export function DespesaForm({ initial, fornecedores = [], empresaId, modoEdicao, onCancel, onSubmit, submitting }: Props) {
  const { nomes: categorias, subcategoriasDe } = useCategorias('despesa');
  const [values, setValues] = useState<DespesaFormValues>({
    dataVencimento: initial?.dataVencimento ?? new Date().toISOString().slice(0, 10),
    descricao: initial?.descricao ?? '',
    categoria: initial?.categoria ?? categorias[0] ?? '',
    subcategoria: initial?.subcategoria ?? '',
    centroCusto: initial?.centroCusto ?? '',
    centroCustoId: initial?.centroCustoId ?? '',
    fornecedorId: initial?.fornecedorId ?? '',
    valor: initial?.valor ?? '',
    status: initial?.status ?? 'Pendente',
    numeronf: initial?.numeronf ?? '',
    observacoes: initial?.observacoes ?? '',
    dataPagamento: initial?.dataPagamento ?? '',
    formaPagamento: initial?.formaPagamento ?? 'PIX',
    contaBanco: initial?.contaBanco ?? '',
    juros: initial?.juros ?? '',
    multa: initial?.multa ?? '',
    desconto: initial?.desconto ?? '',
    parcelas: initial?.parcelas ?? '2',
  });

  // se categorias chegam depois (loading), inicializa quando disponível
  useEffect(() => {
    if (!values.categoria && categorias.length > 0) {
      setValues((v) => ({ ...v, categoria: categorias[0]! }));
    }
  }, [categorias, values.categoria]);

  const subcategorias = subcategoriasDe(values.categoria);
  const SEM_SUB = '— sem subcategoria —';
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  // Aviso para data > 2 anos atrás (spec §4.4) — não bloqueia
  useEffect(() => {
    const dois = new Date();
    dois.setFullYear(dois.getFullYear() - 2);
    const data = new Date(values.dataVencimento + 'T00:00:00');
    setAviso(data < dois ? 'Data de vencimento muito antiga — confirma?' : null);
  }, [values.dataVencimento]);

  const valorNum = num(values.valor);
  const ehPago = values.status === 'Pago';
  const ehParcelado = values.status === 'Parcelado' && !modoEdicao;
  const valorPago = calcularValorPago(valorNum, num(values.juros), num(values.multa), num(values.desconto));
  const nParcelas = Math.max(2, Math.min(60, parseInt(values.parcelas || '2') || 2));
  const fornecedorNome = fornecedores.find((f) => f.id === values.fornecedorId)?.nome ?? SEM_FORNECEDOR;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setErro(null);
    if (!values.descricao.trim()) return setErro('Descrição é obrigatória');
    if (values.descricao.length > 200) return setErro('Descrição não pode ultrapassar 200 caracteres');
    if (!Number.isFinite(valorNum) || valorNum <= 0) return setErro('Valor deve ser um número positivo');

    void onSubmit({
      ...values,
      subcategoria: values.subcategoria && values.subcategoria !== SEM_SUB ? values.subcategoria : undefined,
      centroCusto: values.centroCusto?.trim() || undefined,
      centroCustoId: values.centroCustoId || undefined,
      fornecedorId: values.fornecedorId || undefined,
      valor: String(valorNum),
    });
  };

  const baseOpcoes: DespesaStatus[] = modoEdicao
    ? ['Pendente', 'Pago', 'Cancelado']
    : ['Pendente', 'Pago', 'Parcelado', 'Cancelado'];
  // Garante que o status atual (ex.: 'Atrasado', computado) apareça ao editar.
  const statusOpcoes = baseOpcoes.includes(values.status) ? baseOpcoes : [values.status, ...baseOpcoes];

  return (
    <form onSubmit={submit} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
      <Field label="Situação">
        <Select
          value={values.status}
          options={statusOpcoes}
          onChange={(v) => setValues({ ...values, status: v as DespesaStatus })}
          style={{ width: '100%' }}
        />
      </Field>
      <Field label="Data de vencimento">
        <Input
          type="date"
          value={values.dataVencimento}
          onChange={(e) => setValues({ ...values, dataVencimento: e.target.value })}
          style={{ width: '100%' }}
          required
        />
      </Field>

      <Field label="Categoria">
        <Select
          value={values.categoria}
          options={categorias}
          onChange={(v) => setValues({ ...values, categoria: v, subcategoria: '' })}
          style={{ width: '100%' }}
        />
      </Field>
      {subcategorias.length > 0 ? (
        <Field label="Subcategoria">
          <Select
            value={values.subcategoria || SEM_SUB}
            options={[SEM_SUB, ...subcategorias]}
            onChange={(v) => setValues({ ...values, subcategoria: v === SEM_SUB ? '' : v })}
            style={{ width: '100%' }}
          />
        </Field>
      ) : (
        <div />
      )}

      <Field label="Fornecedor (opcional)">
        <Select
          value={fornecedorNome}
          options={[SEM_FORNECEDOR, ...fornecedores.map((f) => f.nome)]}
          onChange={(nome) =>
            setValues({ ...values, fornecedorId: fornecedores.find((f) => f.nome === nome)?.id ?? '' })
          }
          style={{ width: '100%' }}
        />
      </Field>
      <Field label="Centro de custo (opcional)">
        {empresaId ? (
          <CentroCustoSelect
            empresaId={empresaId}
            value={values.centroCustoId ?? ''}
            onChange={(id) => setValues({ ...values, centroCustoId: id ?? '' })}
          />
        ) : (
          <Input
            placeholder="Ex.: Câmara Fria, Evento, Marca…"
            value={values.centroCusto ?? ''}
            onChange={(e) => setValues({ ...values, centroCusto: e.target.value })}
            style={{ width: '100%' }}
          />
        )}
      </Field>

      <div style={{ gridColumn: '1 / span 2' }}>
        <Field label="Descrição">
          <Input
            value={values.descricao}
            onChange={(e) => setValues({ ...values, descricao: e.target.value })}
            maxLength={200}
            style={{ width: '100%' }}
            required
          />
        </Field>
      </div>

      <Field label="Valor (R$)">
        <Input
          inputMode="decimal"
          placeholder="0,00"
          value={values.valor}
          onChange={(e) => setValues({ ...values, valor: e.target.value })}
          style={{ width: '100%' }}
          required
        />
      </Field>
      <Field label="Número NF (opcional)">
        <Input
          value={values.numeronf ?? ''}
          onChange={(e) => setValues({ ...values, numeronf: e.target.value })}
          style={{ width: '100%' }}
        />
      </Field>

      {/* Parcelamento — só na criação */}
      {ehParcelado && (
        <>
          <Field label="Número de parcelas">
            <Input
              type="number"
              min={2}
              max={60}
              value={values.parcelas ?? '2'}
              onChange={(e) => setValues({ ...values, parcelas: e.target.value })}
              style={{ width: '100%' }}
            />
          </Field>
          <div style={{ display: 'flex', alignItems: 'flex-end' }}>
            <Resumo
              texto={`${nParcelas}× de ${formatarMoeda(Math.round((valorNum / nParcelas) * 100) / 100)} (mensais)`}
            />
          </div>
        </>
      )}

      {/* Pagamento — quando Pago */}
      {ehPago && (
        <div style={{ gridColumn: '1 / span 2', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, padding: 12, background: 'var(--bg-0)', borderRadius: 8, border: '1px solid var(--bd-1)' }}>
          <Field label="Data do pagamento">
            <Input
              type="date"
              value={values.dataPagamento || values.dataVencimento}
              onChange={(e) => setValues({ ...values, dataPagamento: e.target.value })}
              style={{ width: '100%' }}
            />
          </Field>
          <Field label="Forma de pagamento">
            <Select
              value={values.formaPagamento || 'PIX'}
              options={[...FORMAS_PAGAMENTO]}
              onChange={(v) => setValues({ ...values, formaPagamento: v })}
              style={{ width: '100%' }}
            />
          </Field>
          <div style={{ gridColumn: '1 / span 2' }}>
            <Field label="Conta / Banco (opcional)">
              <Input
                value={values.contaBanco ?? ''}
                onChange={(e) => setValues({ ...values, contaBanco: e.target.value })}
                style={{ width: '100%' }}
              />
            </Field>
          </div>
          <Field label="Juros (R$)">
            <Input inputMode="decimal" placeholder="0,00" value={values.juros ?? ''} onChange={(e) => setValues({ ...values, juros: e.target.value })} style={{ width: '100%' }} />
          </Field>
          <Field label="Multa (R$)">
            <Input inputMode="decimal" placeholder="0,00" value={values.multa ?? ''} onChange={(e) => setValues({ ...values, multa: e.target.value })} style={{ width: '100%' }} />
          </Field>
          <Field label="Desconto (R$)">
            <Input inputMode="decimal" placeholder="0,00" value={values.desconto ?? ''} onChange={(e) => setValues({ ...values, desconto: e.target.value })} style={{ width: '100%' }} />
          </Field>
          <div style={{ display: 'flex', alignItems: 'flex-end' }}>
            <Resumo texto={`Valor pago: ${formatarMoeda(valorPago)}`} destaque />
          </div>
        </div>
      )}

      <div style={{ gridColumn: '1 / span 2' }}>
        <Field label="Observações (opcional)">
          <Input
            value={values.observacoes ?? ''}
            onChange={(e) => setValues({ ...values, observacoes: e.target.value })}
            style={{ width: '100%' }}
          />
        </Field>
      </div>

      {aviso && <Hint texto={aviso} tone="warning" />}
      {erro && <Hint texto={erro} tone="danger" />}

      <div
        style={{
          gridColumn: '1 / span 2',
          display: 'flex',
          justifyContent: 'flex-end',
          gap: 8,
          marginTop: 4,
        }}
      >
        <Button variant="ghost" onClick={onCancel} type="button" disabled={submitting}>
          Cancelar
        </Button>
        <Button variant="primary" type="submit" disabled={submitting}>
          {submitting ? 'Salvando…' : ehParcelado ? `Gerar ${nParcelas} parcelas` : 'Salvar'}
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

function Resumo({ texto, destaque }: { texto: string; destaque?: boolean }) {
  return (
    <div
      style={{
        width: '100%',
        padding: '7px 10px',
        borderRadius: 6,
        background: destaque ? 'var(--success-soft)' : 'var(--bg-1)',
        color: destaque ? 'var(--success)' : 'var(--fg-2)',
        border: '1px solid var(--bd-1)',
        fontSize: 12.5,
        fontWeight: 600,
      }}
    >
      {texto}
    </div>
  );
}

function Hint({ texto, tone }: { texto: string; tone: 'warning' | 'danger' }) {
  return (
    <div
      style={{
        gridColumn: '1 / span 2',
        padding: '8px 10px',
        borderRadius: 6,
        background: `var(--${tone}-soft)`,
        color: `var(--${tone})`,
        fontSize: 12,
      }}
    >
      {texto}
    </div>
  );
}
