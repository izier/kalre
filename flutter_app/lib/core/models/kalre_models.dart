import 'package:flutter/foundation.dart';

double _num(dynamic value, [double fallback = 0]) {
  if (value is num) return value.toDouble();
  if (value is String) return double.tryParse(value) ?? fallback;
  return fallback;
}

double? _nullableNum(dynamic value) {
  if (value == null) return null;
  if (value is num) return value.toDouble();
  if (value is String) return double.tryParse(value);
  return null;
}

int _int(dynamic value, [int fallback = 0]) {
  if (value is int) return value;
  if (value is num) return value.round();
  if (value is String) return int.tryParse(value) ?? fallback;
  return fallback;
}

Map<String, dynamic> _map(dynamic value) {
  if (value is Map<String, dynamic>) return value;
  if (value is Map) {
    return value.map((k, v) => MapEntry(k.toString(), v));
  }
  return const {};
}

List<Map<String, dynamic>> _mapList(dynamic value) {
  if (value is! List) return const [];
  return value.map(_map).toList(growable: false);
}

List<String> _stringList(dynamic value) {
  if (value is! List) return const [];
  return value.map((e) => e.toString()).toList(growable: false);
}

class KalreApiException implements Exception {
  const KalreApiException({
    required this.message,
    this.statusCode,
    this.code,
    this.reason,
  });

  final String message;
  final int? statusCode;
  final String? code;
  final String? reason;

  @override
  String toString() =>
      'KalreApiException(statusCode: $statusCode, code: $code, reason: $reason, message: $message)';
}

@immutable
class KalreMacroTotals {
  const KalreMacroTotals({
    required this.calories,
    required this.proteinG,
    required this.carbsG,
    required this.fatG,
    required this.fiberG,
    this.sugarG,
  });

  factory KalreMacroTotals.fromJson(Map<String, dynamic> json) {
    return KalreMacroTotals(
      calories: _num(json['calories']),
      proteinG: _num(json['proteinG']),
      carbsG: _num(json['carbsG']),
      fatG: _num(json['fatG']),
      fiberG: _num(json['fiberG']),
      sugarG: _nullableNum(json['sugarG']),
    );
  }

  static const empty = KalreMacroTotals(
    calories: 0,
    proteinG: 0,
    carbsG: 0,
    fatG: 0,
    fiberG: 0,
  );

  final double calories;
  final double proteinG;
  final double carbsG;
  final double fatG;
  final double fiberG;
  final double? sugarG;

  KalreMacroTotals operator +(KalreMacroTotals other) {
    return KalreMacroTotals(
      calories: calories + other.calories,
      proteinG: proteinG + other.proteinG,
      carbsG: carbsG + other.carbsG,
      fatG: fatG + other.fatG,
      fiberG: fiberG + other.fiberG,
      sugarG: (sugarG == null && other.sugarG == null)
          ? null
          : (sugarG ?? 0) + (other.sugarG ?? 0),
    );
  }
}

@immutable
class KalreFoodItem {
  const KalreFoodItem({
    required this.name,
    required this.grams,
    this.portionLabel,
    required this.calories,
    required this.proteinG,
    required this.carbsG,
    required this.fatG,
    required this.fiberG,
  });

  factory KalreFoodItem.fromJson(Map<String, dynamic> json) {
    return KalreFoodItem(
      name: json['name']?.toString() ?? '',
      grams: _num(json['grams']),
      portionLabel: json['portionLabel']?.toString(),
      calories: _num(json['calories']),
      proteinG: _num(json['proteinG']),
      carbsG: _num(json['carbsG']),
      fatG: _num(json['fatG']),
      fiberG: _num(json['fiberG']),
    );
  }

  final String name;
  final double grams;
  final String? portionLabel;
  final double calories;
  final double proteinG;
  final double carbsG;
  final double fatG;
  final double fiberG;
}

@immutable
class KalreFoodLog {
  const KalreFoodLog({
    required this.id,
    required this.dateKey,
    required this.loggedAt,
    required this.mealType,
    required this.items,
    required this.totals,
    this.multiplier = 1.0,
    this.paidIdr,
    this.aiNote,
  });

  factory KalreFoodLog.fromJson(Map<String, dynamic> json) {
    return KalreFoodLog(
      id: json['id']?.toString() ?? '',
      dateKey: json['dateKey']?.toString() ?? '',
      loggedAt: json['loggedAt']?.toString() ?? '',
      mealType: json['mealType']?.toString() ?? 'snack',
      items: _mapList(json['items']).map(KalreFoodItem.fromJson).toList(),
      totals: KalreMacroTotals.fromJson(_map(json['totals'])),
      multiplier: _num(json['multiplier'], 1.0),
      paidIdr: _nullableNum(json['paidIdr']),
      aiNote: json['aiNote']?.toString(),
    );
  }

  final String id;
  final String dateKey;
  final String loggedAt;
  final String mealType;
  final List<KalreFoodItem> items;
  final KalreMacroTotals totals;
  final double multiplier;
  final double? paidIdr;
  final String? aiNote;

  String get displayTitle {
    if (items.isEmpty) return mealType;
    if (items.length == 1) return items.first.name;
    return items.map((e) => e.name).where((n) => n.isNotEmpty).join(', ');
  }

  KalreFoodLog copyWith({
    String? mealType,
    List<KalreFoodItem>? items,
    KalreMacroTotals? totals,
    double? multiplier,
  }) {
    return KalreFoodLog(
      id: id,
      dateKey: dateKey,
      loggedAt: loggedAt,
      mealType: mealType ?? this.mealType,
      items: items ?? this.items,
      totals: totals ?? this.totals,
      multiplier: multiplier ?? this.multiplier,
      paidIdr: paidIdr,
      aiNote: aiNote,
    );
  }
}

@immutable
class KalreActivityLog {
  const KalreActivityLog({
    required this.id,
    required this.dateKey,
    required this.loggedAt,
    required this.name,
    required this.durationMin,
    this.intensity,
    required this.caloriesBurned,
    this.aiNote,
  });

  factory KalreActivityLog.fromJson(Map<String, dynamic> json) {
    return KalreActivityLog(
      id: json['id']?.toString() ?? '',
      dateKey: json['dateKey']?.toString() ?? '',
      loggedAt: json['loggedAt']?.toString() ?? '',
      name: json['name']?.toString() ?? '',
      durationMin: _num(json['durationMin']),
      intensity: json['intensity']?.toString(),
      caloriesBurned: _num(json['caloriesBurned']),
      aiNote: json['aiNote']?.toString(),
    );
  }

