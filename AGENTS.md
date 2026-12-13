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
- `src/state`: `storage.ts` (key `scrollonward:v1`, versioned envelope, legacy key migration, corrupt JSON falls back to defaults, debounced writer flushed on background/pagehide), `schema.ts` (persisted shape, defaults, `migrate`), `AppContext.tsx` (hydrates, exposes `hydrated`, `resetDemo` clears storage). Bump `SCHEMA_VERSION` and extend `migrate` when the shape changes.
- `src/services`: interfaces in `types.ts`, mocks in `mocks.ts`, wiring in `registry.ts`. To swap a mock for a real service, return the real one from `createDefaultServices()` or call `setServices({ name: impl })` at startup or in a test. Everything is a mock except unfurl.
- Unfurl (`src/services/unfurl`): `parse.ts` is pure (URL normalization, oEmbed and OpenGraph parsing, plain card); `service.ts` fetches with a timeout, caches in memory and AsyncStorage with a TTL, and falls back to the mock on any error. Web caveat: browsers block cross-origin reads without CORS headers. YouTube and TikTok oEmbed allow it; Instagram and most article pages do not, so on web those fall back (Instagram is skipped outright). `EXPO_PUBLIC_UNFURL=mock` turns all fetching off.
- Tests: `npm test` (jest-expo). Tests live in `__tests__` next to the code and must not hit the network; AsyncStorage is mocked in `jest.setup.js`.
- Still on the old path: screens other than the link drop call `app.services` (ai, images, subscriptions) and the board only holds the 10 demo goal ids. Moving them onto the registry and taxonomy ids is the next step.
