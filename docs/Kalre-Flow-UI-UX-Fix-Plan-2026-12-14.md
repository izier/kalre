# Kalre · Product quality and UX improvement plan

**14 December 2026 · Second pass · Proposed changes, no deployment**

[Full test report, screenshots and interactive design](Kalre-Product-QA-2026-12-14.html) · [Original lunch journey](Kalre-Flow-UI-UX-Audit-2026-12-14.html) · [Earlier pre-tester brief](Kalre-Pre-Tester-Polish-and-Accessibility-Plan.md)

**Decision** — Hold wider testing of affected flows. A user can see a plausible answer and save the wrong calories, serving or day. A dropped response can double a workout or hide two missing meals. Fix those paths first. Continue isolated QA with synthetic records. Keep the current branding, prices, languages, seven-day trial and ten ranking priorities. Changes to charging failed AI requests and sparse-data guidance below are proposals.

**Success means** a person can explain what Kalre knows, choose a meal within their limits, see exactly what will be recorded and correct it without losing their work. A plan remains useful in the supermarket. A progress summary says what period it covers and how much data supports it. Account and device controls describe only available functions.

## Implementation order

This sequence replaces the earlier six-batch schedule. The final appendix retains the detailed comparison fixtures and original IDs 01–07. Use the register below to track work across the product. P0 blocks the affected flow or channel, P1 belongs in the next validation build and P2 is measured refinement. The IDs group related observations into work items, including design judgments and source risks. They are not counts of independent incidents.

| Order | Owner | Scope and dependency | Exit proof |
|---|---|---|---|
| 0 · Baseline | QA + full stack | Preserve a test for each row before changing its code. Start with A1–A8 and B1–B4. Run editor keyboard checks and capability gating in parallel. | Deterministic fixture, failing assertion, visible state, API result after reload and request count. |
| 1 · Accuracy | API + web | A1–A8, D1. Agree on amounts, evidence, date, eligibility and portion basis before changing the result UI. | Exact input and saved-data checks pass in both locales. Unresolved values require a decision. |
| 2 · Reliable saves | Data + web | B1–B4, C1, D3, D5. Implement the request contract alongside step 1, then integrate the review screen. | Lost-response, concurrent retry and middle-write failures pass against memory and Firestore. All errors are visible and actionable. |
| 3 · Daily use | Design + web | C2–C7, D2, D4, D6–D7. Use the revised data and error contracts. | Complete the task script with keyboard and touch. Compare taps, recovery, recall and visual snapshots. |
| 4 · Account and device | Web + native + QA | E1–E5. Immediately hide unsupported actions on affected builds. Finish integration independently of web diary work. | Trial labels match receipts. Capability matrix matches the installed build. Separate sign-off for each channel. |
| 5 · Efficiency and verification | Web + QA | F1, then repeat all affected suites and the preserved controls. | Trace and device evidence, validated targets or recorded exceptions, rollback rehearsal and release decision. |

## Reproduce the added accuracy checks

From the project root run `npm --workspace=backend run build` followed by `node docs/kalre-accuracy-probes.mjs`. The [offline diagnostic](kalre-accuracy-probes.mjs) covers A1–A3, A5 and A7. It found 12 differences in 26 field assertions, including nine parser differences, two eligibility errors for missing sugar or fat and one stale portion label. This deliberately selected sample includes positive controls. It cannot establish an overall error rate. Append `--strict` for a failing exit code on any difference. If the chosen solution asks for clarification instead of returning a numeric total, add a browser assertion for that path before adjusting the diagnostic.

## Work register

