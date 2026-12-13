# AGENTS.md

Guidance for coding agents working in this repo.

## Product
ScrollOnward: AI vision board app for 2027. Onboarding builds a masonry board from drops (links, photos, text, voice) with AI-guessed goal chips, an optional future-you selfie step, a trial paywall (RevenueCat later), then an infinite, never-capped feed of goal-tied cards, plus Explore, Plan and Profile tabs.

## Stack
Expo (latest SDK), Expo Router, TypeScript. Must run in Expo web and Expo Go (no custom native modules until a dev build is approved). Third-party services (RevenueCat, image generation, content APIs) sit behind small interfaces with mock implementations.

## Workflow
- pstack workflow. Small, focused PRs. Never push to `main`; the owner approves and merges every PR.
- CI must pass: typecheck, lint, `npm test -- --ci`, `npx expo export --platform web`.
- Verify changes by running the app and exercising the flow, not just by compiling.
- Never commit secrets, keys or tokens. Use env vars and `.env.example` with placeholder values only.
- No deploying, publishing, store submissions or account creation.

## Architecture (foundation)
- `src/domain`: pure TypeScript model and helpers (Goal, Drop union, Board, FeedCard union, PlanItem, UserProfile, SubscriptionState, onboarding progress). No React, assets, storage or network.
- `src/data/taxonomy`: about 400 goals (id slug, `name`, `nameEs`, area, en+es keywords) in `seed/*.ts`, with `byId`, `byArea`, `search(query)` and `match(text)` in `index.ts`. `TAXONOMY_TO_DEMO` in `src/data/goals.ts` maps taxonomy goals to the 10 demo goals that have art and content.
- `src/state`: `storage.ts` (key `scrollonward:v1`, versioned envelope, legacy key migration, corrupt JSON falls back to defaults, debounced writer flushed on background/pagehide), `schema.ts` (persisted shape, defaults, `migrate`), `AppContext.tsx` (hydrates, exposes `hydrated` and `HydrationGate`, `resetDemo` clears storage). The root layout renders the stateless `SplashView` until `hydrated`, then mounts the navigator: nothing may read state above the gate, and the splash must render the same on the server and the client, or the static web export fails to hydrate (React error #418). Bump `SCHEMA_VERSION` and extend `migrate` when the shape changes.
- `src/services`: interfaces in `types.ts`, mocks in `mocks.ts`, wiring in `registry.ts`. To swap a mock for a real service, return the real one from `createDefaultServices()` or call `setServices({ name: impl })` at startup or in a test. Everything is a mock except unfurl.
- Unfurl (`src/services/unfurl`): `parse.ts` is pure. `normalizeUrl` reads everything the URL alone says: site name from the hostname (`platform`), content kind (reel, post, video, short, profile, article), `handle`, `id`, hashtags, and a readable `title` from the path slug (`/how-to-save-your-first-10000/` gives "How to save your first 10000", `instagram.com/reel/ID` gives "Instagram reel", `@chef.marco` on TikTok gives "TikTok video by @chef.marco"). It also parses oEmbed and OpenGraph and rejects login-wall and error-page titles. `service.ts` fetches with a timeout and caches real previews in memory and AsyncStorage with a TTL. Every result is a clean card: `platform`, `title`, `domain`, optional `handle` and thumbnail, never a raw id or URL, with `quality: 'rich'` (read from the source) or `'fallback'` (made from the URL by `plainCard`). The link drop shows a fallback as badge, title and domain, and never a placeholder picture. Web caveat: browsers block cross-origin reads without CORS headers, so on web (`corsLimited`) only the oEmbed endpoints that allow them are called (YouTube, TikTok, Vimeo, Spotify) and pages are never requested: Instagram, Facebook, X and article sites go straight to the fallback card with no failed request. On native the page is fetched for OpenGraph and falls back the same way on any error. `EXPO_PUBLIC_UNFURL=mock` turns all fetching off; the sample reel is always its fixture.
- Goal guessing (`src/services/intent`): `guess.ts` is the pure, deterministic scorer behind the mock `IntentService` and the text and link methods of the old `mockAi`. It tokenizes title, description, free text, URL slug, hashtags, handle and site name (EN and ES, accents folded, stemmed, stopwords dropped, glued handles split), weights them in that order, prefers phrases to single words, applies site priors (Strava, Duolingo, Goodreads; YouTube, TikTok and Instagram are neutral) and returns up to 3 taxonomy goals with `high`, `medium` or `low` confidence and a note saying why. With nothing to go on it returns no goal and `low`: never a default. `demo.ts` maps a guess onto the demo goals; a goal with no demo art is reported as such and the UI asks instead of showing another goal.
- Tests: `npm test` (jest-expo). Tests live in `__tests__` next to the code and must not hit the network; AsyncStorage is mocked in `jest.setup.js`.
- Still on the old path: screens other than the link drop call `app.services` (ai, images, subscriptions) and the board only holds the 10 demo goal ids. Moving them onto the registry and taxonomy ids is the next step.
