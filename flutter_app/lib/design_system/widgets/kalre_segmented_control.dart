import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';

import '../kalre_theme.dart';
import '../tokens/kalre_animations.dart';
import '../tokens/kalre_colors.dart';
import '../tokens/kalre_radius.dart';
import '../tokens/kalre_shadows.dart';
import '../tokens/kalre_typography.dart';

class KalreSegmentOption<T> {
  const KalreSegmentOption({
    required this.value,
    required this.label,
    this.semanticLabel,
  });

  final T value;
  final String label;
  final String? semanticLabel;
}

/// Gliding capsule segmented control matching Liquid Native v3.0.
class KalreSegmentedControl<T> extends StatelessWidget {
  const KalreSegmentedControl({
    super.key,
    required this.options,
    required this.value,
    required this.onChanged,
    this.compact = false,
    this.expand = false,
  });

  final List<KalreSegmentOption<T>> options;
  final T value;
  final ValueChanged<T> onChanged;
  final bool compact;
  final bool expand;

  @override
  Widget build(BuildContext context) {
    if (options.isEmpty) return const SizedBox.shrink();
    final ext = KalreThemeExtension.of(context);
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final selectedIndex = options.indexWhere((o) => o.value == value);
    final safeIndex = selectedIndex < 0 ? 0 : selectedIndex;
    final alignX = options.length <= 1
        ? 0.0
        : -1.0 + (2.0 * safeIndex / (options.length - 1));
    final duration = KalreAnimations.resolve(context, KalreAnimations.base);
    final height = compact ? 30.0 : 36.0;
    final hPad = compact ? 10.0 : 12.0;
    final shadows = isDark ? KalreShadows.thumbDark : KalreShadows.thumbLight;

    final stack = Stack(
      children: [
        Positioned.fill(
          child: AnimatedAlign(
            duration: duration,
            curve: KalreAnimations.springCurve,
            alignment: Alignment(alignX, 0),
            child: FractionallySizedBox(
              widthFactor: 1 / options.length,
              heightFactor: 1,
              child: DecoratedBox(
                decoration: BoxDecoration(
                  color: ext.surfaceElevated,
                  borderRadius: KalreRadius.pillRadius,
                  boxShadow: shadows,
                ),
              ),
            ),
          ),
        ),
        Row(
          mainAxisSize: expand ? MainAxisSize.max : MainAxisSize.min,
          children: [
            for (final opt in options)
              Expanded(
                child: Semantics(
                  button: true,
                  selected: opt.value == value,
                  label: opt.semanticLabel ?? opt.label,
                  child: Material(
                    type: MaterialType.transparency,
                    child: InkWell(
                      borderRadius: KalreRadius.pillRadius,
                      onTap: opt.value == value
                          ? null
                          : () {
                              HapticFeedback.selectionClick();
                              onChanged(opt.value);
                            },
                      child: Container(
                        constraints: BoxConstraints(
                          minHeight: height,
                          minWidth: compact ? 38 : 44,
                        ),
                        padding: EdgeInsets.symmetric(
                          horizontal: hPad,
                          vertical: compact ? 4 : 6,
                        ),
                        alignment: Alignment.center,
                        child: Text(
                          opt.label,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: (compact
                                  ? KalreTypography.captionStrong
                                  : KalreTypography.footnote.copyWith(
                                      fontWeight: FontWeight.w700,
                                    ))
                              .copyWith(
                                color: opt.value == value
                                    ? ext.textPrimary
                                    : ext.textSecondary,
                              ),
                        ),
                      ),
                    ),
                  ),
                ),
              ),
          ],
        ),
      ],
    );

    return Container(
      padding: const EdgeInsets.all(3),
      decoration: BoxDecoration(
        color: ext.surfaceMuted,
        borderRadius: KalreRadius.pillRadius,
        border: Border.all(color: ext.border),
      ),
      child: expand
          ? SizedBox(height: height, child: stack)
          : SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              physics: const BouncingScrollPhysics(),
              child: IntrinsicWidth(
                child: ColoredBox(
                  color: KalreColors.transparent,
                  child: stack,
                ),
              ),
            ),
    );
  }
}
