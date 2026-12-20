import 'package:material_ui/material_ui.dart';

/// Kalre Liquid Native v3.0 color tokens.
/// 90% monochrome neutrals / 10% Kalre Tangerine Orange (`#FF861A`).
class KalreColors {
  KalreColors._();

  static const Color transparent = Color(0x00000000);
  static const Color white = Color(0xFFFFFFFF);
  static const Color black = Color(0xFF000000);

  // ── Brand Accent (Kalre Tangerine Orange) ─────────────────────────────────
  static const Color brand = Color(0xFFFF861A);
  static const Color brandHover = Color(0xFFFF9838);
  static const Color onBrand = Color(0xFF09090B); // WCAG AA ink on orange fill
  static const Color primaryLight = Color(0xFFA84300); // WCAG AA text on light
  static const Color primaryStrongLight = Color(0xFF9E3F00);
  static const Color primaryDark = Color(0xFFFF9436); // WCAG AA text on dark
  static const Color primaryStrongDark = Color(0xFFFFB066);
  static const Color primarySoftLight = Color(0x1FFF861A); // 12%
  static const Color primarySoftDark = Color(0x24FF861A); // 14%
  static const Color primaryBorderLight = Color(0x47FF861A); // 28%
  static const Color primaryBorderDark = Color(0x57FF9436); // 34%

  // ── Ambient Backdrop Halos (for KalreBrandBackdropSlot) ───────────────────
  static const Color ambientGlowLight = Color(0x0DFF861A); // 5%
  static const Color ambientGlowDark = Color(0x17FF861A); // 9%

  // ── Neutrals — Light Mode ─────────────────────────────────────────────────
  static const Color bgLight = Color(0xFFFFFFFF);
  static const Color bgGroupedLight = Color(0xFFF5F5F7);
  static const Color surfaceLight = Color(0xFFFFFFFF);
  static const Color surfaceMutedLight = Color(0xFFEFEFF2);
  static const Color surfaceElevatedLight = Color(0xFFFFFFFF);
  static const Color borderLight = Color(0x1409090B); // 8%
  static const Color borderStrongLight = Color(0x2409090B); // 14%
  static const Color textPrimaryLight = Color(0xFF09090B);
  static const Color textSecondaryLight = Color(0xFF52525B);
  static const Color textTertiaryLight = Color(0xFF5E5E66);

  // ── Neutrals — Dark Mode ──────────────────────────────────────────────────
  static const Color bgDark = Color(0xFF09090B);
  static const Color bgGroupedDark = Color(0xFF121215);
  static const Color surfaceDark = Color(0xFF18181B);
  static const Color surfaceMutedDark = Color(0xFF242429);
  static const Color surfaceElevatedDark = Color(0xFF27272C);
  static const Color borderDark = Color(0x1AFFFFFF); // 10%
  static const Color borderStrongDark = Color(0x29FFFFFF); // 16%
  static const Color textPrimaryDark = Color(0xFFFAFAFA);
  static const Color textSecondaryDark = Color(0xFFA1A1AA);
  static const Color textTertiaryDark = Color(0xFF9898A0);

  // ── Liquid Glass Chrome ───────────────────────────────────────────────────
  static const Color glassLight = Color(0xD6FFFFFF); // 0.84
  static const Color glassDark = Color(0xD118181B); // 0.82
  static const Color glassSpecularLight = Color(0xB8FFFFFF); // 0.72
  static const Color glassSpecularDark = Color(0x29FFFFFF); // 0.16
  static const Color glassBorderLight = Color(0x1409090B); // 0.08
  static const Color glassBorderDark = Color(0x24FFFFFF); // 0.14

  // ── Obsidian Hero Focal Card ──────────────────────────────────────────────
  static const Color heroBgLight = Color(0xFF09090B);
  static const Color heroBgDark = Color(0xFF18181B);
  static const Color heroText = Color(0xFFFFFFFF);
  static const Color heroTextMuted = Color(0xFFD4D4D8);
  static const Color heroDivider = Color(0x2EFFFFFF);
  static const Color heroPillBg = Color(0x24FFFFFF);
  static const Color ringTrack = Color(0x38FFFFFF);

  // ── Macros ────────────────────────────────────────────────────────────────
  static const Color macroProteinLight = Color(0xFFFF861A);
  static const Color macroCarbsLight = Color(0xFFE09200);
  static const Color macroFatLight = Color(0xFF7C5DFA);
  static const Color macroFiberLight = Color(0xFF146C3B);

  static const Color macroProteinDark = Color(0xFFFF9436);
  static const Color macroCarbsDark = Color(0xFFFFC44D);
  static const Color macroFatDark = Color(0xFFA8A6FF);
  static const Color macroFiberDark = Color(0xFF52D98A);

  // ── Semantic States ───────────────────────────────────────────────────────
  static const Color successLight = Color(0xFF146C3B);
  static const Color successSoftLight = Color(0xFFEAF7F0);
  static const Color successDark = Color(0xFF52D98A);
  static const Color successSoftDark = Color(0xFF132A1C);

  static const Color warningLight = Color(0xFF9A5800);
  static const Color warningSoftLight = Color(0xFFFFF6E5);
  static const Color warningDark = Color(0xFFFFC44D);
  static const Color warningSoftDark = Color(0xFF2D220D);

  static const Color dangerLight = Color(0xFFC8232C);
  static const Color dangerSoftLight = Color(0xFFFFF0F1);
  static const Color dangerDark = Color(0xFFFF8589);
  static const Color dangerSoftDark = Color(0xFF2E1416);

  static const Color infoLight = Color(0xFF1D4ED8);
  static const Color infoSoftLight = Color(0xFFEFF5FF);
  static const Color infoDark = Color(0xFF7AB2FF);
  static const Color infoSoftDark = Color(0xFF10243E);

  static const Color scrimLight = Color(0x5C09090B);
  static const Color scrimDark = Color(0x8F000000);
  static const Color shadowLight = Color(0x0A09090B);
  static const Color shadowLgLight = Color(0x1409090B);
  static const Color shadowDark = Color(0x59000000);
  static const Color shadowLgDark = Color(0x85000000);
}
