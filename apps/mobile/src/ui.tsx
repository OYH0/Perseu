/**
 * Primitivos de UI mobile — tradução fiel do mockup (mobile.jsx) para React Native.
 */
import React, { type ReactNode } from 'react';
import { View, Text, Pressable, ScrollView, type ViewStyle, type TextStyle } from 'react-native';
import Svg, { Circle, Rect, G, Text as SvgText } from 'react-native-svg';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, MONO, toneColor, cv, type Tone } from './theme';
import { Icons } from './icons';

/* ---------- Texto helpers ---------- */
export function Txt({ style, children, numberOfLines }: { style?: TextStyle | TextStyle[]; children: ReactNode; numberOfLines?: number }) {
  return <Text numberOfLines={numberOfLines} style={style}>{children}</Text>;
}

/* ---------- Badge ---------- */
export function Badge({ tone = 'neutral', dot, children, style }: { tone?: Tone; dot?: boolean; children: ReactNode; style?: ViewStyle }) {
  const [bg, fg] = toneColor(tone);
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 5, backgroundColor: bg, alignSelf: 'flex-start' }, style]}>
      {dot && <View style={{ width: 5, height: 5, borderRadius: 5, backgroundColor: fg }} />}
      <Text style={{ fontSize: 11, fontWeight: '500', color: fg }}>{children}</Text>
    </View>
  );
}

/* ---------- Card ---------- */
export function Card({ children, style, onPress }: { children: ReactNode; style?: ViewStyle | ViewStyle[]; onPress?: () => void }) {
  const base: ViewStyle = { backgroundColor: C.bg1, borderWidth: 1, borderColor: C.bd1, borderRadius: 10 };
  if (onPress) {
    return <Pressable onPress={onPress} style={({ pressed }) => [base, style as ViewStyle, pressed && { opacity: 0.7 }]}>{children}</Pressable>;
  }
  return <View style={[base, style]}>{children}</View>;
}

/* ---------- GradientCard (cards hero) ---------- */
export function GradientCard({ colors, locations, style, children }: { colors: [string, string, ...string[]]; locations?: [number, number, ...number[]]; style?: ViewStyle; children: ReactNode }) {
  return (
    <LinearGradient colors={colors} locations={locations} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[{ borderRadius: 10, borderWidth: 1, borderColor: C.bd1 }, style]}>
      {children}
    </LinearGradient>
  );
}

/* ---------- KPI ---------- */
export function KPI({ label, value, sub, tone = 'neutral', icon, trend }: { label: string; value: string; sub?: string; tone?: Tone; icon?: ReactNode; trend?: { dir: 'up' | 'down'; value: string } }) {
  const [bg, fg] = toneColor(tone);
  return (
    <Card style={{ padding: 13, flex: 1 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 6 }}>
        <Text style={{ fontSize: 10, color: C.fg3, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5 }}>{label}</Text>
        {icon && <View style={{ width: 22, height: 22, borderRadius: 6, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>{icon}</View>}
      </View>
      <Text style={{ fontFamily: MONO, fontSize: 21, fontWeight: '700', color: tone === 'neutral' ? C.fg0 : fg, letterSpacing: -0.4 }}>{value}</Text>
      {sub && (
        <View style={{ marginTop: 4, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          {trend && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 1 }}>
              {trend.dir === 'up' ? <Icons.arrowUp size={9} color={C.success} /> : <Icons.arrowDown size={9} color={C.danger} />}
              <Text style={{ color: trend.dir === 'up' ? C.success : C.danger, fontWeight: '500', fontSize: 10.5 }}>{trend.value}</Text>
            </View>
          )}
          <Text style={{ fontSize: 10.5, color: C.fg3 }}>{sub}</Text>
        </View>
      )}
    </Card>
  );
}

/* ---------- TopBar (header grande com safe-area) ---------- */
export function TopBar({ title, subtitle, leading, trailing, padBottom = 12 }: { title: string; subtitle?: string; leading?: ReactNode; trailing?: ReactNode; padBottom?: number }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: padBottom, backgroundColor: C.bg0 }}>
      {leading}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ fontSize: 18, fontWeight: '700', letterSpacing: -0.36, color: C.fg0 }}>{title}</Text>
        {subtitle && <Text numberOfLines={1} style={{ fontSize: 11.5, color: C.fg3, marginTop: 2 }}>{subtitle}</Text>}
      </View>
      {trailing}
    </View>
  );
}

/* ---------- IconBtn ---------- */
export function IconBtn({ children, onPress, badge, active }: { children: ReactNode; onPress?: () => void; badge?: string; active?: boolean }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [{
      width: 36, height: 36, borderRadius: 11,
      backgroundColor: active ? C.accentSoft : C.bg2,
      borderWidth: 1, borderColor: active ? 'transparent' : C.bd1,
      alignItems: 'center', justifyContent: 'center',
    }, pressed && { opacity: 0.7 }]}>
      {children}
      {badge && (
        <View style={{ position: 'absolute', top: -3, right: -3, minWidth: 16, height: 16, paddingHorizontal: 4, backgroundColor: C.danger, borderRadius: 16, borderWidth: 2, borderColor: C.bg0, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: '#fff', fontSize: 9.5, fontWeight: '700' }}>{badge}</Text>
        </View>
      )}
    </Pressable>
  );
}