  final String id;
  final String dateKey;
  final String loggedAt;
  final String name;
  final double durationMin;
  final String? intensity;
  final double caloriesBurned;
  final String? aiNote;
}

@immutable
class KalreActivityTotals {
  const KalreActivityTotals({
    required this.caloriesBurned,
    required this.durationMin,
    required this.sessionsCount,
  });

  factory KalreActivityTotals.fromJson(Map<String, dynamic> json) {
    return KalreActivityTotals(
      caloriesBurned: _num(json['caloriesBurned']),
      durationMin: _num(json['durationMin']),
      sessionsCount: _int(json['sessionsCount']),
    );
  }

  static const empty = KalreActivityTotals(
    caloriesBurned: 0,
    durationMin: 0,
    sessionsCount: 0,
  );

  final double caloriesBurned;
  final double durationMin;
  final int sessionsCount;
}

@immutable
class KalreDailyAggregation {
  const KalreDailyAggregation({
    required this.dateKey,
    required this.calories,
    required this.proteinG,
    required this.carbsG,
    required this.fatG,
    required this.targetCalories,
    required this.mealsCount,
    required this.caloriesBurned,
    required this.activeMinutes,
  });

  factory KalreDailyAggregation.fromJson(Map<String, dynamic> json) {
    return KalreDailyAggregation(
      dateKey: json['dateKey']?.toString() ?? '',
      calories: _num(json['calories']),
      proteinG: _num(json['proteinG']),
      carbsG: _num(json['carbsG']),
      fatG: _num(json['fatG']),
      targetCalories: _num(json['targetCalories']),
      mealsCount: _int(json['mealsCount']),
      caloriesBurned: _num(json['caloriesBurned']),
      activeMinutes: _num(json['activeMinutes']),
    );
  }

  final String dateKey;
  final double calories;
  final double proteinG;
  final double carbsG;
  final double fatG;
  final double targetCalories;
  final int mealsCount;
  final double caloriesBurned;
  final double activeMinutes;
}

@immutable
class KalreWeightLog {
  const KalreWeightLog({
    required this.dateKey,
    required this.weightKg,
    this.averageKg,
  });

  factory KalreWeightLog.fromJson(Map<String, dynamic> json) {
    return KalreWeightLog(
      dateKey: json['dateKey']?.toString() ?? '',
      weightKg: _num(json['weightKg']),
      averageKg: _nullableNum(json['averageKg']),
    );
  }

  final String dateKey;
  final double weightKg;
  final double? averageKg;
}

@immutable
class KalreUserTargets {
  const KalreUserTargets({
    this.method,
    required this.tdee,
    required this.calories,
    required this.proteinG,
    required this.carbsG,
    required this.fatG,
    required this.fiberG,
  });

  factory KalreUserTargets.fromJson(Map<String, dynamic> json) {
    return KalreUserTargets(
      method: json['method']?.toString(),
      tdee: _num(json['tdee']),
      calories: _num(json['calories']),
      proteinG: _num(json['proteinG']),
      carbsG: _num(json['carbsG']),
      fatG: _num(json['fatG']),
      fiberG: _num(json['fiberG']),
    );
  }

  final String? method;
  final double tdee;
  final double calories;
  final double proteinG;
  final double carbsG;
  final double fatG;
  final double fiberG;
}

@immutable
class KalreUserProfile {
  const KalreUserProfile({
    required this.telegramId,
    this.firstName,
    required this.language,
    this.goal,
    this.goalPace,
    this.weightKg,
    this.targetWeightKg,
    required this.onboardingStep,
    this.timezone,
    this.unverifiedEmail = false,
    this.targets,
  });

  factory KalreUserProfile.fromJson(Map<String, dynamic> json) {
    final targetsRaw = json['targets'];
    return KalreUserProfile(
      telegramId: json['telegramId']?.toString() ?? '',
      firstName: json['firstName']?.toString(),
      language: json['language']?.toString() == 'en' ? 'en' : 'id',
      goal: json['goal']?.toString(),
      goalPace: json['goalPace']?.toString(),
      weightKg: _nullableNum(json['weightKg']),
      targetWeightKg: _nullableNum(json['targetWeightKg']),
      onboardingStep: json['onboardingStep']?.toString() ?? 'complete',
      timezone: json['timezone']?.toString(),
      unverifiedEmail: json['unverifiedEmail'] == true,
      targets: targetsRaw is Map
          ? KalreUserTargets.fromJson(_map(targetsRaw))
          : null,
    );
  }

  final String telegramId;
  final String? firstName;
  final String language;
  final String? goal;
  final String? goalPace;
  final double? weightKg;
  final double? targetWeightKg;
  final String onboardingStep;
  final String? timezone;
  final bool unverifiedEmail;
  final KalreUserTargets? targets;
}

@immutable
class KalreDateProgress {
  const KalreDateProgress({
    required this.caloriesEaten,
    required this.caloriesTarget,
    required this.caloriesRemaining,
    required this.proteinEatenG,
    required this.proteinTargetG,
    required this.proteinRemainingG,
  });

  factory KalreDateProgress.fromJson(Map<String, dynamic> json) {
    return KalreDateProgress(
      caloriesEaten: _num(json['caloriesEaten']),
      caloriesTarget: _num(json['caloriesTarget']),
      caloriesRemaining: _num(json['caloriesRemaining']),
      proteinEatenG: _num(json['proteinEatenG']),
      proteinTargetG: _num(json['proteinTargetG']),
      proteinRemainingG: _num(json['proteinRemainingG']),
    );
  }

  final double caloriesEaten;
  final double caloriesTarget;
  final double caloriesRemaining;
  final double proteinEatenG;
  final double proteinTargetG;
  final double proteinRemainingG;
}

@immutable
class KalreDailyInsight {
  const KalreDailyInsight({
    required this.headline,
    required this.feedback,
    required this.suggestions,
    this.dateKey,
  });

  factory KalreDailyInsight.fromJson(Map<String, dynamic> json) {
    return KalreDailyInsight(
      headline: json['headline']?.toString() ?? '',
      feedback: json['feedback']?.toString() ?? '',
      suggestions: _stringList(json['suggestions']),
      dateKey: json['dateKey']?.toString(),
    );
  }

  final String headline;
  final String feedback;
  final List<String> suggestions;
  final String? dateKey;
}

