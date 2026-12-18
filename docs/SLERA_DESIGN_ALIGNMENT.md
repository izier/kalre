# Kalre × Slera — Sibling App Design Alignment

Kalre (Nutrition, Calorie/Macro Tracking & AI Coaching — `https://kalre.web.app`, Firebase project `kalreapp`) and Slera (Social Recipes, Pantry, Groceries & Meal Scheduling — Firebase project `sleraapp`) are two complementary apps sharing one Tactile Swiss Minimalism visual family while keeping distinct brand identities and strictly separate Firebase projects and auth/UID models.

> **Canonical Source of Truth:** See [`docs/ECOSYSTEM_DESIGN_SYSTEM.md`](./ECOSYSTEM_DESIGN_SYSTEM.md) and [`docs/design-tokens.json`](./design-tokens.json) for full token values, typography rules, frosted navigation chrome specs, and canonical cross-app schemas (`NutritionEstimate`, `IngredientItem`, `UserPreferences`, `EntitlementState`, `MealHandoffPayload` / `handoff=v1`).

## 1. Shared Monochrome & Surface Palette (Synced with `slera/lib/app/theme/tokens/app_colors.dart`)

90% Monochrome / 10% Brand Accent under **Tactile Swiss Minimalism**:

| Token | Light Mode (Swiss Paper) | Dark Mode (Swiss Zinc) |
|---|---|---|
| Canvas (`--bg`) | `#FFFFFF` | `#09090B` |
| Card / Surface (`--surface`) | `#FAFAFA` | `#18181B` |
| Alt Control / Pill (`--surface-muted`) | `#F4F4F5` | `#222226` |
| Elevated Surface | `#FFFFFF` | `#27272A` |
| Hairline Border (`--border`) | `#E4E4E7` | `rgba(255, 255, 255, 0.10)` |
| Primary Text (`--text`) | `#09090B` | `#FAFAFA` |
| Secondary Text (`--muted`) | `#52525B` | `#A1A1AA` |
| Success | `#146C3B` / `#EAF7F0` | `#52D98A` / `#132A1C` |
| Warning | `#9A5800` / `#FFF6E5` | `#FFC44D` / `#2D220D` |
| Danger / Error | `#C8232C` / `#FFF0F1` | `#FF6B70` / `#2E1416` |

## 2. Sibling Brand Accents & Bilingual Taglines

| App | Domain & Taglines | Brand Accent | Accessible Text (Light / Dark) | Tinted Surface (Light / Dark) |
|---|---|---|---|---|
| **Kalre** | Eat & Track — `Snap it. Track it.` / `Foto. Catat.` | Tangerine Orange `#FF861A` | `#B84A00` / `#FF9436` | `#FFF4EB` / `rgba(255, 134, 26, 0.15)` |
| **Slera** | Plan & Cook — `See it. Cook it.` / `Lihat. Masak.` | Vermilion Red `#FF383C` | `#C81E24` / `#FF7A7D` | `#FFF1F1` / `rgba(255, 56, 60, 0.16)` |

## 3. Typography & Numeric Discipline

- **Font Family:** `Plus Jakarta Sans` across web (`kalre/webapp`) and Flutter (`slera`).
- **Display Tracking:** `-0.04em` to `-0.06em` (`-0.045em` hero/wordmark, `-0.04em` section headings; proportionally scaled in Flutter `AppTypography`).
- **Tabular Figures:** `font-variant-numeric: tabular-nums` (CSS) and `FontFeature.tabularFigures()` (Dart) on all numeric values (calories, macros, Rupiah prices, percentages, countdowns, timers, calendar dates).

## 4. Shared Layout Architecture & Frosted Chrome

- **Desktop (`≥1024px`):** Persistent `240–248px` left sidebar with 4 primary destinations (`Harian`, `Rencana`, `Progres`, `Konsultasi` in Kalre; `Home`, `Kitchen`, `Activity`, `Profile` in Slera) + hairline divider + secondary utilities (`Pengaturan`, `Admin`) + bottom profile/theme/language controls. No floating bottom bar on desktop.
- **Mobile (`<1024px`):** Clean top header with circular icon controls + floating full-pill (`999px`) frosted bottom navigation bar (`rgba(255, 255, 255, 0.88)` light, `rgba(24, 24, 27, 0.88)` dark, `20px` backdrop blur, `1px` hairline border) with generous bottom scroll clearance (`96px + safe-area`).
- **Settings Architecture:** Master/detail sectioned workbench on desktop (`Profil & Target`, `Akun & Metode Masuk`, `Langganan & Kuota AI`, `Preferensi & Coaching`, `Tampilan & Perangkat`), collapsing cleanly on mobile.
- **Form Controls:** Full-pill choice chips and aligned `ID | EN` + `Sun | Moon` controls rather than raw browser checkboxes/selects.

## 5. Cross-App Integration Bridge (Slera → Kalre via `handoff=v1`)

- **Passive Meal Handoff (`handoff=v1`):** Slera can deep-link cooked meals straight into Kalre (`https://kalre.web.app/app?handoff=v1&...`) with `MealHandoffPayload` (`v: '1'`, `sourceApp: 'slera'`, `recipeId`, `title`, `servings`, `portionMultiplier`, optional `ingredients: IngredientItem[]`, optional `nutrition: NutritionEstimate`, validated `https://` `sourceUrl`). Kalre pre-populates the meal-check input passively without auto-logging or triggering unconfirmed AI quota spend, and preserves legacy `/app?shared=1` share-target intake.
- **Kalre ↔ Slera Cohesion:** Shared `ID | EN` segmented header toggle, explicit in-header Theme (`Sun`/`Moon`) toggle, zero-cold-start personal utility, and separate Firebase projects (`kalreapp` vs `sleraapp`).
