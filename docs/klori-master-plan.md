# Klori Master Plan — Zero-Friction Nutrition

Last updated: 13 December 2026  
Status: Pre-launch development sprint (Week 1)

## 1. Strategic North Star

**Thesis:** Compete and win by eliminating more daily logging and decision friction than any alternative—not by adding more tabs, modes, or features.

Calorie tracking has an 80%+ drop-off rate for one reason: logging feels like homework. Klori's edge is turning nutrition tracking from a *post-meal guilt ledger* into an **under-10-second meal decision and 2-tap repeat habit**, tailored first for real Indonesian mixed meals and rupiah budgets, then architected cleanly for global PPP expansion.

### Commercial & Economic Guardrails

| Guardrail | Target | Why It Matters |
|---|---|---|
| **Average AI serve cost** | `< Rp3,000 / month` (`< USD 0.20`) per active user | Required to price affordably in Indonesia while keeping `>= 70%` gross margin after store/payment fees. |
| **Zero-AI repeat target** | `>= 60%` of returning-user meal logs use **0 AI calls** | Saved favorites, 2-tap repeats, local component scaling, local portion lookup, and HealthKit/Health Connect workouts improve margins as users retain. |
| **Indonesia pricing floor** | `Rp29,000–Rp39,000 / mo` or `Rp199,000–Rp249,000 / yr` (or `Rp99k–Rp119k` 90-day goal pass) | Avoids a margin-negative race to the bottom while remaining accessible; exact tier validated after real AI cost metering. |
| **Global PPP pricing** | Tier-1 English (US/EU/UK/AU/SG): `USD 4.99 / mo` or `USD 39.99 / yr` | Feels dramatically cheaper than USD 12–20/mo Western apps while generating ~3–4x Indonesia ARPU. |
| **Trial model** | Usage-capped **7-day trial** (e.g., 10–15 AI actions + unlimited 2-tap repeat/manual edits) | Caps trial AI exposure while letting users experience a full week + Sunday review (fixing the 72-hour hard-wall mismatch). |
| **Market sequence** | Build bilingual + PPP-ready from Day 1; **prove retention in Indonesia first**, then turn on Tier-1 English | Prevents boiling the ocean before Day-7 retention is proven. |

---

## 2. Current Baseline (End of Week 1)

Already built across the initial rapid sprint (v1.1–v1.5):
- Bilingual (ID/EN) backend + Telegram bot (`backend/src`) and React PWA/Mini App (`webapp/src`) on Firebase Functions (`asia-southeast1`), Firestore, and Firebase Hosting (`klori.web.app`).
- Component-level food editor, saved favorites & 2-tap repeat, diary coverage markers, meal-check & multi-dish comparison with rupiah limits, adaptive meal planning, weekly reviews, coaching notes, offline drafts, and Midtrans Snap sandbox checkout.
- 22 curated TKPI 2017 Indonesian entries (`backend/src/services/indonesianFoods.ts`) + 23 USDA entries (`backend/src/services/referenceFoods.ts`), 125+ backend/emulator tests, and an automated food benchmark (`npm run benchmark:food`).

### Known Gaps to Fix Before Public Launch
1. **Unmetered, uncapped AI usage** — no `usageMetadata` token/cost logging, no per-user rate limits, and expensive default routing (`gemini-4-neon` on Consult in `backend/src/config/models.ts`).
2. **Split account identities** — Email and Telegram profiles are completely siloed; purchasing on one does not unlock the other.
3. **UI/UX overload** — 9 top-level tabs (`webapp/src/App.tsx`), 25+ bot commands (`backend/src/bot/commands.ts`), and rough edges from stopping mid-v1.5 make the product feel too complicated.
4. **Thin, gram-only food catalog** — 22 Indonesian entries require explicit gram weights rather than natural Indonesian serving units (`centong`, `potong`, `porsi`, `gelas`).
5. **Web Rupiah checkout pending Midtrans review** — and prepaid web/Stars plans lack auto-renewal (solvable via native Play Billing / Apple StoreKit in Stage 4).

---

## 3. Staged Execution Plan

### Stage 1 — Foundation: AI Cost Control & Unified Account Identity
**Goal:** Make Klori economically safe to run at low global prices and eliminate identity fragmentation while the user base is still tiny.

