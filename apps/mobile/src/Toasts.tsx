/**
 * Aviso flutuante no celular.
 *
 * Desce do topo, sobre o conteúdo, e some sozinho. Fica abaixo da status bar
 * (safe area) porque um aviso por cima do relógio some no notch de metade dos
 * aparelhos.
 *
 * Só aparece com o app em primeiro plano. Em segundo plano quem avisa é a
 * bandeja do sistema (`notificarLocal`) — nunca os dois pelo mesmo fato.
 */
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { View, Text, Pressable, Animated, Easing } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { C } from './theme';
import { Icons } from './icons';

export interface ToastMobile {
  id: string;
  titulo: string;
  descricao?: string | undefined;
  /** Rota para abrir ao tocar. */
  para?: string | undefined;
}

const Ctx = createContext<{ mostrar: (t: Omit<ToastMobile, 'id'>) => void }>({ mostrar: () => undefined });
export function useToasts() { return useContext(Ctx); }

const DURACAO = 7000;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [item, setItem] = useState<ToastMobile | null>(null);
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const y = useRef(new Animated.Value(-120)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const esconder = useCallback(() => {
    Animated.timing(y, { toValue: -120, duration: 180, easing: Easing.in(Easing.quad), useNativeDriver: true })
      .start(() => setItem(null));
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
  }, [y]);

  const mostrar = useCallback((t: Omit<ToastMobile, 'id'>) => {
    // Um de cada vez: a tela é estreita e empilhar avisos cobre o app inteiro.
    // O que chega depois substitui — alerta crítico mais recente é o que importa.
    if (timer.current) clearTimeout(timer.current);
    setItem({ ...t, id: `${Date.now()}` });
    y.setValue(-120);
    Animated.timing(y, { toValue: 0, duration: 220, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
    timer.current = setTimeout(esconder, DURACAO);
  }, [y, esconder]);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  return (
    <Ctx.Provider value={{ mostrar }}>
      {children}
      {item && (
        <Animated.View
          pointerEvents="box-none"
          style={{
            position: 'absolute', left: 12, right: 12, top: insets.top + 8,
            transform: [{ translateY: y }], zIndex: 999,
          }}
        >
          <Pressable
            onPress={() => { const p = item.para; esconder(); if (p) router.push(p as never); }}
            style={{
              backgroundColor: C.bg1,
              borderRadius: 12,
              borderLeftWidth: 3,
              borderLeftColor: C.danger,
              borderWidth: 1,
              borderColor: C.bd1,
              padding: 12,
              flexDirection: 'row',
              alignItems: 'flex-start',
              gap: 10,
              shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 12, shadowOffset: { width: 0, height: 6 },
              elevation: 8,
            }}
          >
            <Icons.alertTri size={16} color={C.danger} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ fontSize: 15, fontWeight: '600', color: C.fg0 }} numberOfLines={1}>{item.titulo}</Text>
              {!!item.descricao && (
                <Text style={{ fontSize: 13, color: C.fg3, marginTop: 2 }} numberOfLines={2}>{item.descricao}</Text>
              )}
            </View>
            <Pressable onPress={esconder} hitSlop={10}>
              <Icons.x size={14} color={C.fg3} />
            </Pressable>
          </Pressable>
        </Animated.View>
      )}
    </Ctx.Provider>
  );
}
