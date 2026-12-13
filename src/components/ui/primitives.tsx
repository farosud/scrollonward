import React from 'react';
import {
  Pressable,
  StyleSheet,
  Switch as RNSwitch,
  Text,
  TextInput,
  View,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';

import { colors, fonts } from '@/src/theme/colors';

export function H1({
  children,
  size = 31,
}: {
  children: React.ReactNode;
  size?: number;
}) {
  return <Text style={[styles.h1, { fontSize: size }]}>{children}</Text>;
}

export function Sub({ children }: { children: React.ReactNode }) {
  return <Text style={styles.sub}>{children}</Text>;
}

export function Em({ children }: { children: React.ReactNode }) {
  return <Text style={styles.em}>{children}</Text>;
}

export function Chip({
  label,
  on,
  onPress,
}: {
  label: string;
  on?: boolean;
  onPress?: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.chip, on ? styles.chipOn : styles.chipOff]}
    >
      {on ? <Text style={styles.chipCheck}>✓ </Text> : null}
      <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

export function Btn({
  label,
  onPress,
  ghost,
  disabled,
  dark,
}: {
  label: string;
  onPress: () => void;
  ghost?: boolean;
  disabled?: boolean;
  dark?: boolean;
}) {
  const bg = ghost ? 'transparent' : dark ? colors.white : colors.ink;
  const fg = ghost ? (dark ? colors.white : colors.ink) : dark ? colors.ink : colors.white;
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.btn,
        {
          backgroundColor: bg,
          borderWidth: ghost ? 1.5 : 0,
          borderColor: dark ? 'rgba(255,255,255,0.5)' : '#d9d4c9',
          opacity: disabled ? 0.35 : 1,
        },
      ]}
    >
      <Text style={[styles.btnText, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

export function SoftSwitch({
  value,
  onValueChange,
}: {
  value: boolean;
  onValueChange: (v: boolean) => void;
}) {
  return (
    <RNSwitch
      value={value}
      onValueChange={onValueChange}
      trackColor={{ false: '#d9d4c9', true: colors.ink }}
      thumbColor={colors.white}
    />
  );
}

export function Field(props: TextInputProps) {
  return (
    <TextInput
      placeholderTextColor="#a09a8d"
      {...props}
      style={[styles.field, props.style]}
    />
  );
}

export function CardBox({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: ViewStyle;
}) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Label({ children }: { children: React.ReactNode }) {
  return <Text style={styles.label}>{children}</Text>;
}

/** `bottom` moves it off the default spot, for a screen with something tall pinned to its bottom edge. */
export function Toast({ message, bottom }: { message: string; bottom?: number }) {
  if (!message) return null;
  return (
    <View style={[styles.toast, bottom !== undefined && { bottom }]} pointerEvents="none">
      <Text style={styles.toastText}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  h1: {
    fontFamily: fonts.serif,
    lineHeight: 36,
    letterSpacing: -0.2,
    fontWeight: '500',
    textAlign: 'center',
    color: colors.ink,
  },
  sub: {
    fontFamily: fonts.sans,
    fontSize: 15,
    color: colors.muted,
    textAlign: 'center',
    marginTop: 10,
    lineHeight: 22,
  },
  em: {
    fontFamily: fonts.serifItalic,
    fontStyle: 'italic',
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 40,
    paddingHorizontal: 15,
    borderRadius: 999,
    borderWidth: 1.5,
  },
  chipOn: {
    backgroundColor: colors.ink,
    borderColor: colors.ink,
  },
  chipOff: {
    backgroundColor: colors.white,
    borderColor: colors.line,
  },
  chipText: {
    fontFamily: fonts.sansMedium,
    fontSize: 15,
    color: colors.ink,
  },
  chipTextOn: {
    color: colors.white,
  },
  chipCheck: {
    color: colors.white,
    fontSize: 14,
    fontFamily: fonts.sansBold,
  },
  btn: {
    width: '100%',
    height: 54,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnText: {
    fontFamily: fonts.sansSemi,
    fontSize: 17,
  },
  field: {
    width: '100%',
    height: 52,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: colors.line,
    paddingHorizontal: 16,
    fontSize: 17,
    marginTop: 8,
    backgroundColor: colors.white,
    color: colors.ink,
    fontFamily: fonts.sans,
  },
  card: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 16,
    padding: 14,
  },
  label: {
    marginTop: 22,
    fontSize: 13,
    fontFamily: fonts.sansSemi,
    color: colors.muted,
    letterSpacing: 0.4,
  },
  toast: {
    position: 'absolute',
    left: 20,
    right: 20,
    bottom: 100,
    zIndex: 80,
    // Solid: the words of the screen underneath must not read through the message.
    backgroundColor: colors.ink,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  toastText: {
    color: colors.white,
    fontSize: 14,
    textAlign: 'center',
    fontFamily: fonts.sans,
  },
});
