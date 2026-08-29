/**
 * Administração do Grupo no celular (ADR-012, adendo 2026-08-29).
 *
 * Consulta: quem tem acesso, com que papel, em que empresa; a estrutura de
 * empresas e lojas; e os indicadores do grupo. É a pergunta que se faz longe do
 * escritório — "quem ainda tem acesso ao sistema?".
 *
 * EDIÇÃO de permissões e convite de usuário não vêm: a matriz módulo×ação é uma
 * grade, e grade não cabe num polegar sem virar erro de toque. Conceder permissão
 * por engano é falha de segurança silenciosa — quem edita, edita no CRM web, que
 * é onde a matriz existe inteira. A tela diz isso em vez de esconder.
 */
import { ScrollView, View, Text } from 'react-native';
import { useRouter } from 'expo-router';
import { C } from '../src/theme';
import { Icons } from '../src/icons';
import { TopBar, IconBtn, KPI, Card, Section, ListRow, Hint, Badge } from '../src/ui';
import { useAuth } from '../src/auth';
import { useUsuariosAdmin, useEstruturaGrupo } from '../src/data';

const TOM_PAPEL: Record<string, 'warning' | 'info' | 'neutral'> = { master: 'warning', admin: 'info', staff: 'neutral' };

export default function AdminGrupo() {
  const router = useRouter();
  const { usuario } = useAuth();

  const usuariosQ = useUsuariosAdmin();
  const estruturaQ = useEstruturaGrupo();
  const usuarios = usuariosQ.data ?? [];
  const k = estruturaQ.data?.kpis;

  if (usuario && usuario.papel !== 'master' && usuario.papel !== 'admin') {
    return (
      <View style={{ flex: 1, backgroundColor: C.bg0 }}>
        <TopBar title="Administração" leading={<IconBtn onPress={() => router.back()}><Icons.chevLeft size={16} color={C.fg1} /></IconBtn>} />
        <Hint text="Esta área é restrita a administradores do grupo." />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: C.bg0 }}>
      <TopBar
        title="Administração do Grupo"
        subtitle="Quem acessa, e com qual papel"
        leading={<IconBtn onPress={() => router.back()}><Icons.chevLeft size={16} color={C.fg1} /></IconBtn>}
      />

      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40, gap: 14 }}>
        <View style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <KPI label="Usuários" value={String(k?.totalUsuarios ?? '—')} sub="com acesso" tone="info" icon={<Icons.users size={11} color={C.info} />} />
            <KPI label="Masters" value={String(k?.masters ?? '—')} sub="acesso total" tone="warning" icon={<Icons.crown size={11} color={C.warning} />} />
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <KPI label="Ativos 30d" value={String(k?.ativos30d ?? '—')} sub="login recente" tone="success" icon={<Icons.check size={11} color={C.success} />} />
            <KPI label="Convites" value={String(k?.convitesAbertos ?? '—')} sub="aguardando" tone="accent" icon={<Icons.calendar size={11} color={C.accent} />} />
          </View>
        </View>

        <Section title="Usuários">
          <Card style={{ padding: 0 }}>
            {usuariosQ.isLoading && <Hint text="Carregando…" />}
            {usuariosQ.data && usuarios.length === 0 && <Hint text="Nenhum usuário." />}
            {usuarios.map((u, i, arr) => {
              const papel = u.empresas[0]?.papel ?? '—';
              return (
                <ListRow
                  key={u.id}
                  icon={<Icons.user size={14} color={C.fg2} />}
                  title={u.nome}
                  desc={`${u.email} · ${u.empresas.length} empresa(s)${u.ultimoLoginEm ? '' : ' · nunca entrou'}`}
                  tone={TOM_PAPEL[papel] ?? 'neutral'}
                  right={
                    <View style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}>
                      {u.twoFactorEnabled && <Icons.shield size={12} color={C.success} />}
                      <Badge tone={TOM_PAPEL[papel] ?? 'neutral'}>{papel}</Badge>
                    </View>
                  }
                  last={i === arr.length - 1}
                />
              );
            })}
          </Card>
        </Section>

        <Section title="Estrutura">
          <Card style={{ padding: 0 }}>
            {(estruturaQ.data?.empresas ?? []).map((e, i, arr) => (
              <ListRow
                key={e.id}
                icon={<Icons.building size={14} color={C.accent} />}
                title={e.nome}
                desc={`${e.unidades.length} loja(s) · ${e.usuariosCount} usuário(s)`}
                tone="accent"
                last={i === arr.length - 1}
              />
            ))}
            {estruturaQ.data && estruturaQ.data.empresas.length === 0 && <Hint text="Nenhuma empresa." />}
          </Card>
        </Section>

        <Text style={{ fontSize: 13, color: C.fg3, lineHeight: 19, paddingHorizontal: 2 }}>
          Convidar usuário, editar permissões e cadastrar operadores de PDV continuam no
          CRM web: a matriz de permissões é uma grade, e conceder acesso por toque errado
          é falha que não avisa.
        </Text>
      </ScrollView>
    </View>
  );
}
