import Feather from '@expo/vector-icons/Feather';
import * as Haptics from 'expo-haptics';
import { type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View, type TextInputProps, type TextStyle, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Rect } from 'react-native-svg';
import { formatInr } from '../../shared/money';
import { fonts, usePalette } from './theme';

export function Logo({ size = 64 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Rect width="64" height="64" rx="18" fill="#1E8F74" />
      <Rect x="17" y="14" width="30" height="38" rx="5" fill="#0F2326" />
      <Path d="M17 34h30v13a5 5 0 01-5 5H22a5 5 0 01-5-5z" fill="#FFFFFF" />
      <Path d="M24 34c0 6 16 6 16 0" fill="none" stroke="#0F2326" strokeWidth="3" />
    </Svg>
  );
}

export function Screen({ children, action, onRefresh, loading = false }: { children: ReactNode; action?: ReactNode; onRefresh?: ReactNode; loading?: boolean }) {
  const colors = usePalette();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingTop: insets.top + 12, paddingBottom: 24, gap: 16 }} keyboardShouldPersistTaps="handled">
        {loading ? (
          <View accessibilityLabel="Loading" style={{ paddingVertical: 48, alignItems: 'center' }}>
            <ActivityIndicator size="large" color={colors.accent} />
          </View>
        ) : null}
        {children}
      </ScrollView>
      {action ? (
        <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8, backgroundColor: colors.background }}>
          {action}
          {onRefresh}
        </View>
      ) : null}
    </View>
  );
}

export function MainButton({ label, onPress, busy = false, disabled = false }: { label: string; onPress: () => void; busy?: boolean; disabled?: boolean }) {
  const colors = usePalette();
  const off = busy || disabled;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={off}
      onPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
        onPress();
      }}
      style={({ pressed }) => ({
        height: 52,
        borderRadius: 16,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.accent,
        opacity: off ? 0.5 : pressed ? 0.85 : 1,
      })}
    >
      {busy ? <ActivityIndicator color={colors.onAccent} /> : <Text style={{ color: colors.onAccent, fontFamily: fonts.label, fontSize: 17 }}>{label}</Text>}
    </Pressable>
  );
}

export function QuietButton({ label, onPress }: { label: string; onPress: () => void }) {
  const colors = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({
        height: 52,
        borderRadius: 16,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.surface,
        borderWidth: 1,
        borderColor: colors.line,
        opacity: pressed ? 0.85 : 1,
      })}
    >
      <Text style={{ color: colors.ink, fontFamily: fonts.label, fontSize: 17 }}>{label}</Text>
    </Pressable>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const colors = usePalette();
  return <View style={[{ backgroundColor: colors.surface, borderRadius: 20, padding: 16, gap: 8 }, style]}>{children}</View>;
}

export function H1({ children }: { children: ReactNode }) {
  const colors = usePalette();
  return <Text style={{ color: colors.ink, fontFamily: fonts.heading, fontSize: 28 }}>{children}</Text>;
}

export function Body({ children, style }: { children: ReactNode; style?: TextStyle }) {
  const colors = usePalette();
  return <Text style={[{ color: colors.ink, fontFamily: fonts.body, fontSize: 16, lineHeight: 22 }, style]}>{children}</Text>;
}

export function Muted({ children }: { children: ReactNode }) {
  const colors = usePalette();
  return <Text style={{ color: colors.muted, fontFamily: fonts.body, fontSize: 14, lineHeight: 20 }}>{children}</Text>;
}

export function Amount({ value, size = 36 }: { value: number | string; size?: number }) {
  const colors = usePalette();
  const text = typeof value === 'number' ? formatInr(value) : value;
  return <Text style={{ color: colors.ink, fontFamily: fonts.heading, fontSize: size, fontVariant: ['tabular-nums'] }}>{text}</Text>;
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  const colors = usePalette();
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ color: colors.muted, fontFamily: fonts.label, fontSize: 13 }}>{label}</Text>
      <TextInput
        placeholderTextColor={colors.muted}
        accessibilityLabel={label}
        {...props}
        style={{
          backgroundColor: colors.raised,
          borderRadius: 16,
          paddingHorizontal: 16,
          height: 52,
          color: colors.ink,
          fontFamily: fonts.body,
          fontSize: 16,
        }}
      />
    </View>
  );
}

export function Pills({ options, value, onChange }: { options: { id: string; label: string }[]; value: string; onChange: (id: string) => void }) {
  const colors = usePalette();
  return (
    <View style={{ flexDirection: 'row', backgroundColor: colors.raised, borderRadius: 999, padding: 4, gap: 4 }}>
      {options.map((option) => {
        const on = option.id === value;
        return (
          <Pressable key={option.id} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => onChange(option.id)} style={{ flex: 1, borderRadius: 999, paddingVertical: 8, alignItems: 'center', backgroundColor: on ? colors.surface : 'transparent' }}>
            <Text style={{ color: colors.ink, fontFamily: fonts.label, fontSize: 14 }}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function SplitBar({ segments, mark, showMark }: { segments: { amount: number; color: string; missing?: boolean }[]; mark?: number; showMark?: boolean }) {
  const colors = usePalette();
  const total = segments.reduce((sum, segment) => sum + segment.amount, 0);
  const scale = Math.max(total, mark ?? 0, 1) * 1.12;
  return (
    <View style={{ height: 14, borderRadius: 7, backgroundColor: colors.raised, overflow: 'hidden', flexDirection: 'row' }}>
      {segments.map((segment, index) => (
        <View key={index} style={{ width: `${(segment.amount / scale) * 100}%`, backgroundColor: segment.missing ? colors.line : segment.color, opacity: segment.missing ? 0.7 : 1 }} />
      ))}
      {showMark && mark ? <View style={{ position: 'absolute', left: `${(mark / scale) * 100}%`, top: 0, bottom: 0, width: 2, backgroundColor: colors.ink }} /> : null}
    </View>
  );
}

export { Feather, formatInr };
