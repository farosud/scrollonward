/** Which AI service the app runs on. The registry calls this once. */
import { createGeminiAiService, type AiClient } from './gemini';
import { createLocalAiService } from './local';
import type { AiGoalService } from './types';

/** EXPO_PUBLIC_AI_ENABLED: "1" or "true" turns AI on. Anything else, or nothing, is off. */
export function aiEnabled(flag: string | undefined): boolean {
  return ['1', 'true'].includes((flag ?? '').trim().toLowerCase());
}

/**
 * Gemini (through the Edge Function) when the flag is on and there is a
 * Supabase client; the local service otherwise. With the flag off `client` is
 * not even asked for: no client is built and nothing touches the network.
 */
export function createAiService(opts: { enabled: boolean; client: () => AiClient | null; local?: AiGoalService }): AiGoalService {
  const local = opts.local ?? createLocalAiService();
  if (!opts.enabled) return local;
  const client = opts.client();
  return client ? createGeminiAiService({ client, fallback: local }) : local;
}
