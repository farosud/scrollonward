import React from 'react';
import { View } from 'react-native';

import { FutureYouCapture, FutureYouGrid } from '@/src/components/selfie/FutureYouViews';
import type { FutureYou } from '@/src/components/selfie/useFutureYou';

import { Em, Enter, Lede, Title } from '../ui';

/**
 * The optional selfie step. The flow itself (photos, consent, making the
 * pictures, failing kindly) is `useFutureYou`, owned by the onboarding flow so
 * its footer button and this body speak for the same state.
 */
export function SelfieStep({ fy }: { fy: FutureYou }) {
  const showResults = fy.status === 'ready';
  return (
    <View>
      <Title size={30}>
        Add your face to <Em>your 2027</Em>
      </Title>
      <Lede>Optional. We place you inside your goals, like dancing tango or in Paris.</Lede>
      {showResults ? (
        <Enter dy={14} style={{ marginTop: 22 }}>
          <FutureYouGrid fy={fy} />
        </Enter>
      ) : (
        <FutureYouCapture fy={fy} />
      )}
    </View>
  );
}