#### 1A. AI Metering, Model Routing, Caching & Fair-Use Guardrails
- **Token & cost telemetry:** Capture Gemini `usageMetadata` (input, output, and reasoning tokens, retries, latency, model, feature) on every call in `backend/src/services/gemini.ts`. Store privacy-safe aggregate usage records per account and feature (no meal text, photos, or chat bodies in cost logs). Expose median and p90 cost per trial and per active month in the Admin panel.
- **Model tiering audit:** Re-evaluate `backend/src/config/models.ts`. Stop defaulting routine `/consult` questions to `gemini-4-neon`; route standard Q&A, food text parsing, and menu extraction to fast, low-cost models (Flash-Lite / Hydrogen tier) and reserve heavier models strictly for rare complex cases or capped quotas.
- **Deterministic-first & response caching:** Bypass AI whenever deterministic local math, saved favorites, or exact catalog matches apply. Add normalized caching for repeated common dish/menu lookups and deduplicate accidental rapid retries.
- **Per-user fair-use quotas & rate limits:** Enforce sensible daily/monthly AI action ceilings (e.g., separate caps for Consult messages, 7-day meal plan regenerations, and photo/menu scans) with clear, friendly in-app messaging so power users or abuse loops cannot create negative unit margins.
- **Usage-capped 7-day trial:** Update `backend/src/services/access.ts` from a 72-hour unlimited wall to a 7-day trial capped by AI action count (while keeping unlimited manual/favorite logging during the trial).

#### 1B. Canonical Account Linking
- **Unified identity model:** Decouple internal `accountId` from auth providers so one account owns one diary, one favorites list, one coaching profile, and one entitlement status.
- **Supported providers:** Email/Password, Google Sign-In, Telegram (bot + QR login), and **Sign in with Apple** (mandatory before iOS App Store submission).
- **Safe linking flow:** Require proof of both identities before linking, preview any diary/entitlement merge conflicts explicitly, and ensure linking never duplicates or drops paid access.

**Stage 1 Exit Criteria:**
- Every Gemini call logs token/cost telemetry; Admin view shows median & p90 cost per account/feature.
- Simulated heavy-user workloads stay below the `Rp3,000/month` average target and cleanly hit fair-use caps without errors.
- A single user can log in via Web (Email/Google) and Telegram and see the exact same diary and membership status.
- `npm run typecheck`, `npm run build`, and Firestore emulator tests pass.

---

### Stage 2 — Subtractive UX Surgery & Zero-Friction Web/PWA Polish
**Goal:** Cut cognitive load in half so a brand-new user understands Klori in 5 seconds and completes their first useful meal decision in under 10 seconds.

#### 2A. Simplify Navigation & Progressive Disclosure
- **Collapse 9 tabs to 3–4 core tabs** in `webapp/src/App.tsx`:
  1. **Today** — remaining calories/protein, 1-tap photo/text/check entry, and pinned 2-tap repeat meals.
  2. **Decide / Plan** — meal comparison (*"Bisa makan ini?"* / *"Bandingkan makanan"*) and adaptive meal plan.
  3. **Progress** — clean 7/30-day trend, weight chart, and weekly review summary.
  4. **Profile / More (drawer or sheet)** — Goals, Coaching Notes, Tracking Focus, Membership, Settings, and Admin (admin-only).
- **Hide experimental clutter:** Move `TrainerPilot`, 6 tracking-mode toggles, and advanced budget rules out of the first-run path behind opt-in settings or feature flags until the core loop is effortless.
- **Finish & audit v1.5 rough edges:** Clean up incomplete transitions, redundant banners, and bilingual copy inconsistencies across `webapp/src/components/` and `backend/src/i18n/`.

#### 2B. Nail the Core 10-Second Frictionless Loops
- **Decision-first landing page:** Update `webapp/src/components/PublicSite.tsx` hero copy away from `"Foto. Catat."` (which sells the chore) to the lunch-decision & protein-per-rupiah promise, keeping the zero-AI interactive nasi Padang demo front and center.
- **2-tap repeat perfection:** Surface top 3 frequent/yesterday meals right next to the primary log action on Today; guarantee 2 taps, instant local confirmation, undo support, and 0 AI calls.
- **1-line natural batch logging:** Support casual multi-meal text input (e.g., *"Pagi 2 telur rebus, siang nasi padang rendang nasi setengah, sore es kopi susu"*) returning editable component drafts in one pass.
- **Android PWA Share Target (`share_target`):** Configure `webapp/public/manifest.webmanifest` and route handling so installed Android PWA users can tap **Share** on a GoFood, GrabFood, ShopeeFood, or workout screenshot and send it directly into Klori for 1-tap review and logging.

