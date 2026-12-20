import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';

import '../kalre_theme.dart';
import '../tokens/kalre_animations.dart';
import '../tokens/kalre_colors.dart';
import '../tokens/kalre_radius.dart';
import '../tokens/kalre_typography.dart';

enum KalreButtonVariant { primary, secondary, ghost, ink }
enum KalreButtonSize { sm, md, lg }

class KalreButton extends StatefulWidget {
  const KalreButton({
    super.key,
    required this.label,
    required this.onPressed,
    this.variant = KalreButtonVariant.primary,
    this.size = KalreButtonSize.md,
    this.icon,
    this.trailingIcon,
    this.fullWidth = false,
    this.loading = false,
  });

  const KalreButton.primary({
    super.key,
    required this.label,
    required this.onPressed,
    this.size = KalreButtonSize.md,
    this.icon,
    this.trailingIcon,
    this.fullWidth = false,
    this.loading = false,
  }) : variant = KalreButtonVariant.primary;

  const KalreButton.secondary({
    super.key,
    required this.label,
    required this.onPressed,
    this.size = KalreButtonSize.md,
    this.icon,
    this.trailingIcon,
    this.fullWidth = false,
    this.loading = false,
  }) : variant = KalreButtonVariant.secondary;

  const KalreButton.ghost({
    super.key,
    required this.label,
    required this.onPressed,
    this.size = KalreButtonSize.md,
    this.icon,
    this.trailingIcon,
    this.fullWidth = false,
    this.loading = false,
  }) : variant = KalreButtonVariant.ghost;

  final String label;
  final VoidCallback? onPressed;
  final KalreButtonVariant variant;
  final KalreButtonSize size;
  final Widget? icon;
  final Widget? trailingIcon;
  final bool fullWidth;
  final bool loading;

  @override
  State<KalreButton> createState() => _KalreButtonState();
}

class _KalreButtonState extends State<KalreButton> {
  bool _pressed = false;

  @override
  Widget build(BuildContext context) {
    final ext = KalreThemeExtension.of(context);
    final enabled = widget.onPressed != null && !widget.loading;
    final reduce = KalreAnimations.isReducedMotion(context);

    final (bg, fg, border) = switch (widget.variant) {
      KalreButtonVariant.primary => (
        KalreColors.brand,
        KalreColors.onBrand,
        KalreColors.transparent,
      ),
      KalreButtonVariant.ink => (
        ext.textPrimary,
        ext.bg,
        KalreColors.transparent,
      ),
      KalreButtonVariant.secondary => (
        ext.surfaceMuted,
        ext.textPrimary,
        ext.border,
      ),
      KalreButtonVariant.ghost => (
        KalreColors.transparent,
        ext.textPrimary,
        KalreColors.transparent,
      ),
    };

    final (height, hPad, fontSize) = switch (widget.size) {
      KalreButtonSize.sm => (38.0, 14.0, 13.0),
      KalreButtonSize.md => (44.0, 18.0, 14.5),
      KalreButtonSize.lg => (50.0, 22.0, 15.5),
    };

    final child = AnimatedScale(
      scale: !reduce && _pressed && enabled ? 0.965 : 1.0,
      duration: KalreAnimations.resolve(context, KalreAnimations.fast),
      curve: KalreAnimations.springCurve,
      child: Opacity(
        opacity: enabled ? 1.0 : 0.5,
        child: Container(
          constraints: BoxConstraints(
            minHeight: height,
            minWidth: widget.fullWidth ? double.infinity : 0,
          ),
          padding: EdgeInsets.symmetric(horizontal: hPad, vertical: 8),
          decoration: BoxDecoration(
            color: bg,
            borderRadius: KalreRadius.pillRadius,
            border: Border.all(color: border),
          ),
          child: Row(
            mainAxisSize: widget.fullWidth ? MainAxisSize.max : MainAxisSize.min,
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              if (widget.loading) ...[
                SizedBox(
                  width: 16,
                  height: 16,
                  child: CircularProgressIndicator(
                    strokeWidth: 2,
                    color: fg,
                  ),
                ),
                const SizedBox(width: 8),
              ] else if (widget.icon != null) ...[
                IconTheme(
                  data: IconThemeData(color: fg, size: 17),
                  child: widget.icon!,
                ),
                const SizedBox(width: 7),
              ],
              Flexible(
                child: Text(
                  widget.label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontFamily: KalreTypography.fontFamily,
                    fontSize: fontSize,
                    fontWeight: FontWeight.w700,
                    letterSpacing: -0.2,
                    color: fg,
                  ),
                ),
              ),
              if (widget.trailingIcon != null) ...[
                const SizedBox(width: 7),
                IconTheme(
                  data: IconThemeData(color: fg, size: 16),
                  child: widget.trailingIcon!,
                ),
              ],
            ],
          ),
        ),
      ),
    );

    return Semantics(
      button: true,
      enabled: enabled,
      label: widget.label,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTapDown: enabled ? (_) => setState(() => _pressed = true) : null,
        onTapUp: enabled ? (_) => setState(() => _pressed = false) : null,
        onTapCancel: enabled ? () => setState(() => _pressed = false) : null,
        onTap: enabled
            ? () {
                HapticFeedback.lightImpact();
                widget.onPressed!();
              }
            : null,
        child: child,
      ),
    );
  }
}

class KalreIconCircleButton extends StatelessWidget {
  const KalreIconCircleButton({
    super.key,
    required this.icon,
    required this.onPressed,
    this.tooltip,
    this.active = false,
    this.size = 40.0,
  });

  final IconData icon;
  final VoidCallback? onPressed;
  final String? tooltip;
  final bool active;
  final double size;

  @override
  Widget build(BuildContext context) {
    final ext = KalreThemeExtension.of(context);
    final btn = Material(
      color: active ? ext.primarySoft : ext.surfaceMuted,
      shape: CircleBorder(
        side: BorderSide(color: active ? ext.primaryBorder : ext.border),
      ),
      child: InkWell(
        customBorder: const CircleBorder(),
        onTap: onPressed == null
            ? null
            : () {
                HapticFeedback.selectionClick();
                onPressed!();
              },
        child: SizedBox.square(
          dimension: size,
          child: Icon(
            icon,
            size: 18,
            color: active ? ext.primaryText : ext.textPrimary,
          ),
        ),
      ),
    );
    if (tooltip == null) return btn;
    return Tooltip(message: tooltip!, child: btn);
  }
}
