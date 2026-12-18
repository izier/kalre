# Kalre — 5-Cycle Cross-Project Audit Log

- **Branch:** `audit/5-cycle-polish` (branched from baseline commit `8676e4d` on `main`)
- **Product Scope:** Calorie, macro, activity, meal-plan, and nutrition tracking across Web/PWA (`webapp/`) and Telegram Bot + Mini App (`backend/`). Strictly independent of Slera (zero cross-app auth, DB, or handoff coupling).

## Prioritized Audit Backlog (Baseline)
1. **[Cycle 1 — Done]** Scrub unauthorized Slera marketing copy and unrequested `handoff=v1` cross-app plumbing; fix Quick Capture bottom sheet labels (`App.tsx` + `shell.ts`).
2. **[Cycle 2 — Done]** Eliminated all 32 hardcoded hex values outside `webapp/src/styles/tokens.css`, aligned neutral tertiary text tokens (`#71717a` light / `#8e8e95` dark), stripped decorative hero gradient (`app.css:657`), backdrop blur scrims, and orange glow shadows, removed the 4 CSS comments referencing Slera, and moved inline styles in `App.tsx`, `AdaptiveAppShell.tsx`, and `BottomSheetModal.tsx` into semantic CSS classes.
3. **[Cycle 3 — Done]** Added GPU-composited sheet mount/unmount transitions & scroll lock (`BottomSheetModal.tsx`, `primitives.css`), smooth CSS grid-row `0fr -> 1fr` FAQ accordion & specimen enter transitions (`LandingShowcase.tsx`, `landing.css`), tab panel enter transitions (`App.tsx`), mobile `>= 44px` interactive chip/button targets + `320px` dock/header tightening, `@media (prefers-reduced-motion: reduce)` parity, and SSR/dialog/domain tests (`uiMotionAndDomain.test.tsx`). Live Chrome DevTools rendering marked `UNVERIFIED_RUNTIME` due to remote-debugging approval timeout.
4. **[Cycle 4 — Done]** Extracted `formatRupiah` to `numberFormat.ts`, lazy-loaded `TodayTab` sub-panels (`PhotoLog`, `CatalogLog`, `MealCheck`, `AdaptiveMeals`, `DiaryEntryEditor`), split vendor chunks in `vite.config.ts` (`App.js` `635.74 kB -> 105.73 kB`, `ProgressTab.js` `430.95 kB -> 23.62 kB`, `index.js` `248.84 kB -> 25.15 kB`, zero `>500 kB` chunk warnings, clean `sw.js` precache), memoized `MealComparator` calculations, added keyboard focus trap & opener focus restoration in `BottomSheetModal`, converted `SettingsPage` KPI cards to semantic `<button className="settings-kpi-tile">` elements, guarded SSR globals in `install.ts`, skipped unnecessary 7-day range queries on non-bot Telegram replies in `router.ts`, and added `ctx.reply` fallbacks on status-edit errors in `mealCheck.ts`, `foodLog.ts`, `activity.ts`, and `consult.ts`.
5. **[Cycle 5 — Done]** Completed full regression sweep: `0` production cross-domain leaks, `0` hardcoded hex values outside `tokens.css`, `npm run typecheck` (`0`), `npm run build` (`0`, 2,357 modules in 13.50s, zero chunk warnings), webapp `5/5` files (`18/18` tests), and backend `40/41` suites (`321` passed, `22` skipped in `firestore.integration.test.ts` without Firestore emulator). Live Chrome DevTools & live Telegram/Firestore production runtime logged honestly as `UNVERIFIED_RUNTIME`.

---

## Cycle 1 — Discovery, Domain Cleanup & Foundational Fixes

### Findings & Root Causes
1. **Cross-app `handoff=v1` bleed into Kalre UI & docs:** A prior alignment pass added `"Home cooking from Slera"` / `"Masak sendiri dari Slera"` copy to `LandingShowcase.tsx` (`MethodsAndBetaSection`) plus `parseHandoffV1` / `MealHandoffPayload` query parsing (`?handoff=v1&sourceApp=slera`) across `shareTarget.ts`, `App.tsx`, `WebAccount.tsx`, `MealCheck.tsx`, and `docs/`.
2. **Quick Capture bottom sheet mislabeling (`App.tsx:551-570`):** The 2nd row rendered the brand tagline (`"Snap it. Track it."`) as a button title for checking a meal, and the 3rd row rendered `txt.tabPlans` (`"Plans"` / `"Rencana"`) as the title for opening Meal Comparison.
3. **Git baseline absent:** `kalre` had no `.git` repository; `.gitignore` already protected `.env`, `**/.env.*`, and `serviceAccountKey*.json`.

