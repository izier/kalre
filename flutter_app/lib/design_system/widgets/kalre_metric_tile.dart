import 'package:material_ui/material_ui.dart';

import '../kalre_theme.dart';
import '../tokens/kalre_animations.dart';
import '../tokens/kalre_radius.dart';
import '../tokens/kalre_typography.dart';

class KalreMetricTile extends StatelessWidget {
  const KalreMetricTile({
    super.key,
    required this.label,
    required this.value,
    this.subtitle,
  });

  final String label;
  final String value;
  final String? subtitle;

  @override
  Widget build(BuildContext context) {
    final ext = KalreThemeExtension.of(context);
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: ext.bgGrouped,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: ext.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            label,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: KalreTypography.caption.copyWith(color: ext.textTertiary),
          ),
          const SizedBox(height: 3),
          Text(
            value,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: KalreTypography.title2.copyWith(
              color: ext.textPrimary,
              fontFeatures: KalreTypography.tabular,
            ),
          ),
          if (subtitle != null && subtitle!.isNotEmpty) ...[
            const SizedBox(height: 2),
            Text(
              subtitle!,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: KalreTypography.caption.copyWith(color: ext.textSecondary),
            ),
          ],
        ],
      ),
    );
  }
}

/// Smoothly animated macro progress bar with tabular numeral readout.
class KalreMacroBar extends StatelessWidget {
  const KalreMacroBar({
    super.key,
    required this.label,
    required this.valueLabel,
    required this.ratio,
    required this.color,
  });

  final String label;
  final String valueLabel;
  final double ratio;
  final Color color;

  @override
  Widget build(BuildContext context) {
    final ext = KalreThemeExtension.of(context);
    final clamped = ratio.clamp(0.0, 1.0);
    final duration = KalreAnimations.resolve(context, KalreAnimations.base);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Flexible(
              child: Text(
                label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: KalreTypography.caption.copyWith(
                  color: ext.textSecondary,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ),
            const SizedBox(width: 4),
            Flexible(
              child: Text(
                valueLabel,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                textAlign: TextAlign.end,
                style: KalreTypography.captionStrong.copyWith(
                  color: ext.textPrimary,
                ),
              ),
            ),
          ],
        ),
        const SizedBox(height: 5),
        ClipRRect(
          borderRadius: KalreRadius.pillRadius,
          child: SizedBox(
            height: 7,
            child: Stack(
              children: [
                Positioned.fill(
                  child: ColoredBox(color: ext.surfaceMuted),
                ),
                TweenAnimationBuilder<double>(
                  tween: Tween<double>(end: clamped),
                  duration: duration,
                  curve: KalreAnimations.springCurve,
                  builder: (_, val, _) => FractionallySizedBox(
                    widthFactor: val,
                    heightFactor: 1,
                    child: DecoratedBox(
                      decoration: BoxDecoration(
                        color: color,
                        borderRadius: KalreRadius.pillRadius,
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}
