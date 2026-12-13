# Keva Ayurveda app (`apps/mobile`)

Expo (SDK 58) + expo-router app for iOS and Android. It talks to the same engine API and Supabase project
as the website, through `@store/storefront-kit`. Design: `docs/superpowers/specs/2026-12-13-mobile-app-design.md`.

## Run it

```bash
cp .env.example .env.local        # fill in the public values (all EXPO_PUBLIC_*, never secrets)
pnpm --filter api dev             # local API on :4000 (from the repo root)
pnpm --filter mobile ios          # first time: builds the native dev app (Razorpay needs a dev build, not Expo Go)
pnpm --filter mobile start        # afterwards: just Metro
```

The `ios/` and `android/` folders are generated (`expo prebuild`) and gitignored. Change native settings in
`app.json`, never in those folders.

Checks: `pnpm --filter mobile test` (pure logic, `tsx --test`) and `pnpm --filter mobile typecheck`.

## What it does today

Only flows the API already serves: phone sign-in (code on WhatsApp or SMS), name and email, Home, Store and search,
product page, cart with coupons, prescription upload, checkout (saved addresses, PIN serviceability, COD or
Razorpay), order confirmation and tracking, orders, saved addresses, prescriptions, and appointment requests
from the Care tab.

## Layout

```
src/app/        routes (expo-router). Signed-out, profile and signed-in groups are gated in _layout.tsx
src/theme/      tokens: types, the Keva theme, presets, createTheme, toCssVariables. No React Native imports
src/ui/         brand-neutral UI kit. Reads only theme roles: no colours, sizes or copy of its own
src/features/   screen logic by area (auth, shop, cart, checkout, prescriptions, orders, care, account)
src/lib/        API client, Supabase (Keychain session), cart provider, native Razorpay, query client
src/brand.ts    Keva's name, phone numbers, clinics, copy. The only client-specific file besides theme/keva.ts
```

## Theming

Every visual value is a role in one `Theme` object (`src/theme/types.ts`). A palette change is a preset:

```ts
export const themes = { keva: kevaTheme, sandstone: createTheme(kevaTheme, { colors: { primary: '#e9b872' } }) };
```

Pick one at start-up with `EXPO_PUBLIC_THEME=sandstone`, or open the component gallery at `keva://dev/kit`
and switch it live. `toCssVariables(theme)` emits the same tokens as CSS custom properties for web pages and
MCP app views, so they can match the app.

Tab bar: iOS uses the system bar (`NativeTabs`, Liquid Glass on iOS 26+), tinted with the theme's `accentText`; tab icons
are SF Symbols listed in `src/app/(tabs)/_layout.tsx`. Android keeps the kit's drawn `TabBar`. `usesSystemTabBar` in
`src/ui/TabBar.tsx` is the one switch: `Screen` reads it to decide whether tab roots need extra bottom room. The layout
also carries a cold-start relayout workaround for react-native-screens 4.31; its comment says when it can go.

## Development sign-in

With no phone-code channel live, set `EXPO_PUBLIC_DEV_SIGNIN=1` in `.env.local` to show an email and password
form on the sign-in screen for a test account. It only renders when `__DEV__` is true, so release builds drop it.
`EXPO_PUBLIC_DEV_SIGNIN_EMAIL` / `_PASSWORD` prefill it, and `keva://sign-in?dev=auto` submits it once.

Simulator shortcuts for screens that need taps (dev builds only; both routes sit behind `__DEV__`):

- `keva://dev/cart?handle=<product-handle>` adds one unit to the cart and opens it.
- `keva://checkout`, `keva://care?topic=Panchakarma`, `keva://account/orders` and the other routes open directly.

## Before store submission

- Privacy policy and terms pages on the website (`brand.privacyUrl` / `brand.termsUrl` are null until they exist).
- A real app icon and splash at full resolution (the current icon is the website mark, upscaled).
- WhatsApp or SMS sign-in codes live on the production API.
- Apple and Google developer accounts in Keva's own name.
