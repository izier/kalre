import 'package:material_ui/material_ui.dart';

import '../kalre_theme.dart';
import '../tokens/kalre_colors.dart';
import '../tokens/kalre_typography.dart';

enum KalreBrandSize { sm, md, lg }

/// Kalre brand lockup pairing `assets/images/logo.png` with lowercase `kalre`.
class KalreBrandMark extends StatelessWidget {
  const KalreBrandMark({
    super.key,
    this.size = KalreBrandSize.md,
    this.showWordmark = true,
    this.onTap,
  });

  final KalreBrandSize size;
  final bool showWordmark;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final ext = KalreThemeExtension.of(context);
    final badgeDim = switch (size) {
      KalreBrandSize.sm => 28.0,
      KalreBrandSize.md => 34.0,
      KalreBrandSize.lg => 40.0,
    };
    final radius = switch (size) {
      KalreBrandSize.sm => 8.0,
      KalreBrandSize.md => 10.0,
      KalreBrandSize.lg => 12.0,
    };
    final fontSize = switch (size) {
      KalreBrandSize.sm => 20.0,
      KalreBrandSize.md => 24.0,
      KalreBrandSize.lg => 28.0,
    };
    final decodeDim = (badgeDim * 3).round();

    final lockup = Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        ClipRRect(
          borderRadius: BorderRadius.circular(radius),
          child: SizedBox(
            width: badgeDim,
            height: badgeDim,
            child: Image.asset(
              'assets/images/logo.png',
              width: badgeDim,
              height: badgeDim,
              cacheWidth: decodeDim,
              cacheHeight: decodeDim,
              fit: BoxFit.cover,
              errorBuilder: (_, _, _) => Container(
                color: KalreColors.brand,
                alignment: Alignment.center,
                child: Text(
                  'k',
                  style: TextStyle(
                    fontFamily: KalreTypography.fontFamily,
                    fontSize: fontSize * 0.72,
                    fontWeight: FontWeight.w800,
                    color: KalreColors.onBrand,
                  ),
                ),
              ),
            ),
          ),
        ),
        if (showWordmark) ...[
          const SizedBox(width: 10),
          Text(
            'kalre',
            style: TextStyle(
              fontFamily: KalreTypography.fontFamily,
              fontSize: fontSize,
              fontWeight: FontWeight.w800,
              letterSpacing: fontSize * -0.055,
              height: 1.0,
              color: ext.textPrimary,
            ),
          ),
        ],
      ],
    );

    if (onTap == null) return lockup;
    return Semantics(
      button: true,
      label: 'kalre',
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: onTap,
        child: lockup,
      ),
    );
  }
}

/// Clean ambient backdrop slot (Liquid Native v3.0).
/// Zero fake synthetic logos; exposes [patternOverlay] for a future Batik
/// tessellation traced from the Kalre brand master.
class KalreBrandBackdropSlot extends StatelessWidget {
  const KalreBrandBackdropSlot({
    super.key,
    required this.child,
    this.patternOverlay,
    this.showAmbientHalo = true,
  });

  final Widget child;
  final Widget? patternOverlay;
  final bool showAmbientHalo;

  @override
  Widget build(BuildContext context) {
    final ext = KalreThemeExtension.of(context);
    return Stack(
      children: [
        Positioned.fill(
          child: ColoredBox(color: ext.bgGrouped),
        ),
        if (showAmbientHalo)
          Positioned.fill(
            child: IgnorePointer(
              child: DecoratedBox(
                decoration: BoxDecoration(
                  gradient: RadialGradient(
                    center: const Alignment(0, -1.0),
                    radius: 1.4,
                    colors: [
                      ext.ambientGlow,
                      ext.ambientGlow.withValues(alpha: 0.0),
                    ],
                    stops: const [0.0, 0.75],
                  ),
                ),
              ),
            ),
          ),
        if (patternOverlay != null)
          Positioned.fill(
            child: IgnorePointer(child: patternOverlay!),
          ),
        child,
      ],
    );
  }
}
