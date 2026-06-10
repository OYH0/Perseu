import { ScrollView, View, Text } from 'react-native';
import { useRouter } from 'expo-router';
import { C } from '../src/theme';
import { Icons } from '../src/icons';
import { TopBar, IconBtn, Card, Hint } from '../src/ui';
import { useAuth } from '../src/auth';
import { useAlertas } from '../src/data';
import { sevTone } from '../src/sev';
import { fmtDiaMes } from '../src/format';

export default function Alertas() {
  const router = useRouter();
  const { empresaSelecionada } = useAuth();
  const empresaId = empresaSelecionada?.id;
  const alertasQ = useAlertas(empresaId);
  const alertas = alertasQ.data?.data ?? [];

  return (
    <View style={{ flex: 1, backgroundColor: C.bg0 }}>
      <TopBar
        title="Alertas"
        subtitle={alertasQ.data ? `${alertasQ.data.total} ativos · ${alertasQ.data.criticosNaoLidos} críticos` : ''}
        leading={<IconBtn onPress={() => router.back()}><Icons.chevLeft size={16} color={C.fg1} /></IconBtn>}
        trailing={<IconBtn><Icons.check size={16} color={C.fg1} /></IconBtn>}
      />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40, gap: 10 }}>
        {alertasQ.isLoading && <Hint text="Carregando…" />}
        {alertasQ.data && alertas.length === 0 && <Hint text="Nenhum alerta ativo 🎉" />}

        {alertas.map((a) => {
          const tone = sevTone(a.severidade);
          const cor = tone === 'danger' ? C.danger : tone === 'warning' ? C.warning : C.info;
          const bg = tone === 'danger' ? C.dangerSoft : tone === 'warning' ? C.warningSoft : C.infoSoft;
          return (
            <Card key={a.id} style={{ padding: 13, flexDirection: 'row', alignItems: 'center', gap: 12, borderLeftWidth: 3, borderLeftColor: cor }}>
              <View style={{ width: 38, height: 38, borderRadius: 10, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
                {tone === 'danger' ? <Icons.alertTri size={17} color={cor} /> : tone === 'warning' ? <Icons.alert size={17} color={cor} /> : <Icons.info size={17} color={cor} />}
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ fontSize: 13, fontWeight: '600', color: C.fg0, marginBottom: 2 }}>{a.titulo}</Text>
                <Text numberOfLines={2} style={{ fontSize: 11.5, color: C.fg3 }}>{a.descricao}</Text>
              </View>
              <Text style={{ fontSize: 10.5, color: C.fg3 }}>{fmtDiaMes(a.geradoEm)}</Text>
            </Card>
          );
        })}
      </ScrollView>
    </View>
  );
}
