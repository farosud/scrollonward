# ScrollOnward

AI vision board app for 2027. Drop links, photos, text or voice onto a Pinterest-style board, confirm AI-guessed goals, then scroll an endless full-screen feed of lessons, tips, nearby schools and events tied to those goals.

This repo is a **clickable Expo demo** with mock data (a demo store, no real purchases; [RevenueCat and an image-generation function are written and switch on with keys](docs/revenuecat-setup.md)). AI is off by default: goals are guessed on the device and the copy is mock copy, until you [enable AI](#enabling-ai-gemini-flash).

## Requirements

- **Node.js 22.13+** (Expo SDK 58). Check with `node -v`. Node 20 will fail (Expo warns, then the web bundler crashes and `localhost:8081` refuses connections).
- macOS with **Xcode** if you want the iOS Simulator.
- Expo Go on a phone is optional (same project; no custom native modules).

`.nvmrc` pins major 22. `package.json` engines require `>=22.13.0`, and `.npmrc` sets `engine-strict=true` so `npm install` fails fast on older Node.

## Run on your Mac

### 1. Use Node 22.13+

With **nvm**:

```bash
nvm install 22
nvm use 22
node -v   # should be v22.13.0 or newer
```

Or with **Homebrew**:

```bash
brew install node@22
brew link node@22 --force --overwrite
node -v   # should be v22.13.0 or newer
```

If you just switched Node versions (for example from 20 to 22), reinstall deps:

```bash
rm -rf node_modules
npm install
```

### 2. Install and start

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
| `npm test` | Jest (no network) |
| `npm run gen:ai-taxonomy` | Regenerates the goal list the `ai` function ships, after `src/data/taxonomy` changes |

## Enabling AI (Gemini Flash)

With AI on, Gemini guesses the goals behind a drop (link, text, voice) and writes tips and card copy. The Gemini key **never goes in the app**: it lives in a Supabase Edge Function (`supabase/functions/ai`), and the app calls that function. If the function is off, slow or wrong, the app quietly uses its local guesser and mock copy, so nothing breaks while you set this up.

You need a Supabase project, the [Supabase CLI](https://supabase.com/docs/guides/cli) linked to it (`supabase link --project-ref <project-ref>`), and a Gemini API key from Google AI Studio.

1. Give the function its key (a function secret, not an app env var):
   ```bash
   supabase secrets set GEMINI_API_KEY=<your-gemini-api-key>
   ```
2. Deploy the function:
   ```bash
   supabase functions deploy ai
   ```
3. Apply the migration (the rate-limit table and function):
   ```bash
   supabase db push
   ```
4. Enable anonymous sign-ins in the Supabase dashboard (Authentication, Sign In / Providers, Anonymous). The app signs in anonymously so the function can rate limit per user.
5. In the app's `.env` (copy `.env.example`), set the flag and the two public Supabase values, then restart Expo:
   ```bash
   EXPO_PUBLIC_AI_ENABLED=1
   EXPO_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
   EXPO_PUBLIC_SUPABASE_ANON_KEY=<your-anon-key>
   ```

The anon key is public by design. Never put the Gemini key or the service role key in `.env`: anything the app can read ships in the bundle.

To turn AI off again, remove `EXPO_PUBLIC_AI_ENABLED`. The model is pinned to `gemini-3.8-flash` in `supabase/functions/ai/gemini.ts`; `supabase secrets set GEMINI_MODEL=<model-code>` overrides it without a deploy. Requests, errors, limits and how to test are in [`supabase/functions/ai/README.md`](supabase/functions/ai/README.md). CI does not deploy the function or apply the migration.

## Stack

Expo SDK 58, Expo Router, TypeScript, Newsreader + Inter fonts. Mock subscriptions and image services live behind small typed interfaces under `src/services/` (RevenueCat and the `selfie` Edge Function plug in when their keys and flags are set; see `docs/revenuecat-setup.md` and `supabase/functions/selfie/README.md`). The AI service (`src/services/ai/`) is Gemini Flash through a Supabase Edge Function when enabled, and a local guesser with mock copy otherwise.

## Photo credits

Bundled board images are credited in `assets/credits/credits.json` and on the Profile tab.