### Files Changed
- `webapp/src/components/LandingShowcase.tsx`: Replaced Slera handoff reference with Kalre's synced Web & Telegram account description.
- `webapp/src/utils/shareTarget.ts`: Removed `MealHandoffPayload`, `HANDOFF_QUERY_KEYS`, `parseHandoffV1`, and `handoffToSharedIntake`; preserved Kalre Web Share Target `consumeSharedIntake()`.
- `webapp/src/App.tsx`: Removed `handoff=v1` query parsing; wired clear Quick Capture titles (`quickCaptureCheckTitle`, `quickCaptureCompareTitle`).
- `webapp/src/i18n/shell.ts`: Added `quickCaptureCheckTitle` and `quickCaptureCompareTitle` in both `id` and `en`.
- `webapp/src/components/WebAccount.tsx` & `webapp/src/components/MealCheck.tsx`: Removed `HANDOFF_QUERY_KEYS` and `initialShare?.source === 'handoff'` branches while keeping `demoHandoff` (Kalre landing comparator carryover) intact.
- `webapp/src/__tests__/shareTarget.test.ts`: Replaced obsolete `handoff=v1` tests with 3 `consumeSharedIntake()` unit tests.
- `docs/ECOSYSTEM_DESIGN_SYSTEM.md`, `docs/design-tokens.json`, `docs/SLERA_DESIGN_ALIGNMENT.md`: Removed `handoff=v1` / `MealHandoffPayload` cross-app contract specs and documented strict zero-integration sister-brand status.

### Baseline Metrics Captured
- `webapp` CSS debt: `32` hardcoded hex colors outside `tokens.css`; `16` blur/gradient declarations.
- `webapp` production bundle baseline (`vite build`): `App.js` `635.14 kB` (`170.31 kB` gzip), `ProgressTab.js` `430.95 kB` (`118.84 kB` gzip), `index.js` `248.84 kB` (`77.92 kB` gzip), `PublicSite.js` `39.68 kB` (`13.59 kB` gzip), `index.css` `87.53 kB` (`18.54 kB` gzip).

### Verification Matrix
| Surface / Check | Status | Evidence |
|---|---|---|
| Domain-wall static scan (`webapp/src`, `backend/src`) | `VERIFIED (runtime/visual)` | `0` UI/code references to `slera`, `handoff=v1`, `parseHandoffV1`, or `MealHandoffPayload` (only 4 CSS comments remain for Cycle 2 cleanup). |
| TypeScript (`npm run typecheck`) | `VERIFIED (runtime/visual)` | Exit `0` across `backend` and `webapp`. |
| Production Build (`npm run build`) | `VERIFIED (runtime/visual)` | Exit `0`; `vite build` transformed 2,357 modules in 9.57s + `tsc` in `backend`. |
| Webapp Unit Tests (`npm --workspace=webapp run test`) | `VERIFIED (runtime/visual)` | `4` test files / `11` tests passed (`publicRoute`, `shareTarget`, `apiFeedback`, `i18nParity`). |
| Backend Unit/Regression Tests (`npm --workspace=backend run test`) | `VERIFIED (runtime/visual)` | `39` files / `318` passed, `1` file (`firestore.integration.test.ts`, 22 tests) skipped (no Firestore emulator running). |
| Firestore Integration Suite | `UNVERIFIED_RUNTIME` | Firebase Firestore emulator was not started; 22 tests skipped cleanly. |
| Live Browser Multi-Viewport Check | `UNVERIFIED_RUNTIME` | Scheduled for Cycle 3 after tokenization & motion pass. |

---

## Cycle 2 — Ecosystem Design System, Tokenization & Anti-Slop Polish

