/**
 * Ações por item de estoque (paridade com a web): registrar entrada/saída,
 * registrar perda/quebra/consumo/validade/ajuste (com motivo + justificativa) e
 * ver o extrato auditado. Staff gera ajuste "pendente"; admin/master aprova direto.
 *
 * Um único item selecionado controla o modo (menu → formulário/extrato), então
 * nunca há dois modais empilhados ao mesmo tempo.
 */
import { useState, useEffect } from 'react';
import { Modal, View, Text, Pressable, ScrollView, ActivityIndicator, Alert } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { C } from './theme';
import { Icons } from './icons';
import { api } from './api';
import { useAuth } from './auth';
import { useExtratoItem, type ItemEstoque } from './data';
import { FormSheet, LabeledInput, SelectField, ActionSheet } from './forms';

const toNum = (s: string) => Number((s || '').replace(',', '.'));

type MotivoOpcao = { v: string; tipo: 'entrada' | 'saida'; label: string };
const MOTIVOS: MotivoOpcao[] = [
  { v: 'perda', tipo: 'saida', label: 'Perda' },
  { v: 'quebra', tipo: 'saida', label: 'Quebra / avaria' },
  { v: 'consumo_interno', tipo: 'saida', label: 'Consumo interno' },
  { v: 'validade', tipo: 'saida', label: 'Vencido' },
  { v: 'ajuste', tipo: 'saida', label: 'Ajuste / acerto (baixa)' },
  { v: 'entrada_nf', tipo: 'entrada', label: 'Entrada por nota (NF)' },
  { v: 'devolucao', tipo: 'entrada', label: 'Devolução (entrada)' },
];

export const MOTIVO_LABEL: Record<string, string> = Object.fromEntries(MOTIVOS.map((m) => [m.v, m.label]));

function msgErro(e: unknown): string {
  const resp = (e as { response?: { data?: { error?: string }; status?: number } })?.response;
  if (resp?.data?.error) return resp.data.error;
  if (resp?.status === 403) return 'Sem permissão para esta ação.';
  return 'Não foi possível salvar. Tente novamente.';
}

type Modo = 'menu' | 'entrada' | 'saida' | 'ajuste' | 'extrato';

export function ItemAcoes({ item, onClose }: { item: ItemEstoque | null; onClose: () => void }) {
  const [modo, setModo] = useState<Modo>('menu');
  useEffect(() => { if (item) setModo('menu'); }, [item]);

  if (!item) return null;

  return (
    <>
      <ActionSheet
        open={modo === 'menu'}
        onClose={onClose}
        title={item.nome}
        subtitle={`Saldo atual: ${item.quantidadeAtual} · mín ${item.quantidadeMinima}`}
        actions={[
          { label: 'Registrar entrada', desc: 'Compra, reposição, recebimento', tone: 'success', icon: <Icons.arrowDown size={17} color={C.success} />, onPress: () => setModo('entrada') },
          { label: 'Registrar saída', desc: 'Uso / consumo que baixa o estoque', tone: 'info', icon: <Icons.arrowUp size={17} color={C.info} />, onPress: () => setModo('saida') },
          { label: 'Perda / ajuste', desc: 'Quebra, vencido, acerto (exige motivo)', tone: 'warning', icon: <Icons.alertTri size={17} color={C.warning} />, onPress: () => setModo('ajuste') },
          { label: 'Ver extrato', desc: 'Histórico auditado de movimentações', tone: 'neutral', icon: <Icons.history size={17} color={C.fg1} />, onPress: () => setModo('extrato') },
        ]}
      />
      <MovimentacaoForm item={item} tipo={modo === 'entrada' || modo === 'saida' ? modo : null} onClose={onClose} onBack={() => setModo('menu')} />
      <AjusteForm item={item} open={modo === 'ajuste'} onClose={onClose} onBack={() => setModo('menu')} />
      <ExtratoSheet item={item} open={modo === 'extrato'} onClose={onClose} />
    </>
  );
}

