import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../api/kalre_api_client.dart';
import '../auth/kalre_auth_provider.dart';
import '../models/kalre_models.dart';
import '../settings/app_settings_provider.dart';

class KalreDashboardNotifier extends AsyncNotifier<KalreDashboardPayload> {
  String? _selectedDateKey;
  int _days = 7;

  String? get selectedDateKey => _selectedDateKey;
  int get days => _days;

  @override
  Future<KalreDashboardPayload> build() async {
    final auth = ref.watch(kalreAuthProvider);
    final langCode = ref.watch(
      kalreSettingsProvider.select((s) => s.locale.languageCode),
    );
    final isId = langCode == 'id';

    if (auth.status != KalreAuthStatus.authenticated) {
      final base = KalreDashboardPayload.preview(isId: isId);
      return _selectedDateKey == null
          ? base
          : base.copyWith(selectedDateKey: _selectedDateKey);
    }

    return ref.read(kalreApiClientProvider).getDashboard(
      days: _days,
      date: _selectedDateKey,
    );
  }

  Future<void> refresh() async {
    final auth = ref.read(kalreAuthProvider);
    final isId = ref.read(kalreSettingsProvider).locale.languageCode == 'id';
    if (auth.status != KalreAuthStatus.authenticated) {
      final base = state.asData?.value ?? KalreDashboardPayload.preview(isId: isId);
      state = AsyncData(
        base.copyWith(selectedDateKey: _selectedDateKey ?? base.todayKey),
      );
      return;
    }

    state = const AsyncLoading();
    state = await AsyncValue.guard(
      () => ref.read(kalreApiClientProvider).getDashboard(
        days: _days,
        date: _selectedDateKey,
      ),
    );
  }

  Future<void> selectDate(String? dateKey) async {
    _selectedDateKey = dateKey;
    final auth = ref.read(kalreAuthProvider);
    if (auth.status != KalreAuthStatus.authenticated) {
      final base =
          state.asData?.value ??
          KalreDashboardPayload.preview(
            isId: ref.read(kalreSettingsProvider).locale.languageCode == 'id',
          );
      state = AsyncData(
        base.copyWith(selectedDateKey: dateKey ?? base.todayKey),
      );
      return;
    }
    await refresh();
  }

  Future<void> setDays(int days) async {
    _days = days == 30 ? 30 : 7;
    final auth = ref.read(kalreAuthProvider);
    if (auth.status != KalreAuthStatus.authenticated) {
      final base = _previewBase();
      final now = DateTime.now();
      final expandedSeries = [
        for (var i = _days - 1; i >= 0; i--)
          KalreDailyAggregation(
            dateKey:
                '${now.subtract(Duration(days: i)).month}/${now.subtract(Duration(days: i)).day}',
            calories: i == 0 ? base.selectedDateTotals.calories : (1750 + (i % 5) * 110),
            proteinG: i == 0 ? base.selectedDateTotals.proteinG : (88 + (i % 4) * 9),
            carbsG: 205,
            fatG: 62,
            targetCalories: 2200,
            mealsCount: i == 0 ? base.selectedDateLogs.length : (2 + (i % 2)),
            caloriesBurned: i.isEven ? 165 : 0,
            activeMinutes: i.isEven ? 30 : 0,
          ),
      ];
      final expandedWeights = [
        for (var i = (_days == 30 ? 6 : 3); i >= 0; i--)
          KalreWeightLog(
            dateKey:
                '${now.subtract(Duration(days: i * (_days == 30 ? 4 : 2))).month}/${now.subtract(Duration(days: i * (_days == 30 ? 4 : 2))).day}',
            weightKg: double.parse((72.4 + i * 0.25).toStringAsFixed(1)),
          ),
      ];
      state = AsyncData(
        KalreDashboardPayload(
          user: base.user,
          todayKey: base.todayKey,
          selectedDateKey: base.selectedDateKey,
          selectedDateTotals: base.selectedDateTotals,
          selectedDateProgress: base.selectedDateProgress,
          selectedDateLogs: base.selectedDateLogs,
          selectedDateActivities: base.selectedDateActivities,
          selectedDateActivityTotals: base.selectedDateActivityTotals,
          selectedDateInsight: base.selectedDateInsight,
          series: expandedSeries,
          weights: expandedWeights,
          streakDays: base.streakDays,
          unloggedMealPlanCount: base.unloggedMealPlanCount,
          unloggedActivityPlanCount: base.unloggedActivityPlanCount,
          isAdmin: base.isAdmin,
          accessExpiresAt: base.accessExpiresAt,
          aiQuota: base.aiQuota,
          isPreview: base.isPreview,
        ),
      );
      return;
    }
    await refresh();
  }

