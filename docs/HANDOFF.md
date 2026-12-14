# ScrollOnward handoff

Last updated: 2026-12-14 15:45 (America/Mendoza). Read this first if you're picking the project up with Claude Code. Also read `AGENTS.md` / `CLAUDE.md`.

## What it is
AI vision board app for 2027. You build a Pinterest-style board from links, photos, text or voice. AI guesses each goal as a chip (an Instagram tango reel becomes "Dance tango"). Optional future-you selfie. Then an endless positive feed of lessons, tips, nearby schools and events tied to the goals. Plus subscription via RevenueCat.
Prices: US $59.99/yr (7-day trial) or $12.99/mo (3-day trial); AR $29.99/yr or $5.99/mo (3-day trial).
Concept spec: `~/Documents/VisionBoardApp/vision-board-app-concept.md`.

## Stack
- Expo SDK 58, Expo Router, TypeScript, React Native 0.88. No custom native modules, so it runs in Expo Go and on web.
- Local-first (AsyncStorage). Services are behind interfaces in a registry, each with a mock, so the app runs fully with no keys.
- Backend: Supabase project `scrollonward` (ref `ljncdncfdmbsyoemhslp`, org Gaucho, sa-east-1, free plan).
- Tests: Jest (942). CI: GitHub Actions (typecheck, lint, test, web export).