@immutable
class KalreAiQuota {
  const KalreAiQuota({
    required this.used,
    required this.limit,
    required this.remaining,
    this.resetAt,
  });

  factory KalreAiQuota.fromJson(Map<String, dynamic> json) {
    final limit = _int(json['limit']);
    final used = _int(json['used']);
    final remaining = json['remaining'] != null
        ? _int(json['remaining'])
        : (limit - used).clamp(0, limit);
    return KalreAiQuota(
      used: used,
      limit: limit,
      remaining: remaining,
      resetAt: json['resetAt']?.toString(),
    );
  }

  final int used;
  final int limit;
  final int remaining;
  final String? resetAt;
}

@immutable
class KalreAccountSummary {
  const KalreAccountSummary({
    required this.id,
    this.email,
    this.firstName,
    required this.language,
    this.goal,
    this.accessExpiresAt,
    this.unverifiedEmail = false,
    this.isAdmin = false,
  });

  factory KalreAccountSummary.fromJson(Map<String, dynamic> json) {
    return KalreAccountSummary(
      id: (json['telegramId'] ?? json['id'] ?? '').toString(),
      email: json['email']?.toString(),
      firstName: json['firstName']?.toString(),
      language: json['language']?.toString() == 'en' ? 'en' : 'id',
      goal: json['goal']?.toString(),
      accessExpiresAt: json['accessExpiresAt']?.toString(),
      unverifiedEmail: json['unverifiedEmail'] == true,
      isAdmin: json['isAdmin'] == true,
    );
  }

  final String id;
  final String? email;
  final String? firstName;
  final String language;
  final String? goal;
  final String? accessExpiresAt;
  final bool unverifiedEmail;
  final bool isAdmin;
}

@immutable
class KalreDashboardPayload {
  const KalreDashboardPayload({
    required this.user,
    required this.todayKey,
    required this.selectedDateKey,
    required this.selectedDateTotals,
    required this.selectedDateProgress,
    required this.selectedDateLogs,
    required this.selectedDateActivities,
    required this.selectedDateActivityTotals,
    this.selectedDateInsight,
    required this.series,
    required this.weights,
    required this.streakDays,
    this.unloggedMealPlanCount = 0,
    this.unloggedActivityPlanCount = 0,
    this.isAdmin = false,
    this.accessExpiresAt,
    this.aiQuota,
    this.isPreview = false,
  });

  factory KalreDashboardPayload.fromJson(Map<String, dynamic> json) {
    final unlogged = _map(json['unloggedPlanCounts']);
    final insightRaw = json['selectedDateInsight'];
    final quotaRaw = json['aiQuota'];
    return KalreDashboardPayload(
      user: KalreUserProfile.fromJson(_map(json['user'])),
      todayKey: json['todayKey']?.toString() ?? '',
      selectedDateKey:
          json['selectedDateKey']?.toString() ?? json['todayKey']?.toString() ?? '',
      selectedDateTotals: KalreMacroTotals.fromJson(
        _map(json['selectedDateTotals']),
      ),
      selectedDateProgress: KalreDateProgress.fromJson(
        _map(json['selectedDateProgress']),
      ),
      selectedDateLogs: _mapList(
        json['selectedDateLogs'],
      ).map(KalreFoodLog.fromJson).toList(growable: false),
      selectedDateActivities: _mapList(
        json['selectedDateActivities'],
      ).map(KalreActivityLog.fromJson).toList(growable: false),
      selectedDateActivityTotals: KalreActivityTotals.fromJson(
        _map(json['selectedDateActivityTotals']),
      ),
      selectedDateInsight: insightRaw is Map
          ? KalreDailyInsight.fromJson(_map(insightRaw))
          : null,
      series: _mapList(
        json['series'],
      ).map(KalreDailyAggregation.fromJson).toList(growable: false),
      weights: _mapList(
        json['weights'],
      ).map(KalreWeightLog.fromJson).toList(growable: false),
      streakDays: _int(json['streakDays']),
      unloggedMealPlanCount: _int(unlogged['meal']),
      unloggedActivityPlanCount: _int(unlogged['activity']),
      isAdmin: json['isAdmin'] == true,
      accessExpiresAt: json['accessExpiresAt']?.toString(),
      aiQuota: quotaRaw is Map ? KalreAiQuota.fromJson(_map(quotaRaw)) : null,
    );
  }

