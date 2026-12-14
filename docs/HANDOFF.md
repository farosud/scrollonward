# ScrollOnward handoff

Last updated: 2026-12-14 13:15 (America/Mendoza). Read this first if you're picking the project up with Claude Code. Also read `AGENTS.md` / `CLAUDE.md`.

## What it is
AI vision board app for 2027. You build a Pinterest-style board from links, photos, text or voice. AI guesses each goal as a chip (an Instagram tango reel becomes "Dance tango"). Optional future-you selfie. Then an endless positive feed of lessons, tips, nearby schools and events tied to the goals. Plus subscription via RevenueCat.
Prices: US $59.99/yr (7-day trial) or $12.99/mo (3-day trial); AR $29.99/yr or $5.99/mo (3-day trial).
Concept spec: `~/Documents/VisionBoardApp/vision-board-app-concept.md`.

## Stack
- Expo SDK 58, Expo Router, TypeScript, React Native 0.88. No custom native modules, so it runs in Expo Go and on web.
- Local-first (AsyncStorage). Services are behind interfaces in a registry, each with a mock, so the app runs fully with no keys.
- Backend: Supabase project `scrollonward` (ref `ljncdncfdmbsyoemhslp`, org Gaucho, sa-east-1, free plan).
- Tests: Jest (941). CI: GitHub Actions (typecheck, lint, test, web export).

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

## Done (merged to main, now at 2d3cf39)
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

Product call: Feed and Plan are Plus-only; board, drops and Explore are free.

## Open
- **Repo is public** since 2026-12-14 (made public so GitHub Actions is free; the free private-repo minutes had run out). The history was scanned first: no real keys, only placeholders.
- **Text provider not chosen yet:** OpenRouter with Gemini Flash (cheap), OpenRouter with Fable, or a direct Anthropic key.
- **Not deployed yet:** `supabase db push` (ai_usage/ai_hit and selfie storage/rate-limit migrations), `supabase functions deploy ai` and `supabase functions deploy selfie`, then set the secrets (`OPENROUTER_API_KEY`, `AI_PROVIDER`, `IMAGE_PROVIDER=openrouter`, or `GEMINI_API_KEY` / `ANTHROPIC_API_KEY`).
- **Supabase dashboard:** turn on Authentication > Sign In / Providers > "Allow anonymous sign-ins" so real users sync.
- **The OpenRouter key was pasted in chat.** Treat it as exposed and rotate it on openrouter.ai before production.
- **Accounts still needed:** RevenueCat (create products `so_plus_annual`, `so_plus_monthly`, `so_plus_annual_winback`, entitlement `pro`), Apple Developer ($99/yr) and an EAS dev build for real purchases and TestFlight, and PostHog (optional).

## To build next
- RevenueCat `logIn(supabaseUserId)` and a webhook into `subscription_status`.
- Persist generated selfie images (store result paths).
- Real photo and voice chip input (still mocks).
- Chip guesser misses: "dance classes in Buenos Aires" becomes Visit Buenos Aires; "camping in Mendoza" keeps Hike; "Alemania"/"Corea"/"Italia" alone give no goal.
- Location search: there's a TODO for Treg in `src/services/content/adapters/places.ts` (Google Places for now; Places distance is measured from the city centre).
- Test live YouTube, Places and supabase-js in Expo Go on a real phone (may need `react-native-url-polyfill`).
- App Store prep: icon, splash, screenshots, privacy policy, paywall compliance. Then EAS build to TestFlight (internal testers need no review; external testers need Beta App Review).
