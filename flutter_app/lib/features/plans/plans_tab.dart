import 'package:cupertino_ui/cupertino_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../core/i18n/kalre_strings.dart';
import '../../core/models/kalre_models.dart';
import '../../core/plans/kalre_plans_provider.dart';
import '../../design_system/kalre_ds.dart';

class KalrePlansTab extends ConsumerStatefulWidget {
  const KalrePlansTab({
    super.key,
    required this.dashboardData,
  });

  final KalreDashboardPayload dashboardData;

  @override
  ConsumerState<KalrePlansTab> createState() => _KalrePlansTabState();
}

class _KalrePlansTabState extends ConsumerState<KalrePlansTab> {
  String _planType = 'meal';
  String _mealPeriod = 'daily';
  bool _generating = false;
  int? _regeneratingDay;

  String _fmt(double value, KalreStrings s) {
    final locale = s.isId ? 'id_ID' : 'en_US';
    return NumberFormat.decimalPattern(locale).format(value.round());
  }

  void _toast(String msg, KalreToastTone tone) {
    if (!mounted) return;
    KalreLiquidToast.show(context, message: msg, tone: tone);
  }

  Future<void> _generate(KalreStrings s) async {
    if (_generating) return;
    setState(() => _generating = true);
    try {
      final notifier = ref.read(kalrePlansProvider.notifier);
      if (_planType == 'meal') {
        await notifier.generateMealPlan(period: _mealPeriod);
      } else {
        await notifier.generateActivityPlan();
      }
      _toast(s.planGenerated, KalreToastTone.success);
    } catch (_) {
      _toast(s.planFailed, KalreToastTone.error);
    } finally {
      if (mounted) setState(() => _generating = false);
    }
  }

  Future<void> _regenerateDay(KalreStrings s, int dayIndex) async {
    if (_regeneratingDay != null || _generating) return;
    setState(() => _regeneratingDay = dayIndex);
    try {
      final notifier = ref.read(kalrePlansProvider.notifier);
      if (_planType == 'meal') {
        await notifier.regenerateMealPlanDay(dayIndex);
      } else {
        await notifier.regenerateActivityPlanDay(dayIndex);
      }
      _toast(s.planDayUpdated, KalreToastTone.success);
    } catch (_) {
      _toast(s.planFailed, KalreToastTone.error);
    } finally {
      if (mounted) setState(() => _regeneratingDay = null);
    }
  }

