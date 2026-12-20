import 'package:cupertino_ui/cupertino_ui.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';

import '../kalre_theme.dart';
import '../tokens/kalre_animations.dart';
import '../tokens/kalre_colors.dart';
import '../tokens/kalre_radius.dart';
import '../tokens/kalre_spacing.dart';
import '../tokens/kalre_typography.dart';
import 'kalre_brand_mark.dart';
import 'kalre_liquid_glass.dart';

class KalreNavItem {
  const KalreNavItem({
    required this.label,
    required this.icon,
    required this.activeIcon,
  });

  final String label;
  final IconData icon;
  final IconData activeIcon;
}

/// Adaptive Liquid Native v3.0 shell:
/// - Mobile (`<768px`): floating Liquid-Glass pill dock + detached 56px orange `+` orb
/// - Tablet (`768–1023px`): 76px frosted icon rail
/// - Desktop (`>=1024px`): 252px frosted left sidebar
class KalreAdaptiveShell extends StatelessWidget {
  const KalreAdaptiveShell({
    super.key,
    required this.items,
    required this.currentIndex,
    required this.onSelect,
    required this.onQuickAction,
    required this.quickActionTooltip,
    required this.footerControls,
    required this.body,
  });

  final List<KalreNavItem> items;
  final int currentIndex;
  final ValueChanged<int> onSelect;
  final VoidCallback onQuickAction;
  final String quickActionTooltip;
  final Widget footerControls;
  final Widget body;

