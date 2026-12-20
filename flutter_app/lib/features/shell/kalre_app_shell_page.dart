import 'package:cupertino_ui/cupertino_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import 'package:material_ui/material_ui.dart';

import '../../app/router.dart';
import '../../core/auth/kalre_auth_provider.dart';
import '../../core/dashboard/kalre_dashboard_provider.dart';
import '../../core/i18n/kalre_strings.dart';
import '../../core/models/kalre_models.dart';
import '../../core/settings/app_settings_provider.dart';
import '../../design_system/kalre_ds.dart';
import '../consult/consult_tab.dart';
import '../plans/plans_tab.dart';
import '../progress/progress_tab.dart';
import '../settings/settings_sheet.dart';
import '../today/food_log_editor_sheet.dart';
import '../today/meal_check_sheet.dart';
import '../today/quick_capture_sheet.dart';
import '../today/today_date_strip.dart';

class KalreAppShellPage extends ConsumerStatefulWidget {
  const KalreAppShellPage({super.key});

  @override
  ConsumerState<KalreAppShellPage> createState() => _KalreAppShellPageState();
}

class _KalreAppShellPageState extends ConsumerState<KalreAppShellPage> {
  int _tab = 0;

  String _fmt(double value, KalreStrings s) {
    final locale = s.isId ? 'id_ID' : 'en_US';
    return NumberFormat.decimalPattern(locale).format(value.round());
  }