  factory KalreDashboardPayload.preview({required bool isId}) {
    final now = DateTime.now();
    final today =
        '${now.year.toString().padLeft(4, '0')}-${now.month.toString().padLeft(2, '0')}-${now.day.toString().padLeft(2, '0')}';
    final logs = [
      KalreFoodLog(
        id: 'preview_1',
        dateKey: today,
        loggedAt: now.toIso8601String(),
        mealType: 'lunch',
        items: [
          KalreFoodItem(
            name: isId ? 'Nasi ayam bakar' : 'Grilled chicken rice',
            grams: 340,
            portionLabel: isId ? '1 piring' : '1 plate',
            calories: 560,
            proteinG: 36,
            carbsG: 62,
            fatG: 16,
            fiberG: 4,
          ),
        ],
        totals: const KalreMacroTotals(
          calories: 560,
          proteinG: 36,
          carbsG: 62,
          fatG: 16,
          fiberG: 4,
        ),
      ),
      KalreFoodLog(
        id: 'preview_2',
        dateKey: today,
        loggedAt: now.toIso8601String(),
        mealType: 'breakfast',
        items: [
          KalreFoodItem(
            name: isId ? 'Telur rebus & roti gandum' : 'Boiled eggs & wheat toast',
            grams: 180,
            portionLabel: isId ? '1 porsi' : '1 serving',
            calories: 310,
            proteinG: 18,
            carbsG: 28,
            fatG: 12,
            fiberG: 5,
          ),
        ],
        totals: const KalreMacroTotals(
          calories: 310,
          proteinG: 18,
          carbsG: 28,
          fatG: 12,
          fiberG: 5,
        ),
      ),
    ];

    return KalreDashboardPayload(
      user: KalreUserProfile(
        telegramId: 'preview',
        firstName: isId ? 'Pratinjau' : 'Preview',
        language: isId ? 'id' : 'en',
        goal: 'lose',
        goalPace: 'steady',
        weightKg: 72.4,
        targetWeightKg: 67.0,
        onboardingStep: 'complete',
        timezone: 'Asia/Jakarta',
        targets: const KalreUserTargets(
          method: 'eer-2023',
          tdee: 2450,
          calories: 2200,
          proteinG: 118,
          carbsG: 245,
          fatG: 68,
          fiberG: 30,
        ),
      ),
      todayKey: today,
      selectedDateKey: today,
      selectedDateTotals: const KalreMacroTotals(
        calories: 870,
        proteinG: 54,
        carbsG: 90,
        fatG: 28,
        fiberG: 9,
      ),
      selectedDateProgress: const KalreDateProgress(
        caloriesEaten: 870,
        caloriesTarget: 2200,
        caloriesRemaining: 1330,
        proteinEatenG: 54,
        proteinTargetG: 118,
        proteinRemainingG: 64,
      ),
      selectedDateLogs: logs,
      selectedDateActivities: [
        KalreActivityLog(
          id: 'preview_act_1',
          dateKey: today,
          loggedAt: now.toIso8601String(),
          name: isId ? 'Jalan cepat sore' : 'Evening brisk walk',
          durationMin: 30,
          intensity: 'moderate',
          caloriesBurned: 165,
        ),
      ],
      selectedDateActivityTotals: const KalreActivityTotals(
        caloriesBurned: 165,
        durationMin: 30,
        sessionsCount: 1,
      ),
      selectedDateInsight: KalreDailyInsight(
        headline: isId ? 'Jalur protein bagus' : 'Solid protein pace',
        feedback: isId
            ? 'Tambah sekitar 30g protein saat makan malam agar target harian tercapai.'
            : 'Aim for ~30g more protein at dinner to stay right on target.',
        suggestions: [
          isId ? 'Ikan bakar / dada ayam' : 'Grilled fish / chicken breast',
          isId ? 'Tahu & tempe tumis' : 'Stir-fried tofu & tempeh',
        ],
        dateKey: today,
      ),
      series: [
        for (var i = 6; i >= 0; i--)
          KalreDailyAggregation(
            dateKey:
                '${now.subtract(Duration(days: i)).month}/${now.subtract(Duration(days: i)).day}',
            calories: i == 0 ? 870 : (1850 + (i % 3) * 140),
            proteinG: i == 0 ? 54 : (92 + (i % 3) * 10),
            carbsG: 210,
            fatG: 62,
            targetCalories: 2200,
            mealsCount: i == 0 ? 2 : 3,
            caloriesBurned: i.isEven ? 165 : 0,
            activeMinutes: i.isEven ? 30 : 0,
          ),
      ],
      weights: [
        KalreWeightLog(
          dateKey: today,
          weightKg: 72.4,
          averageKg: 72.6,
        ),
      ],
      streakDays: 5,
      unloggedMealPlanCount: 2,
      unloggedActivityPlanCount: 1,
      aiQuota: const KalreAiQuota(used: 3, limit: 15, remaining: 12),
      isPreview: true,
    );
  }

  final KalreUserProfile user;
  final String todayKey;
  final String selectedDateKey;
  final KalreMacroTotals selectedDateTotals;
  final KalreDateProgress selectedDateProgress;
  final List<KalreFoodLog> selectedDateLogs;
  final List<KalreActivityLog> selectedDateActivities;
  final KalreActivityTotals selectedDateActivityTotals;
  final KalreDailyInsight? selectedDateInsight;
  final List<KalreDailyAggregation> series;
  final List<KalreWeightLog> weights;
  final int streakDays;
  final int unloggedMealPlanCount;
  final int unloggedActivityPlanCount;
  final bool isAdmin;
  final String? accessExpiresAt;
  final KalreAiQuota? aiQuota;
  final bool isPreview;

  KalreDashboardPayload copyWith({
    String? selectedDateKey,
    KalreMacroTotals? selectedDateTotals,
    KalreDateProgress? selectedDateProgress,
    List<KalreFoodLog>? selectedDateLogs,
    List<KalreActivityLog>? selectedDateActivities,
    KalreActivityTotals? selectedDateActivityTotals,
    List<KalreWeightLog>? weights,
  }) {
    return KalreDashboardPayload(
      user: user,
      todayKey: todayKey,
      selectedDateKey: selectedDateKey ?? this.selectedDateKey,
      selectedDateTotals: selectedDateTotals ?? this.selectedDateTotals,
      selectedDateProgress: selectedDateProgress ?? this.selectedDateProgress,
      selectedDateLogs: selectedDateLogs ?? this.selectedDateLogs,
      selectedDateActivities:
          selectedDateActivities ?? this.selectedDateActivities,
      selectedDateActivityTotals:
          selectedDateActivityTotals ?? this.selectedDateActivityTotals,
      selectedDateInsight: selectedDateInsight,
      series: series,
      weights: weights ?? this.weights,
      streakDays: streakDays,
      unloggedMealPlanCount: unloggedMealPlanCount,
      unloggedActivityPlanCount: unloggedActivityPlanCount,
      isAdmin: isAdmin,
      accessExpiresAt: accessExpiresAt,
      aiQuota: aiQuota,
      isPreview: isPreview,
    );
  }
}

@immutable
class KalreBarcodeProduct {
  const KalreBarcodeProduct({
    required this.code,
    required this.name,
    this.brand,
    this.servingSizeLabel,
    this.servingGrams,
    required this.perServing,
  });

  factory KalreBarcodeProduct.fromJson(Map<String, dynamic> json) {
    final nutrition = _map(json['perServing'] ?? json['nutrition'] ?? json['totals'] ?? json);
    return KalreBarcodeProduct(
      code: json['code']?.toString() ?? '',
      name: (json['name'] ?? json['productName'] ?? 'Packaged product').toString(),
      brand: json['brand']?.toString(),
      servingSizeLabel: (json['servingLabel'] ?? json['servingSize'] ?? json['servingSizeLabel'])?.toString(),
      servingGrams: _nullableNum(json['servingGrams']),
      perServing: KalreMacroTotals.fromJson(nutrition),
    );
  }

  final String code;
  final String name;
  final String? brand;
  final String? servingSizeLabel;
  final double? servingGrams;
  final KalreMacroTotals perServing;
}

@immutable
class KalreBarcodeLookupResult {
  const KalreBarcodeLookupResult({
    required this.found,
    required this.code,
    this.product,
  });

  factory KalreBarcodeLookupResult.fromJson(
    String fallbackCode,
    Map<String, dynamic> json,
  ) {
    final found = json['found'] == true;
    final productRaw = json['product'];
    return KalreBarcodeLookupResult(
      found: found && productRaw is Map,
      code: json['code']?.toString() ?? fallbackCode,
      product: productRaw is Map
          ? KalreBarcodeProduct.fromJson(_map(productRaw))
          : null,
    );
  }

