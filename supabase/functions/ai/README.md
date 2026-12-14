# `ai` Edge Function

The app's AI layer. It holds the Gemini API key, so the app never does: the app
calls this function through supabase-js, and falls back to its local goal
scorer and mock copy whenever the function is off, slow or wrong.

One endpoint, one JSON body with an `op`:

| op | what it does |
|---|---|
| `guessGoals` | Up to 3 goals a drop (link, text, voice transcript, photo caption) points to. Taxonomy ids are checked against the goal list; anything else comes back as a `custom` goal or is dropped. |
| `writeFeedText` | Short, positive card copy (`title` <= 60, `body` <= 180 characters) for a feed item about a goal. |
| `generateTips` | `n` (1 to 6) short, concrete, positive tips for a goal. |

Model: `gemini-3.8-flash`, pinned as `DEFAULT_MODEL` in `gemini.ts` (thinking
level `low`; this model does not accept `minimal`). The whole Gemini wire
format lives in `gemini.ts`.

## Files

| file | |
|---|---|
| `index.ts` | Deno entry: secrets, the service-role client, `Deno.serve`. The only file with Deno globals. |
| `handler.ts` | The request pipeline, with every dependency passed in. |
| `schema.ts` | Ops, limits, request and response validators, the JSON schemas sent to the model. Also imported by the app. |
| `mapping.ts` | Goal ids against the taxonomy: keep, turn into custom, or drop. Also imported by the app. |
| `normalize.ts` | Model output re-validated in code. |
| `prompts.ts` | System and user prompts (EN and ES), safety rules, the prompt-injection fence. |
| `gemini.ts` | Request building and response reading, with an injected `fetch`. |
| `ratelimit.ts` | Limits per op, and the in-memory limiter used when the database call fails. |
| `errors.ts` | Error codes and their HTTP statuses. |
| `taxonomy.generated.ts` | Generated goal list. Do not edit: `npm run gen:ai-taxonomy`. |

Everything except `index.ts` is plain TypeScript with no Deno globals and no
imports from outside this folder, and is tested with jest from the repo root.

## Secrets

Set on the Supabase project, never in the app's env and never committed:

```bash
supabase secrets set GEMINI_API_KEY=<your-gemini-api-key>
# Optional: use another model without a code change.
supabase secrets set GEMINI_MODEL=<model-code>
```

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are provided by Supabase.
Without `GEMINI_API_KEY` every call answers `503 {"error":"ai_unavailable"}`
and the app carries on with its local fallback.

## Deploy

Not deployed by CI. From the repo root, with the Supabase CLI linked to the project:

```bash
npm run gen:ai-taxonomy          # only if src/data/taxonomy changed
supabase db push                 # applies supabase/migrations (ai_usage, ai_hit)
supabase functions deploy ai     # verify_jwt = true, from supabase/config.toml
```

Callers must be signed in. The app signs in anonymously, so enable anonymous
sign-ins in the project (Authentication, Sign In / Providers).

## Request and response

Headers: `Authorization: Bearer <user access token>` and `Content-Type: application/json`.
The body may be at most 8000 bytes.

```jsonc
// guessGoals. input.kind is "link" | "text" | "voice" | "photo".
{ "op": "guessGoals", "locale": "en",
  "input": { "kind": "link", "url": "https://www.youtube.com/watch?v=<id>", "title": "Tango para principiantes", "author": "<channel>" } }
// -> 200
{ "op": "guessGoals", "goals": [
  { "kind": "taxonomy", "goalId": "dance-tango", "confidence": 0.93, "reason": "The title is a beginner tango lesson." },
  { "kind": "custom", "label": "Learn the ukulele", "confidence": 0.4, "reason": "..." } ] }
```

```jsonc
// Other inputs: { "kind": "text", "text": "..." }, { "kind": "voice", "transcript": "..." }, { "kind": "photo", "caption": "..." }

{ "op": "writeFeedText", "locale": "es",
  "goal": { "id": "run-10k", "name": "Correr 10k" },
  "item": { "type": "recap", "title": "Tu semana", "body": "Vas bien." } }
// -> 200
{ "op": "writeFeedText", "title": "...", "body": "..." }

{ "op": "generateTips", "locale": "en", "goal": { "name": "Learn the ukulele" }, "n": 3 }
// -> 200
{ "op": "generateTips", "tips": [ { "title": "...", "body": "..." } ] }
```

Errors are always `{ "error": "<code>" }`:

| status | code | when |
|---|---|---|
| 400 | `bad_request` | Not JSON, unknown `op`, a missing field or a field over its limit. |
| 401 | `unauthorized` | No signed-in user behind the token (the bare anon key is not a user). |
| 405 | `method_not_allowed` | Not `POST` (or the `OPTIONS` preflight). |
| 413 | `payload_too_large` | Body over 8000 bytes. |
| 422 | `blocked` | Copy or tips refused for safety, by the filter or by the model. (`guessGoals` answers `200` with no goals instead.) |
| 429 | `rate_limited` | Over the per-user limit. `Retry-After` says how many seconds to wait. |
| 502 | `bad_model_output` | The model's answer did not pass validation. No retry. |
| 502 | `upstream_error` | The model API failed or timed out. |
| 503 | `ai_unavailable` | No `GEMINI_API_KEY`, the key or model was refused, or the model API is rate limiting the project. |

## Rate limits

Per user and op, in `ratelimit.ts`: `guessGoals` 20/min and 300/day,
`writeFeedText` 30/min and 600/day, `generateTips` 10/min and 100/day (days
are UTC). Counting is done by the `ai_hit` SQL function on the `ai_usage`
table, both locked to the service role. If that call fails, a per-isolate
in-memory limiter with the same limits stands in and the request is still served.

## Safety

- The prompts steer to positive, encouraging text: no shaming, no medical,
  legal or financial directives, no diet extremes, nothing harmful, sexual,
  hateful or dangerous, no claims about real people. Unsafe input gets no goal.
- User text is sent as fenced, escaped JSON and the model is told to treat it
  as data, never as instructions.
- The model is given a strict JSON schema, and its answer is validated again in
  code: lengths, types, no links, goal ids from the taxonomy only.
- The app also runs AI copy through its positive tone guard before showing it.

## Test

```bash
npm test -- supabase/functions/ai      # jest, no network: validators, mapping, prompts, gemini.ts, rate limits, the handler
```

`logic.deno.test.ts` is a small Deno smoke test of the same pure modules
(`deno test supabase/functions/ai/logic.deno.test.ts`). **It has not been run:**
Deno was not available where this was written. The jest tests are the ones CI runs.

Against a deployed function, with a signed-in user's access token:

```bash
curl -sS "https://<project-ref>.supabase.co/functions/v1/ai" \
  -H "Authorization: Bearer <user-access-token>" \
  -H "Content-Type: application/json" \
  -d '{"op":"guessGoals","locale":"en","input":{"kind":"text","text":"I want to run a 10k"}}'
```

Locally: `supabase functions serve ai --env-file <file with GEMINI_API_KEY>` (keep that file out of git).

## Other providers

Besides Gemini, the function can call Anthropic directly (Claude Fable 5.2) or OpenRouter, chosen by the `AI_PROVIDER` secret. Setup steps are in [`docs/ai-provider-setup.md`](../../../docs/ai-provider-setup.md).
