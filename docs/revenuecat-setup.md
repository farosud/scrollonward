# RevenueCat setup

What you do to turn on real purchases. The app already contains the RevenueCat adapter; until a key is set, and wherever the SDK cannot run, it sells through its demo store (no charge, no network), so nothing here is needed to run the demo.

No secret goes in the repo or in the app. Everything the app reads is a **public SDK key**.

## What the app does

| Where it runs | Store |
|---|---|
| Expo Go (iOS or Android) | Demo store, always. Opt-in exception below. |
| Web (`expo start --web`, the static export) | Demo store, unless `EXPO_PUBLIC_REVENUECAT_WEB_API_KEY` (or a `test_` shared key) is set: then RevenueCat's web SDK (Web Billing). |
| iOS or Android development build, or a store build, with a key for that platform | **RevenueCat** |
| Any of the above with no key, a key of the wrong kind, or when `react-native-purchases` does not load or start | Demo store, quietly |
| `EXPO_PUBLIC_PURCHASES_MOCK` set to `ok`, `restorable`, `cancel` or `error` | Demo store, forced |

The choice is made once, at startup (`src/services/purchases/select.ts`). After RevenueCat is chosen, its errors are shown as errors ("The plans did not load. Try again"): a failed purchase never turns into a fake one.

One package covers all three platforms: `react-native-purchases` uses the native module on iOS and Android and RevenueCat's web SDK in the browser, so there is no second adapter.

## 1. Products (App Store Connect and Google Play)

Same ids on both stores. The trial is set on the product, not in the app: the app reads it from the store.

| Product id | Period | US price | Argentina price | Free trial |
|---|---|---|---|---|
| `so_plus_annual` | 1 year | $59.99 | $29.99 | 7 days |
| `so_plus_monthly` | 1 month | $12.99 | $5.99 | 3 days |
| `so_plus_annual_winback` | 1 year | $39.99 | $19.99 | 7 days |

The third one is the softer offer shown once after the onboarding paywall is closed (`winback`, see below).

- **App Store Connect:** create one subscription group ("ScrollOnward Plus") and add the three products. Set the US price as the base price and a custom price for Argentina. Add a free introductory offer to each (7, 3 and 7 days), for all territories. (The Paid Apps Agreement and your bank and tax details must be done before products can be sold.)
- **Google Play Console:** create one subscription per id above, each with a base plan (use the base plan ids `annual`, `monthly`, `winback`), set prices per country, and add a free-trial offer to each base plan. RevenueCat names these `so_plus_annual:annual` and so on.

## 2. RevenueCat dashboard

1. Create a project and add the apps: an **App Store** app (bundle id `com.scrollonward.app`), a **Play Store** app (package `com.scrollonward.app`), and optionally a **Web Billing** app (needs a Stripe account).
2. **Store credentials:** for iOS, an In-App Purchase key from App Store Connect (the `.p8`); for Android, a Google service account JSON with the Play Console permissions RevenueCat lists. These are uploaded in the RevenueCat dashboard only. They are secrets: never paste them into the repo, the app, or a chat.
3. **Products:** import the three products from each store.
4. **Entitlement:** create `pro` ("ScrollOnward Plus") and attach all three products to it. The app unlocks the Feed and Plan when `pro` is active, and shows a trial when its period type is trial.
5. **Offerings:**
   - `default`, set as **Current**: package `$rc_annual` → `so_plus_annual`, package `$rc_monthly` → `so_plus_monthly`.
   - `winback` (not current): one custom package with the identifier `winback_annual` → `so_plus_annual_winback`.
6. **API keys** (Project settings → API keys): copy the public SDK keys. They start with `appl_` (iOS), `goog_` (Android), `rcb_` (Web Billing) or `test_` (Test Store). **Never use the secret key (`sk_`)**: the app refuses it, and it must not leave the dashboard.

The package and offering ids above are what the app looks for (`src/services/purchases/types.ts`); the prices and trials shown come from the store, so they follow whatever you set there.

## 3. Env vars

All are public (they ship in the app bundle) and optional.

| Variable | Value | Used on |
|---|---|---|
| `EXPO_PUBLIC_REVENUECAT_IOS_API_KEY` | `appl_...` | iOS |
| `EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY` | `goog_...` | Android |
| `EXPO_PUBLIC_REVENUECAT_WEB_API_KEY` | `rcb_...` | Web |
| `EXPO_PUBLIC_REVENUECAT_API_KEY` | one key for every platform that has no key of its own (a `test_...` Test Store key works everywhere) | all |
| `EXPO_PUBLIC_REVENUECAT_EXPO_GO` | `1`: let Expo Go use RevenueCat's simulated Test Store (needs a `test_` key) | Expo Go |
| `EXPO_PUBLIC_PURCHASES_MOCK` | `ok`, `restorable`, `cancel` or `error`: force the demo store | all |

- **Local:** copy `.env.example` to `.env` (git ignores it) and fill in the keys you have.
- **Builds (EAS):** add the same names as EAS environment variables for the build profile (`eas env:create`). They are public keys, so the "plain text" visibility is fine. This happens when you set up builds, which needs your Apple Developer account and your OK.

A key for another platform (an `appl_` key on Android) is ignored on purpose and the demo store is used.

## 4. What needs a development build

- **Real iOS and Android purchases.** The native module is not in Expo Go. Make a development build (`npx expo install expo-dev-client`, then `eas build --profile development --platform ios`). iOS builds need the paid Apple Developer account (US$99/year) and the In-App Purchase capability on the app id (EAS sets it when it manages your credentials). `react-native-purchases` 12 has no Expo config plugin, so there is nothing to add to `app.json`.
- **Sandbox testing** on a device: an App Store sandbox tester, or a Play licence tester, set up in the stores.

What works **without** a dev build:

- The whole app on the demo store (Expo Go, web, simulator): the default.
- **Expo Go with RevenueCat's Test Store:** make a Test Store in RevenueCat, set `EXPO_PUBLIC_REVENUECAT_API_KEY=test_...` and `EXPO_PUBLIC_REVENUECAT_EXPO_GO=1`. Purchases are simulated by RevenueCat, so this exercises the offerings, entitlement and restore wiring with no store account.
- **Web** with a `test_` or `rcb_` key.

## 5. Not done yet

- **Tying purchases to the Supabase user.** The adapter has `logIn(userId)` and `logOut()`, but nothing calls them yet, so purchases belong to an anonymous RevenueCat id. Wire them where the backend gets its session, before the server-side webhook below.
- **Webhook into `subscription_status`.** RevenueCat can call a server endpoint when someone subscribes, renews or cancels; the endpoint (a Supabase Edge Function using the service role) would write the `subscription_status` row the app already reads. It needs the user-id link above first.
- **Real web checkout** is untested: only the offerings and error paths were exercised, with a dummy key.
