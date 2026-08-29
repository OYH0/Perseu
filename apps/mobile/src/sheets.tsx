/** Folhas (bottom sheets) de criação: Despesa, Receita, Item, Cliente, Fornecedor, Funcionário. */
import { useState, useEffect } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from './api';
import { useCategorias, useEstoqueResumo, useUnidades } from './data';
import { FormSheet, LabeledInput, SelectField } from './forms';

const hoje = () => new Date().toISOString().slice(0, 10);
const toNum = (s: string) => Number((s || '').replace(',', '.'));

/* ============ NOVA DESPESA ============ */
export function DespesaSheet({ open, onClose, empresaId }: { open: boolean; onClose: () => void; empresaId?: string }) {
  const qc = useQueryClient();
  const { nomes: categorias, subcategoriasDe } = useCategorias('despesa');

  const [data, setData] = useState(hoje());
  const [descricao, setDescricao] = useState('');
  const [categoria, setCategoria] = useState('');
  const [subcategoria, setSubcategoria] = useState('');
  const [valor, setValor] = useState('');
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (open) { setData(hoje()); setDescricao(''); setCategoria(categorias[0] ?? ''); setSubcategoria(''); setValor(''); setErro(null); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const subs = subcategoriasDe(categoria);

  const criar = useMutation({
    mutationFn: async () =>
      (await api.post('/despesas', {
        empresaId, dataVencimento: data, descricao: descricao.trim(),
        categoria, subcategoria: subcategoria || undefined, valor: toNum(valor),
      })).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['despesas'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      onClose();
    },
    onError: (e: unknown) => setErro(msgErro(e)),
  });

  const submit = () => {
    setErro(null);
    if (!descricao.trim()) return setErro('Informe a descrição.');
    if (!categoria) return setErro('Selecione a categoria.');
    if (!Number.isFinite(toNum(valor)) || toNum(valor) <= 0) return setErro('Valor deve ser maior que zero.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return setErro('Data inválida (use AAAA-MM-DD).');
    criar.mutate();
  };

  return (
    <FormSheet open={open} onClose={onClose} title="Nova despesa" subtitle="Lançamento financeiro" onSubmit={submit} submitting={criar.isPending} erro={erro}>
      <LabeledInput label="Descrição" value={descricao} onChangeText={setDescricao} placeholder="Ex: Energia, Fornecedor X…" autoFocus />
      <SelectField label="Categoria" value={categoria} options={categorias} onChange={(v) => { setCategoria(v); setSubcategoria(''); }} />
      {subs.length > 0 && <SelectField label="Subcategoria" value={subcategoria} options={['—', ...subs]} onChange={(v) => setSubcategoria(v === '—' ? '' : v)} placeholder="(opcional)" />}
      <LabeledInput label="Valor (R$)" value={valor} onChangeText={setValor} placeholder="0,00" keyboardType="decimal-pad" />
      <LabeledInput label="Vencimento" value={data} onChangeText={setData} placeholder="AAAA-MM-DD" keyboardType="numbers-and-punctuation" />
    </FormSheet>
  );
}

/* ============ NOVO ITEM DE ESTOQUE ============ */
export function ItemSheet({ open, onClose, empresaId, tipoFixo }: { open: boolean; onClose: () => void; empresaId?: string; tipoFixo?: { slug: string; label: string } }) {
  const qc = useQueryClient();
  const resumoQ = useEstoqueResumo(empresaId);
  const tipos = resumoQ.data ?? [];

  const [nome, setNome] = useState('');
  const [categoria, setCategoria] = useState('');
  const [tipoLabel, setTipoLabel] = useState('');
  const [qtd, setQtd] = useState('');
  const [minimo, setMinimo] = useState('');
  const [custo, setCusto] = useState('');
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (open) { setNome(''); setCategoria(''); setQtd(''); setMinimo(''); setCusto(''); setErro(null); setTipoLabel(tipoFixo?.label ?? tipos[0]?.label ?? ''); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const slug = tipoFixo?.slug ?? tipos.find((t) => t.label === tipoLabel)?.tipo ?? '';

  const criar = useMutation({
    mutationFn: async () =>
      (await api.post('/estoque/itens', {
        empresaId, tipoEstoque: slug, nome: nome.trim(), categoria: categoria.trim() || 'Geral',
        quantidadeAtual: toNum(qtd), quantidadeMinima: toNum(minimo), custoUnitario: custo ? toNum(custo) : 0,
      })).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['estoque'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      onClose();
    },
    onError: (e: unknown) => setErro(msgErro(e)),
  });

  const submit = () => {
    setErro(null);
    if (!nome.trim()) return setErro('Informe o nome do item.');
    if (!slug) return setErro('Selecione o tipo de estoque.');
    if (!Number.isFinite(toNum(qtd)) || toNum(qtd) < 0) return setErro('Quantidade inválida.');
    if (!Number.isFinite(toNum(minimo)) || toNum(minimo) <= 0) return setErro('Mínimo deve ser maior que zero.');
    criar.mutate();
  };

  return (
    <FormSheet open={open} onClose={onClose} title="Novo item" subtitle={tipoFixo?.label ?? 'Estoque'} onSubmit={submit} submitting={criar.isPending} erro={erro}>
      <LabeledInput label="Nome do item" value={nome} onChangeText={setNome} placeholder="Nome como aparece na prateleira" autoFocus />
      {!tipoFixo && tipos.length > 0 && (
        <SelectField label="Tipo de estoque" value={tipoLabel} options={tipos.map((t) => t.label)} onChange={setTipoLabel} />
      )}
      <LabeledInput label="Categoria" value={categoria} onChangeText={setCategoria} placeholder="Como você agrupa esse item" />
      <LabeledInput label="Quantidade atual" value={qtd} onChangeText={setQtd} placeholder="0" keyboardType="decimal-pad" />
      <LabeledInput label="Quantidade mínima" value={minimo} onChangeText={setMinimo} placeholder="0" keyboardType="decimal-pad" />
      <LabeledInput label="Custo unitário (R$)" value={custo} onChangeText={setCusto} placeholder="0,00 (opcional)" keyboardType="decimal-pad" />
    </FormSheet>
  );
}

/* ============ NOVA RECEITA ============ */
export function ReceitaSheet({ open, onClose, empresaId }: { open: boolean; onClose: () => void; empresaId?: string }) {
  const qc = useQueryClient();
  const { nomes: categorias, subcategoriasDe } = useCategorias('receita');

  const [data, setData] = useState(hoje());
  const [descricao, setDescricao] = useState('');
  const [categoria, setCategoria] = useState('');
  const [subcategoria, setSubcategoria] = useState('');
  const [valor, setValor] = useState('');
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (open) { setData(hoje()); setDescricao(''); setCategoria(categorias[0] ?? ''); setSubcategoria(''); setValor(''); setErro(null); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const subs = subcategoriasDe(categoria);

  const criar = useMutation({
    mutationFn: async () =>
      (await api.post('/receitas', {
        empresaId, data, descricao: descricao.trim(),
        categoria, subcategoria: subcategoria || undefined, valor: toNum(valor),
      })).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['receitas'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      onClose();
    },
    onError: (e: unknown) => setErro(msgErro(e)),
  });

  const submit = () => {
    setErro(null);
    if (!descricao.trim()) return setErro('Informe a descrição.');
    if (!categoria) return setErro('Selecione a categoria.');
    if (!Number.isFinite(toNum(valor)) || toNum(valor) <= 0) return setErro('Valor deve ser maior que zero.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return setErro('Data inválida (use AAAA-MM-DD).');
    criar.mutate();
  };

  return (
    <FormSheet open={open} onClose={onClose} title="Nova receita" subtitle="Lançamento financeiro" onSubmit={submit} submitting={criar.isPending} erro={erro}>
      <LabeledInput label="Descrição" value={descricao} onChangeText={setDescricao} placeholder="Ex: Venda balcão, Serviço…" autoFocus />
      <SelectField label="Categoria" value={categoria} options={categorias} onChange={(v) => { setCategoria(v); setSubcategoria(''); }} />
      {subs.length > 0 && <SelectField label="Subcategoria" value={subcategoria} options={['—', ...subs]} onChange={(v) => setSubcategoria(v === '—' ? '' : v)} placeholder="(opcional)" />}
      <LabeledInput label="Valor (R$)" value={valor} onChangeText={setValor} placeholder="0,00" keyboardType="decimal-pad" />
      <LabeledInput label="Data" value={data} onChangeText={setData} placeholder="AAAA-MM-DD" keyboardType="numbers-and-punctuation" />
    </FormSheet>
  );
}

/* ============ NOVO CLIENTE ============ */
export function ClienteSheet({ open, onClose, empresaId }: { open: boolean; onClose: () => void; empresaId?: string }) {
  const qc = useQueryClient();
  const [nome, setNome] = useState('');
  const [segmento, setSegmento] = useState('PF');
  const [cpfCnpj, setCpfCnpj] = useState('');
  const [telefone, setTelefone] = useState('');
  const [email, setEmail] = useState('');
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (open) { setNome(''); setSegmento('PF'); setCpfCnpj(''); setTelefone(''); setEmail(''); setErro(null); }
  }, [open]);

  const criar = useMutation({
    mutationFn: async () =>
      (await api.post('/clientes', {
        empresaId, nome: nome.trim(), segmento,
        cpfCnpj: cpfCnpj.trim() || undefined, telefone: telefone.trim() || undefined, email: email.trim() || undefined,
      })).data,
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['clientes'] }); onClose(); },
    onError: (e: unknown) => setErro(msgErro(e)),
  });

  const submit = () => {
    setErro(null);
    if (!nome.trim()) return setErro('Informe o nome.');
    criar.mutate();
  };

  return (
    <FormSheet open={open} onClose={onClose} title="Novo cliente" subtitle="Cadastro de cliente" onSubmit={submit} submitting={criar.isPending} erro={erro}>
      <LabeledInput label="Nome" value={nome} onChangeText={setNome} placeholder="Nome do cliente" autoFocus />
      <SelectField label="Segmento" value={segmento} options={['PF', 'PJ']} onChange={setSegmento} />
      <LabeledInput label={segmento === 'PJ' ? 'CNPJ' : 'CPF'} value={cpfCnpj} onChangeText={setCpfCnpj} placeholder="(opcional)" keyboardType="numbers-and-punctuation" />
      <LabeledInput label="Telefone" value={telefone} onChangeText={setTelefone} placeholder="(opcional)" keyboardType="phone-pad" />
      <LabeledInput label="E-mail" value={email} onChangeText={setEmail} placeholder="(opcional)" keyboardType="email-address" />
    </FormSheet>
  );
}

