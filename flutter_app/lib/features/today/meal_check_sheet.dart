import 'package:cupertino_ui/cupertino_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../core/dashboard/kalre_dashboard_provider.dart';
import '../../core/i18n/kalre_strings.dart';
import '../../core/models/kalre_models.dart';
import '../../design_system/kalre_ds.dart';

Future<void> showMealCheckSheet(BuildContext context) {
  final s = KalreStrings.of(context);
  return KalreDetachedSheet.show<void>(
    context: context,
    title: s.checkMealCta,
    closeTooltip: s.close,
    child: const _MealCheckSheetBody(),
  );
}

class _MealCheckSheetBody extends ConsumerStatefulWidget {
  const _MealCheckSheetBody();

  @override
  ConsumerState<_MealCheckSheetBody> createState() => _MealCheckSheetBodyState();
}

class _MealCheckSheetBodyState extends ConsumerState<_MealCheckSheetBody> {
  final _singleCtrl = TextEditingController();
  final _optACtrl = TextEditingController();
  final _optBCtrl = TextEditingController();
  final _optCCtrl = TextEditingController();

  String _mode = 'single';
  String? _inlineError;
  bool _busy = false;
  bool _logging = false;

  KalreMealCheckResult? _singleResult;
  KalreMealComparisonResult? _compareResult;

  @override
  void dispose() {
    _singleCtrl.dispose();
    _optACtrl.dispose();
    _optBCtrl.dispose();
    _optCCtrl.dispose();
    super.dispose();
  }

  String _fmt(double value, KalreStrings s) {
    final locale = s.isId ? 'id_ID' : 'en_US';
    return NumberFormat.decimalPattern(locale).format(value.round());
  }

  void _toast(String message, KalreToastTone tone) {
    if (!mounted) return;
    KalreLiquidToast.show(context, message: message, tone: tone);
  }

  (String, Color, Color) _fitBadge(
    String? fit,
    KalreStrings s,
    KalreThemeExtension ext,
  ) {
    return switch (fit) {
      'over' => (
        s.fitOver,
        ext.danger,
        ext.danger.withValues(alpha: 0.14),
      ),
      'close' => (
        s.fitClose,
        ext.warning,
        ext.warning.withValues(alpha: 0.16),
      ),
      _ => (
        s.fitWithin,
        ext.success,
        ext.success.withValues(alpha: 0.14),
      ),
    };
  }

  Future<void> _runSingleCheck(KalreStrings s, [String? overrideText]) async {
    final text = (overrideText ?? _singleCtrl.text).trim();
    if (text.isEmpty || _busy || _logging) return;
    if (overrideText != null) {
      _singleCtrl.text = text;
    }
    setState(() {
      _busy = true;
      _inlineError = null;
      _singleResult = null;
    });
    try {
      final result =
          await ref.read(kalreDashboardProvider.notifier).checkMeal(text);
      if (!mounted) return;
      setState(() {
        _busy = false;
        _singleResult = result;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _inlineError = s.checkFailed;
      });
    }
  }

  Future<void> _runCompare(KalreStrings s) async {
    if (_busy || _logging) return;
    final labels = [
      _optACtrl.text.trim(),
      _optBCtrl.text.trim(),
      _optCCtrl.text.trim(),
    ].where((e) => e.isNotEmpty).toList(growable: false);

    if (labels.length < 2) {
      setState(() => _inlineError = s.compareMinTwo);
      return;
    }

    setState(() {
      _busy = true;
      _inlineError = null;
      _compareResult = null;
    });
    try {
      final result =
          await ref.read(kalreDashboardProvider.notifier).compareMeals(labels);
      if (!mounted) return;
      setState(() {
        _busy = false;
        _compareResult = result;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _inlineError = s.checkFailed;
      });
    }
  }

