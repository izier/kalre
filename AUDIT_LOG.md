# Kalre — 5-Cycle Cross-Project Audit Log

- **Branch:** `audit/5-cycle-polish` (branched from baseline commit `8676e4d` on `main`)
- **Product Scope:** Calorie, macro, activity, meal-plan, and nutrition tracking across Web/PWA (`webapp/`) and Telegram Bot + Mini App (`backend/`). Strictly independent of Slera (zero cross-app auth, DB, or handoff coupling).

## Prioritized Audit Backlog (Baseline)
1. **[Cycle 1 — Done]** Scrub unauthorized Slera marketing copy and unrequested `handoff=v1` cross-app plumbing; fix Quick Capture bottom sheet labels (`App.tsx` + `shell.ts`).
2. **[Cycle 2 — Pending]** Eliminate 32 hardcoded hex values outside `webapp/src/styles/tokens.css`, align neutral tertiary text tokens, strip decorative gradients (`app.css:657`) and glow shadows, replace CSS comments referencing Slera, and remove inline style overrides in `App.tsx` / `AdaptiveAppShell.tsx` / `BottomSheetModal.tsx`.
3. **[Cycle 3 — Pending]** Add smooth iOS-style functional transitions (`BottomSheetModal` backdrop/slide, `FaqSection` accordion, hero specimen mode transitions, dashboard tab transitions, reduced-motion coverage) and audit responsive rendering across `320px–1600px+` (Light/Dark, ID/EN) via Chrome DevTools.
4. **[Cycle 4 — Pending]** Code-split heavy `TodayTab` panels & vendor chunks (`App.js` currently `635.14 kB` / `170.31 kB` gzip; `ProgressTab.js` `430.95 kB` / `118.84 kB` gzip) while preserving `sw.js` offline precaching; audit `backend/src/bot/` (`router.ts` unconditional 7-day reads on non-bot replies, status cleanup on errors); implement focus trap/restoration in `BottomSheetModal` and replace `<div role="button">` KPI tiles in `SettingsPage`.
5. **[Cycle 5 — Pending]** Full regression sweep across static domain wall scans, typecheck, build, unit/regression tests, and final multi-viewport visual verification.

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
