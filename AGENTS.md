# AGENTS.md

Guidance for coding agents working in this repo.

## Product
ScrollOnward: AI vision board app for 2027. Onboarding builds a masonry board from drops (links, photos, text, voice) with AI-guessed goal chips, an optional future-you selfie step, a trial paywall (RevenueCat later), then an infinite, never-capped feed of goal-tied cards, plus Explore, Plan and Profile tabs.

## Stack
Expo (latest SDK), Expo Router, TypeScript. Must run in Expo web and Expo Go (no custom native modules until a dev build is approved). Third-party services (RevenueCat, image generation, content APIs) sit behind small interfaces with mock implementations.

## Workflow
- pstack workflow. Small, focused PRs. Never push to `main`; the owner approves and merges every PR.
- CI must pass: typecheck, lint, `npx expo export --platform web`.
- Verify changes by running the app and exercising the flow, not just by compiling.
- Never commit secrets, keys or tokens. Use env vars and `.env.example` with placeholder values only.
- No deploying, publishing, store submissions or account creation.
