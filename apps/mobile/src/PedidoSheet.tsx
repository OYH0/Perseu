/** Folha de criação de Pedido: tipo, parte (cliente/fornecedor) e itens (produto+qtd+preço). */
import { useState, useEffect } from 'react';
import { View, Text, Pressable } from 'react-native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from './api';
import { useClientes, useFornecedores, useProdutos } from './data';
import { FormSheet, LabeledInput, SelectField } from './forms';
import { C } from './theme';
import { Icons } from './icons';
import { fmtMoeda } from './format';

const toNum = (s: string) => Number((s || '').replace(',', '.'));
const hoje = () => new Date().toISOString().slice(0, 10);

interface Linha { produtoNome: string; produtoId: string; qtd: string; preco: string }

export function PedidoSheet({ open, onClose, empresaId }: { open: boolean; onClose: () => void; empresaId?: string }) {
  const qc = useQueryClient();
  const clientesQ = useClientes(empresaId);
  const fornecedoresQ = useFornecedores(empresaId);
  const produtosQ = useProdutos(empresaId);
  const produtos = produtosQ.data ?? [];

  const [tipo, setTipo] = useState('Compra');
  const [data, setData] = useState(hoje());
  const [parteNome, setParteNome] = useState('');
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [obs, setObs] = useState('');
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (open) { setTipo('Compra'); setData(hoje()); setParteNome(''); setLinhas([{ produtoNome: '', produtoId: '', qtd: '', preco: '' }]); setObs(''); setErro(null); }
  }, [open]);

  const partes = tipo === 'Venda' ? (clientesQ.data?.data ?? []) : (fornecedoresQ.data?.data ?? []);
  const parteLabel = tipo === 'Venda' ? 'Cliente' : tipo === 'Compra' ? 'Fornecedor' : 'Parte (opcional)';
  const parteId = partes.find((p) => p.nome === parteNome)?.id ?? '';

  const total = linhas.reduce((s, l) => s + (toNum(l.qtd) || 0) * (toNum(l.preco) || 0), 0);

  const setLinha = (i: number, patch: Partial<Linha>) =>
    setLinhas((ls) => ls.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));
  const addLinha = () => setLinhas((ls) => [...ls, { produtoNome: '', produtoId: '', qtd: '', preco: '' }]);
  const rmLinha = (i: number) => setLinhas((ls) => ls.filter((_, idx) => idx !== i));

  const criar = useMutation({
    mutationFn: async () =>
      (await api.post('/pedidos', {
        empresaId,
        tipo,
        data,
        ...(tipo === 'Venda' && parteId ? { clienteId: parteId } : {}),
        ...(tipo === 'Compra' && parteId ? { fornecedorId: parteId } : {}),
        observacoes: obs.trim() || undefined,
        itens: linhas
          .filter((l) => l.produtoId && toNum(l.qtd) > 0)
          .map((l) => ({ produtoId: l.produtoId, quantidade: toNum(l.qtd), precoUnitario: toNum(l.preco) || 0 })),
      })).data,
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['pedidos'] }); qc.invalidateQueries({ queryKey: ['dashboard'] }); onClose(); },
    onError: (e: unknown) => {
      const r = (e as { response?: { data?: { error?: string } } })?.response;
      setErro(r?.data?.error ?? 'Não foi possível criar o pedido.');
    },
  });

  const submit = () => {
    setErro(null);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return setErro('Data inválida (AAAA-MM-DD).');
    if (tipo === 'Venda' && !parteId) return setErro('Selecione o cliente.');
    if (tipo === 'Compra' && !parteId) return setErro('Selecione o fornecedor.');
    const validas = linhas.filter((l) => l.produtoId && toNum(l.qtd) > 0);
    if (validas.length === 0) return setErro('Adicione ao menos 1 item com produto e quantidade.');
    criar.mutate();
  };

  return (
    <FormSheet open={open} onClose={onClose} title="Novo pedido" subtitle={`Total ${fmtMoeda(total)}`} onSubmit={submit} submitting={criar.isPending} submitLabel="Criar pedido" erro={erro}>
      <SelectField label="Tipo" value={tipo} options={['Compra', 'Venda', 'Transferência']} onChange={(v) => { setTipo(v); setParteNome(''); }} />
      {tipo !== 'Transferência' && (
        partes.length > 0
          ? <SelectField label={parteLabel} value={parteNome} options={partes.map((p) => p.nome)} onChange={setParteNome} />
          : <LabeledInput label={parteLabel} value="" onChangeText={() => undefined} placeholder={`Nenhum ${parteLabel.toLowerCase()} cadastrado`} />
      )}
      <LabeledInput label="Data" value={data} onChangeText={setData} placeholder="AAAA-MM-DD" keyboardType="numbers-and-punctuation" />

      {/* Itens */}
      <View style={{ gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text style={{ fontSize: 11, color: C.fg3, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5 }}>Itens</Text>
          <Pressable onPress={addLinha} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Icons.plus size={13} color={C.accent} /><Text style={{ color: C.accent, fontSize: 12, fontWeight: '500' }}>Adicionar</Text>
          </Pressable>
        </View>

        {linhas.map((l, i) => (
          <View key={i} style={{ backgroundColor: C.bg2, borderWidth: 1, borderColor: C.bd1, borderRadius: 10, padding: 10, gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={{ fontSize: 11, color: C.fg3 }}>Item {i + 1}</Text>
              {linhas.length > 1 && (
                <Pressable onPress={() => rmLinha(i)} hitSlop={8}><Icons.trash size={13} color={C.danger} /></Pressable>
              )}
            </View>
            {produtos.length > 0 ? (
              <SelectField label="Produto" value={l.produtoNome} options={produtos.map((p) => p.nome)}
                onChange={(nome) => { const p = produtos.find((x) => x.nome === nome); setLinha(i, { produtoNome: nome, produtoId: p?.id ?? '' }); }} />
            ) : (
              <Text style={{ fontSize: 11.5, color: C.fg3 }}>Nenhum produto no estoque desta empresa.</Text>
            )}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1 }}><LabeledInput label="Qtd" value={l.qtd} onChangeText={(v) => setLinha(i, { qtd: v })} placeholder="0" keyboardType="decimal-pad" /></View>
              <View style={{ flex: 1 }}><LabeledInput label="Preço un." value={l.preco} onChangeText={(v) => setLinha(i, { preco: v })} placeholder="0,00" keyboardType="decimal-pad" /></View>
            </View>
          </View>
        ))}
      </View>

      <LabeledInput label="Observações" value={obs} onChangeText={setObs} placeholder="(opcional)" multiline />
    </FormSheet>
  );
}
