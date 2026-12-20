import 'package:cupertino_ui/cupertino_ui.dart';
import 'package:material_ui/material_ui.dart';

import '../kalre_theme.dart';
import '../tokens/kalre_radius.dart';
import '../tokens/kalre_shadows.dart';
import '../tokens/kalre_typography.dart';

class KalreGroupedSection extends StatelessWidget {
  const KalreGroupedSection({
    super.key,
    this.header,
    required this.children,
  });

  final String? header;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    final ext = KalreThemeExtension.of(context);
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        if (header != null && header!.isNotEmpty)
          Padding(
            padding: const EdgeInsets.only(left: 10, bottom: 7),
            child: Text(
              header!.toUpperCase(),
              style: KalreTypography.overline.copyWith(color: ext.textTertiary),
            ),
          ),
        DecoratedBox(
          decoration: ShapeDecoration(
            color: ext.surface,
            shape: KalreShapes.card(
              radius: KalreRadius.card,
              side: BorderSide(color: ext.border),
            ),
            shadows: isDark ? KalreShadows.cardDark : KalreShadows.cardLight,
          ),
          child: ClipRRect(
            borderRadius: KalreRadius.cardRadius,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                for (var i = 0; i < children.length; i++) ...[
                  if (i > 0) Divider(height: 1, thickness: 1, color: ext.border),
                  children[i],
                ],
              ],
            ),
          ),
        ),
      ],
    );
  }
}

class KalreListRow extends StatelessWidget {
  const KalreListRow({
    super.key,
    this.icon,
    required this.title,
    this.subtitle,
    this.trailing,
    this.showChevron = false,
    this.onTap,
  });

  final IconData? icon;
  final String title;
  final String? subtitle;
  final Widget? trailing;
  final bool showChevron;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final ext = KalreThemeExtension.of(context);
    final content = ConstrainedBox(
      constraints: const BoxConstraints(minHeight: 54),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
        child: Row(
          children: [
            if (icon != null) ...[
              Container(
                width: 34,
                height: 34,
                decoration: BoxDecoration(
                  color: ext.primarySoft,
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Icon(icon, size: 17, color: ext.primaryText),
              ),
              const SizedBox(width: 12),
            ],
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    title,
                    style: KalreTypography.subheadStrong.copyWith(
                      color: ext.textPrimary,
                    ),
                  ),
                  if (subtitle != null && subtitle!.isNotEmpty) ...[
                    const SizedBox(height: 2),
                    Text(
                      subtitle!,
                      style: KalreTypography.caption.copyWith(
                        color: ext.textSecondary,
                      ),
                    ),
                  ],
                ],
              ),
            ),
            if (trailing != null) ...[
              const SizedBox(width: 8),
              trailing!,
            ],
            if (showChevron) ...[
              const SizedBox(width: 6),
              Icon(
                CupertinoIcons.chevron_forward,
                size: 16,
                color: ext.textTertiary,
              ),
            ],
          ],
        ),
      ),
    );

    if (onTap == null) return content;
    return Material(
      color: Colors.transparent,
      child: InkWell(onTap: onTap, child: content),
    );
  }
}
