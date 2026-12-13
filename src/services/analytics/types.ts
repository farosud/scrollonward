/**
 * Product analytics, shaped like PostHog (posthog-react-native) but ours.
 * Adapters: console (development), no-op (the production default: sends
 * nothing) and memory (tests), all in `adapters.ts`, and `posthog.ts` (the
 * real client, not wired in). Screens do not call this directly: they call
 * `track` in `track.ts`.
 */
import type { AnalyticsTraits, CaptureArgs, EventName, FlatProps } from './events';

export interface AnalyticsService {
  /** Ties what follows to one anonymous id. Traits are coarse buckets only. */
  identify(distinctId: string, traits?: AnalyticsTraits): void;
  capture<E extends EventName>(event: E, ...args: CaptureArgs<E>): void;
  screen(name: string, props?: FlatProps): void;
  /** Forgets the identity (Reset demo, sign out). */
  reset(): void;
  flush?(): Promise<void> | void;
}

export type { AnalyticsTraits, CaptureArgs, EventName, FlatProps };
