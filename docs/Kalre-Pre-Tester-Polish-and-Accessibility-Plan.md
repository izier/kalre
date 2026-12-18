t# Kalre pre-tester polish and accessibility plan

**Priority 1 · 14 December 2026 · Implementation brief for Gemini**

## What must work before invitations

Someone who sets a lunch budget in the demo should be able to sign up, compare their own menu, understand the trade-off and confirm the right meal independently. The first test of Kalre’s value is whether that person chooses to come back for another meal.

**Keep this pass small.** Preserve Kalre’s orange identity, mature tone and bilingual interface. Every decision must be possible with text entry and a screen reader. Exclude mascots and cartoon themes. Defer social polls, dashboard customization, progress chart redesign and a new one-tap logging flow.

This is a proposed release plan. The examples below use the current sample menus. They describe expected behavior and do not establish that a build has passed. Execute release steps only when authorized.

## 1. Make the lunch decision trustworthy

Start with `LandingShowcase.tsx`, `MealComparison.tsx` and the shared helpers in `backend/src/services/mealDecisions.ts`. Use the same input rules for the visible result, spoken result and signup handoff.

| Input or action | Required behavior |
|---|---|
| Blank budget or protein minimum | Treat as no additional constraint. In the app, keep the stricter applicable saved budget and explain which limit applies. |
| Nonblank invalid amount, including `25.00` | Use `parseRupiah`. Clear the previous winner immediately. Preserve the input and block the affected comparison or handoff until corrected. Accept `25000`, `25.000` and `25rb`. |
| Protein minimum | Accept whole grams from 0 through 200 in the form. Reject `201`, negative values and malformed text. Keep zero distinct from blank. |
| Blank dish price | Show “Harga belum diketahui”. Exclude it when a price is required. Never treat it as free or over budget. |
| Venue change | Follow sample budgets until the user edits or clears the field. Preserve that choice across venues, along with protein and priority. “Gunakan anggaran contoh” restores the active preset and resumes automatic defaults. |

If no meal qualifies, show the highest-protein option within budget and the cheapest option meeting the protein minimum above budget, when available. Exclude sold-out dishes and missing estimates. If the issue is missing data, say what to enter. Show only useful adjustments. A user must explicitly choose to change a limit.

**Example for Delivery at Rp30.000 and 25 g**

> Belum ada menu yang memenuhi kedua batas. Paket Ayam Crispy seharga Rp29.000 diperkirakan mengandung 24 gram protein, kurang sekitar 1 gram. Paket Ayam Panggang seharga Rp33.000 memenuhi target, tetapi lebih mahal Rp3.000 dari anggaranmu.
>
> **Naikkan batas ke Rp33.000** · **Ubah sendiri**

Explain that portions vary and the listed delivery prices exclude delivery fees and promotions. Recalculate immediately after an adjustment. Keep the user in control of saving the meal.

### Acceptance cases using the existing demo

Start each row with fresh sample prices and a 25 g minimum.

| Action | Expected result |
|---|---|
| Warteg, Rp30.000, switch from best protein per rupiah to lowest price | Ayam Bakar + Tempe Orek at Rp28.000 and about 37 g changes to Telur Dadar + Tongkol Balado at Rp23.000 and about 26 g. |
| Switch from untouched Warteg to Nasi Padang | Budget changes from Rp30.000 to Rp35.000. |
| Enter `27000` in Warteg, then visit Nasi Padang and Delivery | Budget stays Rp27.000. Telur Dadar + Tongkol qualifies in Warteg. Ayam Pop is Rp4.000 over in Padang. Ayam Panggang is Rp6.000 over in Delivery. |
| Set Delivery to `30000`, then accept the Rp33.000 adjustment | The two gaps above appear first. Ayam Panggang then qualifies with about 38 g. No meal is logged. |
| Replace a valid budget with `25.00`, then correct it to `25rb` | Show “Masukkan nominal rupiah bulat, misalnya 25000.” Remove stale results and queued announcements. Restore ranking after correction. |

## 2. Carry the comparison through signup once

Only **Coba pakai menu aslimu** starts this handoff. Ordinary signup and Telegram links keep their existing behavior.