  KalreDashboardPayload _recomputeTotals(
    KalreDashboardPayload base,
    List<KalreFoodLog> logs,
  ) {
    var totals = KalreMacroTotals.empty;
    for (final log in logs) {
      totals = totals + log.totals;
    }
    final progress = KalreDateProgress(
      caloriesEaten: totals.calories,
      caloriesTarget: base.selectedDateProgress.caloriesTarget,
      caloriesRemaining: base.selectedDateProgress.caloriesTarget - totals.calories,
      proteinEatenG: totals.proteinG,
      proteinTargetG: base.selectedDateProgress.proteinTargetG,
      proteinRemainingG: base.selectedDateProgress.proteinTargetG - totals.proteinG,
    );
    return base.copyWith(
      selectedDateTotals: totals,
      selectedDateProgress: progress,
      selectedDateLogs: logs,
    );
  }

  KalreDashboardPayload _recomputeActivities(
    KalreDashboardPayload base,
    List<KalreActivityLog> activities,
  ) {
    var burned = 0.0;
    var duration = 0.0;
    for (final act in activities) {
      burned += act.caloriesBurned;
      duration += act.durationMin;
    }
    return base.copyWith(
      selectedDateActivities: activities,
      selectedDateActivityTotals: KalreActivityTotals(
        caloriesBurned: burned,
        durationMin: duration,
        sessionsCount: activities.length,
      ),
    );
  }

  KalreDashboardPayload _previewBase() {
    return state.asData?.value ??
        KalreDashboardPayload.preview(
          isId: ref.read(kalreSettingsProvider).locale.languageCode == 'id',
        );
  }

  Future<KalreFoodLog> quickLogMeal(String text, {String? mealType}) async {
    final trimmed = text.trim();
    final auth = ref.read(kalreAuthProvider);

    if (auth.status != KalreAuthStatus.authenticated) {
      final base = _previewBase();
      final now = DateTime.now();
      final previewLog = KalreFoodLog(
        id: 'preview_${now.microsecondsSinceEpoch}',
        dateKey: base.selectedDateKey,
        loggedAt: now.toIso8601String(),
        mealType: mealType ?? 'snack',
        items: [
          KalreFoodItem(
            name: trimmed,
            grams: 220,
            portionLabel: '1 portion',
            calories: 320,
            proteinG: 18,
            carbsG: 36,
            fatG: 11,
            fiberG: 3,
          ),
        ],
        totals: const KalreMacroTotals(
          calories: 320,
          proteinG: 18,
          carbsG: 36,
          fatG: 11,
          fiberG: 3,
        ),
      );
      state = AsyncData(
        _recomputeTotals(base, [previewLog, ...base.selectedDateLogs]),
      );
      return previewLog;
    }

    final saved = await ref.read(kalreApiClientProvider).quickLogMeal(
      trimmed,
      dateKey: _selectedDateKey,
      mealType: mealType,
    );
    await refresh();
    return saved;
  }

