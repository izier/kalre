import 'dart:math' as math;

import 'package:cupertino_ui/cupertino_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../core/dashboard/kalre_dashboard_provider.dart';
import '../../core/i18n/kalre_strings.dart';
import '../../core/models/kalre_models.dart';
import '../../core/reviews/kalre_reviews_provider.dart';
import '../../design_system/kalre_ds.dart';

class KalreProgressTab extends ConsumerStatefulWidget {
  const KalreProgressTab({
    super.key,
    required this.dashboardData,
  });

  final KalreDashboardPayload dashboardData;

  @override
  ConsumerState<KalreProgressTab> createState() => _KalreProgressTabState();
}

class _KalreProgressTabState extends ConsumerState<KalreProgressTab> {
  bool _generatingReview = false;

  String _fmt(double value, KalreStrings s) {
    final locale = s.isId ? 'id_ID' : 'en_US';
    return NumberFormat.decimalPattern(locale).format(value.round());
  }

  void _toast(String msg, KalreToastTone tone) {
    if (!mounted) return;
    KalreLiquidToast.show(context, message: msg, tone: tone);
  }

  Future<void> _generateReview(KalreStrings s) async {
    if (_generatingReview) return;
    setState(() => _generatingReview = true);
    try {
      await ref.read(kalreReviewsProvider.notifier).generate(force: true);
      _toast(s.reviewGenerated, KalreToastTone.success);
    } catch (_) {
      _toast(s.reviewFailed, KalreToastTone.error);
    } finally {
      if (mounted) setState(() => _generatingReview = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = KalreStrings.of(context);
    final ext = KalreThemeExtension.of(context);
    final data = widget.dashboardData;
    final selectedDays = ref.read(kalreDashboardProvider.notifier).days;
    final reviewsAsync = ref.watch(kalreReviewsProvider);

    final loggedSeries = data.series.where((d) => d.calories > 0).toList();
    final avgCalories = loggedSeries.isEmpty
        ? 0.0
        : loggedSeries.fold<double>(0, (acc, d) => acc + d.calories) /
            loggedSeries.length;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        KalreSegmentedControl<int>(
          expand: true,
          value: selectedDays,
          onChanged: (d) => ref.read(kalreDashboardProvider.notifier).setDays(d),
          options: [
            KalreSegmentOption(value: 7, label: s.range7d),
            KalreSegmentOption(value: 30, label: s.range30d),
          ],
        ),
        const SizedBox(height: 12),
        Row(
          children: [
            Expanded(
              child: KalreMetricTile(
                label: s.streakDaysLabel,
                value: '${data.streakDays}',
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: KalreMetricTile(
                label: s.avgCaloriesLabel,
                value: _fmt(avgCalories, s),
              ),
            ),
          ],
        ),
        const SizedBox(height: 12),
        if (data.series.isNotEmpty) ...[
          KalreSurfaceCard(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  s.calorieTrendTitle,
                  style: KalreTypography.subheadStrong.copyWith(
                    color: ext.textPrimary,
                  ),
                ),
                const SizedBox(height: 12),
                SizedBox(
                  height: 120,
                  width: double.infinity,
                  child: CustomPaint(
                    painter: _CalorieBarsPainter(
                      series: data.series,
                      barColor: KalreColors.brand,
                      mutedColor: ext.surfaceMuted,
                      targetLineColor: ext.textTertiary,
                    ),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 12),
        ],
        KalreSurfaceCard(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      s.weightTrendTitle,
                      style: KalreTypography.subheadStrong.copyWith(
                        color: ext.textPrimary,
                      ),
                    ),
                  ),
                  if (data.weights.isNotEmpty)
                    Text(
                      '${data.weights.last.weightKg.toStringAsFixed(1)} kg',
                      style: KalreTypography.subheadStrong.copyWith(
                        color: ext.primaryText,
                        fontFeatures: KalreTypography.tabular,
                      ),
                    ),
                ],
              ),
              const SizedBox(height: 10),
              if (data.weights.length < 2)
                Text(
                  data.weights.isEmpty ? s.noWeightData : '${data.weights.first.dateKey}: ${data.weights.first.weightKg.toStringAsFixed(1)} kg',
                  style: KalreTypography.subhead.copyWith(
                    color: ext.textSecondary,
                  ),
                )
              else
                SizedBox(
                  height: 92,
                  width: double.infinity,
                  child: CustomPaint(
                    painter: _WeightLinePainter(
                      weights: data.weights,
                      lineColor: ext.primaryText,
                      fillColor: ext.primarySoft,
                      gridColor: ext.border,
                    ),
                  ),
                ),
            ],
          ),
        ),
        const SizedBox(height: 16),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          alignment: WrapAlignment.spaceBetween,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            Text(
              s.weeklyReviewsTitle,
              style: KalreTypography.headline.copyWith(color: ext.textPrimary),
            ),
            KalreButton.secondary(
              size: KalreButtonSize.sm,
              loading: _generatingReview,
              icon: const Icon(CupertinoIcons.sparkles),
              label: s.generateReview,
              onPressed: _generatingReview ? null : () => _generateReview(s),
            ),
          ],
        ),
        const SizedBox(height: 8),
        reviewsAsync.when(
          loading: () => const KalreSurfaceCard(
            child: Padding(
              padding: EdgeInsets.symmetric(vertical: 20),
              child: Center(child: CupertinoActivityIndicator()),
            ),
          ),
          error: (_, _) => KalreSurfaceCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  s.reviewFailed,
                  style: KalreTypography.subhead.copyWith(color: ext.danger),
                ),
                const SizedBox(height: 8),
                KalreButton.secondary(
                  size: KalreButtonSize.sm,
                  label: s.retry,
                  onPressed: () =>
                      ref.read(kalreReviewsProvider.notifier).refresh(),
                ),
              ],
            ),
          ),
          data: (reviews) {
            if (reviews.isEmpty) {
              return KalreSurfaceCard(
                variant: KalreSurfaceVariant.muted,
                child: Text(
                  s.noReviewsYet,
                  style: KalreTypography.subhead.copyWith(
                    color: ext.textSecondary,
                  ),
                ),
              );
            }
            return Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                for (var i = 0; i < reviews.length; i++) ...[
                  if (i > 0) const SizedBox(height: 10),
                  _ReviewCard(
                    review: reviews[i],
                    s: s,
                    ext: ext,
                    fmt: (v) => _fmt(v, s),
                  ),
                ],
              ],
            );
          },
        ),
        if (data.series.isNotEmpty) ...[
          const SizedBox(height: 16),
          KalreGroupedSection(
            header: s.dailyHistoryTitle,
            children: [
              for (final day in data.series.reversed.take(10))
                KalreListRow(
                  icon: CupertinoIcons.calendar,
                  title: day.dateKey,
                  subtitle:
                      '${day.mealsCount} ${s.mealCountUnit} · P ${day.proteinG.round()}g',
                  trailing: Text(
                    '${_fmt(day.calories, s)} ${s.kcalUnit}',
                    style: KalreTypography.subheadStrong.copyWith(
                      color: ext.textPrimary,
                      fontFeatures: KalreTypography.tabular,
                    ),
                  ),
                ),
            ],
          ),
        ],
      ],
    );
  }
}