  final bool found;
  final String code;
  final KalreBarcodeProduct? product;
}

@immutable
class KalreMealCheckResult {
  const KalreMealCheckResult({
    required this.kind,
    this.id,
    this.dateKey,
    this.revision = 0,
    this.items = const [],
    this.options = const [],
    this.calories = 0,
    this.proteinG = 0,
    this.carbsG = 0,
    this.fatG = 0,
    this.fiberG = 0,
    this.fit,
    this.remainingCalories = 0,
    this.afterCalories = 0,
    this.aiNote,
  });

  factory KalreMealCheckResult.fromJson(Map<String, dynamic> json) {
    return KalreMealCheckResult(
      kind: json['kind']?.toString() == 'menu' ? 'menu' : 'meal',
      id: json['id']?.toString(),
      dateKey: json['dateKey']?.toString(),
      revision: _int(json['revision']),
      items: _mapList(json['items']).map(KalreFoodItem.fromJson).toList(),
      options: _stringList(json['options']),
      calories: _num(json['calories']),
      proteinG: _num(json['proteinG']),
      carbsG: _num(json['carbsG']),
      fatG: _num(json['fatG']),
      fiberG: _num(json['fiberG']),
      fit: json['fit']?.toString(),
      remainingCalories: _num(json['remainingCalories']),
      afterCalories: _num(json['afterCalories']),
      aiNote: json['aiNote']?.toString(),
    );
  }

  final String kind;
  final String? id;
  final String? dateKey;
  final int revision;
  final List<KalreFoodItem> items;
  final List<String> options;
  final double calories;
  final double proteinG;
  final double carbsG;
  final double fatG;
  final double fiberG;
  final String? fit;
  final double remainingCalories;
  final double afterCalories;
  final String? aiNote;

  String get displayName {
    if (items.isEmpty) return 'Checked meal';
    return items.map((e) => e.name).where((n) => n.isNotEmpty).join(', ');
  }
}

@immutable
class KalreComparisonChoiceInput {
  const KalreComparisonChoiceInput({
    required this.label,
    this.priceIdr,
  });

  final String label;
  final double? priceIdr;

  Map<String, dynamic> toJson() => {
    'label': label.trim(),
    'priceIdr': priceIdr,
  };
}

@immutable
class KalreComparisonChoiceResult {
  const KalreComparisonChoiceResult({
    required this.label,
    this.priceIdr,
    this.reason,
    this.estimate,
  });

  factory KalreComparisonChoiceResult.fromJson(Map<String, dynamic> json) {
    final estRaw = json['estimate'];
    return KalreComparisonChoiceResult(
      label: json['label']?.toString() ?? '',
      priceIdr: _nullableNum(json['priceIdr']),
      reason: json['reason']?.toString(),
      estimate: estRaw is Map ? KalreMealCheckResult.fromJson(_map(estRaw)) : null,
    );
  }

  final String label;
  final double? priceIdr;
  final String? reason;
  final KalreMealCheckResult? estimate;
}

@immutable
class KalreMealComparisonResult {
  const KalreMealComparisonResult({
    required this.dateKey,
    this.coachSummary,
    required this.choices,
  });

  factory KalreMealComparisonResult.fromJson(Map<String, dynamic> json) {
    return KalreMealComparisonResult(
      dateKey: json['dateKey']?.toString() ?? '',
      coachSummary: json['coachSummary']?.toString(),
      choices: _mapList(
        json['choices'],
      ).map(KalreComparisonChoiceResult.fromJson).toList(growable: false),
    );
  }

  final String dateKey;
  final String? coachSummary;
  final List<KalreComparisonChoiceResult> choices;
}

@immutable
class KalreMealPlanItem {
  const KalreMealPlanItem({
    required this.mealType,
    required this.title,
    required this.description,
    required this.calories,
    required this.proteinG,
    required this.carbsG,
    required this.fatG,
    this.fiberG,
    this.prepMinutes,
  });

  factory KalreMealPlanItem.fromJson(Map<String, dynamic> json) {
    return KalreMealPlanItem(
      mealType: json['mealType']?.toString() ?? 'snack',
      title: json['title']?.toString() ?? '',
      description: json['description']?.toString() ?? '',
      calories: _num(json['calories']),
      proteinG: _num(json['proteinG']),
      carbsG: _num(json['carbsG']),
      fatG: _num(json['fatG']),
      fiberG: _nullableNum(json['fiberG']),
      prepMinutes: json['prepMinutes'] == null ? null : _int(json['prepMinutes']),
    );
  }

  final String mealType;
  final String title;
  final String description;
  final double calories;
  final double proteinG;
  final double carbsG;
  final double fatG;
  final double? fiberG;
  final int? prepMinutes;
}

@immutable
class KalreMealPlanDay {
  const KalreMealPlanDay({
    required this.dayLabel,
    this.revision = 0,
    required this.meals,
    required this.totalCalories,
  });

  factory KalreMealPlanDay.fromJson(Map<String, dynamic> json) {
    return KalreMealPlanDay(
      dayLabel: json['dayLabel']?.toString() ?? '',
      revision: _int(json['revision']),
      meals: _mapList(json['meals']).map(KalreMealPlanItem.fromJson).toList(growable: false),
      totalCalories: _num(json['totalCalories']),
    );
  }

  final String dayLabel;
  final int revision;
  final List<KalreMealPlanItem> meals;
  final double totalCalories;
}

@immutable
class KalreMealPlan {
  const KalreMealPlan({
    required this.id,
    required this.period,
    this.startDateKey,
    required this.createdAt,
    required this.days,
    required this.summaryNote,
    this.targetCaloriesSnapshot,
    this.isStale = false,
  });

  factory KalreMealPlan.fromJson(Map<String, dynamic> json) {
    return KalreMealPlan(
      id: json['id']?.toString() ?? '',
      period: json['period']?.toString() == 'weekly' ? 'weekly' : 'daily',
      startDateKey: json['startDateKey']?.toString(),
      createdAt: json['createdAt']?.toString() ?? '',
      days: _mapList(json['days']).map(KalreMealPlanDay.fromJson).toList(growable: false),
      summaryNote: json['summaryNote']?.toString() ?? '',
      targetCaloriesSnapshot: _nullableNum(json['targetCaloriesSnapshot']),
      isStale: json['isStale'] == true,
    );
  }