  Future<KalreActivityLog> quickLogActivity(String text) async {
    final trimmed = text.trim();
    final auth = ref.read(kalreAuthProvider);

    if (auth.status != KalreAuthStatus.authenticated) {
      final base = _previewBase();
      final now = DateTime.now();
      final previewAct = KalreActivityLog(
        id: 'preview_act_${now.microsecondsSinceEpoch}',
        dateKey: base.selectedDateKey,
        loggedAt: now.toIso8601String(),
        name: trimmed,
        durationMin: 30,
        intensity: 'moderate',
        caloriesBurned: 160,
      );
      state = AsyncData(
        _recomputeActivities(base, [previewAct, ...base.selectedDateActivities]),
      );
      return previewAct;
    }

    final saved = await ref.read(kalreApiClientProvider).quickLogActivity(
      trimmed,
      dateKey: _selectedDateKey,
    );
    await refresh();
    return saved;
  }

  Future<void> logWeight(double weightKg, {String? note}) async {
    final auth = ref.read(kalreAuthProvider);
    if (auth.status != KalreAuthStatus.authenticated) {
      final base = _previewBase();
      final entry = KalreWeightLog(
        dateKey: base.selectedDateKey,
        weightKg: weightKg,
        averageKg: weightKg,
      );
      final filtered = base.weights
          .where((w) => w.dateKey != base.selectedDateKey)
          .toList();
      state = AsyncData(base.copyWith(weights: [...filtered, entry]));
      return;
    }

    await ref.read(kalreApiClientProvider).logWeight(weightKg, note: note);
    await refresh();
  }

  Future<KalreBarcodeLookupResult> lookupBarcode(String code) async {
    final clean = code.trim();
    final auth = ref.read(kalreAuthProvider);
    if (auth.status != KalreAuthStatus.authenticated) {
      final isId = ref.read(kalreSettingsProvider).locale.languageCode == 'id';
      if (clean == '00000000') {
        return KalreBarcodeLookupResult(found: false, code: clean);
      }
      return KalreBarcodeLookupResult(
        found: true,
        code: clean,
        product: KalreBarcodeProduct(
          code: clean,
          name: isId ? 'Susu Protein Rendah Lemak' : 'Low-Fat Protein Milk',
          brand: 'Kalre Sample',
          servingSizeLabel: '250 ml',
          servingGrams: 250,
          perServing: const KalreMacroTotals(
            calories: 160,
            proteinG: 15,
            carbsG: 12,
            fatG: 5,
            fiberG: 0,
          ),
        ),
      );
    }
    return ref.read(kalreApiClientProvider).lookupBarcode(clean);
  }

  Future<KalreFoodLog> logBarcodeProduct(
    KalreBarcodeProduct product, {
    double servings = 1.0,
    String mealType = 'snack',
  }) async {
    final auth = ref.read(kalreAuthProvider);
    if (auth.status != KalreAuthStatus.authenticated) {
      final base = _previewBase();
      final now = DateTime.now();
      final totals = KalreMacroTotals(
        calories: product.perServing.calories * servings,
        proteinG: product.perServing.proteinG * servings,
        carbsG: product.perServing.carbsG * servings,
        fatG: product.perServing.fatG * servings,
        fiberG: product.perServing.fiberG * servings,
      );
      final log = KalreFoodLog(
        id: 'preview_bc_${now.microsecondsSinceEpoch}',
        dateKey: base.selectedDateKey,
        loggedAt: now.toIso8601String(),
        mealType: mealType,
        multiplier: servings,
        items: [
          KalreFoodItem(
            name: product.name,
            grams: (product.servingGrams ?? 100) * servings,
            portionLabel: product.servingSizeLabel,
            calories: totals.calories,
            proteinG: totals.proteinG,
            carbsG: totals.carbsG,
            fatG: totals.fatG,
            fiberG: totals.fiberG,
          ),
        ],
        totals: totals,
      );
      state = AsyncData(_recomputeTotals(base, [log, ...base.selectedDateLogs]));
      return log;
    }

    final saved = await ref.read(kalreApiClientProvider).logBarcode(
      code: product.code,
      servings: servings,
      mealType: mealType,
      dateKey: _selectedDateKey,
    );
    await refresh();
    return saved;
  }