class _ReviewCard extends StatelessWidget {
  const _ReviewCard({
    required this.review,
    required this.s,
    required this.ext,
    required this.fmt,
  });

  final KalreWeeklyReview review;
  final KalreStrings s;
  final KalreThemeExtension ext;
  final String Function(double) fmt;

  @override
  Widget build(BuildContext context) {
    return KalreSurfaceCard(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  '${review.weekStart} – ${review.weekEnd}',
                  style: KalreTypography.subheadStrong.copyWith(
                    color: ext.textPrimary,
                    fontFeatures: KalreTypography.tabular,
                  ),
                ),
              ),
              Text(
                '${review.stats.consistencyPct.round()}% ${s.consistencyLabel}',
                style: KalreTypography.captionStrong.copyWith(
                  color: ext.primaryText,
                  fontFeatures: KalreTypography.tabular,
                ),
              ),
            ],
          ),
          const SizedBox(height: 6),
          Text(
            review.summary,
            style: KalreTypography.subhead.copyWith(color: ext.textSecondary),
          ),
          if (review.highlights.isNotEmpty) ...[
            const SizedBox(height: 10),
            Text(
              s.highlightsLabel,
              style: KalreTypography.captionStrong.copyWith(color: ext.success),
            ),
            const SizedBox(height: 2),
            for (final h in review.highlights)
              Text(
                '• $h',
                style: KalreTypography.footnote.copyWith(
                  color: ext.textPrimary,
                ),
              ),
          ],
          if (review.improvements.isNotEmpty) ...[
            const SizedBox(height: 8),
            Text(
              s.improvementsLabel,
              style: KalreTypography.captionStrong.copyWith(color: ext.warning),
            ),
            const SizedBox(height: 2),
            for (final imp in review.improvements)
              Text(
                '• $imp',
                style: KalreTypography.footnote.copyWith(
                  color: ext.textPrimary,
                ),
              ),
          ],
          if (review.nextWeekFocus.isNotEmpty) ...[
            const SizedBox(height: 10),
            KalreSurfaceCard(
              variant: KalreSurfaceVariant.muted,
              padding: const EdgeInsets.all(10),
              child: Text(
                '${s.nextFocusLabel}: ${review.nextWeekFocus}',
                style: KalreTypography.footnote.copyWith(
                  color: ext.textPrimary,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }
}

class _CalorieBarsPainter extends CustomPainter {
  _CalorieBarsPainter({
    required this.series,
    required this.barColor,
    required this.mutedColor,
    required this.targetLineColor,
  });

  final List<KalreDailyAggregation> series;
  final Color barColor;
  final Color mutedColor;
  final Color targetLineColor;

  @override
  void paint(Canvas canvas, Size size) {
    if (series.isEmpty) return;
    final target = series
        .map((d) => d.targetCalories)
        .firstWhere((t) => t > 0, orElse: () => 2000);
    final maxVal = math.max(
      target * 1.15,
      series.map((d) => d.calories).reduce(math.max) * 1.08,
    );

    final targetY = size.height * (1 - (target / maxVal).clamp(0.0, 1.0));
    final linePaint = Paint()
      ..color = targetLineColor.withValues(alpha: 0.45)
      ..strokeWidth = 1;
    for (double x = 0; x < size.width; x += 8) {
      canvas.drawLine(
        Offset(x, targetY),
        Offset(math.min(x + 4, size.width), targetY),
        linePaint,
      );
    }

    final slotW = size.width / series.length;
    final barW = math.max(3.0, slotW * 0.6);
    final bgPaint = Paint()..color = mutedColor;
    final fillPaint = Paint()..color = barColor;

    for (var i = 0; i < series.length; i++) {
      final d = series[i];
      final x = i * slotW + (slotW - barW) / 2;
      final rRectBg = RRect.fromRectAndRadius(
        Rect.fromLTWH(x, 0, barW, size.height),
        const Radius.circular(4),
      );
      canvas.drawRRect(rRectBg, bgPaint);

      final frac = (d.calories / maxVal).clamp(0.0, 1.0);
      if (frac > 0) {
        final h = math.max(4.0, size.height * frac);
        final rRect = RRect.fromRectAndRadius(
          Rect.fromLTWH(x, size.height - h, barW, h),
          const Radius.circular(4),
        );
        canvas.drawRRect(rRect, fillPaint);
      }
    }
  }

  @override
  bool shouldRepaint(covariant _CalorieBarsPainter oldDelegate) =>
      oldDelegate.series != series || oldDelegate.barColor != barColor;
}

class _WeightLinePainter extends CustomPainter {
  _WeightLinePainter({
    required this.weights,
    required this.lineColor,
    required this.fillColor,
    required this.gridColor,
  });

  final List<KalreWeightLog> weights;
  final Color lineColor;
  final Color fillColor;
  final Color gridColor;

  @override
  void paint(Canvas canvas, Size size) {
    if (weights.length < 2) return;
    final vals = weights.map((w) => w.weightKg).toList();
    final minV = vals.reduce(math.min) - 0.5;
    final maxV = vals.reduce(math.max) + 0.5;
    final span = math.max(0.5, maxV - minV);

    final gridPaint = Paint()
      ..color = gridColor
      ..strokeWidth = 1;
    canvas.drawLine(
      Offset(0, size.height * 0.5),
      Offset(size.width, size.height * 0.5),
      gridPaint,
    );

    final path = Path();
    final fillPath = Path();
    final points = <Offset>[];
    for (var i = 0; i < weights.length; i++) {
      final x = (i / (weights.length - 1)) * size.width;
      final norm = (weights[i].weightKg - minV) / span;
      final y = size.height - (norm * (size.height - 12)) - 6;
      points.add(Offset(x, y));
      if (i == 0) {
        path.moveTo(x, y);
        fillPath.moveTo(x, size.height);
        fillPath.lineTo(x, y);
      } else {
        path.lineTo(x, y);
        fillPath.lineTo(x, y);
      }
    }
    fillPath.lineTo(size.width, size.height);
    fillPath.close();

    canvas.drawPath(fillPath, Paint()..color = fillColor);
    canvas.drawPath(
      path,
      Paint()
        ..color = lineColor
        ..strokeWidth = 2.5
        ..style = PaintingStyle.stroke
        ..strokeCap = StrokeCap.round
        ..strokeJoin = StrokeJoin.round,
    );

    final dotPaint = Paint()..color = lineColor;
    for (final p in points) {
      canvas.drawCircle(p, 3.2, dotPaint);
    }
  }

  @override
  bool shouldRepaint(covariant _WeightLinePainter oldDelegate) =>
      oldDelegate.weights != weights || oldDelegate.lineColor != lineColor;
}