  @override
  Widget build(BuildContext context) {
    final width = MediaQuery.sizeOf(context).width;
    final ext = KalreThemeExtension.of(context);
    final isDesktop = width >= 1024;
    final isTablet = width >= 768 && width < 1024;

    if (isDesktop || isTablet) {
      final sidebarW = isDesktop
          ? KalreSpacing.desktopSidebarWidth
          : KalreSpacing.tabletRailWidth;
      return Scaffold(
        backgroundColor: ext.bgGrouped,
        body: Row(
          children: [
            SafeArea(
              right: false,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(12, 12, 0, 12),
                child: KalreLiquidGlass(
                  width: sidebarW - 12,
                  borderRadius: KalreRadius.stageRadius,
                  padding: EdgeInsets.all(isDesktop ? 14 : 10),
                  child: Column(
                    crossAxisAlignment: isDesktop
                        ? CrossAxisAlignment.stretch
                        : CrossAxisAlignment.center,
                    children: [
                      Padding(
                        padding: EdgeInsets.symmetric(
                          horizontal: isDesktop ? 6 : 0,
                          vertical: 4,
                        ),
                        child: KalreBrandMark(
                          size: KalreBrandSize.sm,
                          showWordmark: isDesktop,
                        ),
                      ),
                      const SizedBox(height: 16),
                      Semantics(
                        button: true,
                        label: quickActionTooltip,
                        child: Tooltip(
                          message: quickActionTooltip,
                          child: Material(
                            color: KalreColors.brand,
                            shape: isDesktop
                                ? KalreShapes.pill()
                                : const CircleBorder(),
                            child: InkWell(
                              customBorder: isDesktop
                                  ? const StadiumBorder()
                                  : const CircleBorder(),
                              onTap: () {
                                HapticFeedback.mediumImpact();
                                onQuickAction();
                              },
                              child: SizedBox(
                                height: 44,
                                width: isDesktop ? null : 44,
                                child: Padding(
                                  padding: EdgeInsets.symmetric(
                                    horizontal: isDesktop ? 14 : 0,
                                  ),
                                  child: Row(
                                    mainAxisAlignment: MainAxisAlignment.center,
                                    children: [
                                      const Icon(
                                        CupertinoIcons.plus,
                                        color: KalreColors.onBrand,
                                        size: 19,
                                      ),
                                      if (isDesktop) ...[
                                        const SizedBox(width: 8),
                                        Flexible(
                                          child: Text(
                                            quickActionTooltip,
                                            maxLines: 1,
                                            overflow: TextOverflow.ellipsis,
                                            style: KalreTypography.subheadStrong
                                                .copyWith(
                                                  color: KalreColors.onBrand,
                                                ),
                                          ),
                                        ),
                                      ],
                                    ],
                                  ),
                                ),
                              ),
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(height: 14),
                      for (var i = 0; i < items.length; i++) ...[
                        if (i > 0) const SizedBox(height: 4),
                        _SidebarItem(
                          item: items[i],
                          selected: i == currentIndex,
                          extended: isDesktop,
                          ext: ext,
                          onTap: () {
                            HapticFeedback.selectionClick();
                            onSelect(i);
                          },
                        ),
                      ],
                      const Spacer(),
                      Divider(height: 1, color: ext.border),
                      const SizedBox(height: 10),
                      footerControls,
                    ],
                  ),
                ),
              ),
            ),
            Expanded(child: body),
          ],
        ),
      );
    }

    final bottomInset = MediaQuery.paddingOf(context).bottom;
    final alignX = items.length <= 1
        ? 0.0
        : -1.0 + (2.0 * currentIndex / (items.length - 1));
    final duration = KalreAnimations.resolve(context, KalreAnimations.base);

    return Scaffold(
      extendBody: true,
      backgroundColor: ext.bgGrouped,
      body: Stack(
        children: [
          body,
          Positioned(
            left: 12,
            right: 12,
            bottom: bottomInset > 0 ? bottomInset + 8 : 14,
            child: Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Expanded(
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: 380),
                    child: KalreLiquidGlass(
                      isPill: true,
                      height: 60,
                      padding: const EdgeInsets.all(5),
                      child: Stack(
                        alignment: Alignment.center,
                        children: [
                          Positioned.fill(
                            child: AnimatedAlign(
                              duration: duration,
                              curve: KalreAnimations.springCurve,
                              alignment: Alignment(alignX, 0),
                              child: FractionallySizedBox(
                                widthFactor: 1 / items.length,
                                heightFactor: 1,
                                child: DecoratedBox(
                                  decoration: BoxDecoration(
                                    color: ext.primarySoft,
                                    borderRadius: KalreRadius.pillRadius,
                                  ),
                                ),
                              ),
                            ),
                          ),
                          Row(
                            children: [
                              for (var i = 0; i < items.length; i++)
                                Expanded(
                                  child: Semantics(
                                    button: true,
                                    selected: i == currentIndex,
                                    label: items[i].label,
                                    child: InkWell(
                                      borderRadius: KalreRadius.pillRadius,
                                      onTap: () {
                                        HapticFeedback.selectionClick();
                                        onSelect(i);
                                      },
                                      child: Column(
                                        mainAxisAlignment:
                                            MainAxisAlignment.center,
                                        children: [
                                          Icon(
                                            i == currentIndex
                                                ? items[i].activeIcon
                                                : items[i].icon,
                                            size: 20,
                                            color: i == currentIndex
                                                ? ext.primaryText
                                                : ext.textTertiary,
                                          ),
                                          if (i == currentIndex) ...[
                                            const SizedBox(height: 2),
                                            Text(
                                              items[i].label,
                                              maxLines: 1,
                                              overflow: TextOverflow.ellipsis,
                                              style: KalreTypography.overline
                                                  .copyWith(
                                                    fontSize: 10,
                                                    letterSpacing: 0,
                                                    color: ext.primaryText,
                                                  ),
                                            ),
                                          ],
                                        ],
                                      ),
                                    ),
                                  ),
                                ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
                const SizedBox(width: 10),
                Semantics(
                  button: true,
                  label: quickActionTooltip,
                  child: Tooltip(
                    message: quickActionTooltip,
                    child: GestureDetector(
                      onTap: () {
                        HapticFeedback.mediumImpact();
                        onQuickAction();
                      },
                      child: Container(
                        width: 56,
                        height: 56,
                        decoration: const BoxDecoration(
                          color: KalreColors.brand,
                          shape: BoxShape.circle,
                        ),
                        child: const Icon(
                          CupertinoIcons.plus,
                          color: KalreColors.onBrand,
                          size: 24,
                        ),
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _SidebarItem extends StatelessWidget {
  const _SidebarItem({
    required this.item,
    required this.selected,
    required this.extended,
    required this.ext,
    required this.onTap,
  });

  final KalreNavItem item;
  final bool selected;
  final bool extended;
  final KalreThemeExtension ext;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final fg = selected ? ext.primaryText : ext.textSecondary;
    return Tooltip(
      message: item.label,
      child: Material(
        color: selected ? ext.primarySoft : Colors.transparent,
        shape: extended
            ? KalreShapes.pill(
                side: selected
                    ? BorderSide(color: ext.primaryBorder)
                    : BorderSide.none,
              )
            : CircleBorder(
                side: selected
                    ? BorderSide(color: ext.primaryBorder)
                    : BorderSide.none,
              ),
        child: InkWell(
          customBorder: extended ? const StadiumBorder() : const CircleBorder(),
          onTap: onTap,
          child: SizedBox(
            height: 44,
            width: extended ? null : 44,
            child: Padding(
              padding: EdgeInsets.symmetric(horizontal: extended ? 14 : 0),
              child: Row(
                mainAxisAlignment: extended
                    ? MainAxisAlignment.start
                    : MainAxisAlignment.center,
                children: [
                  Icon(selected ? item.activeIcon : item.icon, size: 19, color: fg),
                  if (extended) ...[
                    const SizedBox(width: 12),
                    Expanded(
                      child: Text(
                        item.label,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: KalreTypography.subheadStrong.copyWith(color: fg),
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
