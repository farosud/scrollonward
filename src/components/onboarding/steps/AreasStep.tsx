import React from 'react';
import { View } from 'react-native';

import { LIFE_AREAS } from '@/src/data/goals';
import { useApp } from '@/src/state/AppContext';

import { ChipWrap, Em, Lede, SelectChip, Title } from '../ui';

export function AreasStep() {
  const app = useApp();

  return (
    <View style={{ paddingTop: 16 }}>
      <Title>
        Which parts of life matter most in <Em>2027</Em>?
      </Title>
      <Lede>Pick 3 to 6.</Lede>
      <ChipWrap center style={{ marginTop: 32, gap: 10 }}>
        {LIFE_AREAS.map((a) => (
          <SelectChip
            key={a}
            multi
            label={a}
            on={app.areas.includes(a)}
            onPress={() => app.toggleArea(a)}
          />
        ))}
      </ChipWrap>
    </View>
  );
}
