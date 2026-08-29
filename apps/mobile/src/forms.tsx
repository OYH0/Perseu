/** Primitivos de formulário mobile: bottom sheet + inputs + select. */
import { useState, type ReactNode } from 'react';
import { Modal, View, Text, TextInput, Pressable, ScrollView, ActivityIndicator, type KeyboardTypeOptions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C } from './theme';
import { Icons } from './icons';

/** Bottom sheet modal com cabeçalho, corpo rolável e rodapé (cancelar/salvar). */
export function FormSheet({
  open, onClose, title, subtitle, children, onSubmit, submitting, submitLabel = 'Salvar', erro,
}: {
  open: boolean; onClose: () => void; title: string; subtitle?: string;
  children: ReactNode; onSubmit: () => void; submitting?: boolean; submitLabel?: string; erro?: string | null;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={open} animationType="slide" transparent onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.55)' }}>
        <Pressable style={{ flex: 1 }} onPress={onClose} />
        <View style={{ backgroundColor: C.bg1, borderTopLeftRadius: 20, borderTopRightRadius: 20, borderWidth: 1, borderColor: C.bd2, maxHeight: '88%', paddingBottom: Math.max(insets.bottom, 12) }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', padding: 16, borderBottomWidth: 1, borderBottomColor: C.bd1 }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 16, fontWeight: '700', color: C.fg0 }}>{title}</Text>
              {subtitle && <Text style={{ fontSize: 13, color: C.fg3, marginTop: 2 }}>{subtitle}</Text>}
            </View>
            <Pressable onPress={onClose} hitSlop={10} style={{ width: 32, height: 32, borderRadius: 9, backgroundColor: C.bg2, alignItems: 'center', justifyContent: 'center' }}>
              <Icons.x size={15} color={C.fg1} />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }} keyboardShouldPersistTaps="handled">
            {children}
            {erro && (
              <View style={{ backgroundColor: C.dangerSoft, borderRadius: 8, padding: 10 }}>
                <Text style={{ color: C.danger, fontSize: 14 }}>{erro}</Text>
              </View>
            )}
          </ScrollView>

          <View style={{ flexDirection: 'row', gap: 10, padding: 16, borderTopWidth: 1, borderTopColor: C.bd1 }}>
            <Pressable onPress={onClose} disabled={submitting} style={({ pressed }) => [{ flex: 1, paddingVertical: 13, borderRadius: 11, borderWidth: 1, borderColor: C.bd2, alignItems: 'center' }, pressed && { opacity: 0.7 }]}>
              <Text style={{ color: C.fg1, fontSize: 15, fontWeight: '500' }}>Cancelar</Text>
            </Pressable>
            <Pressable onPress={onSubmit} disabled={submitting} style={({ pressed }) => [{ flex: 1.4, paddingVertical: 13, borderRadius: 11, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 }, pressed && { opacity: 0.85 }, submitting && { opacity: 0.7 }]}>
              {submitting && <ActivityIndicator color="#fff" size="small" />}
              <Text style={{ color: '#fff', fontSize: 15, fontWeight: '600' }}>{submitting ? 'Salvando…' : submitLabel}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

/* ---------- ActionSheet: menu de ações em bottom sheet ---------- */
export type ActionTone = 'neutral' | 'danger' | 'success' | 'warning' | 'accent' | 'info';

export interface ActionItem {
  label: string;
  desc?: string;
  icon?: ReactNode;
  tone?: ActionTone;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
}

function toneColor(t: ActionTone): string {
  return t === 'danger' ? C.danger : t === 'success' ? C.success : t === 'warning' ? C.warning
    : t === 'info' ? C.info : t === 'accent' ? C.accent : C.fg1;
}
function toneSoft(t: ActionTone): string {
  return t === 'danger' ? C.dangerSoft : t === 'success' ? C.successSoft : t === 'warning' ? C.warningSoft
    : t === 'info' ? C.infoSoft : t === 'accent' ? C.accentSoft : C.bg2;
}