/* ---------- Entrada / Saída (movimentação simples) ---------- */
function MovimentacaoForm({ item, tipo, onClose, onBack }: { item: ItemEstoque; tipo: 'entrada' | 'saida' | null; onClose: () => void; onBack: () => void }) {
  const qc = useQueryClient();
  const { usuario } = useAuth();
  const [qtd, setQtd] = useState('');
  const [obs, setObs] = useState('');
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => { if (tipo) { setQtd(''); setObs(''); setErro(null); } }, [tipo]);

  const criar = useMutation({
    mutationFn: async () =>
      (await api.post('/estoque/movimentacoes', {
        itemId: item.id, tipo, quantidade: toNum(qtd),
        data: new Date().toISOString(), responsavel: usuario?.nome || usuario?.email || 'app',
        observacao: obs.trim() || undefined,
      })).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['estoque'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      onClose();
    },
    onError: (e) => setErro(msgErro(e)),
  });

  const submit = () => {
    setErro(null);
    if (!Number.isFinite(toNum(qtd)) || toNum(qtd) <= 0) return setErro('Quantidade deve ser maior que zero.');
    if (tipo === 'saida' && toNum(qtd) > item.quantidadeAtual) return setErro(`Saldo insuficiente (atual: ${item.quantidadeAtual}).`);
    criar.mutate();
  };

  return (
    <FormSheet
      open={tipo !== null}
      onClose={onBack}
      title={tipo === 'entrada' ? 'Registrar entrada' : 'Registrar saída'}
      subtitle={item.nome}
      onSubmit={submit}
      submitting={criar.isPending}
      submitLabel={tipo === 'entrada' ? 'Adicionar' : 'Dar baixa'}
      erro={erro}
    >
      <LabeledInput label="Quantidade" value={qtd} onChangeText={setQtd} placeholder="0" keyboardType="decimal-pad" autoFocus />
      <LabeledInput label="Observação" value={obs} onChangeText={setObs} placeholder="(opcional)" multiline />
    </FormSheet>
  );
}

/* ---------- Perda / Ajuste (com motivo + justificativa, fluxo de aprovação) ---------- */
function AjusteForm({ item, open, onClose, onBack }: { item: ItemEstoque; open: boolean; onClose: () => void; onBack: () => void }) {
  const qc = useQueryClient();
  const [motivoLabel, setMotivoLabel] = useState(MOTIVOS[0]!.label);
  const [qtd, setQtd] = useState('');
  const [justificativa, setJustificativa] = useState('');
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => { if (open) { setMotivoLabel(MOTIVOS[0]!.label); setQtd(''); setJustificativa(''); setErro(null); } }, [open]);

  const motivo = MOTIVOS.find((m) => m.label === motivoLabel) ?? MOTIVOS[0]!;

  const criar = useMutation({
    mutationFn: async () =>
      (await api.post('/estoque/ajustes', {
        itemId: item.id, tipo: motivo.tipo, motivo: motivo.v,
        quantidade: toNum(qtd), justificativa: justificativa.trim(),
      })).data as { status?: string },
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ['estoque'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      onClose();
      if (data?.status === 'pendente') {
        Alert.alert('Enviado para aprovação', 'Seu ajuste foi registrado e aguarda aprovação do responsável.');
      }
    },
    onError: (e) => setErro(msgErro(e)),
  });

  const submit = () => {
    setErro(null);
    if (!Number.isFinite(toNum(qtd)) || toNum(qtd) <= 0) return setErro('Quantidade deve ser maior que zero.');
    if (motivo.tipo === 'saida' && toNum(qtd) > item.quantidadeAtual) return setErro(`Saldo insuficiente (atual: ${item.quantidadeAtual}).`);
    if (justificativa.trim().length < 3) return setErro('Descreva o motivo (mín. 3 caracteres).');
    criar.mutate();
  };

  return (
    <FormSheet open={open} onClose={onBack} title="Perda / ajuste" subtitle={item.nome} onSubmit={submit} submitting={criar.isPending} submitLabel="Registrar" erro={erro}>
      <SelectField label="Motivo" value={motivoLabel} options={MOTIVOS.map((m) => m.label)} onChange={setMotivoLabel} />
      <Text style={{ fontSize: 11.5, color: motivo.tipo === 'entrada' ? C.success : C.warning }}>
        {motivo.tipo === 'entrada' ? '↑ Soma ao estoque' : '↓ Baixa do estoque'}
      </Text>
      <LabeledInput label="Quantidade" value={qtd} onChangeText={setQtd} placeholder="0" keyboardType="decimal-pad" autoFocus />
      <LabeledInput label="Justificativa" value={justificativa} onChangeText={setJustificativa} placeholder="Descreva o que aconteceu" multiline />
    </FormSheet>
  );
}

