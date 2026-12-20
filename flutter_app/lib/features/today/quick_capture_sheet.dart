import 'package:cupertino_ui/cupertino_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/dashboard/kalre_dashboard_provider.dart';
import '../../core/i18n/kalre_strings.dart';
import '../../core/models/kalre_models.dart';
import '../../design_system/kalre_ds.dart';

enum KalreCaptureMode { meal, activity, weight, barcode }

Future<void> showQuickCaptureSheet(
  BuildContext context, {
  KalreCaptureMode initialMode = KalreCaptureMode.meal,
}) {
  final s = KalreStrings.of(context);
  return KalreDetachedSheet.show<void>(
    context: context,
    title: s.quickCapture,
    closeTooltip: s.close,
    child: _QuickCaptureSheetBody(initialMode: initialMode),
  );
}

class _QuickCaptureSheetBody extends ConsumerStatefulWidget {
  const _QuickCaptureSheetBody({required this.initialMode});

  final KalreCaptureMode initialMode;

  @override
  ConsumerState<_QuickCaptureSheetBody> createState() =>
      _QuickCaptureSheetBodyState();
}

class _QuickCaptureSheetBodyState extends ConsumerState<_QuickCaptureSheetBody> {
  late KalreCaptureMode _mode = widget.initialMode;
  final _mealCtrl = TextEditingController();
  final _activityCtrl = TextEditingController();
  final _weightCtrl = TextEditingController();
  final _weightNoteCtrl = TextEditingController();
  final _barcodeCtrl = TextEditingController();

  String _mealSlot = 'lunch';
  double _barcodeServings = 1.0;
  KalreBarcodeProduct? _barcodeProduct;
  String? _inlineError;
  bool _busy = false;

  @override
  void dispose() {
    _mealCtrl.dispose();
    _activityCtrl.dispose();
    _weightCtrl.dispose();
    _weightNoteCtrl.dispose();
    _barcodeCtrl.dispose();
    super.dispose();
  }

  void _toast(String message, KalreToastTone tone) {
    if (!mounted) return;
    KalreLiquidToast.show(context, message: message, tone: tone);
  }

  Future<void> _submitMeal(KalreStrings s) async {
    final text = _mealCtrl.text.trim();
    if (text.isEmpty || _busy) return;
    setState(() {
      _busy = true;
      _inlineError = null;
    });
    try {
      await ref
          .read(kalreDashboardProvider.notifier)
          .quickLogMeal(text, mealType: _mealSlot);
      if (!mounted) return;
      Navigator.of(context).pop();
      _toast(s.logSaved, KalreToastTone.success);
    } catch (_) {
      if (mounted) setState(() => _busy = false);
      _toast(s.logFailed, KalreToastTone.error);
    }
  }

  Future<void> _submitActivity(KalreStrings s) async {
    final text = _activityCtrl.text.trim();
    if (text.isEmpty || _busy) return;
    setState(() {
      _busy = true;
      _inlineError = null;
    });
    try {
      await ref.read(kalreDashboardProvider.notifier).quickLogActivity(text);
      if (!mounted) return;
      Navigator.of(context).pop();
      _toast(s.activitySaved, KalreToastTone.success);
    } catch (_) {
      if (mounted) setState(() => _busy = false);
      _toast(s.activityFailed, KalreToastTone.error);
    }
  }

  Future<void> _submitWeight(KalreStrings s) async {
    final raw = _weightCtrl.text.trim().replaceAll(',', '.');
    final value = double.tryParse(raw);
    if (value == null || value < 30 || value > 300) {
      setState(() => _inlineError = s.weightInvalid);
      return;
    }
    setState(() {
      _busy = true;
      _inlineError = null;
    });
    try {
      await ref
          .read(kalreDashboardProvider.notifier)
          .logWeight(value, note: _weightNoteCtrl.text);
      if (!mounted) return;
      Navigator.of(context).pop();
      _toast(s.weightSaved, KalreToastTone.success);
    } catch (_) {
      if (mounted) setState(() => _busy = false);
      _toast(s.weightFailed, KalreToastTone.error);
    }
  }

  Future<void> _lookupBarcode(KalreStrings s) async {
    final code = _barcodeCtrl.text.trim();
    if (!RegExp(r'^(\d{8}|\d{12}|\d{13})$').hasMatch(code)) {
      setState(() {
        _inlineError = s.barcodeInvalid;
        _barcodeProduct = null;
      });
      return;
    }
    setState(() {
      _busy = true;
      _inlineError = null;
      _barcodeProduct = null;
    });
    try {
      final result =
          await ref.read(kalreDashboardProvider.notifier).lookupBarcode(code);
      if (!mounted) return;
      if (result.found && result.product != null) {
        setState(() {
          _busy = false;
          _barcodeProduct = result.product;
        });
      } else {
        setState(() {
          _busy = false;
          _inlineError = s.barcodeNotFound;
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          _busy = false;
          _inlineError = s.barcodeNotFound;
        });
      }
    }
  }

