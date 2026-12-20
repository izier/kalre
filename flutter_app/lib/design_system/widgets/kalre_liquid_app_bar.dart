import 'package:material_ui/material_ui.dart';

import '../tokens/kalre_spacing.dart';
import 'kalre_liquid_glass.dart';

/// Unified Liquid Native v3.0 floating frosted header capsule.
class KalreLiquidAppBar extends StatelessWidget {
  const KalreLiquidAppBar({
    super.key,
    this.leading,
    this.center,
    this.trailing,
    this.maxWidth = 1180.0,
    this.outerHorizontalPadding = KalreSpacing.md,
    this.outerTopPadding = KalreSpacing.sm,
    this.innerHorizontalPadding = KalreSpacing.base,
  });

  final Widget? leading;
  final Widget? center;
  final Widget? trailing;
  final double maxWidth;
  final double outerHorizontalPadding;
  final double outerTopPadding;
  final double innerHorizontalPadding;

  @override
  Widget build(BuildContext context) {
    final topInset = MediaQuery.paddingOf(context).top;
    return Padding(
      padding: EdgeInsets.only(
        top: topInset + outerTopPadding,
        left: outerHorizontalPadding,
        right: outerHorizontalPadding,
      ),
      child: Align(
        alignment: Alignment.topCenter,
        heightFactor: 1.0,
        child: ConstrainedBox(
          constraints: BoxConstraints(maxWidth: maxWidth),
          child: KalreLiquidGlass(
            isPill: true,
            height: KalreSpacing.headerHeight,
            padding: EdgeInsets.symmetric(horizontal: innerHorizontalPadding),
            child: Row(
              children: [
                ?leading,
                if (center != null)
                  Expanded(
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 8),
                      child: Center(child: center),
                    ),
                  )
                else
                  const SizedBox(width: 4),
                if (trailing != null)
                  Expanded(
                    flex: center == null ? 1 : 0,
                    child: Align(
                      alignment: Alignment.centerRight,
                      child: FittedBox(
                        fit: BoxFit.scaleDown,
                        alignment: Alignment.centerRight,
                        child: trailing!,
                      ),
                    ),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
