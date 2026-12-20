# Kalre × Slera — Ecosystem Design System v3.0 (Liquid Native)

> **Last verified against code: 2026-12-19**  
> **Visual Philosophy:** **Liquid Native** (90% Monochrome / 10% Brand Accent) — Apple-inspired spatial hierarchy, specular Liquid-Glass floating chrome across Native & Web, continuous squircle geometry, calibrated spring physics, and clean pluggable ambient `BrandBackdropSlot` surfaces.  
> **Typeface:** `Plus Jakarta Sans` everywhere with lowercase geometric wordmarks (`kalre`, `slera`) and mandatory `tabular-nums` (`FontFeature.tabularFigures()`) on every numeric figure.  
> **Apps:** **Kalre** (`kalreapp`, `https://kalre.web.app`, Eat & Track) and **Slera** (`sleraapp`, `https://slera.web.app`, Plan & Cook).

---

## 1. Architectural Separation & Non-Goals

- **Strict Domain Separation & Zero Integration:** `kalreapp` (Kalre) and `sleraapp` (Slera) remain completely separate Firebase projects with independent databases, security rules, authentication models, and zero cross-app links, handoffs, or shared backend hooks.
- **Sister-Brand Visual DNA Only:** Both apps share neutral surface tokens, `Plus Jakarta Sans` typographic hierarchy, continuous squircle radii, specular Liquid-Glass material definitions, calibrated spring physics, and app-first interactive demo patterns while preserving distinct brand accents and independent product scopes.

---

## 2. Brand Identities & Bilingual Taglines

| App | Wordmark | Domain | Tagline (EN) | Tagline (ID) | Primary Accent |
|---|---|---|---|---|---|
| **Kalre** | `kalre` | Eat & Track | `Snap it. Track it.` | `Foto. Catat.` | `#FF861A` (Tangerine Orange, `#09090B` ink on fill) |
| **Slera** | `slera` | Plan & Cook | `See it. Cook it.` | `Lihat. Masak.` | `#FF383C` (Vermilion Red, `#FFFFFF` ink on fill) |

- **Default Theme & Parity:** Both apps default to **Light Mode** on first visit and expose an instant `Light | Dark` (`Sun`/`Moon`) toggle and gliding `ID | EN` `SegmentedControl` in both the public floating bar and in-app sidebar/settings.

---

## 3. Liquid Native Palette (90% Monochrome / 10% Brand Accent)

### 3.1 Monochrome Neutrals

| Token Role | CSS / JSON Key | Light Mode | Dark Mode |
|---|---|---|---|
| Canvas | `bg` (`--bg`) | `#FFFFFF` | `#09090B` |
| Grouped Canvas | `bgGrouped` (`--bg-grouped`) | `#F5F5F7` | `#121215` |
| Surface / Card | `surface` (`--surface`) | `#FFFFFF` | `#18181B` |
| Recessed / Pill | `surfaceMuted` (`--surface-muted`) | `#EFEFF2` | `#242429` |
| Elevated Surface | `surfaceElevated` (`--surface-elevated`) | `#FFFFFF` | `#27272C` |
| Hairline Border | `border` (`--border`) | `rgba(9, 9, 11, 0.08)` | `rgba(255, 255, 255, 0.10)` |
| Strong Border | `borderStrong` (`--border-strong`) | `rgba(9, 9, 11, 0.14)` | `rgba(255, 255, 255, 0.16)` |
| Primary Text | `textPrimary` (`--text`) | `#09090B` | `#FAFAFA` |
| Secondary Text | `textSecondary` (`--muted`) | `#52525B` | `#A1A1AA` |
| Tertiary Text | `textTertiary` (`--text-tertiary`) | `#71717A` | `#8E8E95` |

### 3.2 Brand Accents (10% Accent Discipline)

| App | Role | Light Mode | Dark Mode |
|---|---|---|---|
| **Slera** | Primary Fill / Indicator | `#FF383C` | `#FF383C` |
| **Slera** | Accessible Text (WCAG AA) | `#C81E24` | `#FF8E91` |
| **Slera** | Soft Tinted Surface | `rgba(255, 56, 60, 0.12)` | `rgba(255, 56, 60, 0.16)` |
| **Kalre** | Primary Fill / Indicator | `#FF861A` | `#FF861A` |
| **Kalre** | Accessible Text (WCAG AA) | `#B84A00` | `#FF9436` |
| **Kalre** | Soft Tinted Surface | `rgba(255, 134, 26, 0.12)` | `rgba(255, 134, 26, 0.14)` |

---

## 4. Typography, Continuous Radii & Calibrated Spring Physics

