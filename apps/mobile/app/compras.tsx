import { useState } from 'react';
import { View, Text, FlatList, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { C, type Tone } from '../src/theme';
import { Icons } from '../src/icons';
import { TopBar, IconBtn, KPI, Card, Chips, Badge, Hint } from '../src/ui';
import { useAuth } from '../src/auth';
import { useDocumentosCompra } from '../src/data';
import { fmtCompact, fmtMoeda, fmtDiaMes } from '../src/format';

const FILTROS = ['Todos', 'Conferência', 'Lançados'];
const paraStatus: Record<string, string | undefined> = {
  Todos: undefined,
  'Conferência': 'conferencia',
  Lançados: 'lancado',
};
const statusTone: Record<string, Tone> = {
  conferencia: 'warning',
  lancado: 'success',
  recebido: 'info',
  erro: 'danger',
  descartado: 'neutral',
};
const statusLabel: Record<string, string> = {
  conferencia: 'Conferência',
  lancado: 'Lançado',
  recebido: 'Recebido',
  erro: 'Erro',
  descartado: 'Descartado',
};

export default function Compras() {
  const router = useRouter();
  const { empresaSelecionada } = useAuth();
  const [filtro, setFiltro] = useState('Todos');

  const q = useDocumentosCompra(empresaSelecionada?.id, paraStatus[filtro]);
  const docs = q.data ?? [];

  const aConferir = docs.filter((d) => d.status === 'conferencia').length;
  const totalLancado = docs
    .filter((d) => d.status === 'lancado')
    .reduce((s, d) => s + Number(d.valorTotal ?? 0), 0);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg0 }}>
      <TopBar
        title="Compras"
        subtitle={docs.length + ' documento(s)'}
        leading={<IconBtn onPress={() => router.back()}><Icons.chevLeft size={16} color={C.fg1} /></IconBtn>}
        padBottom={8}
      />

      <FlatList
        data={docs}
        keyExtractor={(d) => d.id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40, gap: 8 }}
        ListHeaderComponent={
          <View style={{ gap: 10, paddingBottom: 4 }}>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <KPI
                label="A conferir"
                value={String(aConferir)}
                sub="aguardando aprovação"
                tone={aConferir > 0 ? 'warning' : 'neutral'}
                icon={<Icons.alertTri size={11} color={aConferir > 0 ? C.warning : C.fg2} />}
              />
              <KPI
                label="Lançado"
                value={fmtCompact(totalLancado)}
                sub="no período listado"
                tone="success"
                icon={<Icons.check size={11} color={C.success} />}
              />
            </View>
            <Chips options={FILTROS} value={filtro} onChange={setFiltro} />
            <Text style={{ fontSize: 11, color: C.fg4 }}>
              A importação de XML fica no CRM web. Aqui você confere e aprova.
            </Text>
          </View>
        }
        renderItem={({ item: d }) => {
          const tone = statusTone[d.status] ?? 'neutral';
          const cor =
            tone === 'success' ? C.success : tone === 'warning' ? C.warning : tone === 'danger' ? C.danger : C.info;
          return (
            <Pressable
              onPress={() => router.push({ pathname: '/compra/[id]', params: { id: d.id } })}
              style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
            >
              <Card style={{ padding: 12, borderLeftWidth: 3, borderLeftColor: cor }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text numberOfLines={1} style={{ fontSize: 13.5, fontWeight: '600', color: C.fg0, marginBottom: 4 }}>
                      {d.fornecedorNome ?? 'Fornecedor não identificado'}
                    </Text>
                    <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                      <Badge tone={tone}>{statusLabel[d.status] ?? d.status}</Badge>
                      {d.numeroNota && <Badge tone="neutral">NF {d.numeroNota}</Badge>}
                      {d._count?.itens != null && (
                        <Text style={{ fontSize: 11, color: C.fg3 }}>{d._count.itens} itens</Text>
                      )}
                    </View>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={{ fontFamily: 'monospace', fontSize: 15, fontWeight: '700', color: C.fg0 }}>
                      {d.valorTotal != null ? fmtMoeda(Number(d.valorTotal)) : '—'}
                    </Text>
                    <Text style={{ fontSize: 10.5, color: C.fg3, marginTop: 2 }}>
                      {fmtDiaMes(d.dataEmissao ?? d.recebidoEm)}
                    </Text>
                  </View>
                </View>
              </Card>
            </Pressable>
          );
        }}
        ListEmptyComponent={
          q.isLoading ? <Hint text="Carregando…" /> : <Hint text="Nenhum documento de compra." />
        }
      />
    </View>
  );
}
