/**
 * PostHog behind `AnalyticsService`. NOT wired in: the registry uses the
 * console or the no-op adapter. This file does not import the SDK; it takes a
 * PostHog client as an argument and only knows the five calls it makes.
 *
 * To plug the real client in:
 *   1. Make a development build and `npx expo install posthog-react-native`
 *      (plus the peer packages its docs list for Expo).
 *   2. Set EXPO_PUBLIC_POSTHOG_KEY (the project API key, made to ship in the
 *      app) and EXPO_PUBLIC_POSTHOG_HOST (the EU or US ingestion host), and add
 *      both to `.env.example` as placeholders.
 *   3. Ask first: create the client opted OUT and call `optIn()` only after
 *      the user agrees (a consent row in onboarding or Profile):
 *        const client = new PostHog(key, { host, defaultOptIn: false });
 *   4. Turn autocapture off for anything that could carry what a person typed:
 *      no touch autocapture of text, no session replay of text inputs, no
 *      automatic screen capture (the root layout already sends `screen` with a
 *      name that has no ids). The catalogue in `events.ts` is the whole list
 *      of what may be sent.
 *   5. In `createDefaultServices()` (src/services/registry.ts), when the key is
 *      set, return `createPostHogAnalytics(client)` as `analytics`.
 *
 * Option names are PostHog's at the time of writing: check them against the
 * installed SDK version when wiring this in.
 */
import { sanitizeProps } from './sanitize';
import type { AnalyticsService } from './types';

/** The calls this adapter makes, as posthog-react-native's client has them. */
export interface PostHogLike {
  identify(distinctId?: string, properties?: Record<string, string | number | boolean>): unknown;
  capture(event: string, properties?: Record<string, string | number | boolean>): unknown;
  screen(name: string, properties?: Record<string, string | number | boolean>): unknown;
  reset(): unknown;
  flush(): unknown;
}

export function createPostHogAnalytics(client: PostHogLike): AnalyticsService {
  return {
    identify: (distinctId, traits) => void client.identify(distinctId, sanitizeProps(traits)),
    capture: (event, ...args) => void client.capture(event, sanitizeProps(args[0])),
    screen: (name, props) => void client.screen(name, sanitizeProps(props)),
    reset: () => void client.reset(),
    async flush() {
      await client.flush();
    },
  };
}
