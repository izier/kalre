import 'dart:async';

import 'package:cupertino_ui/cupertino_ui.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';

import '../kalre_theme.dart';
import '../tokens/kalre_animations.dart';
import '../tokens/kalre_typography.dart';
import 'kalre_liquid_glass.dart';

enum KalreToastTone { info, success, error }

/// Top floating Liquid-Glass HUD capsule with spring enter & animated exit.
class KalreLiquidToast {
  KalreLiquidToast._();

  static OverlayEntry? _entry;
  static VoidCallback? _cancelTimer;
  static int _gen = 0;

  static void show(
    BuildContext context, {
    required String message,
    KalreToastTone tone = KalreToastTone.info,
    Duration duration = KalreAnimations.toastDuration,
  }) {
    dismiss();
    final overlay = Overlay.maybeOf(context, rootOverlay: true);
    if (overlay == null) return;
    HapticFeedback.lightImpact();
    final gen = ++_gen;

    late final OverlayEntry entry;
    entry = OverlayEntry(
      builder: (_) => _ToastView(
        message: message,
        tone: tone,
        duration: duration,
        onRegisterCancel: (fn) {
          if (_gen == gen) _cancelTimer = fn;
        },
        onDismiss: () {
          if (_entry == entry && _gen == gen) dismiss();
        },
      ),
    );
    _entry = entry;
    overlay.insert(entry);
  }

  static void dismiss() {
    _gen++;
    _cancelTimer?.call();
    _cancelTimer = null;
    if (_entry != null) {
      try {
        _entry?.remove();
      } catch (_) {}
      _entry = null;
    }
  }
}

class _ToastView extends StatefulWidget {
  const _ToastView({
    required this.message,
    required this.tone,
    required this.duration,
    required this.onRegisterCancel,
    required this.onDismiss,
  });

  final String message;
  final KalreToastTone tone;
  final Duration duration;
  final ValueChanged<VoidCallback> onRegisterCancel;
  final VoidCallback onDismiss;

  @override
  State<_ToastView> createState() => _ToastViewState();
}

class _ToastViewState extends State<_ToastView>
    with SingleTickerProviderStateMixin {
  late final AnimationController _ctrl;
  late final Animation<double> _fade;
  late final Animation<Offset> _slide;
  late final Animation<double> _scale;
  Timer? _timer;
  bool _exiting = false;

  @override
  void initState() {
    super.initState();
    _ctrl = AnimationController(
      vsync: this,
      duration: KalreAnimations.medium,
      reverseDuration: KalreAnimations.fast,
    );
    _fade = CurvedAnimation(
      parent: _ctrl,
      curve: KalreAnimations.enter,
      reverseCurve: KalreAnimations.exit,
    );
    _slide = Tween<Offset>(
      begin: const Offset(0, -0.35),
      end: Offset.zero,
    ).animate(
      CurvedAnimation(
        parent: _ctrl,
        curve: KalreAnimations.springCurve,
        reverseCurve: KalreAnimations.exit,
      ),
    );
    _scale = Tween<double>(begin: 0.94, end: 1.0).animate(
      CurvedAnimation(
        parent: _ctrl,
        curve: KalreAnimations.springCurve,
        reverseCurve: KalreAnimations.exit,
      ),
    );
    widget.onRegisterCancel(_cancel);
    _timer = Timer(widget.duration, _exit);
    _ctrl.forward();
  }

  void _cancel() {
    _timer?.cancel();
    _timer = null;
  }

  Future<void> _exit() async {
    if (_exiting || !mounted) return;
    _exiting = true;
    _cancel();
    if (KalreAnimations.isReducedMotion(context)) {
      widget.onDismiss();
      return;
    }
    try {
      await _ctrl.reverse();
    } catch (_) {}
    if (mounted) widget.onDismiss();
  }

  @override
  void dispose() {
    _cancel();
    _ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final ext = KalreThemeExtension.of(context);
    final top = MediaQuery.paddingOf(context).top;
    final (icon, color) = switch (widget.tone) {
      KalreToastTone.success => (CupertinoIcons.check_mark_circled_solid, ext.success),
      KalreToastTone.error => (CupertinoIcons.xmark_circle_fill, ext.danger),
      KalreToastTone.info => (CupertinoIcons.info_circle_fill, ext.primaryText),
    };

    return Positioned(
      top: top + 10,
      left: 16,
      right: 16,
      child: Align(
        alignment: Alignment.topCenter,
        child: FadeTransition(
          opacity: _fade,
          child: SlideTransition(
            position: _slide,
            child: ScaleTransition(
              scale: _scale,
              child: Dismissible(
                key: const ValueKey('kalre_toast'),
                direction: DismissDirection.up,
                onDismissed: (_) => widget.onDismiss(),
                child: GestureDetector(
                  onTap: _exit,
                  child: Material(
                    color: Colors.transparent,
                    child: KalreLiquidGlass(
                      isPill: true,
                      constraints: const BoxConstraints(
                        maxWidth: 420,
                        minHeight: 44,
                      ),
                      padding: const EdgeInsets.symmetric(
                        horizontal: 16,
                        vertical: 11,
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(icon, size: 18, color: color),
                          const SizedBox(width: 9),
                          Flexible(
                            child: Text(
                              widget.message,
                              maxLines: 2,
                              overflow: TextOverflow.ellipsis,
                              style: KalreTypography.subheadStrong.copyWith(
                                color: ext.textPrimary,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