**Stage 2 Exit Criteria:**
- Mobile (360px) and desktop (1280px) views have at most 4 primary navigation items and zero redundant cards on Today.
- Returning user logs a familiar lunch in `<= 2` taps and `0` AI calls; new user completes a meal comparison or photo log in `< 10` seconds median.
- Sharing a food/menu screenshot into the installed Android PWA opens directly in Klori's review flow.

---

### Stage 3 — Real Food Intelligence (Local Portion Moat)
**Goal:** Turn spare AI quota into a real, defensible Indonesian + global food database that works without a kitchen scale.

#### 3A. Natural Serving-Unit Schema & Catalog Expansion
- **Extend `backend/src/services/indonesianFoods.ts` schema** to include realistic household and vendor serving units alongside 100 g TKPI values (e.g., `1 centong nasi = 100 g`, `1 porsi nasi = 200 g`, `1 potong rendang`, `1 potong ayam geprek dada/paha`, `1 sendok sayur kuah gulai`, `1 mangkok soto`, `1 gelas es kopi susu gula aren`, `1 butir telur balado`).
- **Expand catalog from 22 to 200–300+ verified Indonesian staples** covering warteg, nasi Padang, soto/bakso/mie, street food, home cooking, snacks, and modern coffee/tea drinks (preserving TKPI provenance and explicit uncertainty labels).
- **Strengthen global USDA baseline** (`backend/src/services/referenceFoods.ts`) with common international everyday staples and natural serving units (`slice`, `cup`, `scoop`, `piece`, `bowl`) to support Stage 5 English expansion.

#### 3B. Real-World Accuracy Benchmark
- Expand `backend/benchmarks/foodCases.ts` with 20–30 real (consented/personal) Indonesian lunch plates, warteg orders, and actual GoFood/GrabFood/ShopeeFood menu & checkout screenshots.
- Measure identification accuracy, omitted components, median/p90 calorie & protein error, latency, and token cost per task across 3 repeated runs. Iterate prompts and deterministic parsers until Klori reliably beats generic ChatGPT/Gemini on speed, Indonesian portion realism, and repeatability.

**Stage 3 Exit Criteria:**
- `>= 200` Indonesian dishes/components with natural serving units resolve deterministically without requiring gram weights.
- Real-world benchmark report shows consistent parsing on GoFood/GrabFood screenshots and documented error bounds.

---

### Stage 4 — Full Mobile App (Capacitor), True Passive Logging & Global PPP Billing
**Goal:** Ship Klori as a real Android & iOS app without rewriting the UI from scratch, unlocking store distribution, auto-renewing PPP subscriptions, and native passive logging.

#### 4A. Capacitor Mobile Packaging
- Wrap `webapp/` with **Capacitor** for Android and iOS (single shared React + TypeScript codebase).
- Add native camera shortcut, haptic feedback, and reliable local/push reminder notifications respecting account timezone.

#### 4B. Native Friction-Killers (Policy-Safe Passive Capture)
- **Workouts & Weight Auto-Logging:** Integrate **Health Connect (Android)** and **Apple HealthKit (iOS)** to automatically sync workouts (duration, type, active calories) and smart-scale weigh-ins with zero manual entry and zero AI cost.
- **Native Share Sheet (iOS + Android):** Share GoFood/GrabFood/UberEats/DoorDash receipts, menu screenshots, or meal photos from any app directly into Klori.
- **Optional Opt-In Android Delivery Nudge (v2 experiment, Android only):** Using Android `NotificationListenerService` with strict prominent disclosure, detect completed food-delivery notifications (*"Pesanan dari [Resto] selesai"*) and send a **1-tap prompt** (*"Log your usual order from RM Sederhana?"* / *"Snap plate"*). Never silently guess invisible meal contents from a bank/QRIS total alone.