  Future<void> scaleFoodLog(String id, double multiplier) async {
    final auth = ref.read(kalreAuthProvider);
    if (auth.status != KalreAuthStatus.authenticated) {
      final base = _previewBase();
      final nextLogs = base.selectedDateLogs.map((log) {
        if (log.id != id) return log;
        final factor = multiplier / (log.multiplier <= 0 ? 1.0 : log.multiplier);
        final nextTotals = KalreMacroTotals(
          calories: log.totals.calories * factor,
          proteinG: log.totals.proteinG * factor,
          carbsG: log.totals.carbsG * factor,
          fatG: log.totals.fatG * factor,
          fiberG: log.totals.fiberG * factor,
          sugarG: log.totals.sugarG == null ? null : log.totals.sugarG! * factor,
        );
        return log.copyWith(multiplier: multiplier, totals: nextTotals);
      }).toList(growable: false);
      state = AsyncData(_recomputeTotals(base, nextLogs));
      return;
    }

    await ref.read(kalreApiClientProvider).scaleFoodLog(id, multiplier);
    await refresh();
  }

  Future<void> updateFoodMealType(String id, String mealType) async {
    final auth = ref.read(kalreAuthProvider);
    if (auth.status != KalreAuthStatus.authenticated) {
      final base = _previewBase();
      final nextLogs = base.selectedDateLogs
          .map((log) => log.id == id ? log.copyWith(mealType: mealType) : log)
          .toList(growable: false);
      state = AsyncData(base.copyWith(selectedDateLogs: nextLogs));
      return;
    }

    await ref.read(kalreApiClientProvider).updateFoodMealType(id, mealType);
    await refresh();
  }

  Future<void> deleteFoodLog(String id) async {
    final auth = ref.read(kalreAuthProvider);
    if (auth.status != KalreAuthStatus.authenticated) {
      final base = _previewBase();
      final nextLogs = base.selectedDateLogs
          .where((log) => log.id != id)
          .toList(growable: false);
      state = AsyncData(_recomputeTotals(base, nextLogs));
      return;
    }

    await ref.read(kalreApiClientProvider).deleteFoodLog(id);
    await refresh();
  }

  Future<void> deleteActivityLog(String id) async {
    final auth = ref.read(kalreAuthProvider);
    if (auth.status != KalreAuthStatus.authenticated) {
      final base = _previewBase();
      final nextActs = base.selectedDateActivities
          .where((a) => a.id != id)
          .toList(growable: false);
      state = AsyncData(_recomputeActivities(base, nextActs));
      return;
    }

    await ref.read(kalreApiClientProvider).deleteActivityLog(id);
    await refresh();
  }

  Future<KalreMealCheckResult> checkMeal(String text) async {
    final base = state.asData?.value ??
        KalreDashboardPayload.preview(
          isId: ref.read(kalreSettingsProvider).locale.languageCode == 'id',
        );
    final auth = ref.read(kalreAuthProvider);
    if (auth.status != KalreAuthStatus.authenticated) {
      final estCalories = 480.0;
      final remaining = base.selectedDateProgress.caloriesRemaining;
      final after = remaining - estCalories;
      return KalreMealCheckResult(
        kind: 'meal',
        id: 'preview_chk_${DateTime.now().microsecondsSinceEpoch}',
        dateKey: base.selectedDateKey,
        revision: 1,
        items: [
          KalreFoodItem(
            name: text.trim(),
            grams: 300,
            calories: estCalories,
            proteinG: 32,
            carbsG: 48,
            fatG: 16,
            fiberG: 5,
          ),
        ],
        calories: estCalories,
        proteinG: 32,
        carbsG: 48,
        fatG: 16,
        fiberG: 5,
        fit: after >= 0 ? (after < 200 ? 'close' : 'within') : 'over',
        remainingCalories: remaining,
        afterCalories: after,
      );
    }

    return ref.read(kalreApiClientProvider).checkMeal(
      text,
      dateKey: _selectedDateKey ?? base.selectedDateKey,
    );
  }