## Run it locally (Mac)
```bash
git clone https://github.com/farosud/scrollonward.git ~/scrollonward-work && cd ~/scrollonward-work
export PATH=/opt/homebrew/opt/node@22/bin:$PATH   # Node 22
npm ci
npx expo start          # press w for web, or scan the QR with Expo Go
npm test && npx tsc --noEmit && npx eslint .
```
If Expo Go says you're signed in as "bitesports" but the CLI isn't: sign out in Expo Go, or run `npx expo login`.
App env goes in a gitignored `.env.local`: `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, `EXPO_PUBLIC_AI_ENABLED=1`, `EXPO_PUBLIC_YOUTUBE_API_KEY`, `EXPO_PUBLIC_GOOGLE_PLACES_API_KEY`, `EXPO_PUBLIC_REVENUECAT_*_API_KEY`, `EXPO_PUBLIC_SELFIE_REMOTE=1`, `EXPO_PUBLIC_POSTHOG_KEY`. Mock switches: `EXPO_PUBLIC_PURCHASES_MOCK` (ok/restorable/cancel/error), `EXPO_PUBLIC_SELFIE_MOCK` (ok/flaky/no_face/slow).

## Workflow rules
- Small PRs from branches. Never push to main. Merge with `gh pr merge --merge` once CI is green.
- Never commit secrets. Server keys go in Supabase secrets (`supabase secrets set ... --project-ref ljncdncfdmbsyoemhslp`), never in `EXPO_PUBLIC_*`.
- Keep the mock fallback working for every service.
- Update this file with every change.

## Done (merged to main, now at 2f7656a)
| PR | What |
|---|---|
| #1-#8 | Foundation: onboarding, board, drops, chips, selfie step, paywall, endless feed, Explore, Plan, Profile; content engine (YouTube, Places, events) with mocks |
| #9 | Chip guesser: place names are context, not goals (`src/services/intent/guess.ts`) |
| #10 | `supabase/functions/ai`: Gemini 3.8 Flash for goal guessing, feed text and tips; per-user rate limits; local fallback |
| #11 | Supabase sync: tables profiles, boards, goals, pins, plan_items, feed_events, subscription_status, owner-only RLS (migrations applied) |
| #12 | PurchasesService (RevenueCat-shaped, entitlement `pro`), SelfieService, AnalyticsService (PostHog-shaped) |
| #13 | Real RevenueCat adapter (`react-native-purchases`, lazy, falls back to demo); `supabase/functions/selfie` (openai/gemini/replicate/fal); see `docs/revenuecat-setup.md` |
| #14 | Paywall fixes: old trials no longer show ENDED; closing win-back goes to the board, not the gated Feed |
| #15 | `AI_PROVIDER=local\|gemini\|anthropic\|openrouter`: Fable 5.2 direct via Anthropic (`claude-fable-5-2`, needs `ANTHROPIC_API_KEY` from console.anthropic.com; a Claude Max subscription can't power the app), OpenRouter text (default `google/gemini-3.8-flash`), selfie `openrouter` adapter (`openai/gpt-5.4-image-2`). Setup: `docs/ai-provider-setup.md` |
| #16 | This handoff doc |
| #17 | Fix: OpenRouter + Claude Fable 5.2. Fable endpoints don't accept temperature, and the request sent it with require_parameters, so OpenRouter answered 404 and the function 503. For anthropic/* models the OpenRouter adapter now leaves out temperature, sends the Claude-safe schema, adds thinking headroom to max_tokens and waits 12 s instead of 7 s |

Product call: Feed and Plan are Plus-only; board, drops and Explore are free.

## Open
- **Repo is public** since 2026-12-14 (made public so GitHub Actions is free; the free private-repo minutes had run out). The history was scanned first: no real keys, only placeholders.
- **Live AI backend is on (2026-12-14, Emi picked "openrouter with fable" and said yes).**
  - Provider choice: text (goal chips, feed text, tips) = OpenRouter with Claude Fable 5.2. Selfies = OpenRouter with openai/gpt-5.4-image-2.
  - Secrets set on the project: AI_PROVIDER=openrouter, OPENROUTER_API_KEY, OPENROUTER_MODEL=anthropic/claude-fable-5.2 (note the dot: the slug is claude-fable-5.2, not claude-fable-5-2), IMAGE_PROVIDER=openrouter, IMAGE_MODEL=openai/gpt-5.4-image-2. The selfie function reuses OPENROUTER_API_KEY (no IMAGE_API_KEY needed).
  - Migrations applied: 20261213160000_ai_rate_limit and 20261213190000_selfie_storage_and_rate_limit (private selfies bucket + policies, selfie_usage, selfie_hit). The CLI couldn't open a Postgres connection from the box, so they went in through the Supabase MCP apply_migration; the history rows were renamed to the file versions so a later supabase db push sees nothing pending.
  - Deployed: ai (version 2, includes #17) and selfie (version 1), both with verify_jwt = true.
  - Tests (with a temporary confirmed test user made through the admin API, because anonymous sign-ins are off):
    - guessGoals "learn tango": 200 in 4.4 s, dance-tango (0.92).
    - guessGoals "camping in Mendoza": 200 in 4.8 s, go-camping (0.9), spend-time-in-nature (0.5), hike-aconcagua (0.3).
    - generateTips for Dance tango: 200 in 6.5 s, 3 tips.
    - selfie (one goal, the bundled illustration as the photos): 503 image_unavailable. OpenRouter answered 402: "This request's maximum cost exceeds your available credits". The OpenRouter account had about $1.40 of credit left ($350 bought, $348.60 used). Selfies stay on the bundled pictures until credits are added (needs Emi's yes to spend).
  - Cost: OpenRouter key usage went from $0 to about $0.15 across the tests.
  - Client flags: EXPO_PUBLIC_AI_ENABLED=1 and EXPO_PUBLIC_SELFIE_REMOTE=1 live in the app's gitignored .env.local, not in the repo, so no repo change was needed. Even with them on, the app signs in anonymously to call the functions, and anonymous sign-ins were turned ON on Dec 14, 2026 (3:36 PM ART, Emi's yes, via the Supabase Management API), so real devices now reach the live AI.
  - Note: the app gives up on guessGoals after 6 s and on tips after 8 s (DEFAULT_TIMEOUTS in src/services/ai/gemini.ts). Fable took 4.4 to 6.5 s here, so slow answers may fall back to local.
- **Supabase anonymous sign-ins:** DONE (enabled Dec 14, 2026).
- **Selfies:** parked by Emi on Dec 14 (OpenRouter credit ~$1.40 left; image calls return 402).
- **The OpenRouter key was pasted in chat.** Treat it as exposed and rotate it on openrouter.ai before production (it's a 7-day testing key; OpenRouter reports it expires 2027-01-13). After rotating, set the new key with supabase secrets set --env-file.
- **Accounts still needed:** RevenueCat (create products `so_plus_annual`, `so_plus_monthly`, `so_plus_annual_winback`, entitlement `pro`), Apple Developer ($99/yr) and an EAS dev build for real purchases and TestFlight, and PostHog (optional).

## To build next
- RevenueCat `logIn(supabaseUserId)` and a webhook into `subscription_status`.
- Persist generated selfie images (store result paths).
- Real photo and voice chip input (still mocks).
- Chip guesser misses: "dance classes in Buenos Aires" becomes Visit Buenos Aires; "camping in Mendoza" keeps Hike; "Alemania"/"Corea"/"Italia" alone give no goal.
- Location search: there's a TODO for Treg in `src/services/content/adapters/places.ts` (Google Places for now; Places distance is measured from the city centre).
- Test live YouTube, Places and supabase-js in Expo Go on a real phone (may need `react-native-url-polyfill`).
- App Store prep: icon, splash, screenshots, privacy policy, paywall compliance. Then EAS build to TestFlight (internal testers need no review; external testers need Beta App Review).