  Widget _buildStatusBanner(
    BuildContext context,
    KalreStrings s,
    KalreThemeExtension ext,
    KalreAuthState auth,
  ) {
    if (auth.isPreview) {
      return Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: KalreSurfaceCard(
          variant: KalreSurfaceVariant.muted,
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
          child: Row(
            children: [
              Icon(
                CupertinoIcons.sparkles,
                size: 16,
                color: ext.primaryText,
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  s.previewBanner,
                  style: KalreTypography.footnote.copyWith(
                    color: ext.textPrimary,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
              const SizedBox(width: 8),
              KalreButton.ghost(
                size: KalreButtonSize.sm,
                label: s.signIn,
                onPressed: () => context.go(KalreRoutes.auth),
              ),
            ],
          ),
        ),
      );
    }

    if (auth.isAuthenticated && auth.user?.emailVerified == false) {
      return Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: KalreSurfaceCard(
          variant: KalreSurfaceVariant.muted,
          padding: const EdgeInsets.all(14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                s.verifyEmailTitle,
                style: KalreTypography.subheadStrong.copyWith(
                  color: ext.warning,
                ),
              ),
              const SizedBox(height: 2),
              Text(
                s.verifyEmailBody,
                style: KalreTypography.caption.copyWith(
                  color: ext.textSecondary,
                ),
              ),
              const SizedBox(height: 8),
              Wrap(
                spacing: 8,
                runSpacing: 6,
                children: [
                  KalreButton.secondary(
                    size: KalreButtonSize.sm,
                    label: s.resend,
                    onPressed: () async {
                      final ok = await ref
                          .read(kalreAuthProvider.notifier)
                          .sendEmailVerification();
                      if (!context.mounted || !ok) return;
                      KalreLiquidToast.show(
                        context,
                        message: s.verificationSent,
                        tone: KalreToastTone.success,
                      );
                    },
                  ),
                  KalreButton.ghost(
                    size: KalreButtonSize.sm,
                    label: s.refresh,
                    onPressed: () => ref
                        .read(kalreAuthProvider.notifier)
                        .reloadVerificationStatus(),
                  ),
                ],
              ),
            ],
          ),
        ),
      );
    }

    return const SizedBox.shrink();
  }

  Widget _buildTodayTab(
    BuildContext context,
    KalreStrings s,
    KalreThemeExtension ext,
    KalreDashboardPayload data,
  ) {
    final progress = data.selectedDateProgress;
    final totals = data.selectedDateTotals;
    final targets = data.user.targets;
    final loggedDateKeys = <String>{
      for (final day in data.series)
        if (day.mealsCount > 0) day.dateKey,
      if (data.selectedDateLogs.isNotEmpty) data.selectedDateKey,
    };
    final latestWeight = data.weights.isNotEmpty ? data.weights.last : null;
    const slotOrder = ['breakfast', 'lunch', 'dinner', 'snack'];
    final groupedLogs = <String, List<KalreFoodLog>>{
      for (final slot in slotOrder) slot: [],
    };
    for (final log in data.selectedDateLogs) {
      final bucket = slotOrder.contains(log.mealType) ? log.mealType : 'snack';
      groupedLogs[bucket]!.add(log);
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        TodayDateStrip(
          todayKey: data.todayKey,
          selectedDateKey: data.selectedDateKey,
          loggedDateKeys: loggedDateKeys,
          onSelectDate: (dateKey) => ref
              .read(kalreDashboardProvider.notifier)
              .selectDate(dateKey == data.todayKey ? null : dateKey),
        ),
        const SizedBox(height: 12),
        KalreSurfaceCard(
          variant: KalreSurfaceVariant.obsidian,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                s.remainingToday.toUpperCase(),
                style: KalreTypography.overline.copyWith(
                  color: KalreColors.brand,
                ),
              ),
              const SizedBox(height: 6),
              Text(
                '${_fmt(progress.caloriesRemaining, s)} ${s.kcalUnit}',
                style: KalreTypography.title1.copyWith(
                  color: KalreColors.heroText,
                  fontFeatures: KalreTypography.tabular,
                ),
              ),
              const SizedBox(height: 6),
              Wrap(
                spacing: 10,
                runSpacing: 6,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  Text(
                    '${_fmt(progress.caloriesEaten, s)} / ${_fmt(progress.caloriesTarget, s)} ${s.kcalUnit}',
                    style: KalreTypography.subhead.copyWith(
                      color: KalreColors.heroTextMuted,
                      fontFeatures: KalreTypography.tabular,
                    ),
                  ),
                  if (data.streakDays > 0)
                    Text(
                      '${data.streakDays} ${s.streakDaysLabel}',
                      style: KalreTypography.subhead.copyWith(
                        color: KalreColors.brand,
                        fontFeatures: KalreTypography.tabular,
                      ),
                    ),
                  if (latestWeight != null)
                    InkWell(
                      borderRadius: KalreRadius.pillRadius,
                      onTap: () => showQuickCaptureSheet(
                        context,
                        initialMode: KalreCaptureMode.weight,
                      ),
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 10,
                          vertical: 4,
                        ),
                        decoration: BoxDecoration(
                          color: Colors.white.withValues(alpha: 0.12),
                          borderRadius: KalreRadius.pillRadius,
                        ),
                        child: Text(
                          '${latestWeight.weightKg.toStringAsFixed(1)} kg',
                          style: KalreTypography.captionStrong.copyWith(
                            color: KalreColors.heroText,
                            fontFeatures: KalreTypography.tabular,
                          ),
                        ),
                      ),
                    ),
                ],
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        Row(
          children: [
            Expanded(
              child: KalreMetricTile(
                label: s.protein,
                value: '${totals.proteinG.round()}g',
                subtitle: targets != null ? '/ ${targets.proteinG.round()}g' : null,
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: KalreMetricTile(
                label: s.carbs,
                value: '${totals.carbsG.round()}g',
                subtitle: targets != null ? '/ ${targets.carbsG.round()}g' : null,
              ),
            ),
          ],
        ),
        const SizedBox(height: 8),
        Row(
          children: [
            Expanded(
              child: KalreMetricTile(
                label: s.fat,
                value: '${totals.fatG.round()}g',
                subtitle: targets != null ? '/ ${targets.fatG.round()}g' : null,
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: KalreMetricTile(
                label: s.fiber,
                value: '${totals.fiberG.round()}g',
                subtitle: targets != null ? '/ ${targets.fiberG.round()}g' : null,
              ),
            ),
          ],
        ),
        const SizedBox(height: 16),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          alignment: WrapAlignment.spaceBetween,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            Text(
              s.loggedMeals,
              style: KalreTypography.headline.copyWith(color: ext.textPrimary),
            ),
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: [
                KalreButton.secondary(
                  size: KalreButtonSize.sm,
                  icon: const Icon(CupertinoIcons.search),
                  label: s.checkMealCta,
                  onPressed: () => showMealCheckSheet(context),
                ),
                KalreButton.ghost(
                  size: KalreButtonSize.sm,
                  icon: const Icon(CupertinoIcons.plus),
                  label: s.quickCapture,
                  onPressed: () => showQuickCaptureSheet(context),
                ),
              ],
            ),
          ],
        ),
        const SizedBox(height: 8),
        if (data.selectedDateLogs.isEmpty)
          KalreSurfaceCard(
            variant: KalreSurfaceVariant.muted,
            child: Text(
              s.noMealsYet,
              style: KalreTypography.subhead.copyWith(color: ext.textSecondary),
            ),
          )
        else
          for (final slot in slotOrder)
            if (groupedLogs[slot]!.isNotEmpty) ...[
              KalreGroupedSection(
                header: s.mealSlotLabel(slot),
                children: [
                  for (final log in groupedLogs[slot]!)
                    KalreListRow(
                      icon: CupertinoIcons.flame_fill,
                      title: log.displayTitle,
                      subtitle:
                          'P ${log.totals.proteinG.round()}g · C ${log.totals.carbsG.round()}g · F ${log.totals.fatG.round()}g',
                      showChevron: true,
                      onTap: () => showFoodLogEditorSheet(context, log),
                      trailing: Text(
                        '${_fmt(log.totals.calories, s)} ${s.kcalUnit}',
                        style: KalreTypography.subheadStrong.copyWith(
                          color: ext.textPrimary,
                          fontFeatures: KalreTypography.tabular,
                        ),
                      ),
                    ),
                ],
              ),
              const SizedBox(height: 10),
            ],
        if (data.selectedDateActivities.isNotEmpty) ...[
          const SizedBox(height: 8),
          KalreGroupedSection(
            header: s.activitiesTitle,
            children: [
              for (final act in data.selectedDateActivities)
                KalreListRow(
                  icon: CupertinoIcons.bolt_fill,
                  title: act.name,
                  subtitle:
                      '${act.durationMin.round()} min · ${_fmt(act.caloriesBurned, s)} ${s.kcalUnit} ${s.burnedLabel}',
                  trailing: KalreIconCircleButton(
                    size: 34,
                    tooltip: s.delete,
                    icon: CupertinoIcons.trash,
                    onPressed: () async {
                      try {
                        await ref
                            .read(kalreDashboardProvider.notifier)
                            .deleteActivityLog(act.id);
                        if (!context.mounted) return;
                        KalreLiquidToast.show(
                          context,
                          message: s.deleted,
                          tone: KalreToastTone.success,
                        );
                      } catch (_) {
                        if (!context.mounted) return;
                        KalreLiquidToast.show(
                          context,
                          message: s.deleteFailed,
                          tone: KalreToastTone.error,
                        );
                      }
                    },
                  ),
                ),
            ],
          ),
        ],
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final s = KalreStrings.of(context);
    final ext = KalreThemeExtension.of(context);
    final settings = ref.watch(kalreSettingsProvider);
    final auth = ref.watch(kalreAuthProvider);
    final dashboardAsync = ref.watch(kalreDashboardProvider);
    final notifier = ref.read(kalreSettingsProvider.notifier);
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final topInset = MediaQuery.paddingOf(context).top;
    final isPhone = MediaQuery.sizeOf(context).width < 768;

    final navItems = [
      KalreNavItem(
        label: s.tabToday,
        icon: CupertinoIcons.flame,
        activeIcon: CupertinoIcons.flame_fill,
      ),
      KalreNavItem(
        label: s.tabPlans,
        icon: CupertinoIcons.calendar,
        activeIcon: CupertinoIcons.calendar_today,
      ),
      KalreNavItem(
        label: s.tabProgress,
        icon: CupertinoIcons.chart_bar,
        activeIcon: CupertinoIcons.chart_bar_fill,
      ),
      KalreNavItem(
        label: s.tabConsult,
        icon: CupertinoIcons.chat_bubble_2,
        activeIcon: CupertinoIcons.chat_bubble_2_fill,
      ),
    ];

    final footerControls = Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        KalreIconCircleButton(
          size: 36,
          tooltip: s.settings,
          icon: CupertinoIcons.gear_alt_fill,
          onPressed: () => showKalreSettingsSheet(context),
        ),
        if (MediaQuery.sizeOf(context).width >= 1024)
          KalreSegmentedControl<String>(
            compact: true,
            value: settings.locale.languageCode,
            onChanged: notifier.setLocaleCode,
            options: const [
              KalreSegmentOption(value: 'id', label: 'ID'),
              KalreSegmentOption(value: 'en', label: 'EN'),
            ],
          ),
      ],
    );

    return KalreAdaptiveShell(
      items: navItems,
      currentIndex: _tab,
      onSelect: (i) => setState(() => _tab = i),
      onQuickAction: () => showQuickCaptureSheet(context),
      quickActionTooltip: s.quickCapture,
      footerControls: footerControls,
      body: Stack(
        children: [
          RefreshIndicator(
            onRefresh: () =>
                ref.read(kalreDashboardProvider.notifier).refresh(),
            child: ListView(
              physics: const BouncingScrollPhysics(
                parent: AlwaysScrollableScrollPhysics(),
              ),
              padding: EdgeInsets.fromLTRB(
                16,
                isPhone ? (topInset + 76) : (topInset + 24),
                16,
                120,
              ),
              children: [
                Text(
                  navItems[_tab].label,
                  style: KalreTypography.largeTitle.copyWith(
                    color: ext.textPrimary,
                  ),
                ),
                const SizedBox(height: 12),
                _buildStatusBanner(context, s, ext, auth),
                dashboardAsync.when(
                  loading: () => const KalreSurfaceCard(
                    child: Padding(
                      padding: EdgeInsets.symmetric(vertical: 28),
                      child: Center(child: CircularProgressIndicator()),
                    ),
                  ),
                  error: (_, _) => KalreSurfaceCard(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          s.loadFailed,
                          style: KalreTypography.subheadStrong.copyWith(
                            color: ext.danger,
                          ),
                        ),
                        const SizedBox(height: 10),
                        KalreButton.secondary(
                          size: KalreButtonSize.sm,
                          label: s.retry,
                          onPressed: () => ref
                              .read(kalreDashboardProvider.notifier)
                              .refresh(),
                        ),
                      ],
                    ),
                  ),
                  data: (data) => switch (_tab) {
                    0 => _buildTodayTab(context, s, ext, data),
                    1 => KalrePlansTab(dashboardData: data),
                    2 => KalreProgressTab(dashboardData: data),
                    _ => KalreConsultTab(dashboardData: data),
                  },
                ),
              ],
            ),
          ),
          if (isPhone)
            Positioned(
              top: 0,
              left: 0,
              right: 0,
              child: KalreLiquidAppBar(
                leading: const KalreBrandMark(size: KalreBrandSize.sm),
                trailing: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    KalreIconCircleButton(
                      size: 36,
                      tooltip: s.appearance,
                      icon: isDark
                          ? CupertinoIcons.sun_max_fill
                          : CupertinoIcons.moon_fill,
                      onPressed: notifier.toggleTheme,
                    ),
                    const SizedBox(width: 6),
                    KalreIconCircleButton(
                      size: 36,
                      tooltip: s.settings,
                      icon: CupertinoIcons.gear_alt_fill,
                      onPressed: () => showKalreSettingsSheet(context),
                    ),
                  ],
                ),
              ),
            ),
        ],
      ),
    );
  }
}