  factory KalreMealPlan.preview({required bool isId, String period = 'daily'}) {
    final day1 = KalreMealPlanDay(
      dayLabel: isId ? 'Hari 1' : 'Day 1',
      meals: [
        KalreMealPlanItem(
          mealType: 'breakfast',
          title: isId ? 'Telur orak-arik & roti gandum' : 'Scrambled eggs & wheat toast',
          description: isId ? '2 telur, 2 lembar roti, tomat iris.' : '2 eggs, 2 toast slices, sliced tomato.',
          calories: 380,
          proteinG: 22,
          carbsG: 34,
          fatG: 16,
          prepMinutes: 10,
        ),
        KalreMealPlanItem(
          mealType: 'lunch',
          title: isId ? 'Nasi ayam panggang & lalapan' : 'Grilled chicken rice bowl',
          description: isId ? 'Dada ayam bumbu kecap ringan, nasi hangat, timun.' : 'Lean grilled chicken breast, jasmine rice, cucumber.',
          calories: 590,
          proteinG: 42,
          carbsG: 64,
          fatG: 16,
          prepMinutes: 15,
        ),
        KalreMealPlanItem(
          mealType: 'dinner',
          title: isId ? 'Sup tahu tempe & ikan bakar' : 'Grilled fish with tofu & greens',
          description: isId ? 'Protein tinggi, rendah minyak, sayur hangat.' : 'High-protein, light oil, steamed greens.',
          calories: 520,
          proteinG: 40,
          carbsG: 38,
          fatG: 20,
          prepMinutes: 20,
        ),
        KalreMealPlanItem(
          mealType: 'snack',
          title: isId ? 'Yogurt plain & pisang' : 'Plain yogurt & banana',
          description: isId ? 'Camilan sore ringan tinggi protein.' : 'Light afternoon protein snack.',
          calories: 210,
          proteinG: 12,
          carbsG: 28,
          fatG: 5,
          prepMinutes: 2,
        ),
      ],
      totalCalories: 1700,
    );

    final days = period == 'weekly'
        ? [
            day1,
            KalreMealPlanDay(
              dayLabel: isId ? 'Hari 2' : 'Day 2',
              meals: [
                KalreMealPlanItem(
                  mealType: 'breakfast',
                  title: isId ? 'Oatmeal protein & stroberi' : 'Protein oats & berries',
                  description: isId ? 'Oat hangat dengan susu rendah lemak.' : 'Warm oats cooked with low-fat milk.',
                  calories: 360,
                  proteinG: 20,
                  carbsG: 50,
                  fatG: 8,
                ),
                KalreMealPlanItem(
                  mealType: 'lunch',
                  title: isId ? 'Soto ayam bening & nasi kecil' : 'Clear chicken soup & rice',
                  description: isId ? 'Kuah bening, telur rebus, tauge segar.' : 'Light broth, boiled egg, bean sprouts.',
                  calories: 540,
                  proteinG: 36,
                  carbsG: 56,
                  fatG: 16,
                ),
                KalreMealPlanItem(
                  mealType: 'dinner',
                  title: isId ? 'Tumis sapi lada hitam & brokoli' : 'Black pepper beef & broccoli',
                  description: isId ? 'Daging tanpa lemak dengan sayuran.' : 'Lean beef strips stir-fried with broccoli.',
                  calories: 560,
                  proteinG: 41,
                  carbsG: 40,
                  fatG: 22,
                ),
              ],
              totalCalories: 1460,
            ),
          ]
        : [day1];

    return KalreMealPlan(
      id: 'preview_meal_plan',
      period: period,
      createdAt: DateTime.now().toIso8601String(),
      days: days,
      summaryNote: isId
          ? 'Fokus pada protein stabil di tiap waktu makan agar kenyang lebih lama.'
          : 'Prioritizes steady protein across each meal to keep fullness high.',
      targetCaloriesSnapshot: 2000,
    );
  }

  final String id;
  final String period;
  final String? startDateKey;
  final String createdAt;
  final List<KalreMealPlanDay> days;
  final String summaryNote;
  final double? targetCaloriesSnapshot;
  final bool isStale;
}

@immutable
class KalreActivityPlanItem {
  const KalreActivityPlanItem({
    required this.title,
    required this.category,
    required this.durationMin,
    required this.intensity,
    required this.estimatedCalories,
    required this.description,
  });

  factory KalreActivityPlanItem.fromJson(Map<String, dynamic> json) {
    return KalreActivityPlanItem(
      title: json['title']?.toString() ?? '',
      category: json['category']?.toString() ?? '',
      durationMin: _num(json['durationMin']),
      intensity: json['intensity']?.toString() ?? 'moderate',
      estimatedCalories: _num(json['estimatedCalories']),
      description: json['description']?.toString() ?? '',
    );
  }

  final String title;
  final String category;
  final double durationMin;
  final String intensity;
  final double estimatedCalories;
  final String description;
}

@immutable
class KalreActivityPlanDay {
  const KalreActivityPlanDay({
    required this.dayLabel,
    this.revision = 0,
    required this.isRestDay,
    required this.activities,
    required this.totalDurationMin,
    required this.totalCalories,
  });

  factory KalreActivityPlanDay.fromJson(Map<String, dynamic> json) {
    return KalreActivityPlanDay(
      dayLabel: json['dayLabel']?.toString() ?? '',
      revision: _int(json['revision']),
      isRestDay: json['isRestDay'] == true,
      activities: _mapList(json['activities'])
          .map(KalreActivityPlanItem.fromJson)
          .toList(growable: false),
      totalDurationMin: _num(json['totalDurationMin']),
      totalCalories: _num(json['totalCalories']),
    );
  }

  final String dayLabel;
  final int revision;
  final bool isRestDay;
  final List<KalreActivityPlanItem> activities;
  final double totalDurationMin;
  final double totalCalories;
}

@immutable
class KalreActivityPlan {
  const KalreActivityPlan({
    required this.id,
    required this.createdAt,
    required this.days,
    this.startDateKey,
    required this.summaryNote,
    this.isStale = false,
  });

  factory KalreActivityPlan.fromJson(Map<String, dynamic> json) {
    return KalreActivityPlan(
      id: json['id']?.toString() ?? '',
      createdAt: json['createdAt']?.toString() ?? '',
      days: _mapList(json['days'])
          .map(KalreActivityPlanDay.fromJson)
          .toList(growable: false),
      startDateKey: json['startDateKey']?.toString(),
      summaryNote: json['summaryNote']?.toString() ?? '',
      isStale: json['isStale'] == true,
    );
  }