#### 4C. Global PPP Auto-Renewing Billing & Web Checkout
- **Mobile IAP (Primary Revenue Engine):** Integrate **Google Play Billing** and **Apple StoreKit** (directly or via RevenueCat) with:
  - Auto-renewing monthly & annual plans + localized **PPP pricing per country** (enabling Indonesian e-wallets like GoPay/DANA/OVO/ShopeePay/QRIS and global cards automatically).
  - Server-side receipt/webhook verification mapped to the unified `accountId` from Stage 1.
- **Telegram:** Keep digital purchases inside Telegram on **Telegram Stars** (`backend/src/services/stars.ts`), tied to the same unified `accountId`.
- **Web Rupiah Checkout (Midtrans):** Once Midtrans merchant approval completes, enable live Snap/QRIS checkout on web and verify a real low-value transaction, webhook signature, refund, and entitlement update end-to-end. If Midtrans review stalls indefinitely or requires entity docs not yet in place, switch web checkout to a faster local gateway (e.g., Xendit/Mayar/Duitku).

> **Operational reference — Midtrans Sandbox Setup (retained from v1.5):**  
> Run locally against memory DB or Firestore emulator with `MIDTRANS_SANDBOX_SERVER_KEY` set in the runtime environment. Use a local dev email fixture (e.g., `web_sandbox_tester`), open `/miniapp?tab=membership`, create a sandbox order, and verify status via **Check status** or `POST /api/billing/midtrans/sandbox/notification`. Ensure server-side pricing, signed notification verification against Midtrans's status API, idempotent receipt writes, and full/partial refund entitlement recomputation before switching to production keys.

**Stage 4 Exit Criteria:**
- Android (`.aab`) and iOS (`.ipa`) builds install cleanly, sync Health Connect / HealthKit workouts & weigh-ins, and pass Share Sheet logging tests.
- End-to-end subscription purchase, auto-renewal, cancellation, and refund restore/revoke access accurately on the unified account across mobile, web, and Telegram.

---

### Stage 5 — Closed Beta Validation & Phased Launch
**Goal:** Validate real human retention and unit economics before spending a single rupiah on marketing.

#### 5A. Mandatory 14-Day Closed Beta (15–20 Real Testers)
- Recruit 15–20 real Indonesian adults (gym-goers, office/kos lunch buyers who buy prepared meals `>= 3x/week`)—simultaneously satisfying Google Play's personal-account closed-testing requirement.
- Observe real usage without hand-holding after Day 1. Track:
  - Where users hesitate or abandon flows (fix UX friction immediately).
  - Real measured AI cost per active user (median and p90).
  - Voluntary logging on **Day 3, Day 7, and Day 14**.

#### 5B. Public Launch & Expansion Gates

| Gate | Metric / Evidence | Decision |
|---|---|---|
| **Gate 1 — Closed Beta Readiness (Day 14)** | `>= 50%` of testers voluntarily log on `>= 4` distinct days in Week 1; median AI cost `< Rp3,000/user/mo`; zero critical billing/sync bugs. | **Pass →** Open Public Play Store / App Store + Web launch in Indonesia. **Fail →** Fix top 2 friction blockers and re-test before launching. |
| **Gate 2 — Indonesia B2C Traction (Day 60)** | `>= 8%` trial-to-paid conversion AND `>= 50%` Month-2 retention (auto-renewing) with `>= 65%` gross margin after store + AI fees. | **Pass →** Scale organic short-form video (real GoFood/Padang protein-per-rupiah breakdowns) + turn on **Tier-1 English PPP launch** (US/UK/SG/AU at `USD 4.99/mo`). |
| **Gate 3 — B2B2C Pivot / Parallel Track** | If standalone B2C retention lags (`< 40%` Month-2) OR trainers/coaches pull strongly for client seats. | Launch a paid **Klori for Coaches & Catering** cohort (`Rp250k–Rp500k/mo` for 15–30 client seats) before building any heavy coach portal. |

---

## 4. Verification Checklist (Every Stage)

Before closing any stage, run and record results for:
```bash
npm run typecheck
npm run build
npm test
firebase emulators:exec --only firestore --project demo-klori-checks "npm test"
npm run benchmark:food
```
Additionally verify both Indonesian and English UI at `360px` (mobile) and `1280px` (desktop), and never ship a stage that increases AI cost per active user or adds navigation steps to the core meal-logging loop.