/* ---------- Section ---------- */
export function Section({ title, action, children, style }: { title: string; action?: ReactNode; children: ReactNode; style?: ViewStyle }) {
  return (
    <View style={style}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 8 }}>
        <Text style={{ fontSize: 13, fontWeight: '600', color: C.fg1, letterSpacing: -0.13 }}>{title}</Text>
        {action}
      </View>
      {children}
    </View>
  );
}

/* ---------- ListRow ---------- */
export function ListRow({ icon, title, desc, right, tone = 'neutral', onPress, last }: { icon?: ReactNode; title: string; desc?: string; right?: ReactNode; tone?: Tone; onPress?: () => void; last?: boolean }) {
  const [bg, fg] = toneColor(tone);
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [{
      flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, paddingHorizontal: 14,
      borderBottomWidth: last ? 0 : 1, borderBottomColor: C.bd1,
    }, pressed && onPress && { backgroundColor: C.bg2 }]}>
      {icon !== undefined && <View style={{ width: 30, height: 30, borderRadius: 8, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>{icon}</View>}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ fontSize: 13.5, fontWeight: '500', color: C.fg0 }}>{title}</Text>
        {desc && <Text numberOfLines={1} style={{ fontSize: 11.5, color: C.fg3, marginTop: 1 }}>{desc}</Text>}
      </View>
      {right}
    </Pressable>
  );
}

/* ---------- Chip (filtros horizontais) ---------- */
export function Chips({ options, value, onChange }: { options: string[]; value: string; onChange: (v: string) => void }) {
  return (
    // flexGrow:0 impede o ScrollView horizontal de esticar na vertical dentro de um
    // container em coluna; alignItems:center evita que os chips estiquem (stretch).
    <View style={{ flexGrow: 0, flexShrink: 0 }}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 6, paddingHorizontal: 16, paddingBottom: 12, alignItems: 'center' }}
      >
        {options.map((f) => {
          const active = value === f;
          return (
            <Pressable
              key={f}
              onPress={() => onChange(f)}
              style={{ alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 99, backgroundColor: active ? C.accent : C.bg2, borderWidth: 1, borderColor: active ? C.accent : C.bd1 }}
            >
              <Text style={{ color: active ? '#fff' : C.fg1, fontSize: 12, fontWeight: '500' }}>{f}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

/* ---------- Donut (svg) ---------- */
export function Donut({ data, size = 120, thickness = 18 }: { data: { pct: number; color: string }[]; size?: number; thickness?: number }) {
  const r = size / 2 - thickness / 2 - 2;
  const cx = size / 2;
  const cy = size / 2;
  const circ = 2 * Math.PI * r;
  const total = data.reduce((a, b) => a + b.pct, 0) || 1;
  let offset = 0;
  return (
    <Svg width={size} height={size} style={{ transform: [{ rotate: '-90deg' }] }}>
      <Circle cx={cx} cy={cy} r={r} fill="none" stroke={C.bg2} strokeWidth={thickness} />
      {data.map((d, i) => {
        const len = (d.pct / total) * circ;
        const el = (
          <Circle key={i} cx={cx} cy={cy} r={r} fill="none" stroke={cv(d.color)} strokeWidth={thickness} strokeDasharray={`${Math.max(0, len - 2)} ${circ}`} strokeDashoffset={-offset} />
        );
        offset += len;
        return el;
      })}
    </Svg>
  );
}

/* ---------- Bars (svg, receitas vs despesas) ---------- */
export function Bars({ data, height = 100 }: { data: { m: string; rec: number; desp: number }[]; height?: number }) {
  const w = 320;
  const pad = 4;
  const max = Math.max(...data.flatMap((d) => [d.rec, d.desp]), 1);
  const groupW = (w - pad * 2) / (data.length || 1);
  const barW = groupW * 0.32;
  return (
    <Svg viewBox={`0 0 ${w} ${height + 18}`} width="100%" height={height + 18}>
      {data.map((d, i) => {
        const cx = pad + i * groupW + groupW / 2;
        const recH = (d.rec / max) * height * 0.9;
        const despH = (d.desp / max) * height * 0.9;
        return (
          <G key={i}>
            <Rect x={cx - barW - 1} y={height - recH} width={barW} height={recH} fill={C.success} rx={1.5} />
            <Rect x={cx + 1} y={height - despH} width={barW} height={despH} fill={C.danger} rx={1.5} />
            <SvgText x={cx} y={height + 12} fill={C.fg3} fontSize={9} textAnchor="middle">{d.m}</SvgText>
          </G>
        );
      })}
    </Svg>
  );
}

/* ---------- Empty / Loading ---------- */
export function Hint({ text }: { text: string }) {
  return <Text style={{ fontSize: 12, color: C.fg3, textAlign: 'center', paddingVertical: 32 }}>{text}</Text>;
}
