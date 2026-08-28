import { useState } from 'react';
import { View, Text, ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { C } from '../src/theme';
import { Icons } from '../src/icons';
import { TopBar, IconBtn, KPI, Card, Chips, Hint, Section } from '../src/ui';
import { useAuth } from '../src/auth';
import { useDre } from '../src/data';
import { fmtCompact, fmtMoeda } from '../src/format';

const PERIODOS = ['Mes', 'Trimestre', 'Semestre', 'Ano'];
const paraParam: Record<string, string> = { Mes: 'mes', Trimestre: 'trimestre', Semestre: 'semestre', Ano: 'ano' };
const pct = (n: number) => `${n.toFixed(1).replace('.', ',')}%`;

export default function Dre() {
  const router = useRouter();
  const { empresaSelecionada } = useAuth();
  const [p, setP] = useState('Mes');

  const q = useDre(empresaSelecionada?.id, paraParam[p]);
  const d = q.data;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg0 }}>
      <TopBar
        title="DRE"
        subtitle="Demonstrativo de resultado"
        leading={<IconBtn onPress={() => router.back()}><Icons.chevLeft size={16} color={C.fg1} /></IconBtn>}
        padBottom={8}
      />

      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40, gap: 12 }} showsVerticalScrollIndicator={false}>
        <Chips options={PERIODOS} value={p} onChange={setP} />

        {q.isLoading && <Hint text="Calculando..." />}
        {q.isError && <Hint text="Nao foi possivel carregar o DRE." />}

        {d && (
          <>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <KPI label="Receita liquida" value={fmtCompact(d.receitaLiquida)} tone="success" icon={<Icons.trending size={11} color={C.success} />} />
              <KPI label="Lucro bruto" value={fmtCompact(d.lucroBruto)} sub={pct(d.margemBrutaPct)} tone="info" icon={<Icons.chart size={11} color={C.info} />} />
            </View>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <KPI label="EBITDA" value={fmtCompact(d.ebitda)} sub={pct(d.margemEbitdaPct)} tone="accent" icon={<Icons.barChart size={11} color={C.accent} />} />
              <KPI
                label="Resultado"
                value={fmtCompact(d.resultadoLiquido)}
                sub={pct(d.margemLiquidaPct)}
                tone={d.resultadoLiquido >= 0 ? 'success' : 'danger'}
                icon={<Icons.dollar size={11} color={d.resultadoLiquido >= 0 ? C.success : C.danger} />}
              />
            </View>

            {d.avisoCentro && (
              <Card style={{ padding: 11, borderLeftWidth: 3, borderLeftColor: C.warning }}>
                <Text style={{ fontSize: 14, color: C.warning }}>{d.avisoCentro}</Text>
              </Card>
            )}

            <Section title="Demonstrativo">
              <Card style={{ padding: 0 }}>
                {d.linhas.map((l, i) => {
                  const destaque = l.tipo === 'subtotal' || l.tipo === 'resultado';
                  return (
                  <View
                    key={l.chave}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      paddingVertical: 10,
                      paddingHorizontal: 12,
                      // dedução recua: mostra que ela desce do subtotal acima.
                      paddingLeft: l.tipo === 'deducao' ? 24 : 12,
                      borderBottomWidth: i < d.linhas.length - 1 ? 1 : 0,
                      borderBottomColor: C.bd1,
                      backgroundColor: destaque ? C.bg2 : 'transparent',
                    }}
                  >
                    <Text numberOfLines={1} style={{ flex: 1, fontSize: 14, color: destaque ? C.fg0 : C.fg1, fontWeight: destaque ? '700' : '400' }}>
                      {l.label}
                    </Text>
                    <Text style={{ fontFamily: 'monospace', fontSize: 14, fontWeight: destaque ? '700' : '500', color: l.valor < 0 ? C.danger : destaque ? C.fg0 : C.fg1 }}>
                      {fmtMoeda(l.valor)}
                    </Text>
                  </View>
                  );
                })}
              </Card>
            </Section>
          </>
        )}
      </ScrollView>
    </View>
  );
}
