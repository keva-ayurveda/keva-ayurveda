# Keva mobile app, first pass: design

Date: 13 Dec 2026 · Status: approved in conversation (option A, Keva-only)

## Intent
Start the Keva iOS/Android app from the 33-screen iOS design (artifact "Keva Ayurveda app — iOS") and
plan page 07 (Mobile App Build Guide). This pass covers only what the API serves today, so every screen
is real end to end. The app lives in this client repo for now; the reusable parts (theme, native UI kit,
app shell) move to the commerce engine later, so they are written client-neutral from day one.

## Goals
- `apps/mobile`: Expo (SDK 58), expo-router, TypeScript strict, runs on the iOS simulator as a dev build.
- Screens wired to the live API: welcome, phone sign-in (WhatsApp/SMS code via Supabase), name/email,
  home, shop (collections, search), product, prescription upload, cart, checkout (address, serviceability,
  coupon, COD/prepaid, Razorpay), order placed + tracking, orders, appointment request, account
  (addresses, sign out).
- Theme: one `Theme` object of roles (colours, type, spacing, radius, shadow). Components read roles only,
  never hex values. Keva's theme is built from the design's `tokens.json`. A new palette is a new theme file;
  dosha accents (Vata/Pitta/Kapha) are partial overrides on it.
- A small UI kit (Screen, Text, Button, IconButton, Card, Chip, Input, ListRow, Price, Badge, Sheet,
  ProductCard, Stepper, EmptyState) used by every screen; no one-off styling in screens.
- The theme exports `toCssVariables(theme)` so web surfaces (an MCP app UI, the storefront) can use the
  same tokens.

## Non-goals (this pass)
Prakruthi quiz, daily check-in, monthly progress, doctor slots/consultation payment, blood tests, push
notifications, deep links, offline queue, Sentry/PostHog, EAS builds and store submission. Their backend
does not exist yet or they belong to a later phase.

## Anti-goals
- Hard-coded colours, brand name or copy inside the UI kit or theme code.
- Editing engine folders (`apps/api|admin|mcp`, `packages/*`) from this repo.
- Duplicating API logic that `@store/storefront-kit` already has.

## Constraints
- Engine folders are read-only here: the app imports `@store/storefront-kit` (createStoreApi,
  createCatalog, usePhoneOtp, AuthProvider, checkoutErrorInfo, inr) and `@store/core`, and does not change them.
  storefront-kit's root entry pulls `sanitize-html` (blog/SEO helpers), so Metro maps that module to an
  empty stub; the app never calls those helpers.
- storefront-kit's web cart provider uses `localStorage` and its checkout opens web Razorpay, so the app
  has its own cart store (AsyncStorage) and payment step (`react-native-razorpay`), reusing the kit's
  API calls and error copy.
- Razorpay is native code: the app runs as a development build (`expo run:ios`), not Expo Go.
- Public config only, via `EXPO_PUBLIC_*` (API base URL, Supabase URL + publishable key, media base URL).

## Approaches considered
1. **Every screen, with sample data where the API is missing.** Shows the whole design now but builds UI
   on guessed contracts that change when the backend lands. Not picked.
2. **Only what the API serves today (picked by the user).** Real flows end to end; phase-3 screens come
   with their backend.
3. **Theme and UI kit in the engine first.** Right long-term home, but means two repos and engine PRs before
   the first screen. Deferred by the user: build in Keva now, promote later.

## Layout
```
apps/mobile/
  app/                      expo-router routes: (auth)/, (tabs)/{index,shop,care,account}, product/[handle],
                            cart, checkout/, orders/, prescriptions/upload
  src/theme/                types.ts (Theme contract), keva.ts (from tokens.json), create-theme.ts
                            (merge overrides), css.ts (toCssVariables), ThemeProvider + useTheme
  src/ui/                   the UI kit; each component styles itself from useTheme()
  src/lib/                  api.ts (createStoreApi/createCatalog), supabase.ts (SecureStore session),
                            cart-store.ts, payment.ts (react-native-razorpay), config.ts
  src/features/<feature>/   screen bodies + hooks per feature (auth, shop, cart, checkout, orders, care, account)
```

## Left to the builder
Exact component APIs, icon set (lucide-react-native), query library (TanStack Query, per plan 07), how
much of the welcome carousel animates, and test coverage for pure logic (theme merge, cart maths, phone
input) with `tsx --test` like the other workspaces.
