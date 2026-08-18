import { useState } from 'react';
import { View, Text, ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { C } from '../src/theme';
import { Icons } from '../src/icons';
import { TopBar, IconBtn, KPI, Card, Chips, Hint, Section } from '../src/ui';
import { useAuth } from '../src/auth';
import { useDashboardExecutivo, useFluxoCaixa } from '../src/data';
import { fmtCompact, variacao } from '../src/format';

const PERIODOS = ['Mes', 'Trimestre', 'Ano'];
const paraParam: Record<string, string> = { Mes: 'mes', Trimestre: 'trimestre', Ano: 'ano' };

export default function Executivo() {
  const router = useRouter();
  const { empresaSelecionada } = useAuth();
  const [p, setP] = useState('Mes');

  const q = useDashboardExecutivo(empresaSelecionada?.id, paraParam[p]);
  const fluxoQ = useFluxoCaixa(empresaSelecionada?.id, '30');
  const d = q.data;
  const saldo30 = fluxoQ.data?.totais.saldoPrevisto ?? 0;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg0 }}>
      <TopBar
        title="Visao Executiva"
        subtitle="Indicadores consolidados"
        leading={<IconBtn onPress={() => router.back()}><Icons.chevLeft size={16} color={C.fg1} /></IconBtn>}
        padBottom={8}
      />

      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40, gap: 12 }} showsVerticalScrollIndicator={false}>
        <Chips options={PERIODOS} value={p} onChange={setP} />

        {q.isLoading && <Hint text="Carregando indicadores..." />}
        {q.isError && <Hint text="Nao foi possivel carregar os indicadores." />}

        {d && (
          <>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <KPI
                label="Receita" value={fmtCompact(d.receita?.atual ?? 0)} tone="success"
                icon={<Icons.trending size={11} color={C.success} />}
                trend={variacao(d.receita?.atual ?? 0, d.receita?.anterior ?? 0)}
              />
              <KPI
                label="Despesa" value={fmtCompact(d.despesa?.atual ?? 0)} tone="danger"
                icon={<Icons.trendingDown size={11} color={C.danger} />}
                trend={variacao(d.despesa?.atual ?? 0, d.despesa?.anterior ?? 0)}
              />
            </View>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <KPI
                label="Lucro" value={fmtCompact(d.lucro?.atual ?? 0)}
                sub={d.margemPct != null ? `margem ${Number(d.margemPct).toFixed(1).replace('.', ',')}%` : undefined}
                tone={(d.lucro?.atual ?? 0) >= 0 ? 'success' : 'danger'}
                icon={<Icons.dollar size={11} color={(d.lucro?.atual ?? 0) >= 0 ? C.success : C.danger} />}
                trend={variacao(d.lucro?.atual ?? 0, d.lucro?.anterior ?? 0)}
              />
              <KPI
                label="Caixa 30d"
                value={fluxoQ.data ? fmtCompact(saldo30) : '-'}
                sub="saldo previsto"
                tone={saldo30 >= 0 ? 'info' : 'danger'}
                icon={<Icons.chart size={11} color={C.info} />}
              />
            </View>

            {d.inadimplencia && (
              <Card style={{ padding: 12, borderLeftWidth: 3, borderLeftColor: C.warning }}>
                <Text style={{ fontSize: 12, color: C.fg2 }}>Inadimplencia</Text>
                <Text style={{ fontFamily: 'monospace', fontSize: 17, fontWeight: '700', color: C.warning, marginTop: 2 }}>
                  {fmtCompact(d.inadimplencia.valor)}
                </Text>
                <Text style={{ fontSize: 11, color: C.fg3 }}>{d.inadimplencia.qtd} titulo(s) em atraso</Text>
              </Card>
            )}

            {!!d.topCategorias?.length && (
              <Section title="Maiores despesas por categoria">
                <Card style={{ padding: 0 }}>
                  {d.topCategorias.slice(0, 6).map((c, i, arr) => (
                    <View key={c.nome} style={{ flexDirection: 'row', paddingVertical: 10, paddingHorizontal: 12, borderBottomWidth: i < arr.length - 1 ? 1 : 0, borderBottomColor: C.bd1 }}>
                      <Text numberOfLines={1} style={{ flex: 1, fontSize: 12.5, color: C.fg1 }}>{c.nome}</Text>
                      <Text style={{ fontFamily: 'monospace', fontSize: 12.5, color: C.fg0, fontWeight: '600' }}>{fmtCompact(c.valor)}</Text>
                    </View>
                  ))}
                </Card>
              </Section>
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}
