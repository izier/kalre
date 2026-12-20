import 'dart:ui' show PointerDeviceKind;

import 'package:cupertino_ui/cupertino_ui.dart' show CupertinoPageTransitionsBuilder;
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import 'tokens/kalre_colors.dart';
import 'tokens/kalre_typography.dart';

@immutable
class KalreThemeExtension extends ThemeExtension<KalreThemeExtension> {
  const KalreThemeExtension({
    required this.bg,
    required this.bgGrouped,
    required this.surface,
    required this.surfaceMuted,
    required this.surfaceElevated,
    required this.border,
    required this.borderStrong,
    required this.textPrimary,
    required this.textSecondary,
    required this.textTertiary,
    required this.primaryText,
    required this.primarySoft,
    required this.primaryBorder,
    required this.glassBg,
    required this.glassBorder,
    required this.glassSpecular,
    required this.ambientGlow,
    required this.heroBg,
    required this.macroProtein,
    required this.macroCarbs,
    required this.macroFat,
    required this.macroFiber,
    required this.success,
    required this.successSoft,
    required this.warning,
    required this.warningSoft,
    required this.danger,
    required this.dangerSoft,
    required this.info,
    required this.infoSoft,
  });

  final Color bg;
  final Color bgGrouped;
  final Color surface;
  final Color surfaceMuted;
  final Color surfaceElevated;
  final Color border;
  final Color borderStrong;
  final Color textPrimary;
  final Color textSecondary;
  final Color textTertiary;
  final Color primaryText;
  final Color primarySoft;
  final Color primaryBorder;
  final Color glassBg;
  final Color glassBorder;
  final Color glassSpecular;
  final Color ambientGlow;
  final Color heroBg;
  final Color macroProtein;
  final Color macroCarbs;
  final Color macroFat;
  final Color macroFiber;
  final Color success;
  final Color successSoft;
  final Color warning;
  final Color warningSoft;
  final Color danger;
  final Color dangerSoft;
  final Color info;
  final Color infoSoft;

  static KalreThemeExtension of(BuildContext context) {
    final theme = Theme.of(context);
    return theme.extension<KalreThemeExtension>() ??
        (theme.brightness == Brightness.dark ? dark : light);
  }

  static const light = KalreThemeExtension(
    bg: KalreColors.bgLight,
    bgGrouped: KalreColors.bgGroupedLight,
    surface: KalreColors.surfaceLight,
    surfaceMuted: KalreColors.surfaceMutedLight,
    surfaceElevated: KalreColors.surfaceElevatedLight,
    border: KalreColors.borderLight,
    borderStrong: KalreColors.borderStrongLight,
    textPrimary: KalreColors.textPrimaryLight,
    textSecondary: KalreColors.textSecondaryLight,
    textTertiary: KalreColors.textTertiaryLight,
    primaryText: KalreColors.primaryLight,
    primarySoft: KalreColors.primarySoftLight,
    primaryBorder: KalreColors.primaryBorderLight,
    glassBg: KalreColors.glassLight,
    glassBorder: KalreColors.glassBorderLight,
    glassSpecular: KalreColors.glassSpecularLight,
    ambientGlow: KalreColors.ambientGlowLight,
    heroBg: KalreColors.heroBgLight,
    macroProtein: KalreColors.macroProteinLight,
    macroCarbs: KalreColors.macroCarbsLight,
    macroFat: KalreColors.macroFatLight,
    macroFiber: KalreColors.macroFiberLight,
    success: KalreColors.successLight,
    successSoft: KalreColors.successSoftLight,
    warning: KalreColors.warningLight,
    warningSoft: KalreColors.warningSoftLight,
    danger: KalreColors.dangerLight,
    dangerSoft: KalreColors.dangerSoftLight,
    info: KalreColors.infoLight,
    infoSoft: KalreColors.infoSoftLight,
  );

