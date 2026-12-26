# Kalre — Nutrition Tracking on the Web and Telegram

Kalre is a bilingual (**Indonesian & English**) nutrition and habit tracker built with **TypeScript (grammY)**, **Firebase / Cloud Firestore**, **React + Recharts**, and automated food/label parsing.

Start on the [Kalre website](https://kalre.web.app) with email, Google/Apple sign-in, or by scanning a QR code and approving in the [Kalre Telegram bot](https://t.me/kalre_bot). Web and Telegram accounts can be linked into one unified profile.

## Seamless guest access & account linking

- First-time visitors to `/app` enter directly via **Firebase Anonymous Auth** with no blocking login wall, full free non-AI logging/catalog access, and **1 backend-enforced guest AI preview**.
- Guest AI quotas are enforced server-side in `runWebAi` using a transactional account counter plus a hashed **`guest_device_quotas`** ledger (device token + fingerprint & IP prefix), optional Firebase App Check (`VITE_RECAPTCHA_SITE_KEY`), and a Remote Config kill-switch (`guest_ai_enabled`).
- When a guest links **Google** or **Email/Password**, `POST /api/account/guest-upgrade` upgrades the same `uid` from `guest` to `free` with zero data loss.
- If the account already exists (`credential-already-in-use` / `email-already-in-use`), users get a clear 3-option choice: **Sign in & merge guest data** (two-token-verified `POST /api/account/guest-merge`), **Sign in without merging**, or **Use a different email / Cancel**.
- Inactive guest accounts are automatically purged after **180 days (6 months)** (`GUEST_INACTIVITY_DAYS`) by the daily scheduled function `cleanupInactiveGuests` (recursive Firestore deletion + Firebase Auth deletion).

## Closed-beta access & trial

- New users receive a **7-day free trial with no credit card** (15 automated AI checks & photo/label scans plus unlimited quick repeat logging, barcode lookup, catalog autocomplete, and portion edits).
- Web checkout is paused during closed beta (`Gratis Selama Beta`).
- Telegram `/upgrade` offers optional one-time Stars access extensions without automatic renewal.
- Expired trial accounts can still view confirmed meals, workouts, and weigh-ins in **Your history**.

## Meal-check & comparison

Open **Cek menu** from the Today view on the web or Mini App, or use `/canieat nasi padang` in Telegram. A dish check compares the estimated serving against today’s remaining calories and protein, with 1-tap portion adjustment (`½x · 1x · 1.5x`) and hidden-calorie add-on chips.

Choose **Bandingkan menu** to compare choices side-by-side by **Paling cocok**, **Protein tertinggi**, or **Paling hemat per gram protein** within a per-meal rupiah ceiling, and share comparisons directly to WhatsApp.

## Features
1. **Food Tracking (Photo, Barcode, BPOM Label & Chat)** — Snap a meal photo, scan EAN-8/EAN-13/UPC-A/UPC-E barcodes (cached from Open Food Facts or BPOM nutrition label OCR), search the 282-item TKPI/USDA/Kalre catalog, or type what you ate in one line.
2. **Grounded Calorie & Macro Estimation** — Matched foods use TKPI Indonesia, USDA FoodData Central, or Kalre catalog values per gram; barcode/label scans validate macro sanity and cache globally.
3. **3-Tap Quick Setup & Automatic Targets** — Complete a 3-tap setup (`Goal`, `Weight`, `Height`) or skip immediately with starter targets (`2,000 kcal / 100 g protein`), or configure full EER-2023 targets for adults age 19+.
4. **Daily Reminders & Monitoring** — Configurable meal and evening check-in reminders (`/reminders`, `/settime`) with timezone support.
5. **1-Tap Repeat & Meal Sections** — Meals are grouped into `Sarapan · Makan Siang · Makan Malam · Camilan` with per-meal subtotals, 1-tap repeat with Undo, and auto-inferred day completeness.
6. **Progress & Analysis Dashboard** — Interactive Web & Telegram Mini App (`/dashboard` & Chat Menu Button) with calorie/protein ring, consistency streak, 7/30-day trends, and weight chart.
7. **Personalized Meal Plan** — 1-day and 7-day plans (`/mealplan`) tailored to your dietary preferences, cuisine region, and targets, with single-day regeneration and ingredient swap previews.
8. **Activity Planner & Tracking** — Log workouts from watch/app screenshots, text (`HIIT 31:37 127 kcal`), or duration using published MET values, plus 7-day activity schedules (`/activityplan`).
9. **General Nutrition Q&A** — `/ask` and `/consult` provide educational nutrition answers for adults.
10. **Adaptive Weekly Reviews** — Automated Sunday reviews + on-demand `/weekly` reports with calorie target adjustment suggestions for both `lose` and `gain` goals.
11. **User Management & Telegram Stars** — Admin allowlist (`/admin add @user 30d`, `/admin remove`), 1-tap Access Request approvals, `invite_only`/`open` mode toggle, Admin tab, and `/upgrade` via Telegram Stars (`XTR`).

## Telegram commands

The default English menu, Indonesian menu, and `/help` share the command registry in `backend/src/bot/commands.ts`.

| Command | Action |
| --- | --- |
| `/start` | Set up your profile and targets |
| `/profile` | Update your profile measurements |
| `/goal` | Edit your goal and optional target weight, for example `/goal gain 80` |
| `/today` | View today’s food and nutrition totals |
| `/canieat` | Check a dish, portion, or menu photo against today’s targets before eating |
| `/repeat` | Log a saved meal or yesterday’s meal again |
| `/summary` | View the last seven days of logs |
| `/insight` | Review today’s logged intake |
| `/mealplan` | Generate a one-day or seven-day meal plan |
| `/activity` | Log an activity and its duration, for example `/activity walk 30 min` |
| `/activityplan` | Generate a seven-day activity plan |
| `/ask` | Ask a general nutrition question |
| `/consult` | Toggle nutrition chat mode |
| `/weight` | Log your weight in kilograms, for example `/weight 68.5` |
| `/weekly` | Review weekly logs and weight trends |
| `/reminders` | View or toggle reminders |
| `/settime` | Change a reminder time, for example `/settime breakfast 07:30` |
| `/dashboard` | Open the Mini App dashboard |
| `/upgrade` | Extend access with a one-time Telegram Stars payment |
| `/paysupport` | Send a payment issue to the Kalre admins from a private chat. Admins can respond with `/admin payreply <Telegram ID> <message>`. |
| `/terms` | Open Kalre’s terms |
| `/myid` | Show your Telegram ID |
| `/admin` | Manage access as an administrator using `add`, `remove` (alias `revoke`), `list`, `users`, `deleteuser`, and `mode` |
| `/lang` | Switch between English and Indonesian |
| `/help` | Show the command list |

## Calculation methods

- **Energy targets.** Maintenance uses the 2023 adult Estimated Energy Requirement equations (EER-2023) when full measurements are provided, or `2,000 kcal / 100 g protein` starter defaults if Quick Setup is skipped. Personalized coaching requires age 19 or older. [EER equations](https://www.canada.ca/en/health-canada/services/food-nutrition/healthy-eating/dietary-reference-intakes/tables/equations-estimate-energy-requirement.html) · [Mifflin–St Jeor](https://pubmed.ncbi.nlm.nih.gov/2305711/)
- **Goals and macros.** A recorded goal weight stops the surplus or deficit when reached. Adaptive weekly reviews compare two 7-day weight averages for both weight-loss and weight-gain goals while enforcing sex-specific calorie floors (`1,500 kcal` male / `1,200 kcal` female). [Dietary Reference Intakes](https://www.nationalacademies.org/read/10490/chapter/2) · [Resistance training and protein](https://pubmed.ncbi.nlm.nih.gov/28698222/) · [Energy surplus study](https://doi.org/10.1186/s40798-023-00651-y)
- **Food & barcode estimates.** Catalog matches use Indonesian TKPI and USDA FoodData Central references; packaged items use Open Food Facts or BPOM nutrition label OCR with Atwater macro validation (`4P + 4C + 9F`). [Kemenkes TKPI](https://repository.kemkes.go.id/book/777) · [USDA FoodData Central](https://fdc.nal.usda.gov/download-datasets/) · [FAO energy conversion factors](https://www.fao.org/4/y5022e/y5022e04.htm)
- **Activity estimates.** Uses body weight, duration, and the Adult or Older Adult Compendium where available. [Adult Compendium](https://pacompendium.com/adult-compendium/) · [Older Adult Compendium](https://pacompendium.com/older-adult-compendium/)

## Prerequisites
- **Node.js 22+** (Firebase Functions uses Node 22)
- **Telegram Bot Token** from [@BotFather](https://t.me/BotFather)
- **Google Gemini API Key** from [Google AI Studio](https://aistudio.google.com/)
- **Firebase Project** (Cloud Firestore) or Firestore Emulator (or `USE_MEMORY_DB=true` for local development)

## Quick Start

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment:**
   Copy `.env.example` to `.env` and fill in your credentials:
   - `TELEGRAM_BOT_TOKEN`, `GEMINI_API_KEY`
   - `ADMIN_TELEGRAM_IDS` (comma-separated numeric Telegram IDs; use `/myid` in Telegram to check yours)
   - `ACCESS_MODE=invite_only` (or `open`)
   - `STARS_PRO_PRICE=150`, `STARS_PRO_DAYS=30`
   - Keep `USE_MEMORY_DB=true` for local development. Set it to `false` and configure Application Default Credentials when testing against Firestore.

3. **Run in development:**
   ```bash
   # Terminal 1: Bot + API Server
   npm run dev:backend

   # Terminal 2: Mini App Dev Server (http://localhost:5173)
   npm run dev:webapp
   ```

4. **Production build & start:**
   ```bash
   npm run build
   npm --workspace=backend run start
   ```

5. **HTTPS Mini App Launch in Telegram:**
   Telegram requires an `https://` URL for `WEBAPP_URL`.
   - For instant HTTPS locally, run `npx cloudflared tunnel --url http://localhost:3000`, copy the `https://*.trycloudflare.com` URL into `WEBAPP_URL`, and restart the backend. Kalre automatically registers the Telegram **Dashboard** menu button (`setChatMenuButton`).
   - Production Hosting uses `https://kalre.web.app`. Use a separate test bot for local polling.

## Firebase release

- The `kalreapp` project uses the `kalre` Hosting target, the default Firestore database, and second-generation Functions in `asia-southeast1`. Set `APP_RUNTIME_SERVICE_ACCOUNT=kalre-runtime@kalreapp.iam.gserviceaccount.com` in `backend/.env.kalreapp`.
- The website uses Firebase Authentication (Email/Password, Google, Apple). Ensure `kalre.web.app` is in Firebase Authentication’s authorized domains.
- In `backend/.env.kalreapp`, configure `ADMIN_TELEGRAM_IDS`, `ACCESS_MODE`, and any Stars pricing overrides. Default AI models are `GEMINI_MODEL=gemini-3.5-flash-lite`, `GEMINI_PHOTO_MODEL=gemini-3.5-flash-lite`, and `GEMINI_CONSULT_MODEL=gemini-3.5-flash-lite`. Set `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, and `GEMINI_API_KEY` via `firebase functions:secrets:set KEY --project kalreapp`.
- Build with `npm run build` and deploy with `firebase deploy --only firestore,functions:api,hosting:kalre --project kalreapp`.
- Register the webhook with `node backend/dist/scripts/setupWebhook.js`:

```powershell
$env:TELEGRAM_BOT_TOKEN = firebase functions:secrets:access TELEGRAM_BOT_TOKEN --project kalreapp
$env:TELEGRAM_WEBHOOK_SECRET = firebase functions:secrets:access TELEGRAM_WEBHOOK_SECRET --project kalreapp
try {
  node backend/dist/scripts/setupWebhook.js
} finally {
  Remove-Item Env:TELEGRAM_BOT_TOKEN, Env:TELEGRAM_WEBHOOK_SECRET -ErrorAction SilentlyContinue
}
```

- Verify onboarding and authenticated dashboard access before deploying `firebase deploy --only functions:scheduledJobs --project kalreapp`.

## Security & Privacy Notes

- All Firestore client reads/writes are default-denied in [`firestore.rules`](./firestore.rules); every database mutation (including guest quotas, tier transitions, and `guest_device_quotas`) executes exclusively through the Firebase Admin SDK backend.
- Never commit `.env`, `backend/.env.*`, `serviceAccountKey*.json`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, or `GEMINI_API_KEY`. Production secrets are stored in Firebase Functions Secrets Manager.

## Verification
```bash
npm run typecheck
npm run build
npm test
```

Run the Firestore integration tests locally with `firebase emulators:exec --only firestore --project demo-kalre-checks "npm test"`.

Run `npm run benchmark:food` for the offline nutrition reference checks. To evaluate configured models on the synthetic examples as well, set `GEMINI_API_KEY` and run `npm run benchmark:food -- --live`. Use `--out=<path>` to save per-attempt results.