  Widget _buildMealPlan(
    KalreStrings s,
    KalreThemeExtension ext,
    KalreMealPlan? plan,
  ) {
    if (plan == null || plan.days.isEmpty) {
      return KalreSurfaceCard(
        variant: KalreSurfaceVariant.muted,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              s.noMealPlanYet,
              style: KalreTypography.subhead.copyWith(color: ext.textSecondary),
            ),
            const SizedBox(height: 12),
            KalreButton.primary(
              size: KalreButtonSize.sm,
              loading: _generating,
              label: s.generatePlan,
              onPressed: _generating ? null : () => _generate(s),
            ),
          ],
        ),
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (plan.isStale)
          Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: KalreSurfaceCard(
              variant: KalreSurfaceVariant.muted,
              padding: const EdgeInsets.all(12),
              borderColor: ext.warning,
              child: Text(
                s.planStaleNotice,
                style: KalreTypography.footnote.copyWith(
                  color: ext.warning,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ),
          ),
        if (plan.summaryNote.isNotEmpty)
          Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: KalreSurfaceCard(
              variant: KalreSurfaceVariant.muted,
              padding: const EdgeInsets.all(14),
              child: Text(
                plan.summaryNote,
                style: KalreTypography.subhead.copyWith(color: ext.textSecondary),
              ),
            ),
          ),
        for (var i = 0; i < plan.days.length; i++) ...[
          if (i > 0) const SizedBox(height: 12),
          _MealPlanDayCard(
            day: plan.days[i],
            s: s,
            ext: ext,
            fmt: (v) => _fmt(v, s),
            regenerating: _regeneratingDay == i,
            onRegenerateDay: () => _regenerateDay(s, i),
          ),
        ],
      ],
    );
  }

  Widget _buildActivityPlan(
    KalreStrings s,
    KalreThemeExtension ext,
    KalreActivityPlan? plan,
  ) {
    if (plan == null || plan.days.isEmpty) {
      return KalreSurfaceCard(
        variant: KalreSurfaceVariant.muted,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              s.noActivityPlanYet,
              style: KalreTypography.subhead.copyWith(color: ext.textSecondary),
            ),
            const SizedBox(height: 12),
            KalreButton.primary(
              size: KalreButtonSize.sm,
              loading: _generating,
              label: s.generatePlan,
              onPressed: _generating ? null : () => _generate(s),
            ),
          ],
        ),
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (plan.isStale)
          Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: KalreSurfaceCard(
              variant: KalreSurfaceVariant.muted,
              padding: const EdgeInsets.all(12),
              borderColor: ext.warning,
              child: Text(
                s.planStaleNotice,
                style: KalreTypography.footnote.copyWith(
                  color: ext.warning,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ),
          ),
        if (plan.summaryNote.isNotEmpty)
          Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: KalreSurfaceCard(
              variant: KalreSurfaceVariant.muted,
              padding: const EdgeInsets.all(14),
              child: Text(
                plan.summaryNote,
                style: KalreTypography.subhead.copyWith(color: ext.textSecondary),
              ),
            ),
          ),
        for (var i = 0; i < plan.days.length; i++) ...[
          if (i > 0) const SizedBox(height: 12),
          _ActivityPlanDayCard(
            day: plan.days[i],
            s: s,
            ext: ext,
            fmt: (v) => _fmt(v, s),
            regenerating: _regeneratingDay == i,
            onRegenerateDay: () => _regenerateDay(s, i),
          ),
        ],
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final s = KalreStrings.of(context);
    final ext = KalreThemeExtension.of(context);
    final plansAsync = ref.watch(kalrePlansProvider);
    final data = widget.dashboardData;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        KalreSurfaceCard(
          variant: KalreSurfaceVariant.obsidian,
          padding: const EdgeInsets.all(16),
          child: Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      s.activePlansTitle.toUpperCase(),
                      style: KalreTypography.overline.copyWith(
                        color: KalreColors.brand,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      '${data.unloggedMealPlanCount} ${s.unloggedMeals} · ${data.unloggedActivityPlanCount} ${s.unloggedActivities}',
                      style: KalreTypography.subheadStrong.copyWith(
                        color: KalreColors.heroText,
                        fontFeatures: KalreTypography.tabular,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        KalreSegmentedControl<String>(
          expand: true,
          value: _planType,
          onChanged: (next) => setState(() => _planType = next),
          options: [
            KalreSegmentOption(value: 'meal', label: s.planTypeMeal),
            KalreSegmentOption(value: 'activity', label: s.planTypeActivity),
          ],
        ),
        const SizedBox(height: 10),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          alignment: WrapAlignment.spaceBetween,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            if (_planType == 'meal')
              KalreSegmentedControl<String>(
                compact: true,
                value: _mealPeriod,
                onChanged: (next) => setState(() => _mealPeriod = next),
                options: [
                  KalreSegmentOption(value: 'daily', label: s.planPeriodDaily),
                  KalreSegmentOption(value: 'weekly', label: s.planPeriodWeekly),
                ],
              )
            else
              const SizedBox.shrink(),
            KalreButton.secondary(
              size: KalreButtonSize.sm,
              loading: _generating,
              icon: const Icon(CupertinoIcons.sparkles),
              label: s.regeneratePlan,
              onPressed: _generating ? null : () => _generate(s),
            ),
          ],
        ),
        const SizedBox(height: 12),
        plansAsync.when(
          loading: () => const KalreSurfaceCard(
            child: Padding(
              padding: EdgeInsets.symmetric(vertical: 28),
              child: Center(child: CupertinoActivityIndicator()),
            ),
          ),
          error: (_, _) => KalreSurfaceCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  s.planFailed,
                  style: KalreTypography.subheadStrong.copyWith(
                    color: ext.danger,
                  ),
                ),
                const SizedBox(height: 10),
                KalreButton.secondary(
                  size: KalreButtonSize.sm,
                  label: s.retry,
                  onPressed: () => ref.read(kalrePlansProvider.notifier).refresh(),
                ),
              ],
            ),
          ),
          data: (plans) => _planType == 'meal'
              ? _buildMealPlan(s, ext, plans.mealPlan)
              : _buildActivityPlan(s, ext, plans.activityPlan),
        ),
      ],
    );
  }
}

