import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, Input, Select } from '../../../ui/primitives';
import { Icons } from '../../../ui/icons';
import { api } from '../../../lib/api';

export interface TipoEstoqueFormValues {
  slug: string;
  nome: string;
  plural?: string;
  icone?: string;
  corHex?: string;
  exibirLocal: boolean;
  destacarZero: boolean;
  exigirValidade: boolean;
  layout: 'tabela' | 'grid';
  ordem: number;
  ativo: boolean;
  empresaId?: string | null;
}

interface Props {
  initial?: Partial<TipoEstoqueFormValues>;
  onCancel: () => void;
  onSubmit: (v: TipoEstoqueFormValues) => void;
  submitting?: boolean;
  /** Quando definido, trava o escopo nesta empresa e esconde o seletor "Visível em". */
  empresaFixa?: { id: string; nome: string };
}

interface EmpresaOpt {
  id: string;
  nome: string;
}

const ICONES_DISPONIVEIS = Object.keys(Icons).sort();

function slugify(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

export function TipoEstoqueForm({ initial, onCancel, onSubmit, submitting, empresaFixa }: Props) {
  const [nome, setNome] = useState(initial?.nome ?? '');
  const [slug, setSlug] = useState(initial?.slug ?? '');
  const [slugManual, setSlugManual] = useState(!!initial?.slug);
  const [plural, setPlural] = useState(initial?.plural ?? '');
  const [icone, setIcone] = useState(initial?.icone ?? 'layers');
  const [corHex, setCorHex] = useState(initial?.corHex ?? '');
  // Cada filial é uma empresa separada → itens não têm "unidade" interna (FOR/JN).
  const [destacarZero, setDestacarZero] = useState(initial?.destacarZero ?? false);
  const [exigirValidade, setExigirValidade] = useState(initial?.exigirValidade ?? false);
  const [layout, setLayout] = useState<'tabela' | 'grid'>(initial?.layout ?? 'tabela');
  const [ordem, setOrdem] = useState(initial?.ordem ?? 0);
  const [ativo, setAtivo] = useState(initial?.ativo ?? true);
  // null/'' = visível em todas as empresas do grupo; id = exclusivo.
  // Se empresaFixa, o escopo é travado nessa empresa.
  const [empresaId, setEmpresaId] = useState<string>(empresaFixa?.id ?? initial?.empresaId ?? '');
  const [erro, setErro] = useState<string | null>(null);

  const empresasQ = useQuery({
    queryKey: ['admin', 'empresas', 'opcoes'],
    queryFn: async () => (await api.get<EmpresaOpt[]>('/admin/empresas')).data,
    staleTime: 60_000,
    enabled: !empresaFixa,
  });
  const empresas = empresasQ.data ?? [];
  const OPCAO_GRUPO = 'Todas as empresas do grupo';

  const IconC = (Icons as Record<string, typeof Icons.layers>)[icone] ?? Icons.layers;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setErro(null);
    if (!nome.trim()) {
      setErro('Nome é obrigatório');
      return;
    }
    if (!slug.trim()) {
      setErro('Slug é obrigatório');
      return;
    }
    onSubmit({
      nome: nome.trim(),
      slug: slug.trim(),
      plural: plural.trim() || undefined,
      icone,
      corHex: corHex.trim() || undefined,
      exibirLocal: false,
      destacarZero,
      exigirValidade,
      layout,
      empresaId: empresaId || null,
      ordem,
      ativo,
    });
  };

  return (
    <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <Field label="Nome">
          <Input
            value={nome}
            onChange={(e) => {
              setNome(e.target.value);
              if (!slugManual) setSlug(slugify(e.target.value));
            }}
            placeholder="Câmara Fria, Eletrônicos, Roupas..."
            required
            style={{ width: '100%' }}
          />
        </Field>
        <Field label="Slug (URL)">
          <Input
            value={slug}
            onChange={(e) => {
              setSlug(slugify(e.target.value));
              setSlugManual(true);
            }}
            placeholder="camara-fria"
            required
            style={{ width: '100%' }}
          />
        </Field>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: empresaFixa ? '1fr' : '1fr 1fr', gap: 12 }}>
        <Field label="Plural (opcional)">
          <Input
            value={plural}
            onChange={(e) => setPlural(e.target.value)}
            placeholder="Ex: Itens da Câmara Fria"
            style={{ width: '100%' }}
          />
        </Field>
        {!empresaFixa && (
          <Field label="Visível em">
            <Select
              value={empresaId ? empresas.find((e) => e.id === empresaId)?.nome ?? '' : OPCAO_GRUPO}
              options={[OPCAO_GRUPO, ...empresas.map((e) => e.nome)]}
              onChange={(nome) => {
                if (nome === OPCAO_GRUPO) setEmpresaId('');
                else setEmpresaId(empresas.find((e) => e.nome === nome)?.id ?? '');
              }}
              style={{ width: '100%' }}
            />
          </Field>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 120px', gap: 12, alignItems: 'start' }}>
        <Field label="Ícone">
          <IconPicker value={icone} corHex={corHex} onChange={setIcone} />
        </Field>
        <Field label="Cor (#hex)">
          <Input
            value={corHex}
            onChange={(e) => setCorHex(e.target.value)}
            placeholder="#3B82F6"
            style={{ width: '100%' }}
          />
          <div
            style={{
              marginTop: 8,
              width: '100%',
              height: 40,
              borderRadius: 6,
              background: corHex ? `${corHex}22` : 'var(--bg-2)',
              color: corHex || 'var(--accent)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              border: '1px solid var(--bd-1)',
            }}
            title="Prévia"
          >
            <IconC size={20} />
          </div>
        </Field>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <Field label="Layout">
          <Select
            value={layout}
            options={['tabela', 'grid']}
            onChange={(v) => setLayout(v as 'tabela' | 'grid')}
            style={{ width: '100%' }}
          />
        </Field>
        <Field label="Ordem na sidebar">
          <Input
            type="number"
            value={String(ordem)}
            onChange={(e) => setOrdem(parseInt(e.target.value) || 0)}
            style={{ width: '100%' }}
          />
        </Field>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <CheckBox
          label="Destacar quantidade zero em vermelho"
          checked={destacarZero}
          onChange={setDestacarZero}
        />
        <CheckBox
          label="Itens devem ter data de validade (gera alertas)"
          checked={exigirValidade}
          onChange={setExigirValidade}
        />
        <CheckBox label="Tipo ativo (aparece na sidebar)" checked={ativo} onChange={setAtivo} />
      </div>

      {erro && (
        <div style={{ padding: '8px 10px', borderRadius: 6, background: 'var(--danger-soft)', color: 'var(--danger)', fontSize: 12 }}>
          {erro}
        </div>
      )}

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
        <Button variant="ghost" onClick={onCancel} type="button" disabled={submitting}>
          Cancelar
        </Button>
        <Button variant="primary" type="submit" disabled={submitting}>
          {submitting ? 'Salvando…' : 'Salvar'}
        </Button>
      </div>
    </form>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <span style={{ fontSize: 10.5, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 500 }}>
        {label}
      </span>
      {children}
    </label>
  );
}

