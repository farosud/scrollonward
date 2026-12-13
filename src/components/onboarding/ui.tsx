import React, { useEffect, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';

import { colors, fonts } from '@/src/theme/colors';

/** Spacing and shape tokens shared by every onboarding screen. */
export const ob = {
  gutter: 24,
  maxWidth: 560,
  radius: 18,
  heroInk: '#0d0b0a',
  placeholder: '#a8a295',
  dashed: '#d9d4c9',
  track: '#ece7dc',
} as const;

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/* ---------- motion ---------- */

/**
 * Fades and slides its children in once, on mount. Used for step transitions
 * and staggered reveals. Runs on the UI thread, on web and in Expo Go.
 */
export function Enter({
  children,
  dx = 0,
  dy = 0,
  delay = 0,
  duration = 380,
  style,
}: {
  children: React.ReactNode;
  dx?: number;
  dy?: number;
  delay?: number;
  duration?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const p = useSharedValue(0);

  useEffect(() => {
    p.set(withDelay(delay, withTiming(1, { duration, easing: Easing.out(Easing.cubic) })));
  }, [p, delay, duration]);

  const anim = useAnimatedStyle(() => {
    const v = p.get();
    return {
      opacity: v,
      transform: [{ translateX: (1 - v) * dx }, { translateY: (1 - v) * dy }],
    };
  });

  return <Animated.View style={[style, anim]}>{children}</Animated.View>;
}

/** A Pressable that dips slightly while held. */
export function PressableScale({
  children,
  onPress,
  disabled,
  style,
  to = 0.97,
  accessibilityLabel,
  accessibilityRole = 'button',
  selected,
  hitSlop,
}: {
  children: React.ReactNode;
  onPress?: () => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  to?: number;
  accessibilityLabel?: string;
  accessibilityRole?: 'button' | 'checkbox' | 'radio' | 'tab';
  selected?: boolean;
  hitSlop?: number;
}) {
  const s = useSharedValue(1);
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: s.get() }] }));

  return (
    <AnimatedPressable
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!disabled, selected }}
      disabled={disabled}
      hitSlop={hitSlop}
      onPress={onPress}
      onPressIn={() => s.set(withTiming(to, { duration: 90 }))}
      onPressOut={() => s.set(withTiming(1, { duration: 160 }))}
      style={[style, anim]}
    >
      {children}
    </AnimatedPressable>
  );
}

/* ---------- type ---------- */

export function Title({
  children,
  size = 32,
  align = 'center',
}: {
  children: React.ReactNode;
  size?: number;
  align?: 'center' | 'left';
}) {
  return (
    <Text
      accessibilityRole="header"
      style={[
        styles.title,
        { fontSize: size, lineHeight: Math.round(size * 1.16), textAlign: align },
      ]}
    >
      {children}
    </Text>
  );
}

/** Italic serif accent inside a Title. */
export function Em({ children }: { children: React.ReactNode }) {
  return <Text style={styles.em}>{children}</Text>;
}

export function Lede({
  children,
  align = 'center',
}: {
  children: React.ReactNode;
  align?: 'center' | 'left';
}) {
  return <Text style={[styles.lede, { textAlign: align }]}>{children}</Text>;
}

export function SectionLabel({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.sectionLabelWrap, style]}>
      <Text style={styles.sectionLabel}>{children}</Text>
    </View>
  );
}

export function Helper({
  children,
  center,
}: {
  children: React.ReactNode;
  center?: boolean;
}) {
  return <Text style={[styles.helper, center && { textAlign: 'center' }]}>{children}</Text>;
}

/** Serif heading for a block inside a step, with an optional note on the right. */
export function BlockHeading({ children, note }: { children: React.ReactNode; note?: string }) {
  return (
    <View style={styles.blockHeading}>
      <Text style={styles.blockHeadingText}>{children}</Text>
      {note ? <Text style={styles.blockHeadingNote}>{note}</Text> : null}
    </View>
  );
}

/* ---------- glyphs (drawn, so they look the same on every platform) ---------- */