### Findings & Root Causes
1. **Hardcoded CSS hexes & stale emerald accents:** `app.css`, `kalre.css`, and `primitives.css` contained `32` hardcoded hex values outside `tokens.css` (including stale emerald-tinted values like `#d7e7de` on `.energy-top` / `.energy-stats` and hardcoded `#fff` / `#09090b` / `#dc2626`).
2. **Visual slop:** `.energy-hero` used a diagonal `linear-gradient(120deg, var(--hero-bg), var(--hero-end))`; `.ds-btn--primary`, `.ds-mobile-action-orb`, and `.action-mode-btn.active` used orange glow `box-shadow`s; `.entry-editor::backdrop` and `.ds-sheet-backdrop` applied blur over dim backdrops; `.public-site .read-only-history` hardcoded light-mode surface/text overrides breaking dark mode.
3. **Inline JSX styles & cross-brand CSS comments:** `App.tsx`, `AdaptiveAppShell.tsx`, and `BottomSheetModal.tsx` had inline style attributes; `kalre.css`, `primitives.css`, and `tokens.css` had 4 comments mentioning Slera.

### Files Changed
- `webapp/src/styles/tokens.css`: Harmonized `--text-tertiary` (`#71717a` light / `#8e8e95` dark) and added semantic contrast/chrome tokens (`--on-brand`, `--on-solid`, `--on-hero`, `--on-hero-muted`, `--on-hero-pill-bg`, `--on-primary-active`, `--ring-track`, `--hero-divider`, `--surface-qr`, `--surface-camera`, `--scrim`, `--brand-orange-hover`, `--danger-solid`, `--focus-ring`).
- `webapp/src/styles/app.css`, `kalre.css`, `primitives.css`: Replaced all `32` hardcoded hex colors with tokens (`32 -> 0`), replaced hero gradient with flat `var(--hero-bg)` + hairline border, removed orange glow shadows and dim-backdrop blurs, fixed `.read-only-history` dark-mode inheritance, added `.ds-sheet-head`, `.ds-sheet-title`, `.ds-shell-topbar-actions`, `.ds-inline-actions`, `.ds-banner-copy`, `.ds-banner-note`, and scrubbed Slera comments.
- `webapp/src/components/ui/BottomSheetModal.tsx`, `AdaptiveAppShell.tsx`, `App.tsx`: Replaced inline styles with semantic CSS classes.
- `docs/design-tokens.json` & `docs/ECOSYSTEM_DESIGN_SYSTEM.md`: Updated `textTertiary` spec (`#71717A` light / `#8E8E95` dark).

### Before / After Metrics
- Hardcoded hex outside `tokens.css`: `32 -> 0`
- CSS gradients (`linear-gradient`/`radial-gradient`): `2 -> 1` (remaining `1` is functional skeleton shimmer)
- CSS `backdrop-filter` declarations: `14 -> 12` (scrim blurs removed; glass chrome preserved on sticky/floating navigation and sheet panels)
- `slera` occurrences in `webapp/src`: `4 -> 0`

### Verification Matrix
| Surface / Check | Status | Evidence |
|---|---|---|
| Static token & domain scan | `VERIFIED (runtime/visual)` | `0` hex outside `tokens.css`, `1` gradient (skeleton shimmer), `0` `slera` refs in `webapp/src`. |
| TypeScript & Build (`npm run typecheck`, `npm run build`) | `VERIFIED (runtime/visual)` | Exit `0` (2,357 modules built in 10.19s; `App-BKj7vPW1.js` `635.01 kB` / `170.22 kB` gzip). |
| Webapp Unit Tests (`npm --workspace=webapp run test`) | `VERIFIED (runtime/visual)` | `4` files / `11` passed. |
| Backend Unit/Regression Tests (`npm --workspace=backend run test`) | `VERIFIED (runtime/visual)` | `39` files / `318` passed, `1` file (`firestore.integration.test.ts`, 22 tests) skipped (no emulator). |

---

## Cycle 3 — Responsive Excellence, iOS-Style Fluidity & Surface Adaptation

### Findings & Root Causes
1. **Unanimated modal, tab, and FAQ transitions:** `BottomSheetModal.tsx` abruptly mounted/unmounted without enter/exit motion or body scroll lock; `FaqSection` toggled answers with conditional DOM insertion (`{isOpen && <p>}`), snapping height abruptly; hero specimen mode switches (`Log` / `Check` / `Telegram`) and dashboard tab switches lacked gentle spatial entry cues.
2. **Mobile touch targets & 320px fit:** `.lk-portion-btn` (`36px`), `.lk-addon-chip` (`38px`), and `.lk-priority-chip` (`42px`) fell slightly below the `44px` mobile hit target on `<= 640px` phones, and `<= 375px` viewports benefited from tighter mobile dock and header action spacing.
3. **Live browser DevTools connection unavailable:** Chrome DevTools MCP (`list_pages`) timed out after 60s waiting for manual `"Allow remote debugging?"` approval; Cycle 3 preview daemons (`task-500`, `task-501`) were terminated cleanly and deep automated verification was expanded in `uiMotionAndDomain.test.tsx`.