/** Grade visual de ícones (mostra o ícone de verdade, não o nome) com busca. */
function IconPicker({ value, corHex, onChange }: { value: string; corHex?: string; onChange: (icone: string) => void }) {
  const [busca, setBusca] = useState('');
  const filtrados = busca.trim()
    ? ICONES_DISPONIVEIS.filter((n) => n.toLowerCase().includes(busca.trim().toLowerCase()))
    : ICONES_DISPONIVEIS;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <Input
        icon={<Icons.search size={13} />}
        placeholder="Buscar ícone..."
        value={busca}
        onChange={(e) => setBusca(e.target.value)}
        style={{ width: '100%' }}
      />
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(40px, 1fr))',
          gap: 6,
          maxHeight: 168,
          overflowY: 'auto',
          padding: 6,
          background: 'var(--bg-2)',
          border: '1px solid var(--bd-1)',
          borderRadius: 6,
        }}
      >
        {filtrados.map((nome) => {
          const IconEl = (Icons as Record<string, typeof Icons.layers>)[nome] ?? Icons.layers;
          const ativo = nome === value;
          return (
            <button
              key={nome}
              type="button"
              title={nome}
              onClick={() => onChange(nome)}
              style={{
                aspectRatio: '1',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: 6,
                cursor: 'pointer',
                background: ativo ? (corHex ? `${corHex}22` : 'var(--accent-soft)') : 'var(--bg-1)',
                color: ativo ? corHex || 'var(--accent)' : 'var(--fg-2)',
                border: `1px solid ${ativo ? corHex || 'var(--accent)' : 'var(--bd-1)'}`,
              }}
            >
              <IconEl size={17} />
            </button>
          );
        })}
        {filtrados.length === 0 && (
          <span style={{ gridColumn: '1 / -1', fontSize: 11.5, color: 'var(--fg-3)', padding: 8, textAlign: 'center' }}>
            Nenhum ícone encontrado
          </span>
        )}
      </div>
    </div>
  );
}

function CheckBox({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        style={{ width: 14, height: 14, accentColor: 'var(--accent)' }}
      />
      <span style={{ fontSize: 12.5, color: 'var(--fg-1)' }}>{label}</span>
    </label>
  );
}
