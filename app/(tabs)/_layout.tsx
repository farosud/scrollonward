import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, fonts } from '@/src/theme/colors';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

type TabBarProps = Parameters<
  NonNullable<React.ComponentProps<typeof Tabs>['tabBar']>
>[0];

/** Height of the bar above the bottom safe area. The feed sizes its cards against this. */
const BAR_HEIGHT = 64;

const TABS: Record<string, { label: string; icon: IconName; iconOn: IconName }> = {
  feed: { label: 'Feed', icon: 'albums-outline', iconOn: 'albums' },
  explore: { label: 'Explore', icon: 'compass-outline', iconOn: 'compass' },
  plan: { label: 'Plan', icon: 'calendar-clear-outline', iconOn: 'calendar-clear' },
  profile: { label: 'Profile', icon: 'person-outline', iconOn: 'person' },
};

const palette = {
  light: {
    bar: colors.bg,
    line: colors.line,
    active: colors.ink,
    inactive: '#6f6b63',
    pill: 'rgba(20,20,20,0.08)',
    shadow: '0px -6px 24px rgba(20,20,20,0.06)',
  },
  dark: {
    bar: colors.feedBg,
    line: 'rgba(255,255,255,0.10)',
    active: colors.white,
    inactive: '#a3a3a3',
    pill: 'rgba(255,255,255,0.16)',
    shadow: '0px -6px 24px rgba(0,0,0,0.35)',
  },
} as const;

function AppTabBar({ state, emitter, navigateToTab, insets }: TabBarProps) {
  const focusedName = state.routes[state.index]?.name;
  // The feed is a dark, full-bleed scroll, so the bar goes dark with it.
  const tone = focusedName === 'feed' ? palette.dark : palette.light;
  const bottom = Math.max(insets.bottom, 0);

  return (
    <View
      style={[
        styles.bar,
        {
          height: BAR_HEIGHT + bottom,
          paddingBottom: bottom,
          paddingLeft: Math.max(insets.left, 8),
          paddingRight: Math.max(insets.right, 8),
          backgroundColor: tone.bar,
          borderTopColor: tone.line,
          boxShadow: tone.shadow,
        },
      ]}
    >
      <View accessibilityRole="tablist" style={styles.row}>
        {state.routes.map((route, index) => {
          const tab = TABS[route.name];
          if (!tab) return null;
          const focused = index === state.index;
          const color = focused ? tone.active : tone.inactive;

          const onPress = () => {
            const event = emitter.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });
            if (!focused && !event.defaultPrevented) navigateToTab(route.key);
          };

          return (
            <Pressable
              key={route.key}
              onPress={onPress}
              onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={`${tab.label} tab`}
              testID={`tab-${route.name}`}
              hitSlop={4}
              style={({ pressed }) => [styles.item, pressed && styles.itemPressed]}
            >
              <View
                style={[styles.pill, focused && { backgroundColor: tone.pill }]}
              >
                <Ionicons
                  name={focused ? tab.iconOn : tab.icon}
                  size={22}
                  color={color}
                />
              </View>
              <Text
                numberOfLines={1}
                allowFontScaling={false}
                style={[
                  styles.label,
                  { color, fontFamily: focused ? fonts.sansSemi : fonts.sansMedium },
                ]}
              >
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function TabLayout() {
  return (
    <Tabs
      tabBar={(props) => <AppTabBar {...props} />}
      screenOptions={{ headerShown: false }}
    >
      <Tabs.Screen name="feed" options={{ title: 'Feed' }} />
      <Tabs.Screen name="explore" options={{ title: 'Explore' }} />
      <Tabs.Screen name="plan" options={{ title: 'Plan' }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile' }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  bar: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  row: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
  },
  item: {
    flex: 1,
    height: BAR_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  itemPressed: { opacity: 0.6 },
  pill: {
    width: 60,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.1,
  },
});
