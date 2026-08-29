import { useState } from 'react';
import { ScrollView, View, Text } from 'react-native';
import { useRouter } from 'expo-router';
import { C } from '../src/theme';
import { Icons } from '../src/icons';
import { TopBar, IconBtn, Card, Chips, Hint } from '../src/ui';
import { useAuth } from '../src/auth';
import { useAlertas, useMarcarTodosLidos } from '../src/data';
import { sevTone } from '../src/sev';
import { fmtDiaMes } from '../src/format';

export default function Alertas() {
  const router = useRouter();
  const { empresaSelecionada } = useAuth();
  const empresaId = empresaSelecionada?.id;
  // A tela abre nos PENDENTES. Antes listava tudo e o cartão lido era idêntico ao
  // não lido: tocar no ✓ marcava tudo no servidor e a tela não mudava em nada — a
  // ação simplesmente parecia não funcionar. Alerta lido não some, muda de aba.
  const [aba, setAba] = useState('Pendentes');
  const apenasNaoLidos = aba === 'Pendentes';
  const alertasQ = useAlertas(empresaId, apenasNaoLidos);
  const alertas = alertasQ.data?.data ?? [];

  const marcarTodos = useMarcarTodosLidos(empresaId);
  // Contagem vem do servidor, não da página: com o filtro em Pendentes a lista
  // local não tem os lidos, e contar aqui daria sempre "todos não lidos".
  const naoLidos = alertasQ.data?.naoLidos ?? 0;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg0 }}>
      <TopBar
        title="Alertas"
        subtitle={alertasQ.data ? `${alertasQ.data.total} ativos · ${alertasQ.data.criticosNaoLidos} críticos` : ''}
        leading={<IconBtn onPress={() => router.back()}><Icons.chevLeft size={16} color={C.fg1} /></IconBtn>}
        trailing={
          <IconBtn
            onPress={() => { if (naoLidos > 0 && !marcarTodos.isPending) marcarTodos.mutate(); }}
            active={naoLidos > 0}
          >
            <Icons.check size={16} color={naoLidos > 0 ? C.accent : C.fg3} />
          </IconBtn>
        }
      />
      <Chips options={['Pendentes', 'Todos']} value={aba} onChange={setAba} />

      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40, gap: 10 }}>
        {alertasQ.isLoading && <Hint text="Carregando…" />}
        {alertasQ.data && alertas.length === 0 && (
          <Hint text={apenasNaoLidos ? 'Nenhum alerta pendente. Tudo em dia 🎉' : 'Nenhum alerta registrado.'} />
        )}

        {alertas.map((a) => {
          const tone = sevTone(a.severidade);
          const cor = tone === 'danger' ? C.danger : tone === 'warning' ? C.warning : C.info;
          const bg = tone === 'danger' ? C.dangerSoft : tone === 'warning' ? C.warningSoft : C.infoSoft;
          return (
            <Card key={a.id} style={{ padding: 13, flexDirection: 'row', alignItems: 'center', gap: 12, borderLeftWidth: 3, borderLeftColor: cor, opacity: a.lido ? 0.55 : 1 }}>
              <View style={{ width: 38, height: 38, borderRadius: 10, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
                {tone === 'danger' ? <Icons.alertTri size={17} color={cor} /> : tone === 'warning' ? <Icons.alert size={17} color={cor} /> : <Icons.info size={17} color={cor} />}
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 2 }}>
                  <Text style={{ fontSize: 15, fontWeight: '600', color: C.fg0, flexShrink: 1 }} numberOfLines={1}>{a.titulo}</Text>
                  {a.lido && <Icons.check size={13} color={C.fg3} />}
                </View>
                <Text numberOfLines={2} style={{ fontSize: 13, color: C.fg3 }}>{a.descricao}</Text>
              </View>
              <Text style={{ fontSize: 12, color: C.fg3 }}>{fmtDiaMes(a.geradoEm)}</Text>
            </Card>
          );
        })}
      </ScrollView>
    </View>
  );
}