export function ActionSheet({
  open, onClose, title, subtitle, actions,
}: {
  open: boolean; onClose: () => void; title: string; subtitle?: string; actions: ActionItem[];
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={open} animationType="slide" transparent onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.55)' }}>
        <Pressable style={{ flex: 1 }} onPress={onClose} />
        <View style={{ backgroundColor: C.bg1, borderTopLeftRadius: 20, borderTopRightRadius: 20, borderWidth: 1, borderColor: C.bd2, paddingBottom: Math.max(insets.bottom, 12) }}>
          <View style={{ padding: 16, borderBottomWidth: 1, borderBottomColor: C.bd1, flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 16, fontWeight: '700', color: C.fg0 }}>{title}</Text>
              {subtitle && <Text numberOfLines={1} style={{ fontSize: 13, color: C.fg3, marginTop: 2 }}>{subtitle}</Text>}
            </View>
            <Pressable onPress={onClose} hitSlop={10} style={{ width: 32, height: 32, borderRadius: 9, backgroundColor: C.bg2, alignItems: 'center', justifyContent: 'center' }}>
              <Icons.x size={15} color={C.fg1} />
            </Pressable>
          </View>
          <View style={{ padding: 12, gap: 8 }}>
            {actions.map((a) => {
              const cor = toneColor(a.tone ?? 'neutral');
              return (
                <Pressable
                  key={a.label}
                  onPress={a.onPress}
                  disabled={a.disabled || a.loading}
                  style={({ pressed }) => [
                    { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: C.bd1, backgroundColor: C.bg2 },
                    pressed && { opacity: 0.7 },
                    (a.disabled || a.loading) && { opacity: 0.45 },
                  ]}
                >
                  {a.icon && (
                    <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: toneSoft(a.tone ?? 'neutral'), alignItems: 'center', justifyContent: 'center' }}>
                      {a.loading ? <ActivityIndicator size="small" color={cor} /> : a.icon}
                    </View>
                  )}
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 15, fontWeight: '600', color: a.tone === 'danger' ? C.danger : C.fg0 }}>{a.label}</Text>
                    {a.desc && <Text style={{ fontSize: 13, color: C.fg3, marginTop: 1 }}>{a.desc}</Text>}
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>
    </Modal>
  );
}

export function LabeledInput({
  label, value, onChangeText, placeholder, keyboardType, multiline, autoFocus, secureTextEntry,
}: {
  label: string; value: string; onChangeText: (v: string) => void; placeholder?: string;
  keyboardType?: KeyboardTypeOptions; multiline?: boolean; autoFocus?: boolean;
  /** Campo de senha (troca de senha em Configurações). */
  secureTextEntry?: boolean;
}) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={labelStyle}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={C.fg4}
        keyboardType={keyboardType}
        multiline={multiline}
        autoFocus={autoFocus}
        secureTextEntry={secureTextEntry}
        autoCapitalize={secureTextEntry ? 'none' : undefined}
        style={[fieldStyle, multiline && { minHeight: 64, textAlignVertical: 'top' }]}
      />
    </View>
  );
}

/** Select que abre uma folha com a lista de opções. */
export function SelectField({
  label, value, options, onChange, placeholder = 'Selecionar',
}: {
  label: string; value: string; options: string[]; onChange: (v: string) => void; placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <Text style={labelStyle}>{label}</Text>
      <Pressable onPress={() => options.length > 0 && setOpen(true)} style={[fieldStyle, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}>
        <Text style={{ color: value ? C.fg0 : C.fg4, fontSize: 16 }}>{value || placeholder}</Text>
        <Icons.chevDown size={16} color={C.fg3} />
      </Pressable>

      <Modal visible={open} animationType="fade" transparent onRequestClose={() => setOpen(false)}>
        <Pressable onPress={() => setOpen(false)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', padding: 28 }}>
          <View style={{ backgroundColor: C.bg1, borderRadius: 16, borderWidth: 1, borderColor: C.bd2, maxHeight: '70%', overflow: 'hidden' }}>
            <Text style={{ fontSize: 15, fontWeight: '600', color: C.fg1, padding: 14, borderBottomWidth: 1, borderBottomColor: C.bd1 }}>{label}</Text>
            <ScrollView>
              {options.map((opt) => {
                const sel = opt === value;
                return (
                  <Pressable key={opt} onPress={() => { onChange(opt); setOpen(false); }} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 13, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: C.bd1 }, pressed && { backgroundColor: C.bg2 }]}>
                    <Text style={{ color: sel ? C.accent : C.fg0, fontSize: 15, fontWeight: sel ? '600' : '400' }}>{opt}</Text>
                    {sel && <Icons.check size={16} color={C.accent} />}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

const labelStyle = { fontSize: 13, color: C.fg3, fontWeight: '600' as const, textTransform: 'uppercase' as const, letterSpacing: 0.5 };
const fieldStyle = { backgroundColor: C.bg2, borderWidth: 1, borderColor: C.bd1, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, color: C.fg0 } as const;
