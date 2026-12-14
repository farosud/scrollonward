/**
 * Which model API the `ai` function talks to, decided by the secrets:
 *
 *   AI_PROVIDER=local        no model: every call answers 503 ai_unavailable
 *   AI_PROVIDER=gemini       Gemini, with GEMINI_API_KEY (the default)
 *   AI_PROVIDER=anthropic    Claude direct (Fable 5.2 by default), with ANTHROPIC_API_KEY
 *   AI_PROVIDER=openrouter   OpenRouter, with OPENROUTER_API_KEY (optional generic route)
 *   AI_PROVIDER unset        Gemini when GEMINI_API_KEY is set; otherwise the
 *                            one of Anthropic and OpenRouter whose key is set;
 *                            when both are set, Anthropic
 *
 * A provider whose key is missing is still the chosen one: the handler then
 * answers 503 ai_unavailable, exactly as before, and the app falls back to its
 * local guesser. A misspelt AI_PROVIDER never silently picks another one.
 * With no AI key at all the app never calls the function's model: its default
 * is the local guesser (EXPO_PUBLIC_AI_ENABLED off).
 */
export type AiProviderName = 'local' | 'gemini' | 'anthropic' | 'openrouter';

export type AiEnv = {
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  ANTHROPIC_API_KEY?: string;
  ANTHROPIC_MODEL?: string;
  OPENROUTER_API_KEY?: string;
  OPENROUTER_MODEL?: string;
  AI_PROVIDER?: string;
};

export type ProviderChoice =
  | { provider: 'local'; apiKey: ''; reason: string }
  | { provider: 'gemini'; apiKey: string; model?: string }
  | { provider: 'anthropic'; apiKey: string; model?: string }
  | { provider: 'openrouter'; apiKey: string; model?: string }
  | { provider: null; reason: string };

const NAMES: readonly AiProviderName[] = ['local', 'gemini', 'anthropic', 'openrouter'];
const clean = (value?: string) => (value ?? '').trim();

export function selectProvider(env: AiEnv): ProviderChoice {
  const wanted = clean(env.AI_PROVIDER).toLowerCase();
  const geminiKey = clean(env.GEMINI_API_KEY);
  const anthropicKey = clean(env.ANTHROPIC_API_KEY);
  const openrouterKey = clean(env.OPENROUTER_API_KEY);

  let provider: AiProviderName;
  if (wanted) {
    const found = NAMES.find((n) => n === wanted);
    if (!found) return { provider: null, reason: 'AI_PROVIDER is not local, gemini, anthropic or openrouter' };
    provider = found;
  } else if (geminiKey || (!anthropicKey && !openrouterKey)) provider = 'gemini';
  else provider = anthropicKey ? 'anthropic' : 'openrouter';

  switch (provider) {
    case 'local':
      return { provider, apiKey: '', reason: 'AI_PROVIDER is local' };
    case 'anthropic':
      return { provider, apiKey: anthropicKey, model: env.ANTHROPIC_MODEL };
    case 'openrouter':
      return { provider, apiKey: openrouterKey, model: env.OPENROUTER_MODEL };
    default:
      return { provider, apiKey: geminiKey, model: env.GEMINI_MODEL };
  }
}
