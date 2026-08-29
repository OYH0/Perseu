/**
 * Configurações da CONTA no celular (ADR-012, adendo 2026-08-29).
 *
 * Não é o CRM de gestão: é a conta de quem está segurando o aparelho — senha,
 * sessões abertas, aparência. Justamente o que se quer fazer no celular quando se
 * desconfia de acesso indevido, e que antes só existia na web.
 *
 * Encerrar sessão fica aqui de propósito: é a ação de segurança mais urgente que
 * existe, e obrigar a abrir um notebook para revogar um dispositivo é o oposto de
 * seguro.
 */
import { useState } from 'react';
import { ScrollView, View, Text, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { C } from '../src/theme';
import { Icons } from '../src/icons';
import { TopBar, IconBtn, Card, Section, ListRow, Hint, Badge } from '../src/ui';
import { useAuth } from '../src/auth';
import { useSessoes, useEncerrarSessao, useTrocarSenha } from '../src/data';
import { LabeledInput } from '../src/forms';

export default function Configuracoes() {
  const router = useRouter();
  const { usuario, logout } = useAuth();

  const sessoesQ = useSessoes();
  const encerrar = useEncerrarSessao();
  const trocar = useTrocarSenha();

  const [abrirSenha, setAbrirSenha] = useState(false);
  const [atual, setAtual] = useState('');
  const [nova, setNova] = useState('');
  const [confirma, setConfirma] = useState('');
  const [msg, setMsg] = useState<{ tom: 'ok' | 'erro'; texto: string } | null>(null);

  async function salvarSenha() {
    if (nova.length < 8) return setMsg({ tom: 'erro', texto: 'A nova senha precisa de ao menos 8 caracteres.' });
    if (nova !== confirma) return setMsg({ tom: 'erro', texto: 'A confirmação não confere.' });
    try {
      await trocar.mutateAsync({ senhaAtual: atual, novaSenha: nova });
      setMsg({ tom: 'ok', texto: 'Senha alterada.' });
      setAtual(''); setNova(''); setConfirma(''); setAbrirSenha(false);
    } catch (e) {
      const s = (e as { response?: { data?: { error?: string } } })?.response?.data?.error;
      setMsg({ tom: 'erro', texto: s ?? 'Não foi possível alterar a senha.' });
    }
  }

  const sessoes = sessoesQ.data ?? [];

  return (
    <View style={{ flex: 1, backgroundColor: C.bg0 }}>
      <TopBar
        title="Configurações"
        subtitle="Sua conta e segurança"
        leading={<IconBtn onPress={() => router.back()}><Icons.chevLeft size={16} color={C.fg1} /></IconBtn>}
      />

      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40, gap: 14 }}>
        {msg && (
          <View style={{ padding: 11, borderRadius: 8, backgroundColor: msg.tom === 'ok' ? C.successSoft : C.dangerSoft }}>
            <Text style={{ color: msg.tom === 'ok' ? C.success : C.danger, fontSize: 14 }}>{msg.texto}</Text>
          </View>
        )}

        <Section title="Conta">
          <Card style={{ padding: 14, gap: 6 }}>
            <Text style={{ fontSize: 16, fontWeight: '600', color: C.fg0 }}>{usuario?.nome}</Text>
            <Text style={{ fontSize: 14, color: C.fg3 }}>{usuario?.email}</Text>
            <View style={{ flexDirection: 'row', gap: 6, marginTop: 4 }}>
              <Badge tone="info">{usuario?.papel}</Badge>
              
            </View>
          </Card>
        </Section>

        <Section title="Segurança">
          <Card style={{ padding: 0 }}>
            <ListRow
              icon={<Icons.shield size={14} color={C.accent} />}
              title="Alterar senha"
              desc={abrirSenha ? 'Preencha abaixo' : 'Use uma senha longa e única'}
              tone="accent"
              onPress={() => { setAbrirSenha((v) => !v); setMsg(null); }}
              right={<Icons.chevRight size={14} color={C.fg3} />}
              last={!abrirSenha}
            />
            {abrirSenha && (
              <View style={{ padding: 14, gap: 10, borderTopWidth: 1, borderTopColor: C.bd1 }}>
                <LabeledInput label="Senha atual" value={atual} onChangeText={setAtual} secureTextEntry />
                <LabeledInput label="Nova senha" value={nova} onChangeText={setNova} secureTextEntry />
                <LabeledInput label="Confirmar nova senha" value={confirma} onChangeText={setConfirma} secureTextEntry />
                <Pressable
                  onPress={salvarSenha}
                  disabled={trocar.isPending}
                  style={{ backgroundColor: C.accent, paddingVertical: 12, borderRadius: 10, alignItems: 'center', opacity: trocar.isPending ? 0.6 : 1 }}
                >
                  <Text style={{ color: '#fff', fontWeight: '600', fontSize: 15 }}>
                    {trocar.isPending ? 'Salvando…' : 'Salvar nova senha'}
                  </Text>
                </Pressable>
              </View>
            )}
          </Card>
        </Section>

        <Section title="Dispositivos conectados">
          <Card style={{ padding: 0 }}>
            {sessoesQ.isLoading && <Hint text="Carregando…" />}
            {sessoesQ.isError && <Hint text="Não foi possível carregar as sessões." />}
            {sessoesQ.data && sessoes.length === 0 && <Hint text="Nenhuma sessão ativa registrada." />}
            {sessoes.map((s, i, arr) => (
              <ListRow
                key={s.id}
                icon={<Icons.shield size={14} color={C.fg2} />}
                title={s.dispositivo ?? 'Dispositivo desconhecido'}
                desc={`${s.ip ?? 'IP não registrado'} · desde ${new Date(s.createdAt).toLocaleDateString('pt-BR')}`}
                onPress={() => encerrar.mutate(s.id)}
                right={<Text style={{ color: C.danger, fontSize: 14 }}>Encerrar</Text>}
                last={i === arr.length - 1}
              />
            ))}
          </Card>
        </Section>

        <Section title="Sessão">
          <Card style={{ padding: 0 }}>
            <ListRow
              icon={<Icons.logout size={14} color={C.danger} />}
              title="Sair da conta"
              tone="danger"
              onPress={() => void logout()}
              last
            />
          </Card>
        </Section>

        {/* Honestidade sobre o que não veio: preferências de aparência e o 2FA
            dependem de telas que só existem na web hoje. Melhor dizer do que
            deixar o usuário procurando. */}
        <Text style={{ fontSize: 13, color: C.fg3, lineHeight: 19, paddingHorizontal: 2 }}>
          A lista não distingue o aparelho atual — encerrar a sessão deste celular
          simplesmente pede login de novo. Ativar 2FA, preferências de aparência e
          notificações continuam no CRM web.
        </Text>
      </ScrollView>
    </View>
  );
}
