# `selfie` Edge Function

"Future you" pictures. The app uploads 2 to 4 photos of the user to a private bucket, then calls this function, which makes one picture per goal with an image provider and stores and signs the results. The provider key is a secret of this function: the app never has it.

**Not deployed.** CI neither deploys the function nor applies the migration; the owner does both by hand (below). Until then the app asks for pictures, gets a 404 or `503 image_unavailable`, and quietly shows its bundled pictures.

## Request

`POST` with the user's JWT (`verify_jwt = true`; the bare anon key has no user and is refused).

```json
{
  "photos": ["<user id>/photos/abc.jpg", "<user id>/photos/def.jpg"],
  "goals":  [{ "id": "tango", "title": "Dance tango" }],
  "attempt": 1
}
```

- `photos`: 2 to 4 paths in the **caller's own** `photos/` folder of the `selfies` bucket. The function runs as the service role, so `schema.ts` only lets it read `<user id>/photos/<file>`. A path in anyone else's folder is `400`.
- `goals`: 1 to 4, a slug id and a plain-text title (letters, digits, spaces, `'&,.-`; 40 characters at most). The title goes into the prompt as a label, fenced as data.
- `attempt`: 1 to 20. A retry asks for a different setting.

Response `200`: `{ "results": [{ "goalId", "path", "url" }], "generatedAt" }`. `url` is a signed link valid for an hour; the file stays in `<user id>/results/`. If some goals fail and others work, the ones that worked are returned.

Errors are always `{ "error": "<code>" }` with no detail:

| code | status | meaning |
|---|---|---|
| `bad_request` | 400 | not JSON, or the shape is wrong |
| `unauthorized` | 401 | no valid user |
| `method_not_allowed` | 405 | not POST |
| `payload_too_large` | 413 | body over 4 KB |
| `photos_missing` / `photos_unreadable` | 422 | a photo is not in the bucket / is not a JPEG, PNG or WebP, or is over 6 MB (checked by its bytes) |
| `moderation` | 422 | the provider's safety check refused |
| `rate_limited` | 429 | over the limit; `Retry-After` says when |
| `internal` | 500 | something unexpected, no detail |
| `upstream_error` | 502 | the provider failed |
| `image_unavailable` | 503 | no provider or key set, or the provider refused our key or has no credit |

## Providers

Chosen by the `IMAGE_PROVIDER` secret. All five start from the user's photo(s), so the picture is of them.

| `IMAGE_PROVIDER` | API | Default model (`IMAGE_MODEL` overrides) | Photos sent |
|---|---|---|---|
| `openai` | `POST /v1/images/edits` (multipart) | `gpt-image-2` | all |
| `gemini` | `generateContent` with image output ("Nano Banana") | `gemini-nano-banana-3` | all |
| `replicate` | `POST /v1/models/{model}/predictions`, waits then polls | `black-forest-labs/flux-kontext-pro` (`owner/name:version` also works) | first |
| `fal` | `POST https://fal.run/{endpoint}` | `fal-ai/flux-pro/kontext` (a `/multi` endpoint takes all photos) | first |
| `openrouter` | `POST https://openrouter.ai/api/v1/chat/completions` with `modalities: ["image", "text"]`; the key is `IMAGE_API_KEY`, or `OPENROUTER_API_KEY` when that is not set | `openai/gpt-5.4-image-2` | all |

Imagen is not offered: it only makes pictures from text, so it cannot make one of a given person.

**Model names change often** (OpenAI shut `gpt-image-1` down in October 2026). The defaults were read from each provider's docs on 2026-12-13, not run against the live APIs: set `IMAGE_MODEL` on purpose, and try one picture before telling anyone it works. A new provider is one file next to `openai.ts` and one line in `provider.ts`.

## Secrets

Set on the Supabase project, never in the app's env, never committed:

```bash
supabase secrets set IMAGE_PROVIDER=openai          # openai | gemini | replicate | fal | openrouter
supabase secrets set IMAGE_API_KEY=<the provider's API key>
supabase secrets set IMAGE_MODEL=<model or endpoint>   # optional
```

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are provided by Supabase.

## Rate limit

Counted in **images** (a set of four is 4) per user: 8 an hour and 24 a day (`RATE_LIMITS` in `ratelimit.ts`; passed to the database on every call, so tuning needs no migration). The count lives in `selfie_usage` through `selfie_hit`; if that call fails, a per-isolate limiter takes over, so a database problem neither blocks everyone nor leaves the provider open to a loop.

## Storage

The migration creates the private `selfies` bucket (6 MB per file; JPEG, PNG, WebP): a user can add files only under `<user id>/photos/`, and read or delete anything under `<user id>/`. The function writes results under `<user id>/results/`.

## Files

| file | |
|---|---|
| `index.ts` | Deno entry: secrets, the service-role client, storage, `Deno.serve`. The only file with Deno globals. |
| `handler.ts` | The request pipeline, with every dependency passed in. |
| `schema.ts` | Limits, the request and response validators, the path guard. The app imports these too. |
| `provider.ts`, `common.ts` | Choosing the adapter; the interface, errors and helpers adapters share. |
| `openai.ts`, `gemini.ts`, `replicate.ts`, `fal.ts` | One adapter each: the whole wire format, with an injected `fetch`. |
| `prompts.ts` | The prompt, with the goal title fenced as a label. |
| `ratelimit.ts`, `errors.ts`, `bytes.ts` | Limits and the memory limiter; error codes; base64, multipart and image sniffing without Node or Deno APIs. |

Everything except `index.ts` is plain TypeScript with no Deno globals and no imports from outside this folder, and is tested with jest from the repo root (`npm test -- supabase/functions/selfie`).

## Deploy (the owner, by hand)

```bash
supabase db push                    # applies the selfie_storage_and_rate_limit migration
supabase secrets set IMAGE_PROVIDER=... IMAGE_API_KEY=...
supabase functions deploy selfie    # verify_jwt = true, from supabase/config.toml
```

Then set `EXPO_PUBLIC_SELFIE_REMOTE=1` in the app's env (with the Supabase URL and anon key). The bundled pictures remain the fallback for any call that fails to reach a provider.

## Privacy notes

- Photos are sent to the chosen provider only to make these pictures. Check that provider's terms say they are not used to train models: the consent box in the app says so.
- "Delete my photos and future you" removes everything under `<user id>/` that the app created (`deleteAll` in the app's service).
- The function logs only the status, timing, provider id and image counts: no user text, path, photo or key.
- Not done: a face check before spending on the provider. The providers' own safety checks apply; a photo with no face gets whatever the provider makes of it.
