/**
 * Which selfie service the app runs on. The registry calls this once.
 */
import { createRemoteSelfie, type SelfieClient } from './remote';
import { pickPhotos, type PhotoPicker } from './picker';
import { createMockSelfie, type SelfieScenario } from './mock';
import type { SelfieService } from './types';

/** EXPO_PUBLIC_SELFIE_REMOTE: "1" or "true" turns the remote service on. Anything else, or nothing, is off. */
export function selfieRemoteEnabled(flag: string | undefined): boolean {
  return ['1', 'true'].includes((flag ?? '').trim().toLowerCase());
}

/**
 * The remote service (Edge Function plus private bucket) when the flag is on and
 * there is a Supabase client; the mock otherwise. With the flag off `client` is
 * not even asked for: no client is built and nothing touches the network.
 */
export function createSelfieService(opts: {
  remote: boolean;
  scenario: SelfieScenario;
  client: () => SelfieClient | null;
  pick?: PhotoPicker;
  onFallback?: (reason: string) => void;
}): SelfieService {
  const mock = createMockSelfie({ scenario: opts.scenario });
  if (!opts.remote) return mock;
  if (!opts.client()) return mock;
  return createRemoteSelfie({ client: opts.client, fallback: mock, pick: opts.pick ?? pickPhotos, onFallback: opts.onFallback });
}
