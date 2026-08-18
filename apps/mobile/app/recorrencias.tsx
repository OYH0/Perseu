import { useState } from 'react';
import { View, Text, FlatList } from 'react-native';
import { useRouter } from 'expo-router';
import { C } from '../src/theme';
import { Icons } from '../src/icons';
import { TopBar, IconBtn, Card, Chips, Badge, Hint } from '../src/ui';
import { useAuth } from '../src/auth';
import { useRecorrencias } from '../src/data';
import { fmtMoeda, fmtDiaMes } from '../src/format';

const FILTROS = ['Todas', 'Despesas', 'Receitas'];
const paraTipo: Record<string, string | undefined> = { Todas: undefined, Despesas: 'despesa', Receitas: 'receita' };

export default function Recorrencias() {
  const router = useRouter();
  const { empresaSelecionada } = useAuth();
  const [f, setF] = useState('Todas');

  const q = useRecorrencias(empresaSelecionada?.id, paraTipo[f]);
  const itens = q.data ?? [];

  return (
    <View style={{ flex: 1, backgroundColor: C.bg0 }}>
      <TopBar
        title="Recorrências"
        subtitle={itens.length + ' modelo(s)'}
        leading={<IconBtn onPress={() => router.back()}><Icons.chevLeft size={16} color={C.fg1} /></IconBtn>}
        padBottom={8}
      />

      <FlatList
        data={itens}
        keyExtractor={(r) => r.id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40, gap: 8 }}
        ListHeaderComponent={
          <View style={{ paddingBottom: 4 }}>
            <Chips options={FILTROS} value={f} onChange={setF} />
          </View>
        }
        renderItem={({ item: r }) => {
          const receita = r.tipo === 'receita';
          const cor = receita ? C.success : C.danger;
          return (
            <Card style={{ padding: 12, borderLeftWidth: 3, borderLeftColor: r.ativa ? cor : C.fg4 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text numberOfLines={1} style={{ fontSize: 13.5, fontWeight: '600', color: C.fg0, marginBottom: 4 }}>
                    {r.descricao}
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                    <Badge tone={receita ? 'success' : 'danger'}>{receita ? 'Receita' : 'Despesa'}</Badge>
                    <Badge tone="neutral">{r.categoria}</Badge>
                    {!r.ativa && <Badge tone="neutral">pausada</Badge>}
                  </View>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={{ fontFamily: 'monospace', fontSize: 15, fontWeight: '700', color: C.fg0 }}>
                    {fmtMoeda(Number(r.valor))}
                  </Text>
                  <Text style={{ fontSize: 10.5, color: C.fg3, marginTop: 2 }}>todo dia {r.diaVencimento}</Text>
                </View>
              </View>
              <Text style={{ fontSize: 10.5, color: C.fg4, marginTop: 6 }}>
                próxima geração {fmtDiaMes(r.proximaGeracao)}
              </Text>
            </Card>
          );
        }}
        ListEmptyComponent={q.isLoading ? <Hint text="Carregando…" /> : <Hint text="Nenhuma recorrência cadastrada." />}
      />
    </View>
  );
}