- **Type Scale (`Plus Jakarta Sans`):**
  - `Hero Display`: `clamp(34px, 4.8vw, 56px)` / `w800` / `-0.04em` / `1.06`
  - `Large Title`: `32px` / `w800` / `-0.035em` / `1.15`
  - `Title 1 / 2 / 3`: `24px (w700)` / `20px (w700)` / `17px (w600)`
  - `Body / Callout / Subhead`: `16px (w400)` / `15px (w500)` / `14px (w500)`
  - `Caption / Overline`: `12px (w500)` / `11px (w700, +0.06em)`
  - **Numeric Figures:** `font-variant-numeric: tabular-nums` (CSS) and `FontFeature.tabularFigures()` (Flutter) on all figures, prices, timers, counts, and macros.
- **Continuous Squircle Radii (`RoundedSuperellipseBorder` on Native):** `12px` controls, `20px` cards/grouped sections, `28px` stage & detached floating sheets, `999px` capsules/pills/nav bar/chips.
- **Spring Physics Presets:**
  - `snappy`: `mass: 1, stiffness: 420, damping: 32`
  - `fluid`: `mass: 1, stiffness: 320, damping: 30`
  - `gentle`: `mass: 1, stiffness: 240, damping: 28`
  - Duration fallbacks: `fast: 160ms`, `base: 240ms`, `medium: 280ms`, `ease: cubic-bezier(0.22, 1, 0.36, 1)`.

---

## 5. Liquid-Glass Material & Spatial Chrome

| Property | Light Mode | Dark Mode | Notes |
|---|---|---|---|
| Glass Chrome Fill (`glassBg`) | `rgba(255, 255, 255, 0.76)` | `rgba(24, 24, 27, 0.74)` | Floating AppBar, dock pill, action orb, detached sheets, HUD toast |
| Top Specular Rim (`glassSpecularTop`) | `rgba(255, 255, 255, 0.72)` | `rgba(255, 255, 255, 0.16)` | Subtle vertical top highlight giving optical lens depth |
| Glass Border (`glassBorder`) | `rgba(9, 9, 11, 0.08)` | `rgba(255, 255, 255, 0.13)` | Crisp `1px` rim separation |
| Backdrop Blur | `24px` + `saturate(180%)` | `24px` + `saturate(180%)` | Enabled on both Native and Web via GPU-isolated layers |

---

## 6. Clean Ambient `BrandBackdropSlot` (Future Batik Pattern Ready)

- Broken hand-coded SVG/CustomPainter logo grids have been retired.
- Auth views and empty states render inside `BrandBackdropSlot` — a calm grouped canvas (`bgGrouped`) with an ultra-subtle ambient top halo and an optional `patternOverlay` slot ready for future 4-way mirrored Batik Kawung / Medallion tessellations traced directly from the brand masters.

---

## 7. App-First Interactive Demo Landing Blueprint

1. **Floating `LiquidAppBar`:** `[BrandMark lowercase]` | `[ID|EN gliding SegmentedControl] [Theme orb] [Sign in] [Desktop Primary Pill]`.
2. **Above-the-Fold Interactive Product Stage (`28px` radius):** Concise display headline + interactive live app demo (Kalre 4-mode demo: `Log` / `Check` / `Chat` / `Plan`; Slera 3-mode demo: `Capture` / `Pantry` / `Cook`).
3. **Compact 3-Tile Transparency Strip + Detached Glass Sheets:** Tappable cards opening `BottomSheetModal` / `DetachedGlassSheet` views.
4. **Sticky Mobile Floating CTA Dock:** Liquid-Glass bottom bar keeping primary actions effortless on phones.
5. **Minimalist Legal Footer & Single-Card Auth:** Centered `420px` single `SurfaceCard` inside `BrandBackdropSlot` with gliding mode switcher.

---

## 8. Canonical 14-Primitive UI Kit

1. `BrandMark` & `BrandBackdropSlot`
2. `LiquidGlass`
3. `LiquidAppBar`
4. `AdaptiveAppShell`
5. `DetachedGlassSheet` / `BottomSheetModal`
6. `LiquidToast`
7. `GlassSegmentedControl`
8. `FilterChipBar`
9. `SurfaceCard`
10. `GroupedSection` & `ListRow`
11. `Button` (`primary`, `secondary`, `ghost`, `iconCircle`)
12. `MetricTile` (plus animated `MacroProgressBar` in Kalre)
13. `UniversalCaptureBar` & `LiquidTextField`
14. `EmptyStateView` & `StatusBanner`

Machine-readable visual tokens live in [`./design-tokens.json`](./design-tokens.json).
