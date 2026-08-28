import { useState } from 'react';
import { View, Text, ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { C } from '../src/theme';
import { Icons } from '../src/icons';
import { TopBar, IconBtn, KPI, Card, Chips, Hint, Section } from '../src/ui';
import { useAuth } from '../src/auth';
import { useFluxoCaixa } from '../src/data';
import { fmtCompact, fmtMoeda } from '../src/format';

const HORIZONTES = ['30 dias', '60 dias', '90 dias', 'Mês', 'Ano'];
const paraParam: Record<string, string> = { '30 dias': '30', '60 dias': '60', '90 dias': '90', 'Mês': 'mes', 'Ano': 'ano' };
const ddmm = (i: string) => i.slice(5, 10).split('-').reverse().join('/');

export default function FluxoCaixa() {
  const router = useRouter();
  const { empresaSelecionada } = useAuth();
  const [h, setH] = useState('30 dias');

  const q = useFluxoCaixa(empresaSelecionada?.id, paraParam[h]);
  const f = q.data;
  const t = f?.totais;

  // só os dias com movimento — lista de 90 zeros não ajuda ninguém no celular
  const dias = (f?.dias ?? []).filter(
    (d) => d.entradasPrevistas || d.entradasRealizadas || d.saidasPrevistas || d.saidasRealizadas,
  );

  return (
    <View style={{ flex: 1, backgroundColor: C.bg0 }}>
      <TopBar
        title="Fluxo de Caixa"
        subtitle={f ? `saldo previsto ${fmtCompact(t!.saldoPrevisto)}` : 'projeção'}
        leading={<IconBtn onPress={() => router.back()}><Icons.chevLeft size={16} color={C.fg1} /></IconBtn>}
        padBottom={8}
      />

      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40, gap: 12 }} showsVerticalScrollIndicator={false}>
        <Chips options={HORIZONTES} value={h} onChange={setH} />

        {q.isLoading && <Hint text="Carregando projeção…" />}

        {f && (
          <>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <KPI label="Entradas" value={fmtCompact(t!.entradasPrevistas)} sub={`${fmtCompact(t!.entradasRealizadas)} realizadas`} tone="success" icon={<Icons.trending size={11} color={C.success} />} />
              <KPI label="Saídas" value={fmtCompact(t!.saidasPrevistas)} sub={`${fmtCompact(t!.saidasRealizadas)} realizadas`} tone="danger" icon={<Icons.trendingDown size={11} color={C.danger} />} />
            </View>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <KPI label="Saldo inicial" value={fmtCompact(f.saldoInicial)} tone="neutral" icon={<Icons.dollar size={11} color={C.fg2} />} />
              <KPI label="Saldo previsto" value={fmtCompact(t!.saldoPrevisto)} sub="ao fim do período" tone={t!.saldoPrevisto >= 0 ? 'success' : 'danger'} icon={<Icons.chart size={11} color={t!.saldoPrevisto >= 0 ? C.success : C.danger} />} />
            </View>

            <Section title={`Dias com movimento (${dias.length})`}>
              {dias.length === 0 ? (
                <Hint text="Nenhum lançamento previsto no período." />
              ) : (
                <View style={{ gap: 6 }}>
                  {dias.map((d) => {
                    const entra = d.entradasPrevistas + d.entradasRealizadas;
                    const sai = d.saidasPrevistas + d.saidasRealizadas;
                    return (
                      <Card key={d.data} style={{ padding: 11 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                          <Text style={{ fontFamily: 'monospace', fontSize: 14, color: C.fg2, width: 46 }}>{ddmm(d.data)}</Text>
                          <View style={{ flex: 1, gap: 2 }}>
                            {entra > 0 && <Text style={{ fontSize: 14, color: C.success }}>+ {fmtMoeda(entra)}</Text>}
                            {sai > 0 && <Text style={{ fontSize: 14, color: C.danger }}>− {fmtMoeda(sai)}</Text>}
                          </View>
                          <View style={{ alignItems: 'flex-end' }}>
                            <Text style={{ fontSize: 12, color: C.fg3 }}>acumulado</Text>
                            <Text style={{ fontFamily: 'monospace', fontSize: 15, fontWeight: '700', color: d.saldoAcumulado >= 0 ? C.fg0 : C.danger }}>
                              {fmtCompact(d.saldoAcumulado)}
                            </Text>
                          </View>
                        </View>
                      </Card>
                    );
                  })}
                </View>
              )}
            </Section>
          </>
        )}
      </ScrollView>
    </View>
  );
}
