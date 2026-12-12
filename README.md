# ScrollOnward

AI vision board app for 2027. Drop links, photos, text or voice onto a Pinterest-style board, confirm AI-guessed goals, then scroll an endless full-screen feed of lessons, tips, nearby schools and events tied to those goals.

This repo is a **clickable Expo demo** with mock data (no RevenueCat, no real AI, no store purchases).

## Requirements

- **Node.js 22** (LTS). Check with `node -v`.
- macOS with **Xcode** if you want the iOS Simulator.
- Expo Go on a phone is optional (same project; no custom native modules).

## Run on your Mac

```bash
git clone <this-repo-url>
cd scrollonward   # or your local folder name
npm install
npx expo start --web
```

In the Expo terminal:

- Press `w` if the browser did not open (Expo web).
- Press `i` for the **iOS Simulator** (requires Xcode).
- Scan the QR code with **Expo Go** on a phone.

### Demo tips

- Walk through onboarding: welcome → swap → about you → life areas → drop zone (try Link / Photo / Text / Voice) → you might love → confirm → why → plan → optional selfie → prefs → tastes → building → reminders → trial paywall.
- On the paywall, toggle **US** / **Argentina** prices. Close the paywall once to see the softer discounted annual offer (no countdown). Purchases are simulated.
- In the feed, swipe vertically; the top bar shows **∞**, not a counter. Actions: Save, Plan, Did it, Less.
- Tabs: **Feed**, **Explore**, **Plan**, **Profile**. Profile has the board, future-you images, subscription status, and **Reset onboarding**.

## Scripts

| Command | What it does |
|---|---|
| `npm start` / `npx expo start` | Dev server |
| `npx expo start --web` | Web |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint via Expo |
| `npm run export:web` | Static web export (`npx expo export --platform web`) |

## Stack

Expo SDK 58, Expo Router, TypeScript, Newsreader + Inter fonts. Mock AI / subscriptions / image services live behind small typed interfaces under `src/services/` for a later RevenueCat and real API swap.

## Photo credits

Bundled board images are credited in `assets/credits/credits.json` and on the Profile tab.