  factory KalreActivityPlan.preview({required bool isId}) {
    return KalreActivityPlan(
      id: 'preview_activity_plan',
      createdAt: DateTime.now().toIso8601String(),
      summaryNote: isId
          ? 'Kombinasi jalan cepat dan latihan beban ringan 3–4x seminggu.'
          : 'Blends brisk walking with light resistance sessions 3–4x per week.',
      days: [
        KalreActivityPlanDay(
          dayLabel: isId ? 'Senin' : 'Monday',
          isRestDay: false,
          totalDurationMin: 35,
          totalCalories: 210,
          activities: [
            KalreActivityPlanItem(
              title: isId ? 'Jalan cepat sore' : 'Evening brisk walk',
              category: 'cardio',
              durationMin: 35,
              intensity: 'moderate',
              estimatedCalories: 210,
              description: isId
                  ? 'Ritme santai-stabil di luar ruangan atau treadmill.'
                  : 'Steady brisk pace outdoors or on a treadmill.',
            ),
          ],
        ),
        KalreActivityPlanDay(
          dayLabel: isId ? 'Selasa' : 'Tuesday',
          isRestDay: false,
          totalDurationMin: 30,
          totalCalories: 195,
          activities: [
            KalreActivityPlanItem(
              title: isId ? 'Latihan kekuatan tubuh penuh' : 'Full-body strength',
              category: 'strength',
              durationMin: 30,
              intensity: 'moderate',
              estimatedCalories: 195,
              description: isId
                  ? 'Squat, push-up, row, dan plank 3 set.'
                  : 'Squats, push-ups, rows, and planks for 3 sets.',
            ),
          ],
        ),
        KalreActivityPlanDay(
          dayLabel: isId ? 'Rabu' : 'Wednesday',
          isRestDay: true,
          totalDurationMin: 0,
          totalCalories: 0,
          activities: const [],
        ),
      ],
    );
  }

  final String id;
  final String createdAt;
  final List<KalreActivityPlanDay> days;
  final String? startDateKey;
  final String summaryNote;
  final bool isStale;
}

@immutable
class KalreWeeklyStats {
  const KalreWeeklyStats({
    required this.weekStart,
    required this.weekEnd,
    required this.daysLogged,
    required this.consistencyPct,
    required this.avgCalories,
    required this.targetCalories,
    required this.avgProteinG,
    required this.avgCarbsG,
    required this.avgFatG,
    this.weightDeltaKg,
    required this.totalMealsLogged,
    required this.totalCaloriesBurned,
    required this.totalActiveMinutes,
    required this.workoutSessions,
  });

  factory KalreWeeklyStats.fromJson(Map<String, dynamic> json) {
    return KalreWeeklyStats(
      weekStart: json['weekStart']?.toString() ?? '',
      weekEnd: json['weekEnd']?.toString() ?? '',
      daysLogged: _int(json['daysLogged']),
      consistencyPct: _num(json['consistencyPct']),
      avgCalories: _num(json['avgCalories']),
      targetCalories: _num(json['targetCalories']),
      avgProteinG: _num(json['avgProteinG']),
      avgCarbsG: _num(json['avgCarbsG']),
      avgFatG: _num(json['avgFatG']),
      weightDeltaKg: _nullableNum(json['weightDeltaKg']),
      totalMealsLogged: _int(json['totalMealsLogged']),
      totalCaloriesBurned: _num(json['totalCaloriesBurned']),
      totalActiveMinutes: _num(json['totalActiveMinutes']),
      workoutSessions: _int(json['workoutSessions']),
    );
  }

  final String weekStart;
  final String weekEnd;
  final int daysLogged;
  final double consistencyPct;
  final double avgCalories;
  final double targetCalories;
  final double avgProteinG;
  final double avgCarbsG;
  final double avgFatG;
  final double? weightDeltaKg;
  final int totalMealsLogged;
  final double totalCaloriesBurned;
  final double totalActiveMinutes;
  final int workoutSessions;
}

@immutable
class KalreWeeklyReview {
  const KalreWeeklyReview({
    required this.id,
    required this.weekStart,
    required this.weekEnd,
    required this.createdAt,
    required this.stats,
    required this.summary,
    required this.highlights,
    required this.improvements,
    required this.nextWeekFocus,
    this.isStale = false,
  });

  factory KalreWeeklyReview.fromJson(Map<String, dynamic> json) {
    return KalreWeeklyReview(
      id: json['id']?.toString() ?? '',
      weekStart: json['weekStart']?.toString() ?? '',
      weekEnd: json['weekEnd']?.toString() ?? '',
      createdAt: json['createdAt']?.toString() ?? '',
      stats: KalreWeeklyStats.fromJson(_map(json['stats'])),
      summary: json['summary']?.toString() ?? '',
      highlights: _stringList(json['highlights']),
      improvements: _stringList(json['improvements']),
      nextWeekFocus: json['nextWeekFocus']?.toString() ?? '',
      isStale: json['isStale'] == true,
    );
  }

  factory KalreWeeklyReview.preview({required bool isId}) {
    return KalreWeeklyReview(
      id: 'preview_review_1',
      weekStart: '2026-12-14',
      weekEnd: '2026-12-20',
      createdAt: DateTime.now().toIso8601String(),
      stats: const KalreWeeklyStats(
        weekStart: '2026-12-14',
        weekEnd: '2026-12-20',
        daysLogged: 6,
        consistencyPct: 86,
        avgCalories: 1940,
        targetCalories: 2050,
        avgProteinG: 108,
        avgCarbsG: 205,
        avgFatG: 62,
        weightDeltaKg: -0.4,
        totalMealsLogged: 17,
        totalCaloriesBurned: 780,
        totalActiveMinutes: 145,
        workoutSessions: 4,
      ),
      summary: isId
          ? 'Konsistensi minggu ini sangat baik (6/7 hari tercatat) dengan rata-rata kalori sedikit di bawah target.'
          : 'Strong consistency this week (6/7 days logged) with average calories slightly under target.',
      highlights: [
        isId ? '4 sesi aktivitas tercapai' : 'Completed 4 activity sessions',
        isId ? 'Asupan protein stabil di 108g/hari' : 'Steady protein intake at 108g/day',
      ],
      improvements: [
        isId ? 'Lengkapi catatan makan akhir pekan' : 'Log weekend meals earlier',
      ],
      nextWeekFocus: isId
          ? 'Pertahankan 110g+ protein harian dan tambah 1 sesi jalan santai.'
          : 'Keep daily protein at 110g+ and add one light walk.',
    );
  }

