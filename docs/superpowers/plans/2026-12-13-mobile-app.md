# Keva mobile app (first pass) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A themeable Expo app in `apps/mobile` whose sign-in, shop, cart, prescription, checkout, orders, booking-request and account flows run against the live Keva API, verified on the iOS simulator.

**Architecture:** expo-router screens are thin; each renders feature components built only from `src/ui` (the kit), which reads every visual value from `useTheme()`. Data comes through `@store/storefront-kit` (createStoreApi, createCatalog, usePhoneOtp, checkoutErrorInfo, inr) wrapped in TanStack Query hooks per feature. App-only pieces the kit can't serve on native (cart persistence, Razorpay, Supabase session storage) live in `src/lib`.

**Tech Stack:** Expo SDK 58, expo-router, React Native (New Architecture), TypeScript strict, TanStack Query, @supabase/supabase-js + expo-secure-store, react-native-razorpay, expo-image-picker / expo-document-picker / expo-image-manipulator, lucide-react-native + react-native-svg, @expo-google-fonts/outfit + work-sans, `tsx --test` for pure logic.

**Spec:** `docs/superpowers/specs/2026-12-13-mobile-app-design.md`

## Global Constraints
- Do not edit `apps/api`, `apps/admin`, `apps/mcp`, `packages/*` (engine, read-only here).
- No hex value, font name, brand name or store copy inside `src/theme/{types,create-theme,css}.ts` or `src/ui/*`; brand values live in `src/theme/keva.ts` and `src/brand.ts` only.
- Public config only, read in `src/lib/config.ts` from `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, `EXPO_PUBLIC_MEDIA_BASE_URL`.
- Money is paise everywhere; display with storefront-kit `inr()`.
- The app never computes prices, discounts or offers; totals come from the cart/quote API.
- Bundle id `com.kevaayurveda.app`, scheme `keva`.
- Package name `mobile`, scripts `typecheck` (tsc --noEmit) and `test` (tsx --test) so `pnpm check` covers it.

## Review Focus
1. Session survives an app restart (Supabase session > 2 KB must persist through SecureStore chunking): `secure-storage.test.ts` round-trips a 5 KB value.
2. Cart token lost or cart already checked out (API 404 / 409 `cart already checked out`): the cart store clears itself and the cart screen shows empty, not an error loop: `cart-store.test.ts`.
3. Phone input pasted as `+91 98450 21234` or `098450 21234`: normalised by the kit's `setPhone`; the screen uses it verbatim (no app-side parsing).
4. Rx item in cart while the store's prescription mode is `off`: checkout must not demand a prescription; only when `GET /v1/prescriptions` reports mode `upload`/`approved` and a line has `rxRequired`.
5. Razorpay sheet dismissed: the order row exists unpaid; the checkout button stays usable with the same idempotency key, and the cart is not cleared: `payment-outcome.test.ts`.

---

### Task 1: Scaffold `apps/mobile` and boot on the simulator

**Files:** Create `apps/mobile/{package.json,app.json,tsconfig.json,metro.config.js,babel.config.js,index.ts,.env.example,README.md}`, `apps/mobile/app/_layout.tsx`, `apps/mobile/app/index.tsx`, `apps/mobile/src/stubs/empty.js`. Modify `.gitignore` (ios/, android/, .expo/ under apps/mobile).

- [ ] Create the app from `create-expo-app@latest` (SDK 58, default router template), strip demo screens, rename package to `mobile`, add workspace deps `@store/storefront-kit`, `@store/core`, `@store/analytics` (`workspace:*`).
- [ ] `metro.config.js`: `getDefaultConfig` with monorepo `watchFolders` = repo root and `nodeModulesPaths` for app + root; `resolveRequest` maps `sanitize-html` to `src/stubs/empty.js`.
- [ ] `app.json`: name "Keva Ayurveda", slug `keva-ayurveda`, scheme `keva`, `ios.bundleIdentifier`/`android.package` `com.kevaayurveda.app`, plugins expo-router, expo-secure-store, expo-font, expo-image-picker (camera + photo copy from design 18b2), newArchEnabled.
- [ ] Verify: `pnpm --filter mobile typecheck` passes; `npx expo run:ios -d "iPhone 17 Pro"` shows the placeholder screen. Screenshot via `xcrun simctl io booted screenshot`.
- [ ] Commit `feat(mobile): scaffold Expo app in the monorepo`.

### Task 2: Theme contract, Keva theme, provider

**Files:** Create `src/theme/{types.ts,create-theme.ts,keva.ts,css.ts,ThemeProvider.tsx,index.ts}`, `src/theme/theme.test.ts`.

**Interfaces — Produces:**
- `type Theme = { colors: ColorRoles; type: Record<TypeRole, TextStyleToken>; space: SpaceScale; radius: RadiusScale; shadow: Record<'soft'|'lift'|'cta', ShadowToken>; fonts: { display: FontSet; body: FontSet } }`.
- `ColorRoles` keys: `background, backgroundAlt, surface, surfaceRaised, text, textMuted, textOnPrimary, textInverse, primary, primaryPressed, primarySoft, accent, accentText, inverse, inverseAlt, border, ring, danger, dangerSoft, success, successSoft, warning, warningSoft, overlay`.
- `TypeRole`: `display, title, section, cardTitle, productTitle, price, priceLg, lead, body, label, meta, eyebrow, badge`.
- `type ThemeOverrides = DeepPartial<Theme>`; `createTheme(base: Theme, ...overrides: ThemeOverrides[]): Theme` (deep merge, arrays replaced).
- `kevaTheme: Theme`; `doshaOverrides: Record<'vata'|'pitta'|'kapha', ThemeOverrides>` (accent roles only).
- `toCssVariables(theme: Theme, prefix = '--'): string` → `:root{--color-primary:#93da97;...;--space-4:16px;--radius-card:28px}`.
- `ThemeProvider({ theme, children })`, `useTheme(): Theme`.

- [ ] Tests (`tsx --test`): `createTheme(kevaTheme, { colors: { primary: '#000' } }).colors.primary === '#000'` and `.colors.surface === kevaTheme.colors.surface`; dosha override changes only `accent`/`accentText`/`primarySoft`; `toCssVariables(kevaTheme)` contains `--color-background:#ecf4e8` and `--space-4:16px`; a theme missing a role fails typecheck (`// @ts-expect-error`).
- [ ] Implement. Keva values from design tokens.json: background ivory `#ecf4e8`, backgroundAlt `#e1efdb`, surface `#f6faf3`, primary sage `#93da97`, primaryPressed mint `#abe7b2`, primarySoft `#cbf3bb`, text `#0d1f17`, textMuted `#3f5547`, accent `#5e8f36`, accentText `#3c6b22`, inverse `#12281e`, inverseAlt `#1b3a2b`, border `rgba(13,31,23,0.14)`, danger `#a3402f`. Type sizes from tokens' mobile values (display 30, section 22, cardTitle 18, body 16, meta 13, eyebrow 12 at 0.22em, badge 11). Space 4/6/8/12/16/20/24/28/40/64; radius sm 10, md 13, lg 16, xl 22, card 28, full 9999.
- [ ] Load Outfit 500/600 and Work Sans 400/500/600 in `app/_layout.tsx`; keep splash until loaded.
- [ ] Run tests + typecheck; commit `feat(mobile): theme contract and Keva theme`.

### Task 3: UI kit

**Files:** Create `src/ui/{Screen,Text,Button,IconButton,Card,Chip,Input,ListRow,Price,Badge,Sheet,ProductCard,Stepper,EmptyState,Header,SectionHeader,Divider,Radio,Icon,index}.tsx`; `app/dev/kit.tsx` (dev-only gallery route).

**Interfaces — Produces (props, all style from `useTheme()`):**
- `Text({ variant: TypeRole; tone?: 'default'|'muted'|'accent'|'inverse'|'danger'|'onPrimary' })`.
- `Button({ label, onPress, variant?: 'primary'|'dark'|'outline'|'ghost', size?: 'md'|'sm', block?, loading?, disabled?, icon? })`.
- `IconButton({ icon: IconName, onPress, raised?, badge?: number, accessibilityLabel })`.
- `Card({ tone?: 'surface'|'soft'|'inverse', padded?, onPress? })`, `Chip({ label, active?, onPress, icon? })`, `Input({ label?, icon?, prefix?, error?, ...TextInputProps })`, `ListRow({ icon?, title, subtitle?, right?, onPress? })`, `Price({ amount, compareAt?, size?: 'md'|'lg' })`, `Badge({ label, tone: 'sale'|'rx'|'neutral'|'success'|'warning' })`, `Sheet({ visible, onClose, children })`, `ProductCard({ title, imageUrl, price, compareAt?, badge?, onPress, onAdd? })`, `Stepper({ value, onChange, min?, max? })`, `EmptyState({ icon, title, body?, action? })`, `Header({ title?, onBack?, right? })`, `SectionHeader({ title, actionLabel?, onAction? })`, `Radio({ selected })`, `Screen({ scroll?, padded?, tone?: 'default'|'inverse', footer?, children })` (safe areas + mesh background).
- `Icon({ name: IconName, size?, tone? })` maps names to lucide icons; `IconName` is a string union.

- [ ] Build the gallery route rendering every component/variant; screenshot it in the simulator with Keva theme and with a test override (`createTheme(kevaTheme, { colors: { primary: '#f4b400', ... } })`) to prove a palette swap changes everything.
- [ ] Grep check: `rg -n '#[0-9a-fA-F]{3,8}' apps/mobile/src/ui` returns nothing.
- [ ] Commit `feat(mobile): UI kit on theme roles`.

### Task 4: Data layer (config, API, Supabase session, cart store)

**Files:** Create `src/brand.ts`, `src/lib/{config.ts,api.ts,supabase.ts,secure-storage.ts,query.tsx,cart-store.ts,cart-context.tsx}`, tests `src/lib/{secure-storage,cart-store}.test.ts`.

**Interfaces — Produces:**
- `config: { apiUrl, supabaseUrl, supabaseAnonKey, mediaBaseUrl }` (throws at start-up naming the missing var).
- `api: StoreApi` (createStoreApi), `catalog: Catalog` (createCatalog with `brandName`), `mediaUrl(path)`.
- `getSupabase(): Promise<SupabaseClient>` (auth storage = `secureStorage`, `detectSessionInUrl:false`, `autoRefreshToken` toggled by AppState).
- `secureStorage: { getItem(k), setItem(k,v), removeItem(k) }` chunking values into ≤1800-byte SecureStore entries (`k`, `k.__n`, `k.__0..n`), injectable backend for tests.
- `cartReducer(state: CartRef|null, action)` pure; `CartProvider`, `useCart(): { cart: Cart|null, count, add(variantId, qty), update(lineId, qty), remove(lineId), applyCode(code|null), refresh(method?), clear(), busy, error }`; persists `{id, token}` in AsyncStorage key `keva_cart`; on API 404 or 409 `cart already checked out` → `clear()`.
- `QueryProvider` (TanStack Query client, retry 2 for GET).
- `brand = { name: 'Keva Ayurveda', whatsapp: '<from storefront content>', phone, supportEmail }`.

- [ ] Tests: 5 KB round-trip and removal through `secureStorage` with an in-memory backend; `cartReducer` stores token from create, clears on `expired`; `useCart` clear rule exercised through `shouldClearCart(err)` → true for 404 and 409 checked-out, false for 409 out_of_stock.
- [ ] Implement; wrap root layout in `QueryProvider > ThemeProvider > AuthProvider(getSupabase) > CartProvider`.
- [ ] Commit `feat(mobile): API, session storage and cart store`.

### Task 5: Onboarding and sign-in (design 01–04)

**Files:** `app/(auth)/{_layout,welcome,phone,verify,details}.tsx`, `src/features/auth/{WelcomeCarousel,PhoneForm,CodeInput,DetailsForm,useProfile}.tsx`, `app/_layout.tsx` guard.

- [ ] Welcome: 3-slide carousel (copy from design 01), "Get started" → phone.
- [ ] Phone/verify use the kit's `usePhoneOtp({ getSupabase, requestSms: api.auth.otpChannel })`; show "on WhatsApp" unless `viaSms`; resend countdown; 6-box code input with `textContentType="oneTimeCode"`.
- [ ] Details: full name + email saved with `supabase.auth.updateUser({ data: { full_name, contact_email } })`; skipped when metadata already has `full_name`.
- [ ] Guard: not signed in → `(auth)/welcome`; signed in without name → details; else tabs. Browsing the store is allowed signed out? No: per design, sign-in first.
- [ ] Simulator: send a code to a test number, enter it, land on home. Commit `feat(mobile): phone sign-in and onboarding`.

### Task 6: Home and Store (design 07a/07d, 17, 18)

**Files:** `app/(tabs)/{_layout,index,store}.tsx`, `app/product/[handle].tsx`, `src/features/shop/{queries.ts,HomeScreen,StoreScreen,ProductScreen,ProductGrid,CategoryChips,SearchBar}.tsx`.

**Interfaces:** `useCollections()`, `useCollectionProducts(handle|null)` (null = featured), `useSearch(q)` (debounced 300 ms, ≥2 chars), `useProduct(handle)` → `api.request('/v1/products/:handle')` typed `ProductDetail & { rxRequired: boolean }`.

- [ ] Tabs: Home, Store, Care (floating bar per design); header with cart badge + account avatar.
- [ ] Home: booking card (→ Care), "Shop" featured row, speciality tiles from storefront content where static (no doctor slots).
- [ ] Store: search, collection chips, 2-column grid with Sale/Rx badges and quick add (single-variant products add directly; otherwise open product).
- [ ] Product: media pager, title, price/MRP, variant chips (option1), Rx note, stepper + "Add to cart" (or "Upload prescription to add" when `rxRequired` and prescription mode ≠ off → Task 7 route).
- [ ] Simulator: browse, search "ashwagandha", open product, add to cart, badge updates. Commit.

### Task 7: Cart and prescription upload (design 18b, 18c, 19)

**Files:** `app/cart.tsx`, `app/prescriptions/upload.tsx`, `src/features/cart/{CartScreen,CartLineRow,CouponField,TotalsCard}.tsx`, `src/features/prescriptions/{usePrescriptions,uploadPrescription}.ts`, `UploadScreen.tsx`.

**Interfaces:** `usePrescriptions()` → `{ mode, items }` from `GET /v1/prescriptions`; `uploadPrescription(file: { uri, mimeType, size }): Promise<{ id }>` = compress images to ≤2000 px (expo-image-manipulator, JPEG 0.8) → `POST /v1/prescriptions/upload-url` → PUT to `signedUrl` → `POST /v1/prescriptions { path }`.

- [ ] Cart: lines with steppers, Rx badge, coupon apply/remove (`applyDiscount`), totals from `cart.totals`, prescription card when any `rxRequired` line and mode ≠ off (pick existing usable one or upload), "Proceed to checkout · ₹X".
- [ ] Upload: take photo / choose photo / PDF; review step; error copy for `file_too_large`, `file_type_mismatch`, `prescriptions_disabled`.
- [ ] Simulator: upload a photo from the simulator library; it appears as usable. Commit.

### Task 8: Checkout, payment, order placed (design 20, 20c, 21, 22)

**Files:** `app/checkout/{index,address,placed}.tsx`, `src/features/checkout/{CheckoutScreen,AddressList,AddressForm,PaymentMethodPicker,useCheckout}.ts(x)`, `src/lib/payment.ts`, test `src/lib/payment-outcome.test.ts`.

**Interfaces:** `openNativeRazorpay({ keyId, orderId, amount, currency, name, prefill, themeColor }): Promise<{status:'paid', ids} | {status:'dismissed'} | {status:'failed', code, description}>`; `placeNativeOrder(input: Omit<PlaceOrderInput,'items'|'themeColor'> & { themeColor }): Promise<PlaceOrderOutcome>` mirroring kit `placeOrder` (create → razorpay → `checkout.verify`), using kit `checkoutErrorInfo`.

- [ ] Test `mapRazorpayResult()` maps code 0/2 (`PAYMENT_CANCELLED`) → dismissed, other errors → failed, success payload → paid with the three ids.
- [ ] Addresses: list `GET /v1/account/addresses`, add form (`POST /v1/account/addresses`, PIN serviceability check `checkout.serviceability`), default selection; COD offered only when `totals.config.codEnabled` and serviceability `cod`.
- [ ] Place order with one idempotency key per attempt (`newIdempotencyKey`, kept in a ref, renewed only after success or a cart change); pass `prescriptionId` when required.
- [ ] Placed screen: order number, total, tracking timeline from `orders.get(id, bearer)` events; clears cart on confirmed.
- [ ] Simulator: COD order end to end if COD is on, else prepaid with Razorpay test key (sheet opens; dismissal handled). Commit.

### Task 9: Care, orders, account (design 09 booking request, 16)

**Files:** `app/(tabs)/care.tsx`, `app/account/{index,orders,order/[id],addresses}.tsx`, `src/features/care/BookingForm.tsx`, `src/features/account/*`.

- [ ] Care: booking request form (topic chips from storefront specialities, preferred date chips next 14 days, location) → `api.appointments.create`, success state with WhatsApp/call buttons (`Linking`); name/phone prefilled from session.
- [ ] Account: profile card (name, phone, email), counts (orders), rows: Orders, Prescriptions, Saved addresses, Help (WhatsApp), Sign out. Orders list + order detail (reuses tracking timeline from Task 8).
- [ ] Simulator: submit a booking request; see orders list. Commit.

### Task 10: Verification and wrap-up
- [ ] `pnpm --filter mobile test && pnpm --filter mobile typecheck && pnpm boundaries`.
- [ ] Full simulator pass: sign in → browse → product → cart → (Rx) → checkout → placed → account/orders → booking. Save screenshots to `~/Documents/keva-mobile-screens/`.
- [ ] Theme swap proof: run with `EXPO_PUBLIC_THEME=preview-gold` (dev-only override) and screenshot home.
- [ ] README in `apps/mobile`: run, env, theme how-to, what moves to the engine later.