/* ============ NOVO FORNECEDOR ============ */
export function FornecedorSheet({ open, onClose, empresaId }: { open: boolean; onClose: () => void; empresaId?: string }) {
  const qc = useQueryClient();
  const [nome, setNome] = useState('');
  const [categoria, setCategoria] = useState('');
  const [cnpj, setCnpj] = useState('');
  const [telefone, setTelefone] = useState('');
  const [email, setEmail] = useState('');
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (open) { setNome(''); setCategoria(''); setCnpj(''); setTelefone(''); setEmail(''); setErro(null); }
  }, [open]);

  const criar = useMutation({
    mutationFn: async () =>
      (await api.post('/fornecedores', {
        empresaId, nome: nome.trim(), categoria: categoria.trim(),
        cnpj: cnpj.trim() || undefined, telefone: telefone.trim() || undefined, email: email.trim() || undefined,
      })).data,
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['fornecedores'] }); onClose(); },
    onError: (e: unknown) => setErro(msgErro(e)),
  });

  const submit = () => {
    setErro(null);
    if (!nome.trim()) return setErro('Informe o nome.');
    if (!categoria.trim()) return setErro('Informe a categoria.');
    criar.mutate();
  };

  return (
    <FormSheet open={open} onClose={onClose} title="Novo fornecedor" subtitle="Cadastro de fornecedor" onSubmit={submit} submitting={criar.isPending} erro={erro}>
      <LabeledInput label="Nome" value={nome} onChangeText={setNome} placeholder="Razão social / nome" autoFocus />
      <LabeledInput label="Categoria" value={categoria} onChangeText={setCategoria} placeholder="Ex: a categoria usada no seu estoque" />
      <LabeledInput label="CNPJ" value={cnpj} onChangeText={setCnpj} placeholder="(opcional)" keyboardType="numbers-and-punctuation" />
      <LabeledInput label="Telefone" value={telefone} onChangeText={setTelefone} placeholder="(opcional)" keyboardType="phone-pad" />
      <LabeledInput label="E-mail" value={email} onChangeText={setEmail} placeholder="(opcional)" keyboardType="email-address" />
    </FormSheet>
  );
}