1. Add `webapp/src/utils/demoHandoff.ts`. Use the originating tab’s [session storage](https://developer.mozilla.org/en-US/docs/Web/API/Window/sessionStorage) with a two-hour expiry. Store only a version, creation time, budget, protein minimum and priority under `kalre_demo_handoff`. Exclude dishes, photos, account details and tracking IDs.
2. Validate on write and read. Accept nullable limits within the form’s bounds and only `value`, `protein` or `price`. Discard malformed, expired or future-dated records. If storage fails, continue signup and explain that the settings may need to be re-entered.
3. Wait for verification, onboarding, account access and pending shares to resolve. When email verification opens elsewhere, tell the user to return to the starting tab and use the existing verification check. A fresh tab opens normally. Explicit tab links, photo capture, incoming shares and active drafts take precedence. Discard a superseded handoff so it cannot interrupt a later visit.
4. Open Today → Meal Check → Compare once. Apply the three settings to an empty real-menu form. Clear the record after successful initialization, on cancellation or on sign-out. Keep edits when switching from typing to scanning. Avoid consuming storage during render or reapplying defaults on remount.

**Pass when** `27000 / 25 / price` survives both new signup and returning sign-in. Refreshing after use does not reopen Compare. Opening it costs zero AI actions, creates no diary entry and leaves saved budgets unchanged. Repeat with blocked storage, expired data, a pending share and React Strict Mode.

Trace `webapp/src/main.tsx`, `App.tsx` and the components `WebAccount.tsx`, `TodayTab.tsx`, `MealCheck.tsx` and `MealComparison.tsx`. Keep the active settings above any form that remounts when a scan arrives.

## 3. Keep the winner and explanation consistent

**Use one decision rule.** Let Gemini estimate each dish. Use the shared `rankChoices` result to generate the winner, reason and spoken summary in both languages. Recompute after edits. Remove the server’s 12-character dish-name match. Suppress free-text recommendations that could contradict the current result, including claims inside individual dish reasons.

For this pilot, a short explanation derived from price, estimated protein and the selected priority is sufficient. This also works when the model is unavailable and valid estimates are already present.

**If retaining the proposed `recommendedIndex`**, treat it as an optional consistency check. The API sometimes sends Gemini only the uncached, available choices. A direct comparison of the two indices can approve the wrong meal.

| Original row | Status | Gemini batch row |
|---|---|---|
| 0 | Sold out | — |
| 1 | Needs an estimate | 0 |
| 2 | Already estimated | — |
| 3 | Needs an estimate | 1 |

Here, batch index `1` means original row `3`. Validate the integer and bounds, map through `uncachedIndexes`, then compare with a non-null authoritative winner. Ensure each estimate maps to its intended dish. Reject ambiguous row mappings. An agreeing index alone cannot verify the prose.

**Regression tests** in `backend/tests/mealDecisions.test.ts` should cover shared “Paket Ayam” prefixes, a winner at zero, no winner, the partial batch above, a cached winner, malformed output and a price change that reverses the result. A missing optional summary must never cause another AI charge. Preserve retry behavior and valid estimates.

Review `backend/src/services/gemini.ts`, `backend/src/api/server.ts` and `MealComparison.tsx` together. Update existing summary assertions to test the chosen behavior.

## 4. Test independent use from entry to confirmation

Use [WCAG 2.2 Level AA](https://www.w3.org/TR/WCAG22/) as the target for this flow. Record device results separately. Passing the checks below does not establish site-wide conformance.

| Area | Acceptance check |
|---|---|
| Keyboard and focus | Complete the flow without a mouse or camera. Use native radio controls for venues or implement the [tabs keyboard pattern](https://www.w3.org/WAI/ARIA/apg/patterns/tabs/). Keep focus visible and unobscured. Return it to the initiating control when a dialog closes. |
| Labels | Give all six demo fields stable, unique IDs, names and associated labels. Include the visible action and dish in repeated controls, such as “Edit harga (Rp) untuk Ayam Pop”. Add a row number for duplicates or unnamed dishes. |
| Speech | Set the correct language. Expose compact nutrition values once in full words, such as “37 gram protein, 50 gram karbohidrat, 16 gram lemak”. Provide equivalent English. Hide duplicate visual abbreviations from assistive technology. |
| Updates and errors | Use one mounted, polite, atomic [status region](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html) per active comparison. Announce the result once after about 500 ms of idle typing. Cancel stale messages on venue change or submit. Associate errors using `aria-invalid` and `aria-describedby`. Announce on blur or submit without interrupting every keystroke. |
| Readability | Check both themes, 200% text size and 320 CSS px width. Keep prices, exclusions and actions readable without horizontal scrolling. Explain eligibility in words. Verify 4.5:1 for normal text, 3:1 for large text and 3:1 for essential control boundaries against adjacent colors. |

**Spoken result after the Delivery adjustment**

> Satu dari tiga menu memenuhi syarat. Paket Ayam Panggang dan nasi, 33 ribu rupiah, sekitar 38 gram protein.

Leave the result available for rereading. Keep focus on the control the user just changed. Announce a diary entry only after a successful save.

In `webapp/src/styles/`, inspect `kalre.css`, `landing.css` and `app.css`. Scope the change to text and focus styles. The shared primary token also affects fills. Add a reusable `.sr-only` utility where needed.

| Foreground on background | Calculated contrast | Recommendation |
|---|---:|---|
| `#e06100` on white | 3.57:1 | Replace for normal text |
| `#b84a00` on white / `#fff4eb` | 5.23:1 / 4.83:1 | Light-theme text |
| `#9e3f00` on `#fff4eb` | 6.13:1 | Stronger emphasis |
| `#09090b` on `#ff861a` | 8.22:1 | Keep orange buttons with dark text |

Measure rendered colors again, including translucent badges, dimmed dishes and focus states.

## 5. Fix first-visit attribution and public promises

- **Telegram.** In `PublicSite.tsx` and `webapp/src/utils/growth.ts`, resolve one stable visit before the first actionable link. On fresh load, verify that `?start=g_<id>` matches the visit request without scrolling or waiting for a rerender. Preserve a valid referral on reload. Fall back to the plain bot link if storage fails. Test bot attribution separately, including an immediate click before the visit request completes.
- **Repeat logging.** Use “Catat ulang cepat” and “Quick repeat”. Explain that users select a meal and confirm it. Check the hero, demo, comparison table, FAQ, footer, page title and `webapp/index.html` metadata in both languages.
- **Access and payment.** Align pricing, `/terms` and `MembershipPanel.tsx` with the seven-day trial, 15 AI checks or scans and unlimited repeat logging during the trial. Describe Telegram Stars as a one-time pass where enabled. Label upcoming store or web checkout accurately. Verify each availability claim before publishing.

## 6. Release gates and 14-day pilot

1. **Before release**, run the commands below from the repository root. The test script covers the backend. Separately exercise the comparison and signup cases in both languages at 1280 × 800 and 390 × 844. Inspect keyboard order, accessibility names, autofill warnings, failed requests and console errors. Check a fresh session and a returning cached session.

   ```powershell
   npm run typecheck
   npm test
   npm run build
   ```

2. **Release only after the local checks pass.** Record the previous Hosting release and recoverable API build. Run `npx cap sync android` from `webapp` after the build. From the root, deploy only `firebase deploy --only "functions:api,hosting:kalre" --project kalreapp`. Repeat the critical checks on [Kalre](https://kalre.web.app/) before the first session. Android sync alone provides no evidence of device behavior.
3. **Days 1–2**, start with compensated accessibility sessions. Include 3–4 blind or low-vision adults within the total cohort of 12–20 participants aged 19+. Cover Android TalkBack with Chrome and iPhone VoiceOver with Safari. Ask each person to fix a mistyped budget, explain a no-match result, compare two real dishes, edit a portion and confirm once. Record where assistance was needed.
4. **Before wider invitations**, require an independent completion on each platform and resolve every reproducible blocker. Pause invitations for a wrong winner, lost constraint, inaccessible essential action, cross-account disclosure or duplicate log. Restore the affected release if necessary and rerun the failed case. Freeze other changes through day 14.

### What would change the next decision

Use consented session notes and existing evidence. Report counts with denominators, including access failures. Keep meal details and personal identifiers out of shared test reports.

| Question | Measure | Decision |
|---|---|---|
| Does the demo lead to a real comparison? | People who obtain a result for their own menu, including a valid no-match, divided by those who start the handoff | If people drop out during verification or lose settings, fix that step first. |
| Can people finish independently? | People who complete the task without facilitator help divided by all who attempt it, split by device and assistive technology | Investigate every blocker, even when the overall rate looks strong. |
| Is there a reason to return? | Activated participants who voluntarily compare or repeat a meal on another day divided by activated participants with a later day of usable access | If people finish once and seldom return, investigate how they choose their next lunch before building more features. |

**The pilot runs for 14 days. Each standard trial lasts seven days.** Track trial start, quota exhaustion, expiry, payment barriers and any research access separately. Use days 8–14 for interviews and observation where access continues. Exclude prompted sessions from voluntary returns. Report missing access explicitly. This small pilot can reveal friction and repeat-use motives. It cannot establish market demand or a reliable conversion rate.

**Gemini’s handoff** should list changed files, tests with expected and observed results, unresolved blockers, device checks still pending and a clear recommendation to proceed or hold. Mark unrun checks as untested.
