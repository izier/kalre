import 'dart:ui';

import 'package:material_ui/material_ui.dart';

import '../kalre_theme.dart';
import '../tokens/kalre_colors.dart';
import '../tokens/kalre_radius.dart';
import '../tokens/kalre_shadows.dart';

/// Specular Liquid Native v3.0 frosted glass surface for Native & Web.
class KalreLiquidGlass extends StatelessWidget {
  const KalreLiquidGlass({
    super.key,
    required this.child,
    this.padding,
    this.width,
    this.height,
    this.constraints,
    this.borderRadius,
    this.isPill = false,
    this.blur = 24.0,
    this.color,
    this.borderColor,
    this.borderWidth = 1.0,
    this.shadows,
    this.showSpecular = true,
  });

  final Widget child;
  final EdgeInsetsGeometry? padding;
  final double? width;
  final double? height;
  final BoxConstraints? constraints;
  final BorderRadius? borderRadius;
  final bool isPill;
  final double blur;
  final Color? color;
  final Color? borderColor;
  final double borderWidth;
  final List<BoxShadow>? shadows;
  final bool showSpecular;

  @override
  Widget build(BuildContext context) {
    final ext = KalreThemeExtension.of(context);
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final effectiveRadius = isPill
        ? KalreRadius.pillRadius
        : (borderRadius ?? KalreRadius.cardRadius);
    final effectiveShadows =
        shadows ?? (isDark ? KalreShadows.glassDark : KalreShadows.glassLight);
    final effectiveBg = color ?? ext.glassBg;
    final effectiveBorder = borderColor ?? ext.glassBorder;

    final inner = Container(
      width: width,
      height: height,
      constraints: constraints,
      padding: padding,
      decoration: BoxDecoration(
        color: effectiveBg,
        borderRadius: effectiveRadius,
        border: Border.all(color: effectiveBorder, width: borderWidth),
        gradient: showSpecular
            ? LinearGradient(
                begin: Alignment.topCenter,
                end: Alignment.bottomCenter,
                stops: const [0.0, 0.28, 1.0],
                colors: [
                  Color.alphaBlend(
                    ext.glassSpecular.withValues(alpha: isDark ? 0.16 : 0.45),
                    effectiveBg,
                  ),
                  effectiveBg,
                  effectiveBg,
                ],
              )
            : null,
      ),
      child: child,
    );

    final shape = isPill
        ? const StadiumBorder()
        : RoundedRectangleBorder(borderRadius: effectiveRadius);

    return DecoratedBox(
      decoration: ShapeDecoration(
        color: KalreColors.transparent,
        shape: shape,
        shadows: effectiveShadows,
      ),
      child: ClipRRect(
        borderRadius: effectiveRadius,
        child: BackdropFilter(
          filter: ImageFilter.blur(sigmaX: blur, sigmaY: blur),
          child: inner,
        ),
      ),
    );
  }
}