  Future<void> _logBarcode(KalreStrings s) async {
    final product = _barcodeProduct;
    if (product == null || _busy) return;
    setState(() => _busy = true);
    try {
      await ref.read(kalreDashboardProvider.notifier).logBarcodeProduct(
        product,
        servings: _barcodeServings,
        mealType: _mealSlot,
      );
      if (!mounted) return;
      Navigator.of(context).pop();
      _toast(s.logSaved, KalreToastTone.success);
    } catch (_) {
      if (mounted) setState(() => _busy = false);
      _toast(s.logFailed, KalreToastTone.error);
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = KalreStrings.of(context);
    final ext = KalreThemeExtension.of(context);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        KalreSegmentedControl<KalreCaptureMode>(
          compact: true,
          expand: true,
          value: _mode,
          onChanged: (next) => setState(() {
            _mode = next;
            _inlineError = null;
          }),
          options: [
            KalreSegmentOption(value: KalreCaptureMode.meal, label: s.captureMeal),
            KalreSegmentOption(
              value: KalreCaptureMode.activity,
              label: s.captureActivity,
            ),
            KalreSegmentOption(
              value: KalreCaptureMode.weight,
              label: s.captureWeight,
            ),
            KalreSegmentOption(
              value: KalreCaptureMode.barcode,
              label: s.captureBarcode,
            ),
          ],
        ),
        const SizedBox(height: 14),
        switch (_mode) {
          KalreCaptureMode.meal => Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              KalreTextField(
                controller: _mealCtrl,
                label: s.quickLogLabel,
                hint: s.quickLogHint,
                prefixIcon: CupertinoIcons.chat_bubble_text,
              ),
              const SizedBox(height: 10),
              KalreSegmentedControl<String>(
                compact: true,
                expand: true,
                value: _mealSlot,
                onChanged: (v) => setState(() => _mealSlot = v),
                options: [
                  KalreSegmentOption(value: 'breakfast', label: s.mealBreakfast),
                  KalreSegmentOption(value: 'lunch', label: s.mealLunch),
                  KalreSegmentOption(value: 'dinner', label: s.mealDinner),
                  KalreSegmentOption(value: 'snack', label: s.mealSnack),
                ],
              ),
              const SizedBox(height: 12),
              KalreButton.primary(
                fullWidth: true,
                loading: _busy,
                label: s.saveLog,
                onPressed: _busy ? null : () => _submitMeal(s),
              ),
            ],
          ),
          KalreCaptureMode.activity => Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              KalreTextField(
                controller: _activityCtrl,
                label: s.activityLogLabel,
                hint: s.activityLogHint,
                prefixIcon: CupertinoIcons.flame,
              ),
              const SizedBox(height: 12),
              KalreButton.primary(
                fullWidth: true,
                loading: _busy,
                label: s.saveLog,
                onPressed: _busy ? null : () => _submitActivity(s),
              ),
            ],
          ),
          KalreCaptureMode.weight => Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              KalreTextField(
                controller: _weightCtrl,
                label: s.weightLabel,
                hint: s.weightHint,
                keyboardType: const TextInputType.numberWithOptions(
                  decimal: true,
                ),
                errorText: _inlineError,
                onChanged: (_) {
                  if (_inlineError != null) {
                    setState(() => _inlineError = null);
                  }
                },
              ),
              const SizedBox(height: 10),
              KalreTextField(
                controller: _weightNoteCtrl,
                label: s.weightNoteLabel,
              ),
              const SizedBox(height: 12),
              KalreButton.primary(
                fullWidth: true,
                loading: _busy,
                label: s.saveLog,
                onPressed: _busy ? null : () => _submitWeight(s),
              ),
            ],
          ),
          KalreCaptureMode.barcode => Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              KalreTextField(
                controller: _barcodeCtrl,
                label: s.barcodeLabel,
                hint: s.barcodeHint,
                keyboardType: TextInputType.number,
                prefixIcon: CupertinoIcons.barcode,
                errorText: _inlineError,
                onChanged: (_) {
                  if (_inlineError != null) {
                    setState(() => _inlineError = null);
                  }
                },
              ),
              const SizedBox(height: 10),
              KalreButton.secondary(
                fullWidth: true,
                loading: _busy && _barcodeProduct == null,
                label: s.barcodeLookup,
                onPressed: _busy ? null : () => _lookupBarcode(s),
              ),
              if (_barcodeProduct != null) ...[
                const SizedBox(height: 12),
                KalreSurfaceCard(
                  variant: KalreSurfaceVariant.muted,
                  padding: const EdgeInsets.all(14),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        _barcodeProduct!.name,
                        style: KalreTypography.subheadStrong.copyWith(
                          color: ext.textPrimary,
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        '${(_barcodeProduct!.perServing.calories * _barcodeServings).round()} ${s.kcalUnit} · P ${(_barcodeProduct!.perServing.proteinG * _barcodeServings).round()}g · C ${(_barcodeProduct!.perServing.carbsG * _barcodeServings).round()}g · F ${(_barcodeProduct!.perServing.fatG * _barcodeServings).round()}g',
                        style: KalreTypography.caption.copyWith(
                          color: ext.textSecondary,
                          fontFeatures: KalreTypography.tabular,
                        ),
                      ),
                      const SizedBox(height: 10),
                      KalreSegmentedControl<double>(
                        compact: true,
                        expand: true,
                        value: _barcodeServings,
                        onChanged: (v) => setState(() => _barcodeServings = v),
                        options: const [
                          KalreSegmentOption(value: 0.5, label: '0.5×'),
                          KalreSegmentOption(value: 1.0, label: '1×'),
                          KalreSegmentOption(value: 2.0, label: '2×'),
                        ],
                      ),
                      const SizedBox(height: 10),
                      KalreButton.primary(
                        fullWidth: true,
                        loading: _busy,
                        label: s.logProduct,
                        onPressed: _busy ? null : () => _logBarcode(s),
                      ),
                    ],
                  ),
                ),
              ],
            ],
          ),
        },
      ],
    );
  }
}