  Future<KalreFoodLog> logCheckedMeal(
    KalreMealCheckResult result, {
    double portion = 1.0,
  }) async {
    final auth = ref.read(kalreAuthProvider);
    if (auth.status != KalreAuthStatus.authenticated || result.id == null) {
      final base = _previewBase();
      final now = DateTime.now();
      final factor = portion == 0.5 ? 0.5 : 1.0;
      final totals = KalreMacroTotals(
        calories: result.calories * factor,
        proteinG: result.proteinG * factor,
        carbsG: result.carbsG * factor,
        fatG: result.fatG * factor,
        fiberG: result.fiberG * factor,
      );
      final log = KalreFoodLog(
        id: 'preview_chk_log_${now.microsecondsSinceEpoch}',
        dateKey: base.selectedDateKey,
        loggedAt: now.toIso8601String(),
        mealType: 'lunch',
        multiplier: factor,
        items: [
          KalreFoodItem(
            name: result.displayName,
            grams: 300 * factor,
            calories: totals.calories,
            proteinG: totals.proteinG,
            carbsG: totals.carbsG,
            fatG: totals.fatG,
            fiberG: totals.fiberG,
          ),
        ],
        totals: totals,
      );
      state = AsyncData(_recomputeTotals(base, [log, ...base.selectedDateLogs]));
      return log;
    }

    final saved = await ref.read(kalreApiClientProvider).logCheckedMeal(
      id: result.id!,
      dateKey: result.dateKey ?? _selectedDateKey ?? '',
      revision: result.revision,
      portion: portion,
    );
    await refresh();
    return saved;
  }

  Future<KalreMealComparisonResult> compareMeals(List<String> labels) async {
    final clean = labels
        .map((e) => e.trim())
        .where((e) => e.isNotEmpty)
        .toList(growable: false);
    final base = _previewBase();
    final auth = ref.read(kalreAuthProvider);
    if (auth.status != KalreAuthStatus.authenticated) {
      final remaining = base.selectedDateProgress.caloriesRemaining;
      final ranked = <KalreComparisonChoiceResult>[];
      for (var i = 0; i < clean.length; i++) {
        final cal = 420.0 + (i * 150.0);
        final prot = 34.0 - (i * 6.0);
        ranked.add(
          KalreComparisonChoiceResult(
            label: clean[i],
            reason: i == 0
                ? 'Higher protein-to-calorie balance for your remaining budget.'
                : 'Slightly heavier on calories.',
            estimate: KalreMealCheckResult(
              kind: 'meal',
              id: 'preview_cmp_${i}_${DateTime.now().microsecondsSinceEpoch}',
              dateKey: base.selectedDateKey,
              items: [
                KalreFoodItem(
                  name: clean[i],
                  grams: 300,
                  calories: cal,
                  proteinG: prot,
                  carbsG: 44,
                  fatG: 14,
                  fiberG: 4,
                ),
              ],
              calories: cal,
              proteinG: prot,
              carbsG: 44,
              fatG: 14,
              fiberG: 4,
              fit: remaining - cal >= 0 ? 'within' : 'over',
              remainingCalories: remaining,
              afterCalories: remaining - cal,
            ),
          ),
        );
      }
      return KalreMealComparisonResult(
        dateKey: base.selectedDateKey,
        choices: ranked,
      );
    }

    return ref.read(kalreApiClientProvider).compareMeals(
      choices: [for (final l in clean) KalreComparisonChoiceInput(label: l)],
      requestId: 'fl_${DateTime.now().millisecondsSinceEpoch}',
      dateKey: _selectedDateKey ?? base.selectedDateKey,
    );
  }
}

final kalreDashboardProvider =
    AsyncNotifierProvider<KalreDashboardNotifier, KalreDashboardPayload>(
      KalreDashboardNotifier.new,
    );
