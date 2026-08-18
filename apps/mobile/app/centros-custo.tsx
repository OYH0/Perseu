import { useState } from 'react';
import { View, Text, ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { C } from '../src/theme';
import { Icons } from '../src/icons';
import { TopBar, IconBtn, KPI, Card, Chips, Hint, Section } from '../src/ui';
import { useAuth } from '../src/auth';
import { useCentrosCustoRollup, type CentroRollup } from '../src/data';
import { fmtCompact } from '../src/format';

const PERIODOS = ['Mês', 'Trimestre', 'Ano'];
const paraParam: Record<string, string> = { 'Mês': 'mes', Trimestre: 'trimestre', Ano: 'ano' };

/** A árvore vem aninhada; achatamos preservando o nível para indentar. */
function achatar(nos: CentroRollup[], nivel = 0): { no: CentroRollup; nivel: number }[] {
  return nos.flatMap((no) => [{ no, nivel }, ...achatar(no.filhos ?? [], nivel + 1)]);
}

export default function CentrosCusto() {
  const router = useRouter();
  const { empresaSelecionada } = useAuth();
  const [p, setP] = useState('Mês');

  const q = useCentrosCustoRollup(empresaSelecionada?.id, paraParam[p]);
  const linhas = achatar(q.data?.arvore ?? []);
  const semCentro = q.data?.semCentro;

  const totalDesp = (q.data?.arvore ?? []).reduce((s, n) => s + n.total.despesas, 0);
  const totalRec = (q.data?.arvore ?? []).reduce((s, n) => s + n.total.receitas, 0);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg0 }}>
      <TopBar
        title="Centros de Custo"
        subtitle={linhas.length + ' centro(s)'}
        leading={<IconBtn onPress={() => router.back()}><Icons.chevLeft size={16} color={C.fg1} /></IconBtn>}
        padBottom={8}
      />

      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40, gap: 12 }} showsVerticalScrollIndicator={false}>
        <Chips options={PERIODOS} value={p} onChange={setP} />

        {q.isLoading && <Hint text="Carregando…" />}

        {q.data && (
          <>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <KPI label="Receitas" value={fmtCompact(totalRec)} tone="success" icon={<Icons.trending size={11} color={C.success} />} />
              <KPI label="Despesas" value={fmtCompact(totalDesp)} tone="danger" icon={<Icons.trendingDown size={11} color={C.danger} />} />
            </View>

            <Section title="Rateio por centro">
              {linhas.length === 0 ? (
                <Hint text="Nenhum centro de custo cadastrado." />
              ) : (
                <Card style={{ padding: 0 }}>
                  {linhas.map(({ no, nivel }, i) => (
                    <View
                      key={no.centro.id}
                      style={{
                        paddingVertical: 10,
                        paddingHorizontal: 12,
                        paddingLeft: 12 + nivel * 14,
                        borderBottomWidth: i < linhas.length - 1 ? 1 : 0,
                        borderBottomColor: C.bd1,
                      }}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <Text
                          numberOfLines={1}
                          style={{ flex: 1, fontSize: 12.5, fontWeight: nivel === 0 ? '600' : '400', color: nivel === 0 ? C.fg0 : C.fg1 }}
                        >
                          {no.centro.codigo ? no.centro.codigo + ' · ' : ''}
                          {no.centro.nome}
                        </Text>
                        <Text style={{ fontFamily: 'monospace', fontSize: 12.5, fontWeight: '600', color: no.saldo >= 0 ? C.success : C.danger }}>
                          {fmtCompact(no.saldo)}
                        </Text>
                      </View>
                      <View style={{ flexDirection: 'row', gap: 12, marginTop: 3 }}>
                        <Text style={{ fontSize: 10.5, color: C.fg3 }}>desp {fmtCompact(no.total.despesas)}</Text>
                        <Text style={{ fontSize: 10.5, color: C.fg3 }}>rec {fmtCompact(no.total.receitas)}</Text>
                        {(no.filhos?.length ?? 0) > 0 && <Text style={{ fontSize: 10.5, color: C.fg4 }}>inclui subcentros</Text>}
                      </View>
                    </View>
                  ))}
                </Card>
              )}
            </Section>

            {semCentro && (semCentro.despesas > 0 || semCentro.receitas > 0) && (
              <Card style={{ padding: 12, borderLeftWidth: 3, borderLeftColor: C.warning }}>
                <Text style={{ fontSize: 12, color: C.fg1, fontWeight: '600' }}>Sem centro de custo</Text>
                <Text style={{ fontSize: 11.5, color: C.fg3, marginTop: 3 }}>
                  despesas {fmtCompact(semCentro.despesas)} · receitas {fmtCompact(semCentro.receitas)}
                </Text>
              </Card>
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}