/* ---------- Extrato (read-only) ---------- */
function ExtratoSheet({ item, open, onClose }: { item: ItemEstoque; open: boolean; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const extratoQ = useExtratoItem(open ? item.id : undefined);
  const movs = extratoQ.data?.data ?? [];

  return (
    <Modal visible={open} animationType="slide" transparent onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.55)' }}>
        <Pressable style={{ flex: 1 }} onPress={onClose} />
        <View style={{ backgroundColor: C.bg1, borderTopLeftRadius: 20, borderTopRightRadius: 20, borderWidth: 1, borderColor: C.bd2, maxHeight: '85%', paddingBottom: Math.max(insets.bottom, 12) }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', padding: 16, borderBottomWidth: 1, borderBottomColor: C.bd1 }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 15, fontWeight: '700', color: C.fg0 }}>Extrato</Text>
              <Text numberOfLines={1} style={{ fontSize: 11.5, color: C.fg3, marginTop: 2 }}>{item.nome}</Text>
            </View>
            <Pressable onPress={onClose} hitSlop={10} style={{ width: 32, height: 32, borderRadius: 9, backgroundColor: C.bg2, alignItems: 'center', justifyContent: 'center' }}>
              <Icons.x size={15} color={C.fg1} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={{ padding: 16, gap: 8 }}>
            {extratoQ.isLoading && <View style={{ padding: 20, alignItems: 'center' }}><ActivityIndicator color={C.accent} /></View>}
            {extratoQ.data && movs.length === 0 && <Text style={{ fontSize: 12.5, color: C.fg3, textAlign: 'center', padding: 16 }}>Nenhuma movimentação registrada.</Text>}
            {movs.map((m) => {
              const entrada = m.tipo === 'entrada';
              const cor = m.status === 'pendente' ? C.warning : m.status === 'recusada' ? C.danger : entrada ? C.success : C.info;
              // Só é "ajuste/perda" de verdade quando referenceType === 'ajuste'.
              // Movimentação simples não tem motivo (null no banco) — rotula pelo tipo.
              const titulo = m.referenceType === 'ajuste' && m.motivo ? (MOTIVO_LABEL[m.motivo] ?? m.motivo) : entrada ? 'Entrada' : 'Saída';
              const quem = m.createdBy?.nome ?? m.responsavel ?? 'sistema';
              const data = new Date(m.createdAt).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
              return (
                <View key={m.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 11, borderRadius: 11, borderWidth: 1, borderColor: C.bd1, backgroundColor: C.bg2, borderLeftWidth: 3, borderLeftColor: cor }}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={{ fontSize: 13, fontWeight: '600', color: C.fg0 }}>{titulo}</Text>
                    <Text style={{ fontSize: 11, color: C.fg3, marginTop: 1 }}>{quem} · {data}{m.status && m.status !== 'aprovada' ? ` · ${m.status}` : ''}</Text>
                    {!!m.observacao && <Text numberOfLines={2} style={{ fontSize: 11, color: C.fg3, marginTop: 2, fontStyle: 'italic' }}>{m.observacao}</Text>}
                  </View>
                  <Text style={{ fontFamily: 'monospace', fontSize: 15, fontWeight: '700', color: cor }}>{entrada ? '+' : '−'}{m.quantidade}</Text>
                </View>
              );
            })}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