export function CheckGlyph({ color = colors.white, size = 12 }: { color?: string; size?: number }) {
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <View
        style={{
          width: size * 0.42,
          height: size * 0.78,
          borderColor: color,
          borderRightWidth: Math.max(1.6, size * 0.16),
          borderBottomWidth: Math.max(1.6, size * 0.16),
          transform: [{ translateY: -size * 0.08 }, { rotate: '45deg' }],
        }}
      />
    </View>
  );
}

export function ChevronLeft({ color = colors.ink }: { color?: string }) {
  return (
    <View
      style={{
        width: 9,
        height: 9,
        borderColor: color,
        borderLeftWidth: 2,
        borderBottomWidth: 2,
        transform: [{ translateX: 2 }, { rotate: '45deg' }],
      }}
    />
  );
}

/* ---------- buttons ---------- */

export function PrimaryButton({
  label,
  onPress,
  disabled,
  tone = 'ink',
  size = 'lg',
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  /** `ink` on light screens, `light` on photo heroes. */
  tone?: 'ink' | 'light';
  /** `lg` is the pinned screen action, `md` an action inside the content. */
  size?: 'lg' | 'md';
}) {
  const light = tone === 'light';
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled}
      style={[
        styles.primary,
        size === 'md' && styles.primaryMd,
        light ? styles.primaryLight : styles.primaryInk,
        disabled && styles.disabled,
      ]}
    >
      <Text
        numberOfLines={1}
        style={[
          styles.primaryText,
          size === 'md' && { fontSize: 15.5 },
          { color: light ? colors.ink : colors.white },
        ]}
      >
        {label}
      </Text>
    </PressableScale>
  );
}

export function OutlineButton({
  label,
  onPress,
  disabled,
  done,
  style,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  /** Shows a check and a settled look, for "Added to your board". */
  done?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled}
      style={[styles.outline, disabled && styles.disabled, style]}
    >
      {done ? <CheckGlyph color={colors.ink} size={13} /> : null}
      <Text style={styles.outlineText}>{label}</Text>
    </PressableScale>
  );
}

export function TextButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      hitSlop={10}
      style={({ pressed }) => [styles.textBtn, pressed && { opacity: 0.6 }]}
    >
      <Text style={styles.textBtnText}>{label}</Text>
    </Pressable>
  );
}

/* ---------- choices ---------- */

export function SelectChip({
  label,
  on,
  onPress,
  multi,
}: {
  label: string;
  on?: boolean;
  onPress?: () => void;
  /** Multi-select chips read as checkboxes, single-select as radios. */
  multi?: boolean;
}) {
  return (
    <PressableScale
      onPress={onPress}
      to={0.95}
      accessibilityRole={multi ? 'checkbox' : 'radio'}
      accessibilityLabel={label}
      selected={!!on}
      style={[styles.chip, on ? styles.chipOn : styles.chipOff]}
    >
      {on ? <CheckGlyph size={12} /> : null}
      <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
    </PressableScale>
  );
}

export function ChipWrap({
  children,
  center,
  style,
}: {
  children: React.ReactNode;
  center?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.chipWrap, center && { justifyContent: 'center' }, style]}>
      {children}
    </View>
  );
}

/** Full-width single choice row with a radio mark. */
export function OptionRow({
  label,
  on,
  onPress,
}: {
  label: string;
  on: boolean;
  onPress: () => void;
}) {
  return (
    <PressableScale
      onPress={onPress}
      to={0.985}
      accessibilityRole="radio"
      accessibilityLabel={label}
      selected={on}
      style={[styles.option, on && styles.optionOn]}
    >
      <View style={[styles.radio, on && styles.radioOn]}>
        {on ? <View style={styles.radioDot} /> : null}
      </View>
      <Text style={[styles.optionText, on && { fontFamily: fonts.sansSemi }]}>{label}</Text>
    </PressableScale>
  );
}

/* ---------- surfaces and fields ---------- */

export function Card({
  children,
  style,
  tone = 'white',
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  tone?: 'white' | 'yellow';
}) {
  return (
    <View style={[styles.card, tone === 'yellow' && styles.cardYellow, style]}>{children}</View>
  );
}

