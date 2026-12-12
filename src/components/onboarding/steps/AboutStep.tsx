import React from 'react';
import { View } from 'react-native';

import { AGE_RANGES, CITY_PLACEHOLDER, LANGUAGES } from '@/src/data/onboarding';
import { useApp } from '@/src/state/AppContext';

import { ChipWrap, Helper, InputField, Lede, SectionLabel, SelectChip, Title } from '../ui';

export function AboutStep() {
  const app = useApp();

  return (
    <View>
      <Title>First, about you</Title>
      <Lede>So the tone, timing and local cards fit.</Lede>

      <SectionLabel>First name</SectionLabel>
      <InputField
        value={app.name}
        onChangeText={app.setName}
        placeholder="Your first name"
        autoCapitalize="words"
        autoCorrect={false}
        autoComplete="given-name"
        textContentType="givenName"
        returnKeyType="next"
        accessibilityLabel="First name"
      />

      <SectionLabel>City</SectionLabel>
      <InputField
        value={app.city}
        onChangeText={app.setCity}
        placeholder={CITY_PLACEHOLDER}
        autoCapitalize="words"
        autoCorrect={false}
        textContentType="addressCity"
        returnKeyType="done"
        maxLength={80}
        accessibilityLabel="City"
      />
      <Helper>Typed, not GPS. We only use it at city level, for classes and events near you.</Helper>

      <SectionLabel>Age range</SectionLabel>
      <ChipWrap>
        {AGE_RANGES.map((a) => (
          <SelectChip
            key={a}
            label={a}
            on={app.ageRange === a}
            onPress={() => app.setAgeRange(a)}
          />
        ))}
      </ChipWrap>

      <SectionLabel>Languages</SectionLabel>
      <ChipWrap>
        {LANGUAGES.map((l) => (
          <SelectChip
            key={l}
            multi
            label={l}
            on={app.languages.includes(l)}
            onPress={() => app.toggleLanguage(l)}
          />
        ))}
      </ChipWrap>
      <Helper>Pick every language you want lessons and cards in.</Helper>
    </View>
  );
}
