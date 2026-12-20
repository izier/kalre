import 'package:cupertino_ui/cupertino_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../core/dashboard/kalre_dashboard_provider.dart';
import '../../core/i18n/kalre_strings.dart';
import '../../core/models/kalre_models.dart';
import '../../design_system/kalre_ds.dart';

Future<void> showFoodLogEditorSheet(BuildContext context, KalreFoodLog log) {
  final s = KalreStrings.of(context);
  return KalreDetachedSheet.show<void>(
    context: context,
    title: s.editMealTitle,
    closeTooltip: s.close,
    child: _FoodLogEditorSheetBody(log: log),
  );
}

class _FoodLogEditorSheetBody extends ConsumerStatefulWidget {
  const _FoodLogEditorSheetBody({required this.log});

  final KalreFoodLog log;

  @override
  ConsumerState<_FoodLogEditorSheetBody> createState() =>
      _FoodLogEditorSheetBodyState();
}

class _FoodLogEditorSheetBodyState
    extends ConsumerState<_FoodLogEditorSheetBody> {
  static const _scalePresets = [0.5, 1.0, 1.5, 2.0];
  static const _slots = ['breakfast', 'lunch', 'dinner', 'snack'];

  late double _multiplier = _closestPreset(widget.log.multiplier);
  late String _mealSlot = _slots.contains(widget.log.mealType)
      ? widget.log.mealType
      : 'snack';
  bool _saving = false;
  bool _deleting = false;

  static double _closestPreset(double value) {
    if (value <= 0) return 1.0;
    var best = _scalePresets.first;
    var bestDiff = (value - best).abs();
    for (final preset in _scalePresets.skip(1)) {
      final diff = (value - preset).abs();
      if (diff < bestDiff) {
        best = preset;
        bestDiff = diff;
      }
    }
    return best;
  }

  bool get _busy => _saving || _deleting;

  void _toast(String message, KalreToastTone tone) {
    if (!mounted) return;
    KalreLiquidToast.show(context, message: message, tone: tone);
  }

  Future<void> _save(KalreStrings s) async {
    if (_busy) return;
    final scaleChanged = (_multiplier - widget.log.multiplier).abs() > 0.001;
    final slotChanged = _mealSlot != widget.log.mealType;
    if (!scaleChanged && !slotChanged) {
      Navigator.of(context).pop();
      return;
    }

    setState(() => _saving = true);
    try {
      final notifier = ref.read(kalreDashboardProvider.notifier);
      if (scaleChanged) {
        await notifier.scaleFoodLog(widget.log.id, _multiplier);
      }
      if (slotChanged) {
        await notifier.updateFoodMealType(widget.log.id, _mealSlot);
      }
      if (!mounted) return;
      Navigator.of(context).pop();
      _toast(s.updated, KalreToastTone.success);
    } catch (_) {
      if (mounted) setState(() => _saving = false);
      _toast(s.updateFailed, KalreToastTone.error);
    }
  }

  Future<void> _delete(KalreStrings s) async {
    if (_busy) return;
    setState(() => _deleting = true);
    try {
      await ref.read(kalreDashboardProvider.notifier).deleteFoodLog(widget.log.id);
      if (!mounted) return;
      Navigator.of(context).pop();
      _toast(s.deleted, KalreToastTone.success);
    } catch (_) {
      if (mounted) setState(() => _deleting = false);
      _toast(s.deleteFailed, KalreToastTone.error);
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = KalreStrings.of(context);
    final ext = KalreThemeExtension.of(context);
    final locale = s.isId ? 'id_ID' : 'en_US';
    final baseMult = widget.log.multiplier <= 0 ? 1.0 : widget.log.multiplier;
    final factor = _multiplier / baseMult;
    final previewCal = NumberFormat.decimalPattern(
      locale,
    ).format((widget.log.totals.calories * factor).round());
    final previewProtein = (widget.log.totals.proteinG * factor).round();
    final previewCarbs = (widget.log.totals.carbsG * factor).round();
    final previewFat = (widget.log.totals.fatG * factor).round();

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        KalreSurfaceCard(
          variant: KalreSurfaceVariant.muted,
          padding: const EdgeInsets.all(14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                widget.log.displayTitle,
                style: KalreTypography.subheadStrong.copyWith(
                  color: ext.textPrimary,
                ),
              ),
              const SizedBox(height: 4),
              Text(
                '$previewCal ${s.kcalUnit} · P ${previewProtein}g · C ${previewCarbs}g · F ${previewFat}g',
                style: KalreTypography.caption.copyWith(
                  color: ext.textSecondary,
                  fontFeatures: KalreTypography.tabular,
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 14),
        Text(
          s.portionSize,
          style: KalreTypography.footnote.copyWith(
            fontWeight: FontWeight.w600,
            color: ext.textSecondary,
          ),
        ),
        const SizedBox(height: 6),
        KalreSegmentedControl<double>(
          compact: true,
          expand: true,
          value: _multiplier,
          onChanged: (v) => setState(() => _multiplier = v),
          options: const [
            KalreSegmentOption(value: 0.5, label: '0.5×'),
            KalreSegmentOption(value: 1.0, label: '1×'),
            KalreSegmentOption(value: 1.5, label: '1.5×'),
            KalreSegmentOption(value: 2.0, label: '2×'),
          ],
        ),
        const SizedBox(height: 14),
        Text(
          s.mealSlot,
          style: KalreTypography.footnote.copyWith(
            fontWeight: FontWeight.w600,
            color: ext.textSecondary,
          ),
        ),
        const SizedBox(height: 6),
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
        const SizedBox(height: 18),
        KalreButton.primary(
          fullWidth: true,
          loading: _saving,
          label: s.saveChanges,
          onPressed: _busy ? null : () => _save(s),
        ),
        const SizedBox(height: 8),
        KalreButton.secondary(
          fullWidth: true,
          loading: _deleting,
          icon: Icon(CupertinoIcons.trash, color: ext.danger),
          label: s.delete,
          onPressed: _busy ? null : () => _delete(s),
        ),
      ],
    );
  }
}