  Future<void> _logEstimate(
    KalreStrings s,
    KalreMealCheckResult estimate, {
    double portion = 1.0,
  }) async {
    if (_busy || _logging) return;
    setState(() => _logging = true);
    try {
      await ref
          .read(kalreDashboardProvider.notifier)
          .logCheckedMeal(estimate, portion: portion);
      if (!mounted) return;
      Navigator.of(context).pop();
      _toast(s.logSaved, KalreToastTone.success);
    } catch (_) {
      if (mounted) setState(() => _logging = false);
      _toast(s.logFailed, KalreToastTone.error);
    }
  }

  Widget _buildSingleResult(
    KalreStrings s,
    KalreThemeExtension ext,
    KalreMealCheckResult result,
  ) {
    if (result.kind == 'menu' && result.options.isNotEmpty) {
      return KalreGroupedSection(
        children: [
          for (final opt in result.options)
            KalreListRow(
              icon: CupertinoIcons.search,
              title: opt,
              showChevron: true,
              onTap: _busy ? null : () => _runSingleCheck(s, opt),
            ),
        ],
      );
    }

    final (fitLabel, fitFg, fitBg) = _fitBadge(result.fit, s, ext);
    return KalreSurfaceCard(
      variant: KalreSurfaceVariant.muted,
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  result.displayName,
                  style: KalreTypography.subheadStrong.copyWith(
                    color: ext.textPrimary,
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                decoration: BoxDecoration(
                  color: fitBg,
                  borderRadius: KalreRadius.pillRadius,
                ),
                child: Text(
                  fitLabel,
                  style: KalreTypography.captionStrong.copyWith(color: fitFg),
                ),
              ),
            ],
          ),
          const SizedBox(height: 6),
          Text(
            '${_fmt(result.calories, s)} ${s.kcalUnit} · P ${result.proteinG.round()}g · C ${result.carbsG.round()}g · F ${result.fatG.round()}g',
            style: KalreTypography.caption.copyWith(
              color: ext.textSecondary,
              fontFeatures: KalreTypography.tabular,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            '${s.afterMealLabel}: ${_fmt(result.afterCalories, s)} ${s.kcalUnit}',
            style: KalreTypography.footnote.copyWith(
              color: result.afterCalories < 0 ? ext.danger : ext.textPrimary,
              fontWeight: FontWeight.w600,
              fontFeatures: KalreTypography.tabular,
            ),
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(
                child: KalreButton.primary(
                  size: KalreButtonSize.sm,
                  loading: _logging,
                  label: s.logFull,
                  onPressed:
                      _logging ? null : () => _logEstimate(s, result, portion: 1.0),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: KalreButton.secondary(
                  size: KalreButtonSize.sm,
                  label: s.logHalf,
                  onPressed:
                      _logging ? null : () => _logEstimate(s, result, portion: 0.5),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildCompareResult(
    KalreStrings s,
    KalreThemeExtension ext,
    KalreMealComparisonResult result,
  ) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (var i = 0; i < result.choices.length; i++) ...[
          if (i > 0) const SizedBox(height: 8),
          _CompareChoiceCard(
            choice: result.choices[i],
            isTopPick: i == 0,
            s: s,
            ext: ext,
            fmt: (v) => _fmt(v, s),
            logging: _logging,
            onLogFull: result.choices[i].estimate == null
                ? null
                : () => _logEstimate(
                      s,
                      result.choices[i].estimate!,
                      portion: 1.0,
                    ),
          ),
        ],
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final s = KalreStrings.of(context);
    final ext = KalreThemeExtension.of(context);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        KalreSegmentedControl<String>(
          compact: true,
          expand: true,
          value: _mode,
          onChanged: (next) => setState(() {
            _mode = next;
            _inlineError = null;
          }),
          options: [
            KalreSegmentOption(value: 'single', label: s.checkModeSingle),
            KalreSegmentOption(value: 'compare', label: s.checkModeCompare),
          ],
        ),
        const SizedBox(height: 14),
        if (_mode == 'single') ...[
          KalreTextField(
            controller: _singleCtrl,
            label: s.checkMealLabel,
            hint: s.checkMealHint,
            prefixIcon: CupertinoIcons.search,
            errorText: _inlineError,
            onChanged: (_) {
              if (_inlineError != null) setState(() => _inlineError = null);
            },
          ),
          const SizedBox(height: 10),
          KalreButton.primary(
            fullWidth: true,
            loading: _busy,
            label: s.runCheck,
            onPressed: _busy || _logging ? null : () => _runSingleCheck(s),
          ),
          if (_singleResult != null) ...[
            const SizedBox(height: 12),
            _buildSingleResult(s, ext, _singleResult!),
          ],
        ] else ...[
          KalreTextField(
            controller: _optACtrl,
            label: s.compareOptionA,
            onChanged: (_) {
              if (_inlineError != null) setState(() => _inlineError = null);
            },
          ),
          const SizedBox(height: 8),
          KalreTextField(
            controller: _optBCtrl,
            label: s.compareOptionB,
            onChanged: (_) {
              if (_inlineError != null) setState(() => _inlineError = null);
            },
          ),
          const SizedBox(height: 8),
          KalreTextField(
            controller: _optCCtrl,
            label: s.compareOptionC,
            errorText: _inlineError,
            onChanged: (_) {
              if (_inlineError != null) setState(() => _inlineError = null);
            },
          ),
          const SizedBox(height: 10),
          KalreButton.primary(
            fullWidth: true,
            loading: _busy,
            label: s.runCompare,
            onPressed: _busy || _logging ? null : () => _runCompare(s),
          ),
          if (_compareResult != null && _compareResult!.choices.isNotEmpty) ...[
            const SizedBox(height: 12),
            _buildCompareResult(s, ext, _compareResult!),
          ],
        ],
      ],
    );
  }
}

class _CompareChoiceCard extends StatelessWidget {
  const _CompareChoiceCard({
    required this.choice,
    required this.isTopPick,
    required this.s,
    required this.ext,
    required this.fmt,
    required this.logging,
    required this.onLogFull,
  });

  final KalreComparisonChoiceResult choice;
  final bool isTopPick;
  final KalreStrings s;
  final KalreThemeExtension ext;
  final String Function(double) fmt;
  final bool logging;
  final VoidCallback? onLogFull;

  @override
  Widget build(BuildContext context) {
    final est = choice.estimate;
    return KalreSurfaceCard(
      variant: isTopPick
          ? KalreSurfaceVariant.standard
          : KalreSurfaceVariant.muted,
      borderColor: isTopPick ? ext.primaryBorder : null,
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  choice.label,
                  style: KalreTypography.subheadStrong.copyWith(
                    color: ext.textPrimary,
                  ),
                ),
              ),
              if (isTopPick) ...[
                const SizedBox(width: 8),
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 8,
                    vertical: 3,
                  ),
                  decoration: BoxDecoration(
                    color: KalreColors.brand,
                    borderRadius: KalreRadius.pillRadius,
                  ),
                  child: Text(
                    s.bestPick,
                    style: KalreTypography.captionStrong.copyWith(
                      color: KalreColors.onBrand,
                    ),
                  ),
                ),
              ],
            ],
          ),
          if (est != null) ...[
            const SizedBox(height: 4),
            Text(
              '${fmt(est.calories)} ${s.kcalUnit} · P ${est.proteinG.round()}g',
              style: KalreTypography.caption.copyWith(
                color: ext.textSecondary,
                fontFeatures: KalreTypography.tabular,
              ),
            ),
          ],
          if (choice.reason != null && choice.reason!.isNotEmpty) ...[
            const SizedBox(height: 4),
            Text(
              choice.reason!,
              style: KalreTypography.footnote.copyWith(
                color: ext.textSecondary,
              ),
            ),
          ],
          if (onLogFull != null) ...[
            const SizedBox(height: 10),
            KalreButton.primary(
              size: KalreButtonSize.sm,
              loading: logging,
              label: s.logFull,
              onPressed: logging ? null : onLogFull,
            ),
          ],
        ],
      ),
    );
  }
}