  static const dark = KalreThemeExtension(
    bg: KalreColors.bgDark,
    bgGrouped: KalreColors.bgGroupedDark,
    surface: KalreColors.surfaceDark,
    surfaceMuted: KalreColors.surfaceMutedDark,
    surfaceElevated: KalreColors.surfaceElevatedDark,
    border: KalreColors.borderDark,
    borderStrong: KalreColors.borderStrongDark,
    textPrimary: KalreColors.textPrimaryDark,
    textSecondary: KalreColors.textSecondaryDark,
    textTertiary: KalreColors.textTertiaryDark,
    primaryText: KalreColors.primaryDark,
    primarySoft: KalreColors.primarySoftDark,
    primaryBorder: KalreColors.primaryBorderDark,
    glassBg: KalreColors.glassDark,
    glassBorder: KalreColors.glassBorderDark,
    glassSpecular: KalreColors.glassSpecularDark,
    ambientGlow: KalreColors.ambientGlowDark,
    heroBg: KalreColors.heroBgDark,
    macroProtein: KalreColors.macroProteinDark,
    macroCarbs: KalreColors.macroCarbsDark,
    macroFat: KalreColors.macroFatDark,
    macroFiber: KalreColors.macroFiberDark,
    success: KalreColors.successDark,
    successSoft: KalreColors.successSoftDark,
    warning: KalreColors.warningDark,
    warningSoft: KalreColors.warningSoftDark,
    danger: KalreColors.dangerDark,
    dangerSoft: KalreColors.dangerSoftDark,
    info: KalreColors.infoDark,
    infoSoft: KalreColors.infoSoftDark,
  );

  @override
  KalreThemeExtension copyWith({
    Color? bg,
    Color? bgGrouped,
    Color? surface,
    Color? surfaceMuted,
    Color? surfaceElevated,
    Color? border,
    Color? borderStrong,
    Color? textPrimary,
    Color? textSecondary,
    Color? textTertiary,
    Color? primaryText,
    Color? primarySoft,
    Color? primaryBorder,
    Color? glassBg,
    Color? glassBorder,
    Color? glassSpecular,
    Color? ambientGlow,
    Color? heroBg,
    Color? macroProtein,
    Color? macroCarbs,
    Color? macroFat,
    Color? macroFiber,
    Color? success,
    Color? successSoft,
    Color? warning,
    Color? warningSoft,
    Color? danger,
    Color? dangerSoft,
    Color? info,
    Color? infoSoft,
  }) {
    return KalreThemeExtension(
      bg: bg ?? this.bg,
      bgGrouped: bgGrouped ?? this.bgGrouped,
      surface: surface ?? this.surface,
      surfaceMuted: surfaceMuted ?? this.surfaceMuted,
      surfaceElevated: surfaceElevated ?? this.surfaceElevated,
      border: border ?? this.border,
      borderStrong: borderStrong ?? this.borderStrong,
      textPrimary: textPrimary ?? this.textPrimary,
      textSecondary: textSecondary ?? this.textSecondary,
      textTertiary: textTertiary ?? this.textTertiary,
      primaryText: primaryText ?? this.primaryText,
      primarySoft: primarySoft ?? this.primarySoft,
      primaryBorder: primaryBorder ?? this.primaryBorder,
      glassBg: glassBg ?? this.glassBg,
      glassBorder: glassBorder ?? this.glassBorder,
      glassSpecular: glassSpecular ?? this.glassSpecular,
      ambientGlow: ambientGlow ?? this.ambientGlow,
      heroBg: heroBg ?? this.heroBg,
      macroProtein: macroProtein ?? this.macroProtein,
      macroCarbs: macroCarbs ?? this.macroCarbs,
      macroFat: macroFat ?? this.macroFat,
      macroFiber: macroFiber ?? this.macroFiber,
      success: success ?? this.success,
      successSoft: successSoft ?? this.successSoft,
      warning: warning ?? this.warning,
      warningSoft: warningSoft ?? this.warningSoft,
      danger: danger ?? this.danger,
      dangerSoft: dangerSoft ?? this.dangerSoft,
      info: info ?? this.info,
      infoSoft: infoSoft ?? this.infoSoft,
    );
  }