Each row gives a reproducible observation or a source risk, followed by the minimum change and retest. The [interactive report](Kalre-Product-QA-2026-12-14.html#findings) includes the method and screenshots where available.


### A · Numeric accuracy, decisions and dates

| ID | Reproduction and evidence | Fix and acceptance test |
|---|---|---|
| [A1](Kalre-Product-QA-2026-12-14.html#A1) · P0 | **Calories lose thousands** · API + UI. POST “pizza 1,200 kcal” and “susu 1.200 kkal”. Both stored 1 kcal. The diary awarded 92 and said “Virtually zero calories”. The parser alone also returned 1. | Parse grouping and decimal conventions with units. Ask if ambiguous. Both examples must yield 1,200 kcal or wait for confirmation. Suppress the score until resolved. |
| [A2](Kalre-Product-QA-2026-12-14.html#A2) · P0 | **Macro quantities shift columns** · API + parser. “protein bar protein: 20 g carbs: 18 g fat: 5 g 200 kcal” saved 20/20/18 g. “1 protein bar 210 kcal” locked 1 g protein. Parser alone took 150 g protein from “150g protein bar 230 kcal”. | Bind each numeric token once. Protect product names, counts and weights. Expect 20/18/5 and no inferred protein override on the other two. Preserve the passing value-first Indonesian example. |
| [A3](Kalre-Product-QA-2026-12-14.html#A3) · P0 | **The last calorie value wins** · API + parser. “yogurt 200 kcal + roti 150 kcal” produced 150. Parser-only probes also returned 150 for “2 bars 150 kcal each” and a 100 kcal basis for a doubled portion. | Separate item, per-serving and per-100 g scopes. Produce 350, 300 and 200 respectively when unambiguous. Otherwise show the interpretation before logging. |
| [A4](Kalre-Product-QA-2026-12-14.html#A4) · P0 | **A minimum disappears** · Chrome + WebKit. Warteg, Rp27,000, cheapest first, lele Rp18,000. Typing 25 clears the protein field. The 23 g option wins. Handoff drops the minimum in the tested flow. | Keep 25 through sign-in and use it in ranking. Telur and tongkol at Rp23,000 and 26 g wins. Test zero, blank and the boundaries in appendix 01. |
| [A5](Kalre-Product-QA-2026-12-14.html#A5) · P0 | **Unknown sugar passes a hard limit** · API + UI. Use a 0 g cap. Both rendang and rice lack sugar data. Score priority qualifies both. Low sugar gives no winner and implies a breach. A separate ranking probe also qualified missing fat under a 0 g fat cap. The Rp18,000 daily ceiling correctly beats Rp20,000 per meal. | Use meets, exceeds and unknown for every required field. Show “0 verified · 2 missing sugar values”. Keep rows inspectable. Known 0 qualifies, unknown never does. Keep the stricter budget. |
| [A6](Kalre-Product-QA-2026-12-14.html#A6) · P0 | **One share records the whole dish** · API + UI. Split 200 g rendang at Rp44,000 in two. Comparison shows 193 kcal, score 84. Confirmation can record 386 kcal at Rp22,000, score 80. Thirds have no equivalent choice. | Carry the exact fraction to review and save. The diary must show 100 g, 193 kcal and 22.6 g protein for one of two, or 129 kcal for one of three. Confirm payment separately. |
| [A7](Kalre-Product-QA-2026-12-14.html#A7) · P0 | **A portion changes but its name stays the same** · API + UI. Halve a 200 g dish and repeat it. Energy scales to 193 kcal. The old 200 g label persists. | Use one original quantity and derive both label and nutrients. After refresh, favorite, repeat and undo, each remaining half shows 100 g and 193 kcal. |
| [A8](Kalre-Product-QA-2026-12-14.html#A8) · P0 | **Different entry points write different days** · API + UI. From Sun 13 Dec, check and confirm rendang. The check mentions today. Mon 14 Dec changes from 450 to 643. Sunday stays 0. Typing rice writes 195 to Sunday. Historical text still refers to today. | Pin the date on every entry and receipt. Until historical checks are supported, offer an explicit switch to today before opening a check. Compare totals on both dates after reload. |

### B · Diary integrity and recovery

| ID | Reproduction and evidence | Fix and acceptance test |
|---|---|---|
| [B1](Kalre-Product-QA-2026-12-14.html#B1) · P0 | **A retry doubles a workout** · Fault injection. Let the server save “HIIT 31:37 127 kcal”, then drop its response and retry. Two 201s yield 254 kcal and 64 displayed minutes. The same food test returns 201 then 200 and one 193 kcal record. | Persist a request ID until acknowledged. Atomically replay one receipt for the same account and payload. Two intentional logs still count twice. Keep seconds until presentation. |
| [B2](Kalre-Product-QA-2026-12-14.html#B2) · P0 | **A failed three-meal save can lose two meals** · Repository fault + UI. Inject failure on the lunch write. A 500 leaves breakfast confirmed. Retrying the same ID returns breakfast alone, still 142 of 767 kcal. A clean run saves all three with one check but the receipt only details eggs. | Commit all three together, keep the complete receipt per request and show all three editable rows. Failure leaves zero new logs. Retry returns exactly 142 + 492 + 133, once. |
| [B3](Kalre-Product-QA-2026-12-14.html#B3) · P0 | **A totals edit removes the ingredients** · API + UI. Log 150 g rice and 100 g rendang. The correct 388 kcal costs no check. Set total to 450. Two component records become one manual item. Original weights and evidence disappear from the meal. | Keep a reversible manual total above the original recipe. Label the override and explain how recalculation affects it. Reverting must restore both items and 388 kcal. |
| [B4](Kalre-Product-QA-2026-12-14.html#B4) · P0 | **Failed edits have no actionable feedback** · Fault injection. Inject a 503 on Save Changes. The editor remains open with an unhandled error and no visible alert. One sheet accumulated four “Recorded spend” sections during editing. | Catch failures in the sheet. Preserve fields, focus a retry alert, retain old totals and reconcile success once. Use distinct sibling keys. Across ten edits exactly one spend control remains. |

### C · Usability and accessibility

| ID | Reproduction and evidence | Fix and acceptance test |
|---|---|---|
| [C1](Kalre-Product-QA-2026-12-14.html#C1) · P0 | **Keyboard users can leave an open editor** · Keyboard + axe. Open the meal editor. Focus starts on the body, Tab reaches outside the sheet and Escape does not dismiss it. Axe flags unnamed delete, fields and a select on edit screens. | Use a labelled dialog, isolate the background, contain focus and restore the opener. Name actions by meal or workout. Verify save, cancel and delete with only a keyboard. |
| [C2](Kalre-Product-QA-2026-12-14.html#C2) · P1 | **Mobile signup competes with the demo** · Browser. At narrow widths the floating action covers keyboard focus and competes with the transfer action. Sign-in is hard to find. Landing content measured 11,424 px at 320 px in WebKit. | Show Sign in in the header and a single contextual continuation with a limits summary. Collapse secondary explanation. Focus remains unobscured at 320 px with enlarged text. |
| [C3](Kalre-Product-QA-2026-12-14.html#C3) · P1 | **Setup and language lack continuity** · Browser. Long onboarding choices clip. Pace remains visible for maintenance. The expired session tested from an Indonesian entry showed Indonesian despite an English profile. Offline entry can also change language. | Let labels wrap and reveal relevant controls only. Restore account language on authentication, and use the last active app locale for offline launch. Test both language directions. |
| [C4](Kalre-Product-QA-2026-12-14.html#C4) · P1 | **Changing modes discards the comparison** · Browser. Fill two dishes, switch to single and return, or go into review and back. Previously entered choices and results disappear. | Hold the draft for this account, dialog and date. Return to the same row. Price or ranking edits make zero extra analysis calls. Clear on explicit close or account change. |
| [C5](Kalre-Product-QA-2026-12-14.html#C5) · P1 | **The answer lands outside the visible area** · Browser. After Compare, the result can be below the visible portion of the dialog with focus on the body. Long priority lists delay the decision. | Show the active conditions, three common priorities and More. Focus the result heading and show the first actionable option or shortfall immediately. Announce one update. |
| [C6](Kalre-Product-QA-2026-12-14.html#C6) · P1 | **The spending shortcut opens a different task** · Browser. “Compare meals and manage budget” opens Check one dish. The budget appears only after another tap. In settings a focus change saves immediately while a budget preset is only staged. | Open Compare with effective budget visible in one tap. Separate saved defaults from this comparison. Display “Unsaved” until save acknowledgement. Cancel must leave stored caps unchanged. |
| [C7](Kalre-Product-QA-2026-12-14.html#C7) · P2 | **Repeat and information hierarchy** · Browser + design. Saved and recent shortcuts can repeat the same meal. A long desktop entry spanned 112 characters. The mobile form puts many outlined actions on equal footing. | Deduplicate by source and serving, prioritize pinned and show three shortcuts plus All. Keep the full name accessible. Use one filled primary action and contextual secondary links. |

### D · Goals, plans, feedback and language

| ID | Reproduction and evidence | Fix and acceptance test |
|---|---|---|
| [D1](Kalre-Product-QA-2026-12-14.html#D1) · P1 | **An incompatible new goal silently becomes maintenance** · API + UI. At 63 kg change from lose to gain. The old target clears correctly. Entering 60 kg still saves a gain label with a zero adjustment, 2,220 kcal and no projection. | Reject a newly contradictory target inline and offer maintenance or a corrected weight. Preserve an achieved goal after a later weigh-in. Verify kg and decimal-comma input. |
| [D2](Kalre-Product-QA-2026-12-14.html#D2) · P1 | **Partial coverage makes advice hard to interpret** · API + UI. Two dates with 195 and 643 kcal correctly average 419. The calendar week shows 1/7 and rolling review 2/7. One complete day and six uncertain days still produce a specific shortfall prompt. | Print exact intervals, denominators and milestone criteria. Distinguish logged from complete days. With one complete day, ask to finish missing days before strong advice. Show 419 across two logged dates. |
| [D3](Kalre-Product-QA-2026-12-14.html#D3) · P1 | **A failed generation spends a trial check** · Fixture failure. Reject a fixture menu during generation. HTTP 500, one check consumed and an Indonesian error in English. A later valid menu generates correctly. | Reserve once per request and settle on usable output. Release a failed reservation or show an explicit adjustment. Keep inputs, localize errors and show the remaining balance at retry. |
| [D4](Kalre-Product-QA-2026-12-14.html#D4) · P1 | **Shopping progress disappears** · Browser. Generated list correctly combines 283 + 420 + 401 g of rice into 1,104 g. Check rice, open Progress and return. The tick has reset. | Persist by owner, plan version and canonical ingredient. Survive tab change and refresh. Retain unchanged lines on adaptation, flag changed quantities and offer a deliberate reset. |
| [D5](Kalre-Product-QA-2026-12-14.html#D5) · P1 | **An error exists outside the viewport** · Browser + API. With 15 of 15 trial checks used, an AI request returns 429. The alert is at y = −599 px. Input remains and catalog logging works. A dropped activity response also reports a remote error. | Use one local status next to the initiating action. Focus it on submit failure. Offer a free catalog route at zero balance, and Check status for a pending save. Never hide text behind the keyboard. |
| [D6](Kalre-Product-QA-2026-12-14.html#D6) · P1 | **English labels mix languages and counts** · Browser + source. “1 days”, K and L for carbohydrate and fat in English, plus Indonesian failure text. The mixed units are especially hard to interpret in a comparison. | Use shared translation keys for singulars, macro names and server error codes. Check 0, 1 and 2 in both languages, including the accessible names and failure cases. |
| [D7](Kalre-Product-QA-2026-12-14.html#D7) · P1 | **Secondary accessibility issues recur** · Axe + source. Date and ring controls show eight visible-name mismatches in a sampled Daily view. Axe flags a camera field, landing tab structure and contrast, QR contrast, trainer target spacing and the admin select. | Use visible text in names, labelled inputs, logical tab children and consistent contrast tokens. Inspect each flagged node in both themes and manually test spoken status and touch spacing. |

### E · Account and platform completeness

| ID | Reproduction and evidence | Fix and acceptance test |
|---|---|---|
| [E1](Kalre-Product-QA-2026-12-14.html#E1) · P1 | **Account recovery is buried** · Browser + source. The expired history action starts around y = 1,835 at 390 × 844. Opening 30-day history works. Membership refers to linking Telegram “below” while linking lives in Account. Price choices repeat. | Put View history and the relevant next action above the first fold. Deep-link to Account and return to Membership. Use one price list with availability beside each route. |
| [E2](Kalre-Product-QA-2026-12-14.html#E2) · P1 | **A trial is presented as a Stars payment** · Browser + source. Synthetic trial accounts show Telegram Stars in the admin list while the API source is trial and Stars payments are zero. The renderer defaults other sources to Stars. | Map each source explicitly. Use Unknown for future values. Verify trial, manual, request, paid and refunded fixtures against actual receipts. No trial counts as a paid conversion. |
| [E3](Kalre-Product-QA-2026-12-14.html#E3) · P0 | **Unsupported actions look available** · Source only. Android health sync returns empty arrays even when the provider exists. The interface can say ready. The Android purchase method rejects pending configuration. Membership and terms describe availability differently. | Gate purchase, restore and health controls on implemented, verified capability. Explain unavailable states before a tap. Do not report “no new records” until a real read succeeds. Block affected distribution until gated. |
| [E4](Kalre-Product-QA-2026-12-14.html#E4) · P1 | **The reminder switch can disagree with the device** · Source risk. The native toggle schedules three local alarms, but initial state comes from a web renewal preference. Disable can appear successful even if the scheduler returns false. | Read pending native IDs on entry and resume. Confirm cancellation before clearing state. Keep web renewal, local meal, Telegram and optional delivery notices distinct. Test denial, revoke and restart. |
| [E5](Kalre-Product-QA-2026-12-14.html#E5) · P1 | **Default Android lint does not finish** · Gradle. Debug build and the single example unit test pass. Standard lint fails in SarifReporter.computeContext on both attempts. A temporary Gradle override disabling SARIF completed with 0 errors and 19 warnings. | Reproduce with a pinned toolchain, correct the reporter failure and review warnings including manifest order, splash scaling and launcher resources. Add behavior tests for bridge status and reminders. |

### F · Performance

| ID | Reproduction and evidence | Fix and acceptance test |
|---|---|---|
| [F1](Kalre-Product-QA-2026-12-14.html#F1) · P2 | **High initial transfer and avoidable work** · Build + browser. Built entry JS 781,220 bytes, 219,487 gzip. Progress JS 429,730 and 118,327 gzip. Entry CSS 96,560 and 21,270 gzip. The first walkthrough also saw repeated budget reads. | Measure cold and warm paths. Coalesce identical in-flight reads per account and day. Defer optional code after profiling. Keep edits local. Retest stale budget invalidation and real-device input responsiveness. |

## Implementation details and edge cases

### 1. Make calorie and nutrient evidence inspectable

- **A1–A3** — In `backend/src/services/foodOverrides.ts`, retain the text span, value, unit, nutrient, item and basis of each claim. Extract counts, package weights, per-serving and per-100 g amounts before matching nutrients in either direction. Accept kcal and kkal. Keep kJ separate and avoid summing equivalent units. Handle Indonesian and English separators, including decimal grams. A count, item weight or macro token can be used only for its own role. Keep missing values distinct from zero.
- Carry that interpretation through `backend/src/api/server.ts` and the typed, photo, comparison and Telegram paths. For an unambiguous label preserve declared energy, even if rounded macros differ. For conflicting values, show the source, proposed total and editable item breakdown. Example prompt — “Did you mean 1,200 kcal for the entire meal?” Actions — “Use 1,200 kcal” and “Edit amount”. No silent rounding to 1, no duplicate AI call on correction. Do not force an extra review for an unchanged, unambiguous catalog shortcut.
- In `mealScore.ts` guard the low-energy shortcut. A valid low-energy item may retain its description. An uncertain reading shows “Check amount” and no high score or recommendation until resolved. Test zero, missing, unreadable, duplicate labels and conflicting totals. Compare the parsed object, confirmed entry, daily totals, repeat and history.
- **A4–A6** — In `mealDecisions.ts`, use a common eligibility result in UI, API, demo, spoken result and Telegram. Check hard requirements before ranking. For each missing required value show “Can't verify sugar” / “Data gula belum tersedia”. A known breach still excludes the row. Never invent a shortfall from missing data. Offer Add value, Change limit and View other meals. Keep upgrades to priorities independent from hard limits. Preserve the working Delivery explanation and free catalog path.
- **A7–A8, B3** — In `TodayTab.tsx`, `MealCheck.tsx`, `mealCheck.ts`, `nutrition.ts` and the log update endpoint, bind account, local diary date, estimate revision and original portions to review. For the first release keep today's checks on today and require an explicit “Switch to today” from earlier dates. Historical direct logging remains available. If full historical checks are added, use that day's totals, budget and target. Stop and reconfirm on midnight rollover, changed account or stale estimate. Keep the original ingredients on a totals override. Show “Manual total · View ingredients · Restore original”. Editing components must ask whether to replace that override. Retain the existing price paid unless edited.

**Regression input set** — Keep these cases separate from the 35 existing benchmark examples. For a positive control, “protein bar 200kkal 20g protein 18g karbo 5g lemak” should remain 200 kcal and 20/18/5 g. Add “200 g eaten, 100 kcal per 100 g”, “2 bars 150 kcal each”, per-pack and per-serving in one label, 1.5 vs 1,5 servings, mixed-language captions, and a 0 g sugar label alongside a dish with no sugar value. Log expected provenance as well as numbers.

### 2. Protect one user action from loss or duplication

1. **B1–B2** — Generate an intent ID before sending an activity or meal batch. Persist the pending ID, owner, date and payload fingerprint through disconnects and reloads. Scope the receipt to account and operation. A fresh deliberate entry gets a fresh ID. Never deduplicate by text or a time window.
2. In `backend/src/api/server.ts` and both repository implementations, complete analysis and validation before writes. Use a transaction for all child records and the complete ordered receipt. Persist the result of successful analysis for retries and keep external calls outside retryable transactions. A duplicate returns the same receipt, a changed payload under the same ID returns a conflict, and a removed record stays removed. Reconcile pre-existing partial batches explicitly. Never infer a complete group from the first log.
3. Display “Saving”, “Checking save status”, “Saved” or “Needs attention” beside the action. On unknown outcome look up the receipt before retrying. For a three-meal batch show “3 meals · 767 kcal” and Breakfast 142, Lunch 492, Snack 133. Give each row Edit and offer Undo batch with revision checks. Preserve the existing explicit offline-sync choice.
4. **B4, C1, D5** — Share an accessible editor across meals and workouts. Move focus to the labelled heading, keep background controls inactive and restore focus when dismissed. Surface errors in the sheet. Make the Save button a single primary action, move Delete into a labelled destructive action and provide undo or confirmation. In `TodayTab.tsx`, the spend editor and pin control share an ID as sibling keys. Give them stable distinct keys and test repeated renders to verify the suspected cause of duplication.
5. **D3** — Meter server cost separately from the user balance. Proposed rule — reserve one check on submission, settle once on a usable result and release on verified failure. Handle expired reservations and delayed responses without free duplicate work. Refresh visible balance after settlement. Test rejected generation, timeout after success, simultaneous last-credit requests, 429, failure then retry and an intentional second generation. Review this policy against costs before adoption.

**Failure matrix** — Interrupt before send, after acceptance, after child 1 or 2, after commit and before receipt. Retry twice concurrently, refresh, sign out and switch accounts. Verify row count, date, amount, spend, trial balance and absence of leaked drafts. Repeat for Firestore and memory. For activity preserve 31 min 37 s in storage or document a single rounding boundary. The diary should count 127 kcal once.

### 3. Simplify the product while preserving useful depth

| Screen | Proposed layout and behavior | Observable target |
|---|---|---|
| Public and setup | Header with language and Sign in. Place the live meal example before secondary feature explanations. Keep one transfer button with budget and minimum. Show goal, relevant body inputs, then a review with optional preferences clearly available. Keep the required information and explain when the trial starts. | One tap to sign in. At 320 px, selected labels wrap and no fixed action covers focus. Preserve settings once through signup. |
| Daily | Date and remaining energy first. Use a compact intake/target line and labelled protein progress. Put the text entry, photo action, activity switch and Compare above supporting insights. Expand other macros and source details on demand. Bring a logged receipt into view. | At 390 × 844 with default text, start a log or comparison without scrolling. Repeat a saved serving in at most two taps, with Undo. |
| Compare and review | Show the effective cap, reason and active nutrient limit. Reveal additional priorities on request. Group rows by verified, missing values and outside limits. Keep food, grams, energy, protein and price together. Review shows date, one of N, editable quantity and optional amount paid. | One tap from Spending to Compare. A change to price, split or priority requires zero extra model calls. Back preserves inputs. One explicit confirmation creates one receipt. |
| Plans and shopping | One plan header with day, target, planned total and remaining unlogged slots. Keep adaptation preview and Undo. Show shopping progress, group identical units and retain checked rows. Surface stale activity preferences with Regenerate. | A plan breakfast adds exactly its own amount. Ticks survive navigation and reload. No cross-user ticks. Changing quantity marks just affected lines for review. |
| Goals and progress | Validate new direction against current weight on client and server. Show a reached-state choice for an existing goal. Use intervals such as “8–14 Dec · 2 days logged · 1 complete”. Separate calendar milestones from rolling trends. Label averages by denominator. | Never quietly save the conflicting 63→60 gain request. Show 419 kcal per logged day in the two-date example. A coverage prompt comes before a strong shortfall suggestion. |
| Consult and settings | Keep the question on failure, show Retry directly beneath it, and indicate the dates used. Separate private note consent from saving settings. Preserve the existing clearing behavior. Use a single save pattern per panel and mark unsaved edits. | Confirm a retry creates one response. A disabled private memory stays empty after refresh. No success toast for unsaved defaults. |
| Membership and admin | First screen shows entitlement, remaining checks, expiry, history and an available next step. Use one price table. Return to the same pane after linking. Map access origin separately from transaction state. | Expired users can reach history in one action without scrolling. Trials and refunds cannot be mistaken for Stars payments. |

**Visual direction** — Keep the warm off-white canvas, charcoal summary and orange brand. Use one strong action per task, quiet secondary links and separators in place of nested outlined panels. Start with 16 px body and field text, 14 px supporting text, 24–32 px key values, an 8 px spacing rhythm and 16 px screen gutters. Use tabular figures and put units next to numbers. Pair icons with short verbs. Use text as well as color for uncertain, failed and saved states. Test filled-button text, teal values, errors and focus rings in both themes. Aim for 44 × 44 px touch areas, at least 4.5 to 1 regular-text contrast and 3 to 1 essential UI contrast. These are design targets. The [interactive concept](Kalre-Product-QA-2026-12-14.html#concept) demonstrates the proposed decision and receipt states.

**Owning components** — `PublicSite`, `WebAccount`, `TrackingFocus`, `DiaryMeals`, `AdaptiveMeals`, `TodayTab`, `ProgressTab`, `SettingsPage`, `AdminTab`, translation resources and API error mapping. Move the shopping checklist out of component-only state. Key it by account and plan revision with stable item IDs. Reconcile changes on adapt and undo. Keep private data out of shared caches. Test long Bahasa Indonesia and English copy at 200% text size.

### 4. Release only working capabilities

- **E1–E2** — Drive access states and provider labels from an explicit API mapping. Align membership, terms, receipts and admin. Show pending checkout as unavailable. Test linked, unlinked, active, expired, refunded, sandbox and unsupported cases without starting a real payment.
- **E3–E4** — In `InstallControls.tsx`, `utils/native.ts`, `utils/install.ts` and `KalreNativePlugin.java`, distinguish unsupported, not configured, permission needed, denied, readable with no records, synced and failed. Show a manual alternative for unsupported features. Before enabling health sync, test an actual permitted read, second sync without duplicates, changed record and revoked permission. Before offering purchases, require a configured test product, verified receipt, restore and refund paths on that platform.
- Keep meal reminders separate from renewal notices. Verify pending IDs 101–103 after enable, relaunch, timezone change, disable and permission denial. Test delivery nudges only with deliberate opt-in and synthetic notifications. Check the off state after revocation. Verify actual receipt of Telegram reminders separately. Do not infer delivery from a stored preference.
- **E5** — Use JDK 21 and the installed Android SDK. Reproduce `:app:assembleDebug :app:testDebugUnitTest` and `:app:lintDebug` separately in `webapp/android`. Standard lint crashed twice while building SARIF. The diagnostic run disabled just that format via an external init script. Keep standard lint as the final gate. Add tests for provider absence, the disabled checkout route, permission state and notification cancellation.
- **F1** — Record request waterfalls and five cold and warm runs per reference device under the same network settings. Split inactive features only after profiling. Initial budget proposal is an entry JS payload below 200 kB gzip from 219.5 kB, one in-flight budget read per account/date and immediate pending feedback within 100 ms. Revalidate on spend changes, day change or reconnect. Report median and worst observed values, request counts, main-thread work and loading failures. Keep offline shell updates working.

### 5. Verify usefulness, accuracy and effectiveness

| Study or check | How to run | Decision rule |
|---|---|---|
| Deterministic integrity | Run the existing suite, food benchmark, the register and earlier fixtures. Compare API and rendered results across refresh, edit, repeat and undo. | All P0 examples pass with exact persisted counts, labels and dates. Zero silent changes of quantities, dates, caps, charges or owner. |
| Real-world estimation | Collect a separate consented holdout of weighed single foods, mixed dishes, drinks and package labels. Include varied camera angles, lighting and partially visible contents. Record ingredients, preparation, edible weight and reference source. Separate typed, photo, barcode or label inputs where supported. Freeze references before testing. | Report sample sizes, median absolute error, signed bias, 90th percentile error for energy, protein and grams, missed components, abstentions and uncertainty coverage by group. Define acceptable error by intended use with a qualified reviewer before scoring. Do not infer general accuracy from repeated fixtures. |
| Task usability | Run a formative round with five Indonesian and five English users, including new and returning users. Include keyboard and screen reader users. Observe quietly before prompting. Randomize current vs proposed order on equivalent synthetic tasks. | Proposed target of at least 9/10 unassisted completions per task and zero wrong saves. Track time, taps, backtracks, help, perceived ease and ability to explain what was logged. Small sample results guide iteration. |
| Device matrix | Chrome and WebKit at 320, 360, 390 and 1280 px, both themes and languages. Physical Android and iPhone for camera, keyboard, installed app or browser, screen reader, scale, offline and OS prompts. Telegram Mini App and standalone browser separately. | No hidden focus, unreachable controls, silent failure or missing recovery. Attach screenshots, screen reader notes, account state, build ID and logs with synthetic data. |
| Product usefulness | After an authorized pilot, compare successful first log, correction within ten minutes, saved comparison, planned-to-logged meals, weekly diary coverage and seven-day return. Break out account type and locale. | Report denominators and uncertainty. Separate intentional changes from errors by asking participants. Collect aggregate outcomes only, excluding food text, photos, private notes and questions. No conversion lift is assumed. |

**Task script** — Find sign-in, transfer Rp27,000 and 25 g, explain the missing sugar case, share rendang three ways, change the date, recover after a lost response, correct the grams, reopen a shopping list, explain a weekly average and find history after expiry. Ask “Which date changed?”, “How much did you eat and pay?” and “How sure is the app about sugar?” Compare answers with the stored receipt.

## Appendix · Original comparison and onboarding specifications

These local step numbers describe the original walkthrough. Follow the implementation order above for prioritization. The A–F register governs any conflict.

## 0 · Make the failures repeatable

- [ ] Add a browser test command alongside the existing backend test command. Use Playwright against the built app, its Express API and a fresh in-memory repository. Use synthetic accounts, simulated identity responses and deterministic photo fixtures. Use the real catalog and ranking code for the meal examples. Block external writes.
- [ ] Start with the six numbered regressions below. Capture the visible result, focus, comparison request count, confirmed diary entries, amount paid and AI checks used. Assert against the API after refresh so a correct-looking preview cannot hide a wrong save.
- [ ] Keep before-and-after screenshots for the same inputs at 390 × 844. Include 320 × 640 for keyboard overlap and 1280 × 800 for desktop. Record browser, locale, theme and build identifier. Store only synthetic data.
- [ ] Run the current backend suite to establish a fresh baseline. The audit recorded 186 passing tests, including 18 Firestore cases, after a worker failure on the first run. The browser regressions are additional coverage.

## 1 · Preserve the decision from demo to account

### 01 · Fix the 25 g exception first

**Files** — `webapp/src/components/LandingShowcase.tsx`, `webapp/src/utils/demoHandoff.ts`, `backend/src/services/mealDecisions.ts`, `backend/tests/mealDecisions.test.ts`.

- [ ] Remove both price-priority exceptions for the string `25` in the parsed minimum and displayed field. Use the same validated value for ranking, the visible input, spoken feedback and the signup payload. Keep blank distinct from zero.
- [ ] Preserve the selected limits when changing venue or eligible priorities. When a different nutrient filter becomes active, show which filter applies and restore the user's previous input when they switch back. Invalid input must clear the winner and pending announcements immediately.
- [ ] Test the dedicated handoff for new and returning users. Apply it once after verification and onboarding. Refresh must leave the dialog closed after use. Preserve explicit links, incoming shares and active drafts. Test blocked session storage and expired data. If saving fails, keep a readable warning on the destination screen.

**Pass** — Warteg, Rp27,000 ceiling, price priority, 25 g minimum, lele edited to Rp18,000. The 23 g lele is excluded. Telur and tongkol wins at Rp23,000 and 26 g. The form, spoken result and signed-in comparison agree. Repeat with blank, 0, 24, 25, 26, 200 and invalid 201. Check both the default 25 and a freshly typed 25. Opening the comparison creates no diary entry, consumes no AI check and changes no saved budget.

### 05 · Remove competing mobile actions

**Files** — `PublicSite.tsx`, `LandingShowcase.tsx`, `WebAccount.tsx`, `webapp/src/styles/landing.css`. Component filenames in this plan are under `webapp/src/components/` unless otherwise specified.

- [ ] Hide the floating trial button while the demo or its dedicated continuation button is visible or has focus. Reserve scroll space for any remaining fixed elements. Keep the ordinary signup route independent, as specified in the earlier brief.
- [ ] Use one clear continuation action within the demo. Suggested copy is “Gunakan batas ini untuk menu saya” / “Use these limits for my menu”. Show a short summary of the settings being transferred. Keep a direct “Masuk” / “Sign in” link visible in the narrow header.

**Pass** — At 320 and 390 px, tab through every field and back. The full focused control and focus ring stay visible. The second serving field receives input and taps. Only one continuation action competes for attention in the demo. Direct sign-in takes one action from the landing header. Ordinary signup starts clean in a fresh session.

## 2 · Make one serving mean the same thing everywhere

### 02 · Carry the selected serving through confirmation

**Files** — `MealComparison.tsx`, `MealCheck.tsx`, `ComponentEditor.tsx`, `webapp/src/api/client.ts`, `backend/src/api/server.ts`, `backend/src/api/foodComponents.ts`, and the services `mealDecisions.ts`, `mealCheck.ts`, `foodComponents.ts`, `nutrition.ts`, `mealScore.ts`.

**Proposed rule** — The estimate describes the entire dish. The serving count divides that dish into equal shares. “One serving” means one share, and “Half serving” means half of that share. Show the quantity, share count and estimated price before confirmation. Actual payment remains an independent user entry.

- [ ] Pass the current row's estimate ID, revision, serving count and total menu price into review. Use the latest valid edits even when the count changed after comparison. Keep the original estimate intact.
- [ ] Use a shared calculation for comparison, review and save. Scale each ingredient from its original basis by `selectedShare / servings`. Derive grams, macro totals, score, range, remaining targets and half-serving preview consistently. Round for display at the same stage. Keep unknown prices unknown. Do not change the recorded payment automatically when food quantity changes.
- [ ] Add a distinct request shape for split dishes, for example `{ revision, servingSelection: { servings: 3, share: 1 }, paidIdr: 14667 }`. Validate integer counts 1–20 and shares 1 or 0.5. Recalculate on the server from the owned pending estimate. Reject invalid, mixed or stale requests before mutation. Preserve existing single-dish and Telegram confirmation behavior.
- [ ] Keep the split payload distinct from the legacy top-level `portion` and `edits` shapes. An older API should reject an unsupported split request safely. The client must never retry a rejected split as a whole dish. Preserve same-day checks, account isolation and idempotent confirmation.
- [ ] Open the component editor on the selected serving. For edits, reconstruct that serving on the server before applying existing-item factors. Apply additions at the explicitly entered quantity. Prevent double division. The current component factor minimum is 0.05, while half of one twentieth is 0.025. Cover that case without loosening unrelated input validation.

**Reference fixture** — Compare 200 g rendang sapi at Rp44,000 with 200 g gado-gado at Rp23,000. Verify the selected rendang even if another row ranks first. These numbers check software consistency against the local catalog.

| Split | User selects | Displayed weight | Displayed calories | Menu price per share |
|---|---|---:|---:|---:|
| 1 | One serving | 200 g | 386 | Rp44,000 |
| 2 | One serving | 100 g | 193 | Rp22,000 |
| 2 | Half serving | 50 g | 97 | Rp22,000 |
| 3 | One serving | 66.67 g | 129 | Rp14,667 |
| 20 | Half serving | 5 g | 10 | Rp2,200 |

**Pass** — Comparison and review agree for one share. The two-way split saves 100 g, 193 kcal and 22.6 g protein. The score stays consistent for the same goal. The paid amount is absent until explicitly selected or entered. Confirm twice concurrently and retry after a lost response. The diary and budget count one record only. Test 0, 21, fractional counts, changed revisions and another user's estimate. Invalid requests leave totals untouched.

### 03 · Fix labels after edits and repeat

**Files** — `backend/src/services/nutrition.ts` (`scaleFoodLog`), `backend/src/services/foodComponents.ts` (`scaleComponent`), `backend/src/bot/handlers/foodLog.ts`, `TodayTab.tsx`, `DiaryMeals.tsx` and the memory and Firestore repeat implementations.

- [ ] Replace the branch that scales nutrients while copying the old portion label. Use a stable basis for every ingredient, including mixed dishes. Scale known gram quantities and show a readable factor for free-text portions. Preserve evidence, optional nutrients and original precision across edits.
- [ ] Define 1× for a newly confirmed split meal as the chosen serving. Check that changing diary multipliers operates on the intended basis. Preview, favorite, repeat and undo must all use the saved quantities. Do not carry a previous purchase into a new expense without explicit user input.
- [ ] Handle older records conservatively. Test records with and without a reliable original basis. Preserve confirmed totals and payments. Where the original weight cannot be verified, flag the portion for review and offer editing. Avoid a bulk rewrite based only on calories or a multiplier.

**Pass** — Start with a 200 g single dish, edit to 0.5×, refresh, save as a favorite and repeat. Every surface shows 100 g and 193 kcal. Undo removes only the repeat. Returning the original to 1× restores 200 g and 386 kcal. Repeat the test for non-gram portions and Telegram half servings.

## 3 · Make comparison easy to finish and revisit

### 04 · Keep the comparison while the dialog is open

- [ ] Move draft rows, scan details, availability, limits, priority, additional filters, estimates and scroll position from the conditionally mounted `MealComparison.tsx` to `MealCheck.tsx` or a dedicated hook owned by the dialog. Use stable row IDs. Keep this state local to the current account, date and dialog.
- [ ] Provide “Back to comparison” from review. Restore the row that opened it. Switching modes or cancelling a portion review must keep the draft. Clear it on explicit reset, closing the dialog, successful confirmation, sign-out or account change.
- [ ] Reuse estimates for unchanged dishes. Price, serving count and ranking edits should rerank locally. Invalidate estimates when the dish itself changes. Ignore late responses after a reset or newer request. Preserve typed choices when scanning and ask before replacing a nonempty comparison.

**Pass** — Enter two rows, switch to one dish and back, choose a result, then return again. All entries, prices, counts, availability, active limits and results persist. No extra comparison request or AI check occurs. Repeat with scanned entries, a delayed response and a failed request.

### 06 and 07 · Simplify the form and reveal the result

- [ ] Put the active limit and ranking summary first. Distinguish a temporary ceiling from a saved budget and explain the stricter effective limit. Show a small set of common priorities with “More priorities” for the rest. Keep all ten reachable and the selected one visible.
- [ ] Place the primary submit action after the dishes and limits. Show a pending state and prevent duplicate submissions. On success or no match, scroll the dialog to the summary and focus its heading. Use one polite status region for live updates. Avoid duplicate speech and focus jumps while typing.
- [ ] Use native radios or equivalent arrow-key behavior with one tab stop per group. Support keyboard switching between modes. Give duplicate and unnamed rows distinct accessible labels. Associate errors with their fields and focus the first invalid field on submit. Restore focus to the launcher on close.

**Pass** — At 390 × 844, the result heading and first decision or adjustment are immediately visible after submit. The keyboard stays in the dialog. Arrow keys change priority, Tab moves on, and Escape returns to the launcher. Invalid `25.00` clears stale results and identifies the field. Correcting to `25rb` restores valid ranking. A network failure preserves every input for retry.

## 4 · Finish the remaining UI, language and accessibility work

| Area | Planned change | Acceptance check |
|---|---|---|
| Onboarding · `WebAccount.tsx` | Give long choices full-width rows with readable selected text. Show pace only for goals that use it. Collapse optional details while keeping dietary preferences and allergies easy to find. | No clipped choices in either language. Maintenance sends no unintended pace. Existing required fields, trial timing and validation still work. |
| Daily · `TodayTab.tsx` | Add a direct “Bandingkan makanan” / “Compare meals” shortcut near the daily summary. Reuse the same dialog. Retain single-dish logging and keep full macro details available. | At 390 × 844, the shortcut is visible without scrolling. One tap opens Compare without consuming quota or creating a log. |
| Language · `ProgressTab.tsx`, `PhotoLog.tsx`, `App.tsx`, `OfflineDrafts.tsx`, `PublicSite.tsx` | Fix “1 days” and singular comparison copy. Localize carb and fat labels, including accessible text. Prefer the last active app language during offline launch with a safe fallback. | Check 0, 1 and 2 days and qualifying choices. English photo labels use C/F or full words. Test English profile after Indonesian landing and the reverse, offline reload and blocked storage. |
| Accessibility · landing, diary and photo controls | Correct the feature tab list structure. Darken the teal calorie change and account error text. Label the camera input and trigger. Inspect all eight visible-label mismatches, including date chips. | Re-run axe in both themes. Resolve or document each finding. Verify visible names, keyboard focus, 4.5:1 normal text contrast and 3:1 essential control boundaries. Test at 320 px and 200% text size. |
| Settings and recovery | Ensure truncated setting subtitles have a readable alternative. Preserve draft text on Consult failure and clear recovery messaging during signup and offline sync. | Read account, coaching and device descriptions on desktop and phone. Simulated 503 retains the question. Reconnect requires deliberate draft sync and produces one record. |

## 5 · Verification and release decision

### Automated checks

Extend `backend/tests/mealDecisions.test.ts`, `mealCheck.test.ts`, `nutrition.test.ts`, `release11.test.ts`, `firestore.integration.test.ts` and `i18n.test.ts`. Run from the project root with the emulator project used by the integration suite.

```powershell
npm run typecheck
npm run build
npm run benchmark:food
firebase emulators:exec --only firestore --project demo-kalre-checks "npm --workspace=backend run test -- --maxWorkers=2 --minWorkers=1 --pool=threads"
```

Then run the browser command added in batch 0. Record the test counts and failures separately. Compare the main bundle to the audit's 781 kB before gzip. Investigate growth and lazy-load optional screens if measurements justify it.

### End-to-end checks

- [ ] Run the complete journey in Indonesian and English on Chrome and WebKit. Cover mobile and desktop, both themes, keyboard only, fresh signup, returning sign-in, cached app update and offline return.
- [ ] Retain the working Delivery case. At Rp30,000 and 25 g, show the 1 g shortfall and Rp3,000 overage. Raising the limit to Rp33,000 changes the winner without logging or saving a default.
- [ ] Check the seven-day trial, quota display, pending photo before Save, activity entry, repeat and undo, offline sync, Progress totals, Plans and Consult recovery. Use isolated fixtures for AI-dependent paths.
- [ ] On physical Android with TalkBack and iPhone with VoiceOver, observe a tester correcting a bad amount, explaining a no-match, comparing two dishes, changing a split, confirming once and verifying the diary. Record where help was needed. Check the soft keyboard, camera picker, large text and safe areas.
- [ ] Track live identity providers, Telegram, generated plans, photo accuracy and billing separately. Local fixtures establish UI behavior only. Use appropriate test accounts and sandbox environments for integration checks. Do not claim live checkout or model accuracy from this suite.

### Release and rollback

**Ready for broader testing when** all P0 gates for the target channel and the original six regressions pass, the remaining UI checks are resolved or explicitly dispositioned, and the critical journey can be completed independently on each target platform. A wrong recommendation, lost limit, wrong portion or payment, duplicate record, inaccessible confirmation or cross-account data exposure blocks release.

For a future authorized release, record the recoverable builds first. Roll out the compatible API before the web client. Check the new API against the prior client, then verify a cached-to-new client update. If a serious regression appears, pause invitations and revert the affected client first while keeping compatible server support for cached clients. Preserve diary data and investigate affected records separately.

**Completion evidence** — Attach before-and-after screenshots, test output, the saved fixture totals after reload, device and assistive technology results, open exceptions and the release decision to the audit follow-up.
