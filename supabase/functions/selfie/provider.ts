/**
 * The choice of image provider by the IMAGE_PROVIDER secret. Every adapter takes
 * the same input (a prompt and the reference photos), returns one image's bytes,
 * and has its whole wire format in one file with an injected `fetch`. A new
 * provider is a new file and one line here.
 */
import type { ImageProvider } from './common.ts';
import { createFal } from './fal.ts';
import { createGemini } from './gemini.ts';
import { createOpenAi } from './openai.ts';
import { createOpenRouter } from './openrouter.ts';
import { createReplicate } from './replicate.ts';

export type { ImageProvider } from './common.ts';

export const PROVIDERS = ['openai', 'gemini', 'replicate', 'fal', 'openrouter'] as const;
export type ProviderId = (typeof PROVIDERS)[number];

const FACTORIES: Record<ProviderId, () => ImageProvider> = { openai: createOpenAi, gemini: createGemini, replicate: createReplicate, fal: createFal, openrouter: createOpenRouter };

/** The adapter for an IMAGE_PROVIDER value, or null when it is empty or unknown. */
export function createProvider(id: string | undefined): ImageProvider | null {
  const wanted = (id ?? '').trim().toLowerCase();
  const found = PROVIDERS.find((p) => p === wanted);
  return found ? FACTORIES[found]() : null;
}