  @override
  KalreThemeExtension lerp(KalreThemeExtension? other, double t) {
    if (other is! KalreThemeExtension) return this;
    return KalreThemeExtension(
      bg: Color.lerp(bg, other.bg, t)!,
      bgGrouped: Color.lerp(bgGrouped, other.bgGrouped, t)!,
      surface: Color.lerp(surface, other.surface, t)!,
      surfaceMuted: Color.lerp(surfaceMuted, other.surfaceMuted, t)!,
      surfaceElevated: Color.lerp(surfaceElevated, other.surfaceElevated, t)!,
      border: Color.lerp(border, other.border, t)!,
      borderStrong: Color.lerp(borderStrong, other.borderStrong, t)!,
      textPrimary: Color.lerp(textPrimary, other.textPrimary, t)!,
      textSecondary: Color.lerp(textSecondary, other.textSecondary, t)!,
      textTertiary: Color.lerp(textTertiary, other.textTertiary, t)!,
      primaryText: Color.lerp(primaryText, other.primaryText, t)!,
      primarySoft: Color.lerp(primarySoft, other.primarySoft, t)!,
      primaryBorder: Color.lerp(primaryBorder, other.primaryBorder, t)!,
      glassBg: Color.lerp(glassBg, other.glassBg, t)!,
      glassBorder: Color.lerp(glassBorder, other.glassBorder, t)!,
      glassSpecular: Color.lerp(glassSpecular, other.glassSpecular, t)!,
      ambientGlow: Color.lerp(ambientGlow, other.ambientGlow, t)!,
      heroBg: Color.lerp(heroBg, other.heroBg, t)!,
      macroProtein: Color.lerp(macroProtein, other.macroProtein, t)!,
      macroCarbs: Color.lerp(macroCarbs, other.macroCarbs, t)!,
      macroFat: Color.lerp(macroFat, other.macroFat, t)!,
      macroFiber: Color.lerp(macroFiber, other.macroFiber, t)!,
      success: Color.lerp(success, other.success, t)!,
      successSoft: Color.lerp(successSoft, other.successSoft, t)!,
      warning: Color.lerp(warning, other.warning, t)!,
      warningSoft: Color.lerp(warningSoft, other.warningSoft, t)!,
      danger: Color.lerp(danger, other.danger, t)!,
      dangerSoft: Color.lerp(dangerSoft, other.dangerSoft, t)!,
      info: Color.lerp(info, other.info, t)!,
      infoSoft: Color.lerp(infoSoft, other.infoSoft, t)!,
    );
  }
}

class KalreScrollBehavior extends MaterialScrollBehavior {
  const KalreScrollBehavior();

  @override
  Set<PointerDeviceKind> get dragDevices => const {
    PointerDeviceKind.touch,
    PointerDeviceKind.mouse,
    PointerDeviceKind.trackpad,
    PointerDeviceKind.stylus,
    PointerDeviceKind.unknown,
  };

  @override
  ScrollPhysics getScrollPhysics(BuildContext context) {
    return const BouncingScrollPhysics(
      parent: AlwaysScrollableScrollPhysics(),
    );
  }
}

ThemeData get kalreLightTheme => _buildTheme(Brightness.light, KalreThemeExtension.light);
ThemeData get kalreDarkTheme => _buildTheme(Brightness.dark, KalreThemeExtension.dark);

ThemeData _buildTheme(Brightness brightness, KalreThemeExtension ext) {
  final isDark = brightness == Brightness.dark;
  return ThemeData(
    useMaterial3: true,
    brightness: brightness,
    fontFamily: KalreTypography.fontFamily,
    platform: TargetPlatform.iOS,
    scaffoldBackgroundColor: ext.bgGrouped,
    canvasColor: ext.surface,
    extensions: [ext],
    colorScheme: ColorScheme(
      brightness: brightness,
      primary: KalreColors.brand,
      onPrimary: KalreColors.onBrand,
      secondary: ext.primaryText,
      onSecondary: isDark ? KalreColors.black : KalreColors.white,
      error: ext.danger,
      onError: KalreColors.white,
      surface: ext.surface,
      onSurface: ext.textPrimary,
      outline: ext.border,
    ),
    appBarTheme: AppBarTheme(
      backgroundColor: KalreColors.transparent,
      foregroundColor: ext.textPrimary,
      elevation: 0,
      scrolledUnderElevation: 0,
      surfaceTintColor: KalreColors.transparent,
      systemOverlayStyle: isDark
          ? SystemUiOverlayStyle.light
          : SystemUiOverlayStyle.dark,
    ),
    pageTransitionsTheme: const PageTransitionsTheme(
      builders: {
        TargetPlatform.iOS: CupertinoPageTransitionsBuilder(),
        TargetPlatform.android: CupertinoPageTransitionsBuilder(),
      },
    ),
    splashFactory: NoSplash.splashFactory,
    highlightColor: KalreColors.transparent,
    splashColor: KalreColors.transparent,
  );
}