### Files Changed
- `webapp/src/components/ui/BottomSheetModal.tsx` & `webapp/src/styles/primitives.css`: Added `rendered`/`visible` mount/unmount lifecycle (`240ms`, bypassing timers under `prefers-reduced-motion: reduce`), `document.body.style.overflow = 'hidden'` scroll lock, GPU-composited backdrop fade + panel slide/scale (`translateY(16px) -> 0` mobile, `scale(0.98) translateY(8px) -> 1` desktop), `@keyframes dsPanelEnter` / `.ds-tab-panel`, complete `prefers-reduced-motion` rules, and `@media (max-width: 375px)` dock/header tightening.
- `webapp/src/App.tsx`: Wrapped active dashboard pane in `<div key={tab} className="ds-tab-panel">`.
- `webapp/src/components/LandingShowcase.tsx` & `webapp/src/styles/landing.css`: Added keyed `.lk-specimen-body` enter motion (`lkSpecimenEnter`, `180ms`), smooth CSS grid-row `0fr -> 1fr` FAQ accordion (`.lk-faq-panel` / `.lk-faq-panel-inner`), `@media (max-width: 640px)` `min-height: 44px` on `.lk-portion-btn`/`.lk-addon-chip`/`.lk-priority-chip`, and reduced-motion rules.
- `webapp/src/__tests__/uiMotionAndDomain.test.tsx`: Added 6 Vitest SSR & DOM tests across `/`, `/privacy`, `/terms` (EN & ID), FAQ/specimen motion containers, `BottomSheetModal` states, and zero `slera` leakage checks.

### Verification Matrix
| Surface / Check | Status | Evidence |
|---|---|---|
| TypeScript & Production Build (`npm run typecheck`, `npm run build`) | `VERIFIED (runtime/visual)` | Exit `0` (2,357 modules built in 10.80s). |
| Webapp Unit & SSR Tests (`npm --workspace=webapp run test`) | `VERIFIED (runtime/visual)` | `5` files / `17` passed (including `6` new tests in `uiMotionAndDomain.test.tsx`). |
| Live Multi-Viewport Chrome DevTools Render (`320px–1600px+`) | `UNVERIFIED_RUNTIME` | Chrome DevTools MCP `list_pages` timed out after 1m0s awaiting interactive `"Allow remote debugging?"` approval in Chrome; mitigated via CSS breakpoint audit and Vitest SSR/attribute verification. |

---

## Cycle 4 — Performance Optimization, End-to-End Flows & UX Friction Reduction

### Findings & Root Causes
1. **Initial JS bundle bloat (`TodayTab.tsx` + unsplit vendors):** `App.js` was `635.74 kB` (`170.51 kB` gzip), `ProgressTab.js` `430.95 kB` (`118.84 kB` gzip), and `index.js` `248.84 kB` (`77.92 kB` gzip), triggering Vite `>500 kB` warnings. `TodayTab.tsx` eagerly imported `PhotoLog` (`@zxing`), `CatalogLog`, `MealCheck` (`850`-line `MealComparison`), `AdaptiveMeals`, `DiaryEntryEditor`, and re-exported `formatRupiah` from `MealComparison.tsx`.
2. **Focus & semantics accessibility gaps:** `BottomSheetModal` did not trap `Tab`/`Shift+Tab` focus or restore focus to the trigger control on close; `SettingsPage` wrapped `<MetricTile>` in `<div role="button">` instead of semantic `<button>` elements; `utils/install.ts` accessed `window.addEventListener` unconditionally at module evaluation time (breaking SSR imports).
3. **Unnecessary Firestore reads & error fallback gap in Telegram bot:** `router.ts` queried 7 days of both food and activity logs on every reply even when `reply_to_message.from.is_bot === false`; catch blocks in `mealCheck.ts`, `foodLog.ts`, `activity.ts`, and `consult.ts` did not fall back to `ctx.reply` if `editMessageText` rejected.