/* ============ NOVO FUNCIONÁRIO ============ */
export function FuncionarioSheet({ open, onClose, empresaId }: { open: boolean; onClose: () => void; empresaId?: string }) {
  const qc = useQueryClient();
  const unidadesQ = useUnidades(empresaId);
  const unidades = unidadesQ.data ?? [];

  const [nome, setNome] = useState('');
  const [cargo, setCargo] = useState('');
  const [unidadeNome, setUnidadeNome] = useState('');
  const [salario, setSalario] = useState('');
  const [admissao, setAdmissao] = useState(hoje());
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (open) { setNome(''); setCargo(''); setUnidadeNome(unidades[0]?.nome ?? ''); setSalario(''); setAdmissao(hoje()); setErro(null); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const unidadeId = unidades.find((u) => u.nome === unidadeNome)?.id ?? '';

  const criar = useMutation({
    mutationFn: async () =>
      (await api.post('/rh/funcionarios', {
        empresaId, unidadeId, nome: nome.trim(), cargo: cargo.trim(),
        salario: toNum(salario), dataAdmissao: admissao, status: 'Ativo',
      })).data,
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['rh'] }); onClose(); },
    onError: (e: unknown) => setErro(msgErro(e)),
  });

  const submit = () => {
    setErro(null);
    if (!nome.trim()) return setErro('Informe o nome.');
    if (!cargo.trim()) return setErro('Informe o cargo.');
    if (!unidadeId) return setErro('Selecione a unidade.');
    if (!Number.isFinite(toNum(salario)) || toNum(salario) < 0) return setErro('Salário inválido.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(admissao)) return setErro('Data de admissão inválida (AAAA-MM-DD).');
    criar.mutate();
  };

  return (
    <FormSheet open={open} onClose={onClose} title="Novo colaborador" subtitle="Cadastro de equipe" onSubmit={submit} submitting={criar.isPending} erro={erro}>
      <LabeledInput label="Nome" value={nome} onChangeText={setNome} placeholder="Nome completo" autoFocus />
      <LabeledInput label="Cargo" value={cargo} onChangeText={setCargo} placeholder="Ex: Atendente, Cozinheiro…" />
      {unidades.length > 0 ? (
        <SelectField label="Unidade" value={unidadeNome} options={unidades.map((u) => u.nome)} onChange={setUnidadeNome} />
      ) : (
        <LabeledInput label="Unidade" value="" onChangeText={() => undefined} placeholder="Nenhuma unidade cadastrada" />
      )}
      <LabeledInput label="Salário (R$)" value={salario} onChangeText={setSalario} placeholder="0,00" keyboardType="decimal-pad" />
      <LabeledInput label="Admissão" value={admissao} onChangeText={setAdmissao} placeholder="AAAA-MM-DD" keyboardType="numbers-and-punctuation" />
    </FormSheet>
  );
}

function msgErro(e: unknown): string {
  const resp = (e as { response?: { data?: { error?: string }; status?: number } })?.response;
  if (resp?.data?.error) return resp.data.error;
  if (resp?.status === 403) return 'Sem permissão para esta ação.';
  return 'Não foi possível salvar. Tente novamente.';
}