class _MealPlanDayCard extends StatelessWidget {
  const _MealPlanDayCard({
    required this.day,
    required this.s,
    required this.ext,
    required this.fmt,
    required this.regenerating,
    required this.onRegenerateDay,
  });

  final KalreMealPlanDay day;
  final KalreStrings s;
  final KalreThemeExtension ext;
  final String Function(double) fmt;
  final bool regenerating;
  final VoidCallback onRegenerateDay;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: const EdgeInsets.only(left: 4, bottom: 6),
          child: Row(
            children: [
              Expanded(
                child: Text(
                  '${day.dayLabel} · ${fmt(day.totalCalories)} ${s.kcalUnit}',
                  style: KalreTypography.subheadStrong.copyWith(
                    color: ext.textPrimary,
                    fontFeatures: KalreTypography.tabular,
                  ),
                ),
              ),
              KalreButton.ghost(
                size: KalreButtonSize.sm,
                loading: regenerating,
                icon: const Icon(CupertinoIcons.refresh),
                label: s.regenerateDay,
                onPressed: regenerating ? null : onRegenerateDay,
              ),
            ],
          ),
        ),
        KalreGroupedSection(
          children: [
            for (final item in day.meals)
              KalreListRow(
                icon: CupertinoIcons.flame_fill,
                title: item.title,
                subtitle:
                    '${s.mealSlotLabel(item.mealType)} · P ${item.proteinG.round()}g · C ${item.carbsG.round()}g · F ${item.fatG.round()}g',
                trailing: Text(
                  '${fmt(item.calories)} ${s.kcalUnit}',
                  style: KalreTypography.subheadStrong.copyWith(
                    color: ext.textPrimary,
                    fontFeatures: KalreTypography.tabular,
                  ),
                ),
              ),
          ],
        ),
      ],
    );
  }
}

class _ActivityPlanDayCard extends StatelessWidget {
  const _ActivityPlanDayCard({
    required this.day,
    required this.s,
    required this.ext,
    required this.fmt,
    required this.regenerating,
    required this.onRegenerateDay,
  });

  final KalreActivityPlanDay day;
  final KalreStrings s;
  final KalreThemeExtension ext;
  final String Function(double) fmt;
  final bool regenerating;
  final VoidCallback onRegenerateDay;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: const EdgeInsets.only(left: 4, bottom: 6),
          child: Row(
            children: [
              Expanded(
                child: Text(
                  day.isRestDay
                      ? '${day.dayLabel} · ${s.restDayLabel}'
                      : '${day.dayLabel} · ${day.totalDurationMin.round()} ${s.minUnit} · ${fmt(day.totalCalories)} ${s.kcalUnit}',
                  style: KalreTypography.subheadStrong.copyWith(
                    color: ext.textPrimary,
                    fontFeatures: KalreTypography.tabular,
                  ),
                ),
              ),
              KalreButton.ghost(
                size: KalreButtonSize.sm,
                loading: regenerating,
                icon: const Icon(CupertinoIcons.refresh),
                label: s.regenerateDay,
                onPressed: regenerating ? null : onRegenerateDay,
              ),
            ],
          ),
        ),
        if (day.isRestDay || day.activities.isEmpty)
          KalreSurfaceCard(
            variant: KalreSurfaceVariant.muted,
            padding: const EdgeInsets.all(14),
            child: Text(
              s.restDayLabel,
              style: KalreTypography.subhead.copyWith(color: ext.textSecondary),
            ),
          )
        else
          KalreGroupedSection(
            children: [
              for (final item in day.activities)
                KalreListRow(
                  icon: CupertinoIcons.bolt_fill,
                  title: item.title,
                  subtitle: item.description.isNotEmpty
                      ? '${item.durationMin.round()} ${s.minUnit} · ${item.description}'
                      : '${item.durationMin.round()} ${s.minUnit}',
                  trailing: Text(
                    '${fmt(item.estimatedCalories)} ${s.kcalUnit}',
                    style: KalreTypography.subheadStrong.copyWith(
                      color: ext.textPrimary,
                      fontFeatures: KalreTypography.tabular,
                    ),
                  ),
                ),
            ],
          ),
      ],
    );
  }
}
