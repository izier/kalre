import 'package:material_ui/material_ui.dart';

import '../kalre_theme.dart';
import '../tokens/kalre_radius.dart';
import '../tokens/kalre_shadows.dart';

enum KalreSurfaceVariant { standard, stage, muted, obsidian }

class KalreSurfaceCard extends StatelessWidget {
  const KalreSurfaceCard({
    super.key,
    required this.child,
    this.variant = KalreSurfaceVariant.standard,
    this.padding,
    this.onTap,
    this.borderColor,
  });

  final Widget child;
  final KalreSurfaceVariant variant;
  final EdgeInsetsGeometry? padding;
  final VoidCallback? onTap;
  final Color? borderColor;

  @override
  Widget build(BuildContext context) {
    final ext = KalreThemeExtension.of(context);
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final isStage = variant == KalreSurfaceVariant.stage;
    final isMuted = variant == KalreSurfaceVariant.muted;
    final isObsidian = variant == KalreSurfaceVariant.obsidian;
    final radius = isStage ? KalreRadius.stage : KalreRadius.card;

    final fill = isObsidian
        ? ext.heroBg
        : isMuted
        ? ext.bgGrouped
        : ext.surface;
    final shadows = isMuted || isObsidian
        ? KalreShadows.none
        : (isDark ? KalreShadows.cardDark : KalreShadows.cardLight);

    final inner = Padding(
      padding: padding ?? EdgeInsets.all(isStage ? 24 : 20),
      child: child,
    );

    return DecoratedBox(
      decoration: ShapeDecoration(
        color: fill,
        shape: KalreShapes.card(
          radius: radius,
          side: BorderSide(
            color: borderColor ?? (isObsidian ? Colors.transparent : ext.border),
          ),
        ),
        shadows: shadows,
      ),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(radius),
        child: onTap == null
            ? inner
            : Material(
                color: Colors.transparent,
                child: InkWell(onTap: onTap, child: inner),
              ),
      ),
    );
  }
}