  final String id;
  final String weekStart;
  final String weekEnd;
  final String createdAt;
  final KalreWeeklyStats stats;
  final String summary;
  final List<String> highlights;
  final List<String> improvements;
  final String nextWeekFocus;
  final bool isStale;
}

@immutable
class KalreChatMessage {
  const KalreChatMessage({
    required this.id,
    required this.role,
    required this.text,
    required this.createdAt,
  });

  factory KalreChatMessage.fromJson(Map<String, dynamic> json) {
    return KalreChatMessage(
      id: json['id']?.toString() ?? '',
      role: json['role']?.toString() == 'user' ? 'user' : 'assistant',
      text: json['text']?.toString() ?? '',
      createdAt: json['createdAt']?.toString() ?? '',
    );
  }

  final String id;
  final String role;
  final String text;
  final String createdAt;

  bool get isUser => role == 'user';
}

@immutable
class KalreBillingPlanOption {
  const KalreBillingPlanOption({
    required this.id,
    required this.label,
    required this.priceLabel,
    this.durationDays,
  });

  factory KalreBillingPlanOption.fromJson(Map<String, dynamic> json) {
    final amount = _nullableNum(json['amount'] ?? json['price']);
    final currency = (json['currency'] ?? 'IDR').toString();
    final priceLabel = (json['displayPrice'] ??
            json['priceLabel'] ??
            (amount != null ? '$currency ${amount.round()}' : ''))
        .toString();
    return KalreBillingPlanOption(
      id: (json['id'] ?? json['plan'] ?? json['productId'] ?? '').toString(),
      label: (json['label'] ?? json['name'] ?? json['id'] ?? 'Plan').toString(),
      priceLabel: priceLabel,
      durationDays: json['days'] == null ? null : _int(json['days']),
    );
  }

  final String id;
  final String label;
  final String priceLabel;
  final int? durationDays;
}

@immutable
class KalreBillingStatus {
  const KalreBillingStatus({
    required this.allowed,
    this.expiresAt,
    this.source,
    this.iapAvailable = false,
    this.plans = const [],
  });

  factory KalreBillingStatus.fromJson(Map<String, dynamic> json) {
    final status = _map(json['status']);
    final catalog = _map(json['pppCatalog']);
    final rawPlans = catalog['plans'] ?? json['plans'];
    final plans = rawPlans is List
        ? rawPlans
            .whereType<Map>()
            .map((m) => KalreBillingPlanOption.fromJson(_map(m)))
            .toList(growable: false)
        : const <KalreBillingPlanOption>[];
    return KalreBillingStatus(
      allowed: status['allowed'] == true,
      expiresAt: status['expiresAt']?.toString(),
      source: status['source']?.toString(),
      iapAvailable: json['iapAvailable'] == true,
      plans: plans,
    );
  }

  factory KalreBillingStatus.preview({required bool isId}) {
    return KalreBillingStatus(
      allowed: true,
      source: 'trial',
      expiresAt: DateTime.now()
          .add(const Duration(days: 7))
          .toIso8601String(),
      iapAvailable: false,
      plans: [
        KalreBillingPlanOption(
          id: 'monthly',
          label: isId ? 'Bulanan' : 'Monthly',
          priceLabel: isId ? 'Rp 49.000 / bln' : '\$4.99 / mo',
          durationDays: 30,
        ),
        KalreBillingPlanOption(
          id: 'yearly',
          label: isId ? 'Tahunan' : 'Yearly',
          priceLabel: isId ? 'Rp 399.000 / thn' : '\$39.99 / yr',
          durationDays: 365,
        ),
      ],
    );
  }

  final bool allowed;
  final String? expiresAt;
  final String? source;
  final bool iapAvailable;
  final List<KalreBillingPlanOption> plans;
}

@immutable
class KalreLinkedProvider {
  const KalreLinkedProvider({
    required this.provider,
    this.email,
    this.signInProvider,
    this.username,
    this.linkedAt,
  });

  factory KalreLinkedProvider.fromJson(Map<String, dynamic> json) {
    return KalreLinkedProvider(
      provider: json['provider']?.toString() ?? '',
      email: json['email']?.toString(),
      signInProvider: json['signInProvider']?.toString(),
      username: json['username']?.toString(),
      linkedAt: json['linkedAt']?.toString(),
    );
  }

  final String provider;
  final String? email;
  final String? signInProvider;
  final String? username;
  final String? linkedAt;
}

@immutable
class KalreAccountLinks {
  const KalreAccountLinks({
    required this.currentProvider,
    this.currentEmail,
    this.canUnlinkTelegram = false,
    this.canUnlinkFirebase = false,
    this.providers = const [],
  });

  factory KalreAccountLinks.fromJson(Map<String, dynamic> json) {
    return KalreAccountLinks(
      currentProvider: json['currentProvider']?.toString() ?? 'firebase',
      currentEmail: json['currentEmail']?.toString(),
      canUnlinkTelegram: json['canUnlinkTelegram'] == true,
      canUnlinkFirebase: json['canUnlinkFirebase'] == true,
      providers: _mapList(json['providers'])
          .map(KalreLinkedProvider.fromJson)
          .toList(growable: false),
    );
  }

  factory KalreAccountLinks.preview() {
    return const KalreAccountLinks(
      currentProvider: 'firebase',
      currentEmail: 'preview@kalre.app',
      providers: [
        KalreLinkedProvider(
          provider: 'firebase',
          email: 'preview@kalre.app',
          signInProvider: 'password',
        ),
      ],
    );
  }

  final String currentProvider;
  final String? currentEmail;
  final bool canUnlinkTelegram;
  final bool canUnlinkFirebase;
  final List<KalreLinkedProvider> providers;

  bool get hasTelegram => providers.any((p) => p.provider == 'telegram');
  bool get hasFirebase => providers.any((p) => p.provider == 'firebase');
}

@immutable
class KalreTelegramLinkChallenge {
  const KalreTelegramLinkChallenge({
    required this.challenge,
    required this.telegramUrl,
  });

  factory KalreTelegramLinkChallenge.fromJson(Map<String, dynamic> json) {
    return KalreTelegramLinkChallenge(
      challenge: json['challenge']?.toString() ?? '',
      telegramUrl: json['telegramUrl']?.toString() ?? '',
    );
  }

  final String challenge;
  final String telegramUrl;
}
