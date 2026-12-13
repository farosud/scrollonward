import { Tabs } from 'expo-router';
import React from 'react';
import { Text, View } from 'react-native';

import { colors, fonts } from '@/src/theme/colors';

function TabIcon({ label, focused, dark }: { label: string; focused: boolean; dark?: boolean }) {
  const color = focused
    ? dark
      ? colors.white
      : colors.ink
    : dark
      ? '#8a8a8a'
      : '#a09a8d';
  const glyph =
    label === 'Feed' ? '▣' : label === 'Explore' ? '▦' : label === 'Plan' ? '☰' : '◎';
  return (
    <View style={{ alignItems: 'center', gap: 2 }}>
      <Text style={{ color, fontSize: 18 }}>{glyph}</Text>
      <Text
        style={{
          color,
          fontSize: 11,
          fontFamily: fonts.sansSemi,
        }}
      >
        {label}
      </Text>
    </View>
  );
}

export default function TabLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarShowLabel: false,
        tabBarStyle: {
          height: 64,
          backgroundColor: colors.white,
          borderTopColor: colors.line,
          borderTopWidth: 1,
          paddingTop: 8,
        },
      }}
    >
      <Tabs.Screen
        name="feed"
        options={{
          title: 'Feed',
          tabBarStyle: {
            height: 64,
            backgroundColor: colors.feedBg,
            borderTopColor: '#222',
            borderTopWidth: 1,
            paddingTop: 8,
          },
          tabBarIcon: ({ focused }) => (
            <TabIcon label="Feed" focused={focused} dark />
          ),
        }}
      />
      <Tabs.Screen
        name="explore"
        options={{
          title: 'Explore',
          tabBarIcon: ({ focused }) => <TabIcon label="Explore" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="plan"
        options={{
          title: 'Plan',
          tabBarIcon: ({ focused }) => <TabIcon label="Plan" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          tabBarIcon: ({ focused }) => <TabIcon label="Profile" focused={focused} />,
        }}
      />
    </Tabs>
  );
}
