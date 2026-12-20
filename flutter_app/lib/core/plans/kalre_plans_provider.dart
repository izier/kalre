import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../api/kalre_api_client.dart';
import '../auth/kalre_auth_provider.dart';
import '../models/kalre_models.dart';
import '../settings/app_settings_provider.dart';

@immutable
class KalrePlansState {
  const KalrePlansState({
    this.mealPlan,
    this.activityPlan,
  });

  final KalreMealPlan? mealPlan;
  final KalreActivityPlan? activityPlan;

  KalrePlansState copyWith({
    KalreMealPlan? mealPlan,
    KalreActivityPlan? activityPlan,
  }) {
    return KalrePlansState(
      mealPlan: mealPlan ?? this.mealPlan,
      activityPlan: activityPlan ?? this.activityPlan,
    );
  }
}

class KalrePlansNotifier extends AsyncNotifier<KalrePlansState> {
  @override
  Future<KalrePlansState> build() async {
    final auth = ref.watch(kalreAuthProvider);
    final isId =
        ref.watch(kalreSettingsProvider.select((s) => s.locale.languageCode)) ==
        'id';

    if (auth.status != KalreAuthStatus.authenticated) {
      return KalrePlansState(
        mealPlan: KalreMealPlan.preview(isId: isId, period: 'daily'),
        activityPlan: KalreActivityPlan.preview(isId: isId),
      );
    }

    final api = ref.read(kalreApiClientProvider);
    final results = await Future.wait([
      api.getMealPlan(),
      api.getActivityPlan(),
    ]);
    return KalrePlansState(
      mealPlan: results[0] as KalreMealPlan?,
      activityPlan: results[1] as KalreActivityPlan?,
    );
  }

  Future<void> refresh() async {
    final auth = ref.read(kalreAuthProvider);
    if (auth.status != KalreAuthStatus.authenticated) return;
    state = const AsyncLoading();
    state = await AsyncValue.guard(() async {
      final api = ref.read(kalreApiClientProvider);
      final results = await Future.wait([
        api.getMealPlan(),
        api.getActivityPlan(),
      ]);
      return KalrePlansState(
        mealPlan: results[0] as KalreMealPlan?,
        activityPlan: results[1] as KalreActivityPlan?,
      );
    });
  }

  Future<void> generateMealPlan({String period = 'daily'}) async {
    final auth = ref.read(kalreAuthProvider);
    final isId = ref.read(kalreSettingsProvider).locale.languageCode == 'id';
    final current = state.asData?.value ?? const KalrePlansState();

    if (auth.status != KalreAuthStatus.authenticated) {
      state = AsyncData(
        current.copyWith(
          mealPlan: KalreMealPlan.preview(isId: isId, period: period),
        ),
      );
      return;
    }

    final plan = await ref
        .read(kalreApiClientProvider)
        .generateMealPlan(period: period);
    state = AsyncData(current.copyWith(mealPlan: plan));
  }