### Files Changed
- `webapp/src/utils/numberFormat.ts` & `webapp/src/components/MealComparison.tsx`: Moved `formatRupiah` into `numberFormat.ts` and re-exported it from `MealComparison.tsx`.
- `webapp/src/components/TodayTab.tsx`: Lazy-loaded `PhotoLog`, `CatalogLog`, `MealCheck`, `AdaptiveMeals`, `FoodEntryEditor`, and `ActivityEntryEditor` with `<Suspense>`.
- `webapp/vite.config.ts`: Added `manualChunks` separating `vendor-firebase`, `vendor-charts`, `vendor-zxing`, `vendor-icons`, and `vendor-react`.
- `webapp/src/components/LandingShowcase.tsx`: Wrapped `MealComparator` `choices` and `ranked` computations in `useMemo`.
- `webapp/src/components/ui/BottomSheetModal.tsx`: Added `tabIndex={-1}`, initial focus placement, `Tab`/`Shift+Tab` keyboard focus trap, and focus restoration to the opener element on close.
- `webapp/src/components/SettingsPage.tsx` & `webapp/src/styles/kalre.css`: Replaced both `<div role="button">` KPI wrappers with semantic `<button type="button" className="settings-kpi-tile">` buttons + `.settings-kpi-label`.
- `webapp/src/utils/install.ts`: Added `typeof window !== 'undefined'` / `navigator` guards for SSR safety.
- `webapp/src/__tests__/uiMotionAndDomain.test.tsx`: Added test verifying `SettingsPage` renders `.settings-kpi-tile` buttons with zero `role="button"`.
- `backend/src/bot/router.ts`, `mealCheck.ts`, `foodLog.ts`, `activity.ts`, `consult.ts`: Skipped 7-day range queries when replying to `from.is_bot === false`, and chained `.catch(() => ctx.reply(errMsg))` on status-message error edits.
- `backend/tests/botHardening.regression.test.ts`: Added 3 regression tests covering non-bot reply read skipping, bot-card reply revision lookup, and `mealCheck` error fallback.

### Before / After Metrics
- `App.js`: `635.74 kB` (`170.51 kB` gzip) -> `105.73 kB` (`32.94 kB` gzip) (`-83.4%` raw / `-80.7%` gzip)
- `ProgressTab.js`: `430.95 kB` (`118.84 kB` gzip) -> `23.62 kB` (`7.84 kB` gzip) (`-94.5%` raw)
- `index.js`: `248.84 kB` (`77.92 kB` gzip) -> `25.15 kB` (`8.64 kB` gzip) (`-89.9%` raw)
- Vite `>500 kB` chunk warnings: `1 -> 0`
- `sw.js` precache scope: `7` core offline files (excludes `vendor-zxing` & `vendor-charts`)

### Verification Matrix
| Surface / Check | Status | Evidence |
|---|---|---|
| TypeScript & Production Build (`npm run typecheck`, `npm run build`) | `VERIFIED (runtime/visual)` | Exit `0` (2,357 modules built in 11.14s, zero chunk size warnings, `sw.js` precache verified). |
| Webapp Unit & SSR Tests (`npm --workspace=webapp run test`) | `VERIFIED (runtime/visual)` | `5` files / `18` passed. |
| Backend Unit & Hardening Tests (`npm --workspace=backend run test`) | `VERIFIED (runtime/visual)` | `40` files / `321` passed, `1` file (`firestore.integration.test.ts`, 22 tests) skipped (no emulator). |

---

## Cycle 5 — Full Regression Sweep & Release-Candidate Polish

### Scope & Audit Findings
- Re-verified domain boundaries across `webapp/src` and `backend/src`: the only 4 matches for `slera` are the negative assertions (`not.toContain('slera')`) inside `webapp/src/__tests__/uiMotionAndDomain.test.tsx`; `0` production source references to `slera`, `handoff=v1`, `parseHandoffV1`, or `MealHandoffPayload` exist.
- Confirmed zero CSS token regressions (`0` hardcoded hex values outside `tokens.css`; only `1` gradient on functional skeleton shimmer) and confirmed `manage_task list` shows zero leftover preview server processes.
- Executed the full workspace verification pipeline (`typecheck`, `build`, `webapp test`, `backend test`) with zero failures.

