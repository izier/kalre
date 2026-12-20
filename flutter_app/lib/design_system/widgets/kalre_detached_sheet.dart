import 'package:cupertino_ui/cupertino_ui.dart';
import 'package:material_ui/material_ui.dart';

import '../kalre_theme.dart';
import '../tokens/kalre_animations.dart';
import '../tokens/kalre_colors.dart';
import '../tokens/kalre_radius.dart';
import '../tokens/kalre_typography.dart';
import 'kalre_button.dart';
import 'kalre_liquid_glass.dart';

/// Detached Liquid-Glass Bottom Sheet on mobile/tablet; centered frosted
/// dialog with spring scale+fade transition on desktop.
class KalreDetachedSheet {
  KalreDetachedSheet._();

  static Future<T?> show<T>({
    required BuildContext context,
    required String title,
    required Widget child,
    String closeTooltip = 'Close',
  }) {
    final size = MediaQuery.sizeOf(context);
    final isDesktop = size.width >= 768;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final scrim = isDark ? KalreColors.scrimDark : KalreColors.scrimLight;
    final reduce = KalreAnimations.isReducedMotion(context);

    if (isDesktop) {
      return showGeneralDialog<T>(
        context: context,
        barrierDismissible: true,
        barrierLabel: closeTooltip,
        barrierColor: scrim,
        transitionDuration: reduce ? Duration.zero : KalreAnimations.medium,
        pageBuilder: (dialogCtx, _, _) {
          final ext = KalreThemeExtension.of(dialogCtx);
          return Center(
            child: Padding(
              padding: const EdgeInsets.all(24),
              child: ConstrainedBox(
                constraints: BoxConstraints(
                  maxWidth: 520,
                  maxHeight: size.height * 0.86,
                ),
                child: Material(
                  color: Colors.transparent,
                  child: KalreLiquidGlass(
                    borderRadius: KalreRadius.stageRadius,
                    padding: const EdgeInsets.fromLTRB(22, 18, 22, 22),
                    child: _SheetContent(
                      title: title,
                      closeTooltip: closeTooltip,
                      ext: ext,
                      child: child,
                    ),
                  ),
                ),
              ),
            ),
          );
        },
        transitionBuilder: (_, anim, _, dialogChild) {
          if (reduce) return dialogChild;
          final curved = CurvedAnimation(
            parent: anim,
            curve: KalreAnimations.springCurve,
            reverseCurve: KalreAnimations.exit,
          );
          return FadeTransition(
            opacity: curved,
            child: ScaleTransition(
              scale: Tween<double>(begin: 0.96, end: 1.0).animate(curved),
              child: dialogChild,
            ),
          );
        },
      );
    }

    return showModalBottomSheet<T>(
      context: context,
      isScrollControlled: true,
      showDragHandle: false,
      useSafeArea: false,
      backgroundColor: Colors.transparent,
      barrierColor: scrim,
      elevation: 0,
      constraints: BoxConstraints(maxHeight: size.height * 0.88),
      builder: (sheetCtx) {
        final ext = KalreThemeExtension.of(sheetCtx);
        final safeBottom = MediaQuery.paddingOf(sheetCtx).bottom;
        final insetBottom = MediaQuery.viewInsetsOf(sheetCtx).bottom;
        return Padding(
          padding: EdgeInsets.fromLTRB(
            10,
            12,
            10,
            insetBottom > 0
                ? insetBottom + 10
                : (safeBottom > 0 ? safeBottom + 4 : 12),
          ),
          child: KalreLiquidGlass(
            borderRadius: KalreRadius.sheetRadius,
            padding: const EdgeInsets.fromLTRB(18, 10, 18, 20),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Container(
                  width: 38,
                  height: 4,
                  margin: const EdgeInsets.only(bottom: 12),
                  decoration: BoxDecoration(
                    color: ext.textTertiary.withValues(alpha: 0.35),
                    borderRadius: KalreRadius.pillRadius,
                  ),
                ),
                Flexible(
                  child: _SheetContent(
                    title: title,
                    closeTooltip: closeTooltip,
                    ext: ext,
                    child: child,
                  ),
                ),
              ],
            ),
          ),
        );
      },
    );
  }
}

class _SheetContent extends StatelessWidget {
  const _SheetContent({
    required this.title,
    required this.closeTooltip,
    required this.ext,
    required this.child,
  });

  final String title;
  final String closeTooltip;
  final KalreThemeExtension ext;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            Expanded(
              child: Text(
                title,
                style: KalreTypography.title2.copyWith(color: ext.textPrimary),
              ),
            ),
            const SizedBox(width: 10),
            KalreIconCircleButton(
              icon: CupertinoIcons.xmark,
              size: 36,
              tooltip: closeTooltip,
              onPressed: () => Navigator.of(context).pop(),
            ),
          ],
        ),
        const SizedBox(height: 14),
        Flexible(
          child: SingleChildScrollView(
            physics: const BouncingScrollPhysics(),
            child: child,
          ),
        ),
      ],
    );
  }
}
