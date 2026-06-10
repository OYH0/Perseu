/** Tab bar flutuante — fiel ao MobileTabBar do mockup. */
import { View, Text, Pressable } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icons, type IconName } from './icons';
import { C } from './theme';

const TABS: { name: string; label: string; icon: IconName }[] = [
  { name: 'index', label: 'Início', icon: 'home' },
  { name: 'estoque', label: 'Estoque', icon: 'snowflake' },
  { name: 'pedidos', label: 'Pedidos', icon: 'cart' },
  { name: 'financeiro', label: 'Financeiro', icon: 'dollar' },
  { name: 'perfil', label: 'Perfil', icon: 'user' },
];

interface TabBarProps {
  state: { index: number; routes: { key: string; name: string }[] };
  navigation: {
    emit: (e: { type: 'tabPress'; target: string; canPreventDefault: true }) => { defaultPrevented: boolean };
    navigate: (name: string) => void;
  };
}

export function MobileTabBar({ state, navigation }: TabBarProps) {
  const insets = useSafeAreaInsets();
  return (
    <LinearGradient
      colors={[`${C.bg0}00`, `${C.bg0}EE`, C.bg0]}
      locations={[0, 0.35, 0.65]}
      style={{ position: 'absolute', bottom: 0, left: 0, right: 0, paddingTop: 10, paddingBottom: Math.max(insets.bottom, 12) }}
      pointerEvents="box-none"
    >
      <View style={{ marginHorizontal: 12, backgroundColor: C.bg2, borderWidth: 1, borderColor: C.bd1, borderRadius: 22, paddingVertical: 7, paddingHorizontal: 4, flexDirection: 'row', justifyContent: 'space-around', shadowColor: '#000', shadowOpacity: 0.45, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 8 }}>
        {state.routes.map((route, i) => {
          const meta = TABS.find((t) => t.name === route.name) ?? TABS[i]!;
          const Icon = Icons[meta.icon];
          const isActive = state.index === i;
          const onPress = () => {
            const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!isActive && !event.defaultPrevented) navigation.navigate(route.name);
          };
          return (
            <Pressable key={route.key} onPress={onPress} style={{ flex: 1, alignItems: 'center', gap: 3, paddingVertical: 4 }}>
              <Icon size={20} color={isActive ? C.accent : C.fg3} strokeWidth={isActive ? 2.3 : 1.9} />
              <Text style={{ fontSize: 9.5, fontWeight: isActive ? '600' : '500', color: isActive ? C.accent : C.fg3 }}>{meta.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </LinearGradient>
  );
}