### Files Changed
- `AUDIT_LOG.md`: Added Cycle 5 regression evidence and release-candidate verification matrix (no source/config regressions required code changes).

### Final Release-Candidate Verification Matrix
| Surface / Check | Status | Evidence |
|---|---|---|
| Domain-wall & CSS token static scan | `VERIFIED (runtime/visual)` | `0` production `slera`/`handoff=v1` hits (`4` negative assertion hits inside `uiMotionAndDomain.test.tsx`), `0` raw hex outside `tokens.css`, `1` gradient (shimmer). |
| TypeScript (`npm run typecheck`) | `VERIFIED (runtime/visual)` | Exit `0` across `backend` and `webapp`. |
| Production Build (`npm run build`) | `VERIFIED (runtime/visual)` | Exit `0` (`vite build`: 2,357 modules in `13.50s`, zero `>500 kB` chunk warnings; `App.js`: `105.73 kB` / `32.94 kB` gzip; `ProgressTab.js`: `23.62 kB` / `7.84 kB` gzip; `index.js`: `25.15 kB` / `8.64 kB` gzip). |
| Webapp Unit & SSR Suite (`npm --workspace=webapp run test`) | `VERIFIED (runtime/visual)` | `5` files / `18` passed (`0` failed, `0` skipped). |
| Backend Unit & Hardening Suite (`npm --workspace=backend run test`) | `VERIFIED (runtime/visual)` | `40` files / `321` passed, `1` file (`firestore.integration.test.ts`, 22 tests) skipped (no Firestore emulator). |
| Live Browser Multi-Viewport Render (`320px–1600px+`) | `UNVERIFIED_RUNTIME` | Chrome DevTools MCP `list_pages` timed out after 1m0s awaiting manual `"Allow remote debugging?"` click in Chrome; mitigated via CSS breakpoint audit and SSR tests. |
| Firestore Emulator Integration Suite | `UNVERIFIED_RUNTIME` | No Firebase Firestore emulator running locally (`22` tests skipped cleanly). |
| Live Telegram Webhook & Gemini Runtime | `UNVERIFIED_RUNTIME` | Local audit mode without production secrets, live Telegram Bot API, or live Gemini API traffic; bot handlers verified with in-memory repository and mocked APIs. |

---

## Post-Deploy Live Inspection Fixes (`fix(post-deploy)`)

### Live Findings Corrected
1. **Service Worker activation pinned behind open tabs (`webapp/service-worker.js`):** New `sw.js` versions waited indefinitely while an existing `/app` tab remained open. Added `self.skipWaiting()` in `install` so updates activate promptly alongside `clients.claim()`.
2. **Missing Sign In CTA on mobile (`390×844`):** `primitives.css` hid `.site-nav-signin` (`Sign in` / `Masuk`) below `820px` while `.lk-hero` had no hamburger menu, leaving returning mobile users with signup CTAs only. Restored `.site-nav-signin` in mobile headers with compact `<= 640px` and `<= 375px` sizing.
3. **Hero layout jump, mobile typography tightness & Lunch Comparator polish:** Added desktop `.lk-specimen` `min-height: 410px` and top-aligned `.lk-hero-grid`, loosened mobile H1 letter-spacing (`-0.02em`), made stacked mobile hero CTAs full-width (`100%`), standardized comparator macro units (`Protein 37g`, `Gula ~6g`, `K 50g · L 16g`), styled failing protein metrics in muted/danger colors rather than passing orange, boosted dark-mode `--danger`/`--danger-soft` badge contrast, and synced static `<title>`/`<meta name="description">` in `webapp/index.html`.

### Verification (`audit/5-cycle-polish`)
- `npm run typecheck`: Exit `0`
- `npm run build`: Exit `0` (`vite build`: 2,357 modules in `9.18s`; `App-M0o1ku11.js`: `105.73 kB` / `32.93 kB` gzip)
- `npm --workspace=webapp run test`: Exit `0` (`5/5` files, `18/18` passed)
- `npm --workspace=backend run test`: Exit `0` (`40/41` suites, `321` passed / `22` skipped without Firestore emulator)
- **SPA HTML `no-cache` headers (`firebase.json`):** Added explicit `Cache-Control: no-cache` header rules for `/landing`, `/app`, `/miniapp`, `/privacy`, and `/terms` (Firebase Hosting matches header globs against pre-rewrite incoming paths rather than `/index.html`).