export function InputField({ style, onFocus, onBlur, ...props }: TextInputProps) {
  const [focused, setFocused] = useState(false);
  return (
    <TextInput
      placeholderTextColor={ob.placeholder}
      selectionColor={colors.ink}
      {...props}
      onFocus={(e) => {
        setFocused(true);
        onFocus?.(e);
      }}
      onBlur={(e) => {
        setFocused(false);
        onBlur?.(e);
      }}
      style={[styles.input, focused && styles.inputFocused, style]}
    />
  );
}

/** Confirmation pill that drops in under the progress bar. */
export function OnboardingToast({ message, top }: { message: string; top: number }) {
  if (!message) return null;
  return (
    <View style={[styles.toastWrap, { top }]} pointerEvents="none">
      <Enter key={message} dy={-10} duration={260}>
        <View style={styles.toast}>
          <View style={styles.toastCheck}>
            <CheckGlyph color={colors.ink} size={10} />
          </View>
          <Text style={styles.toastText}>{message}</Text>
        </View>
      </Enter>
    </View>
  );
}

const styles = StyleSheet.create({
  title: {
    fontFamily: fonts.serif,
    letterSpacing: -0.4,
    color: colors.ink,
  },
  em: { fontFamily: fonts.serifItalic },
  lede: {
    fontFamily: fonts.sans,
    fontSize: 16,
    lineHeight: 24,
    color: colors.muted,
    marginTop: 10,
  },
  sectionLabelWrap: { marginTop: 28, marginBottom: 10 },
  sectionLabel: {
    fontFamily: fonts.sansSemi,
    fontSize: 12,
    letterSpacing: 1.3,
    color: colors.muted,
    textTransform: 'uppercase',
  },
  helper: {
    fontFamily: fonts.sans,
    fontSize: 13,
    lineHeight: 19,
    color: colors.muted,
    marginTop: 8,
  },
  blockHeading: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginTop: 32,
  },
  blockHeadingText: {
    fontFamily: fonts.serif,
    fontSize: 24,
    lineHeight: 30,
    letterSpacing: -0.2,
    color: colors.ink,
  },
  blockHeadingNote: { fontFamily: fonts.sans, fontSize: 13, color: colors.muted },

  primary: {
    width: '100%',
    height: 56,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  primaryMd: { height: 50 },
  primaryInk: { backgroundColor: colors.ink },
  primaryLight: { backgroundColor: colors.white },
  primaryText: { fontFamily: fonts.sansSemi, fontSize: 17, letterSpacing: -0.1 },
  disabled: { opacity: 0.32 },
  outline: {
    minHeight: 50,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.white,
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  outlineText: { fontFamily: fonts.sansSemi, fontSize: 15, color: colors.ink },
  textBtn: { alignSelf: 'center', paddingVertical: 6, paddingHorizontal: 12 },
  textBtnText: { fontFamily: fonts.sansMedium, fontSize: 15, color: colors.muted },

  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 999,
    borderWidth: 1.5,
  },
  chipOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  chipOff: { backgroundColor: colors.white, borderColor: colors.line },
  chipText: { fontFamily: fonts.sansMedium, fontSize: 15, color: colors.ink },
  chipTextOn: { color: colors.white },

  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 56,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: ob.radius,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.white,
  },
  optionOn: { borderColor: colors.ink },
  optionText: {
    flex: 1,
    fontFamily: fonts.sansMedium,
    fontSize: 15.5,
    lineHeight: 21,
    color: colors.ink,
  },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: '#cfc9bc',
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOn: { borderColor: colors.ink, borderWidth: 2 },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.ink },

  card: {
    backgroundColor: colors.white,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: ob.radius,
    padding: 16,
  },
  cardYellow: { backgroundColor: colors.softYellow, borderColor: '#f3e3ad' },
  input: {
    width: '100%',
    minHeight: 54,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: colors.line,
    paddingHorizontal: 16,
    fontSize: 17,
    backgroundColor: colors.white,
    color: colors.ink,
    fontFamily: fonts.sans,
  },
  inputFocused: { borderColor: colors.ink },

  toastWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 80,
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(20,20,20,0.94)',
    borderRadius: 999,
    paddingVertical: 10,
    paddingLeft: 10,
    paddingRight: 18,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  toastCheck: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.warm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toastText: { color: colors.white, fontSize: 14, fontFamily: fonts.sansMedium, flexShrink: 1 },
});