  Future<void> regenerateMealPlanDay(int dayIndex) async {
    final auth = ref.read(kalreAuthProvider);
    final current = state.asData?.value;
    final plan = current?.mealPlan;
    if (plan == null || dayIndex < 0 || dayIndex >= plan.days.length) return;

    if (auth.status != KalreAuthStatus.authenticated) {
      final isId = ref.read(kalreSettingsProvider).locale.languageCode == 'id';
      final day = plan.days[dayIndex];
      final swapped = KalreMealPlanDay(
        dayLabel: day.dayLabel,
        revision: day.revision + 1,
        totalCalories: 1680,
        meals: [
          KalreMealPlanItem(
            mealType: 'breakfast',
            title: isId ? 'Smoothie pisang & selai kacang' : 'Banana peanut smoothie',
            description: isId ? 'Susu rendah lemak, pisang, oat.' : 'Low-fat milk, banana, oats.',
            calories: 390,
            proteinG: 21,
            carbsG: 48,
            fatG: 12,
          ),
          KalreMealPlanItem(
            mealType: 'lunch',
            title: isId ? 'Gado-gado telur rebus' : 'Egg & tofu vegetable salad',
            description: isId ? 'Saus kacang ringan & lontong porsi kecil.' : 'Light peanut dressing & mixed vegetables.',
            calories: 560,
            proteinG: 28,
            carbsG: 52,
            fatG: 24,
          ),
          KalreMealPlanItem(
            mealType: 'dinner',
            title: isId ? 'Dada ayam tumis jamur & nasi' : 'Chicken mushroom stir-fry',
            description: isId ? 'Rendah minyak, tinggi protein.' : 'Light oil, high protein.',
            calories: 540,
            proteinG: 42,
            carbsG: 52,
            fatG: 16,
          ),
          KalreMealPlanItem(
            mealType: 'snack',
            title: isId ? 'Apel & segenggam almond' : 'Apple & handful of almonds',
            description: isId ? 'Camilan serat & lemak sehat.' : 'Fiber and healthy fats.',
            calories: 190,
            proteinG: 6,
            carbsG: 22,
            fatG: 10,
          ),
        ],
      );
      final days = [...plan.days]..[dayIndex] = swapped;
      state = AsyncData(
        current!.copyWith(
          mealPlan: KalreMealPlan(
            id: plan.id,
            period: plan.period,
            startDateKey: plan.startDateKey,
            createdAt: plan.createdAt,
            days: days,
            summaryNote: plan.summaryNote,
            targetCaloriesSnapshot: plan.targetCaloriesSnapshot,
          ),
        ),
      );
      return;
    }

    await ref.read(kalreApiClientProvider).regenerateMealPlanDay(
          planId: plan.id,
          dayIndex: dayIndex,
          revision: plan.days[dayIndex].revision,
        );
    await refresh();
  }

  Future<void> generateActivityPlan() async {
    final auth = ref.read(kalreAuthProvider);
    final isId = ref.read(kalreSettingsProvider).locale.languageCode == 'id';
    final current = state.asData?.value ?? const KalrePlansState();

    if (auth.status != KalreAuthStatus.authenticated) {
      state = AsyncData(
        current.copyWith(activityPlan: KalreActivityPlan.preview(isId: isId)),
      );
      return;
    }

    final plan = await ref.read(kalreApiClientProvider).generateActivityPlan();
    state = AsyncData(current.copyWith(activityPlan: plan));
  }

  Future<void> regenerateActivityPlanDay(int dayIndex) async {
    final auth = ref.read(kalreAuthProvider);
    final current = state.asData?.value;
    final plan = current?.activityPlan;
    if (plan == null || dayIndex < 0 || dayIndex >= plan.days.length) return;

    if (auth.status != KalreAuthStatus.authenticated) {
      final isId = ref.read(kalreSettingsProvider).locale.languageCode == 'id';
      final day = plan.days[dayIndex];
      final swapped = KalreActivityPlanDay(
        dayLabel: day.dayLabel,
        revision: day.revision + 1,
        isRestDay: false,
        totalDurationMin: 25,
        totalCalories: 185,
        activities: [
          KalreActivityPlanItem(
            title: isId ? 'Bersepeda santai' : 'Light cycling',
            category: 'cardio',
            durationMin: 25,
            intensity: 'moderate',
            estimatedCalories: 185,
            description: isId
                ? 'Tempo sedang untuk pemulihan aktif.'
                : 'Moderate cadence for active recovery.',
          ),
        ],
      );
      final days = [...plan.days]..[dayIndex] = swapped;
      state = AsyncData(
        current!.copyWith(
          activityPlan: KalreActivityPlan(
            id: plan.id,
            createdAt: plan.createdAt,
            days: days,
            startDateKey: plan.startDateKey,
            summaryNote: plan.summaryNote,
          ),
        ),
      );
      return;
    }

    await ref.read(kalreApiClientProvider).regenerateActivityPlanDay(
          planId: plan.id,
          dayIndex: dayIndex,
          revision: plan.days[dayIndex].revision,
        );
    await refresh();
  }
}

final kalrePlansProvider =
    AsyncNotifierProvider<KalrePlansNotifier, KalrePlansState>(
      KalrePlansNotifier.new,
    );
