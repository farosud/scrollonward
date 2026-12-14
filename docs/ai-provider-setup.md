# AI provider setup (Gemini, Anthropic/Fable, OpenRouter)

How to choose which model the \`ai\` Edge Function uses for goal chips, feed text
and tips, and how to use OpenRouter for the "future you" selfie pictures.
Nothing here is deployed: the functions stay off until you say yes to deploying.

**No key ever goes in this file, the repo, the Expo app (nothing \`EXPO_PUBLIC_\`),
chat or tickets.** Every command below reads the key from a hidden prompt into a
shell variable, so it never lands in your shell history either.

## Which provider does what

| Job | Function | Provider | Default model | Secret with the key |
|---|---|---|---|---|
| Goal chips, feed text, tips | \`ai\` | Gemini (default) | \`gemini-3.8-flash\` | \`GEMINI_API_KEY\` |
| Goal chips, feed text, tips | \`ai\` | **Anthropic, direct: the Fable route** | \`claude-fable-5-2\` | \`ANTHROPIC_API_KEY\` |
| Goal chips, feed text, tips | \`ai\` | OpenRouter (optional, generic) | \`google/gemini-3.8-flash\` | \`OPENROUTER_API_KEY\` |
| Future-you selfie | \`selfie\` | OpenRouter images | \`openai/gpt-5.4-image-2\` | \`IMAGE_API_KEY\`, or \`OPENROUTER_API_KEY\` |

Model IDs checked on 2026-12-14: \`claude-fable-5-2\` is the Claude API ID on
platform.claude.com/docs/en/models/overview; \`google/gemini-3.8-flash\` and
\`openai/gpt-5.4-image-2\` are listed on https://openrouter.ai/api/v1/models.

### Cost, roughly (list prices on 2026-12-14)

| Model | Input / 1M tokens | Output / 1M tokens |
|---|---|---|
| Anthropic \`claude-fable-5-2\` | $8 | $40 |
| OpenRouter \`google/gemini-3.8-flash\` | $0.83 | $4.13 |
| OpenRouter \`openai/gpt-5.4-image-2\` | $8 | $15, plus $30 per 1M image-output tokens |

Fable costs about ten times as much per token as Gemini 3.8 Flash, and it also
spends thinking tokens. The cheap default stays Gemini Flash unless you pick otherwise.

### The switch: \`AI_PROVIDER\`

\`AI_PROVIDER\` is a secret of the \`ai\` function: \`local\`, \`gemini\`, \`anthropic\` or \`openrouter\`.

| \`AI_PROVIDER\` | What happens |
|---|---|
| unset | Gemini if \`GEMINI_API_KEY\` is set. If it isn't, the one of Anthropic and OpenRouter whose key is set (Anthropic if both are). |
| \`gemini\` | Gemini, with \`GEMINI_API_KEY\`. |
| \`anthropic\` | Claude Fable 5.2 direct, with \`ANTHROPIC_API_KEY\`. |
| \`openrouter\` | OpenRouter, with \`OPENROUTER_API_KEY\`. |
| \`local\` | No model: every call answers \`503 ai_unavailable\`. |

If the chosen provider's key is missing or refused, the function answers
\`503 ai_unavailable\` and the app quietly uses its local guesser and mock copy.
The app itself only calls the function when \`EXPO_PUBLIC_AI_ENABLED=1\`; with no
keys, the default stays the local guesser. Per-user rate limits are the same for
every provider.

## 1. Anthropic: Claude Fable 5.2 (direct)

**The key is required and is not set yet.** A Claude Pro/Max subscription does
**not** include API access: the API key comes from
[console.anthropic.com](https://console.anthropic.com) and is billed separately,
per token.

In your own terminal, from the repo root, with the Supabase CLI logged in:

\`\`\`bash
read -rs -p "Anthropic API key: " ANTHROPIC_API_KEY; echo
supabase secrets set "ANTHROPIC_API_KEY=$ANTHROPIC_API_KEY" AI_PROVIDER=anthropic --project-ref ljncdncfdmbsyoemhslp
unset ANTHROPIC_API_KEY
\`\`\`

Optional, to use another Claude model:

\`\`\`bash
supabase secrets set ANTHROPIC_MODEL=claude-fable-5-2 --project-ref ljncdncfdmbsyoemhslp
\`\`\`

Check the key (free: it lists models and sends no prompt):

\`\`\`bash
read -rs -p "Anthropic API key: " ANTHROPIC_API_KEY; echo; curl -sS https://api.anthropic.com/v1/models -H "x-api-key: $ANTHROPIC_API_KEY" -H "anthropic-version: 2023-06-01" | head -c 600; echo; unset ANTHROPIC_API_KEY
\`\`\`

A good key returns a JSON list with \`"id": "claude-fable-5-2"\` in it; a bad one returns \`"type": "authentication_error"\`.

## 2. OpenRouter for text (optional)

\`\`\`bash
read -rs -p "OpenRouter API key: " OPENROUTER_API_KEY; echo
supabase secrets set "OPENROUTER_API_KEY=$OPENROUTER_API_KEY" AI_PROVIDER=openrouter --project-ref ljncdncfdmbsyoemhslp
unset OPENROUTER_API_KEY
\`\`\`

Optional model override (the default is \`google/gemini-3.8-flash\`):

\`\`\`bash
supabase secrets set OPENROUTER_MODEL=google/gemini-3.5-flash-lite --project-ref ljncdncfdmbsyoemhslp
\`\`\`

Fable is **not** routed through OpenRouter: use the Anthropic section above.

Check the key (free):

\`\`\`bash
read -rs -p "OpenRouter API key: " OPENROUTER_API_KEY; echo; curl -sS https://openrouter.ai/api/v1/key -H "Authorization: Bearer $OPENROUTER_API_KEY"; echo; unset OPENROUTER_API_KEY
\`\`\`

A good key returns JSON with a \`"data"\` object (label, usage, limit); a bad one returns \`401\`.

## 3. OpenRouter for the selfie pictures

\`\`\`bash
supabase secrets set IMAGE_PROVIDER=openrouter --project-ref ljncdncfdmbsyoemhslp
\`\`\`

If \`OPENROUTER_API_KEY\` is already set (section 2), the \`selfie\` function reuses
it. Otherwise give it its own key as \`IMAGE_API_KEY\`:

\`\`\`bash
read -rs -p "OpenRouter API key: " IMAGE_API_KEY; echo
supabase secrets set "IMAGE_API_KEY=$IMAGE_API_KEY" --project-ref ljncdncfdmbsyoemhslp
unset IMAGE_API_KEY
\`\`\`

Optional: \`supabase secrets set IMAGE_MODEL=<openrouter-image-model> --project-ref ljncdncfdmbsyoemhslp\`.
Without a provider and key, the app keeps its bundled sample pictures.

## 4. Local runs

\`supabase functions serve\` reads \`supabase/functions/.env\`, which git ignores
(\`.gitignore\` has \`.env\`). Create it yourself, paste the key after the \`=\`, and
never commit it:

\`\`\`bash
cd supabase/functions
touch .env && chmod 600 .env
# then edit .env and add, one per line:
#   AI_PROVIDER=anthropic
#   ANTHROPIC_API_KEY=<paste here, only in this file>
supabase functions serve ai --env-file .env
\`\`\`

## 5. Going live needs your yes

Deploying is not done by CI or by an agent without your explicit yes in chat:

\`\`\`bash
supabase db push                                   # rate-limit tables and functions
supabase functions deploy ai --project-ref ljncdncfdmbsyoemhslp
supabase functions deploy selfie --project-ref ljncdncfdmbsyoemhslp
\`\`\`

Then, in the app's env, \`EXPO_PUBLIC_AI_ENABLED=1\` (and \`EXPO_PUBLIC_SELFIE_REMOTE=1\`
for real selfies) turns the calls on. In production that also needs your yes.
Setting a secret does not deploy anything by itself, but it does change the
project, so set secrets yourself.

## Location search (TODO)

TODO(location-search): Emi mentioned "Treg" for searching nearby places. **Not
implemented.** The location search provider is to be confirmed; today nearby
schools and studios come from Google Places (Places API (New) Text Search), or
from demo places when no key is set. See \`src/services/content/adapters/places.ts\`.
