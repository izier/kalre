import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../auth/kalre_auth_provider.dart';
import '../config/firebase_config.dart';
import '../models/kalre_models.dart';

/// Typed Dio client wired to Kalre's shared `/api/*` backend surface.
class KalreApiClient {
  KalreApiClient({
    String baseUrl = KalreFirebaseConfig.apiBaseUrl,
    this.tokenProvider,
    Dio? dio,
  }) : _dio = dio ??
            Dio(
              BaseOptions(
                baseUrl: baseUrl,
                connectTimeout: const Duration(seconds: 12),
                receiveTimeout: const Duration(seconds: 20),
                headers: const {
                  'Accept': 'application/json',
                  'Content-Type': 'application/json',
                  'X-Kalre-Client': 'flutter-mobile',
                },
              ),
            );

  final Dio _dio;
  final Future<String?> Function()? tokenProvider;

  Future<Options> _authOptions() async {
    final token = await tokenProvider?.call();
    return Options(
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'X-Kalre-Client': 'flutter-mobile',
        if (token != null && token.isNotEmpty) 'Authorization': 'Bearer $token',
      },
    );
  }

  Future<dynamic> _requestRaw(
    Future<Response<dynamic>> Function(Options options) call,
  ) async {
    try {
      final options = await _authOptions();
      final response = await call(options);
      return response.data;
    } on DioException catch (e) {
      throw _mapDioError(e);
    }
  }

  Future<Map<String, dynamic>> _request(
    Future<Response<dynamic>> Function(Options options) call,
  ) async {
    final data = await _requestRaw(call);
    if (data is Map<String, dynamic>) return data;
    if (data is Map) {
      return data.map((k, v) => MapEntry(k.toString(), v));
    }
    return const <String, dynamic>{};
  }

  KalreApiException _mapDioError(DioException error) {
    final statusCode = error.response?.statusCode;
    final body = error.response?.data;
    if (body is Map) {
      final map = body.map((k, v) => MapEntry(k.toString(), v));
      final code = map['code']?.toString();
      final reason = map['reason']?.toString();
      final message = (map['message'] ?? map['error'] ?? error.message ?? 'Request failed')
          .toString();
      return KalreApiException(
        statusCode: statusCode,
        code: code,
        reason: reason,
        message: message,
      );
    }
    return KalreApiException(
      statusCode: statusCode,
      code: error.type == DioExceptionType.connectionTimeout ||
              error.type == DioExceptionType.receiveTimeout
          ? 'TIMEOUT'
          : 'NETWORK_ERROR',
      message: error.message ?? 'Network request failed',
    );
  }

  Future<KalreDashboardPayload> getDashboard({
    int days = 7,
    String? date,
  }) async {
    final data = await _request(
      (options) => _dio.get<dynamic>(
        '/api/dashboard',
        queryParameters: {
          'days': days,
          if (date != null && date.isNotEmpty) 'date': date,
        },
        options: options,
      ),
    );
    return KalreDashboardPayload.fromJson(data);
  }

  Future<KalreAccountSummary> getAccount() async {
    final data = await _request(
      (options) => _dio.get<dynamic>('/api/account', options: options),
    );
    return KalreAccountSummary.fromJson(data);
  }

  Future<KalreFoodLog> quickLogMeal(
    String text, {
    String? dateKey,
    String? mealType,
    double? paidIdr,
  }) async {
    final data = await _request(
      (options) => _dio.post<dynamic>(
        '/api/logs',
        data: {
          'text': text.trim(),
          if (dateKey != null && dateKey.isNotEmpty) 'dateKey': dateKey,
          if (mealType != null && mealType.isNotEmpty) 'mealType': mealType,
          'paidIdr': ?paidIdr,
        },
        options: options,
      ),
    );
    final logRaw = data['log'];
    if (logRaw is Map) {
      return KalreFoodLog.fromJson(
        logRaw.map((k, v) => MapEntry(k.toString(), v)),
      );
    }
    return KalreFoodLog.fromJson(data);
  }

  Future<KalreActivityLog> quickLogActivity(
    String text, {
    String? dateKey,
  }) async {
    final data = await _request(
      (options) => _dio.post<dynamic>(
        '/api/activities',
        data: {
          'text': text.trim(),
          if (dateKey != null && dateKey.isNotEmpty) 'dateKey': dateKey,
        },
        options: options,
      ),
    );
    final activityRaw = data['activity'];
    if (activityRaw is Map) {
      return KalreActivityLog.fromJson(
        activityRaw.map((k, v) => MapEntry(k.toString(), v)),
      );
    }
    return KalreActivityLog.fromJson(data);
  }

  Future<KalreFoodLog> scaleFoodLog(String id, double multiplier) async {
    final data = await _request(
      (options) => _dio.patch<dynamic>(
        '/api/logs/${Uri.encodeComponent(id)}/scale',
        data: {'multiplier': multiplier},
        options: options,
      ),
    );
    return KalreFoodLog.fromJson(data);
  }

  Future<KalreFoodLog> updateFoodMealType(String id, String mealType) async {
    final data = await _request(
      (options) => _dio.patch<dynamic>(
        '/api/logs/${Uri.encodeComponent(id)}/meal-type',
        data: {'mealType': mealType},
        options: options,
      ),
    );
    return KalreFoodLog.fromJson(data);
  }

  Future<void> deleteFoodLog(String id) async {
    await _request(
      (options) => _dio.delete<dynamic>(
        '/api/logs/${Uri.encodeComponent(id)}',
        options: options,
      ),
    );
  }

  Future<void> deleteActivityLog(String id) async {
    await _request(
      (options) => _dio.delete<dynamic>(
        '/api/activities/${Uri.encodeComponent(id)}',
        options: options,
      ),
    );
  }

  Future<KalreWeightLog> logWeight(double weightKg, {String? note}) async {
    final data = await _request(
      (options) => _dio.post<dynamic>(
        '/api/weight',
        data: {
          'weightKg': weightKg,
          if (note != null && note.trim().isNotEmpty) 'note': note.trim(),
        },
        options: options,
      ),
    );
    return KalreWeightLog.fromJson(data);
  }

  Future<void> updateLanguage(String language) async {
    await _request(
      (options) => _dio.patch<dynamic>(
        '/api/profile/language',
        data: {'language': language == 'en' ? 'en' : 'id'},
        options: options,
      ),
    );
  }

  Future<KalreBarcodeLookupResult> lookupBarcode(String code) async {
    final clean = code.trim();
    final data = await _request(
      (options) => _dio.get<dynamic>(
        '/api/barcode/${Uri.encodeComponent(clean)}',
        options: options,
      ),
    );
    return KalreBarcodeLookupResult.fromJson(clean, data);
  }

  Future<KalreFoodLog> logBarcode({
    required String code,
    double? servings,
    double? grams,
    String? mealType,
    String? dateKey,
  }) async {
    final data = await _request(
      (options) => _dio.post<dynamic>(
        '/api/logs/barcode',
        data: {
          'code': code.trim(),
          'servings': ?servings,
          'grams': ?grams,
          if (mealType != null && mealType.isNotEmpty) 'mealType': mealType,
          if (dateKey != null && dateKey.isNotEmpty) 'dateKey': dateKey,
        },
        options: options,
      ),
    );
    final logRaw = data['log'];
    if (logRaw is Map) {
      return KalreFoodLog.fromJson(
        logRaw.map((k, v) => MapEntry(k.toString(), v)),
      );
    }
    return KalreFoodLog.fromJson(data);
  }

  Future<KalreMealCheckResult> checkMeal(
    String text, {
    required String dateKey,
    String? context,
  }) async {
    final data = await _request(
      (options) => _dio.post<dynamic>(
        '/api/meal-check',
        data: {
          'text': text.trim(),
          'dateKey': dateKey,
          if (context != null && context.trim().isNotEmpty)
            'context': context.trim(),
        },
        options: options,
      ),
    );
    return KalreMealCheckResult.fromJson(data);
  }

  Future<KalreFoodLog> logCheckedMeal({
    required String id,
    required String dateKey,
    required int revision,
    double portion = 1.0,
    double? paidIdr,
  }) async {
    final data = await _request(
      (options) => _dio.post<dynamic>(
        '/api/meal-check/${Uri.encodeComponent(id)}/log',
        data: {
          'dateKey': dateKey,
          'revision': revision,
          'portion': portion == 0.5 ? 0.5 : 1,
          'paidIdr': ?paidIdr,
        },
        options: options,
      ),
    );
    return KalreFoodLog.fromJson(data);
  }

  Future<KalreMealComparisonResult> compareMeals({
    required List<KalreComparisonChoiceInput> choices,
    required String requestId,
    required String dateKey,
    String? priority,
    double? ceilingIdr,
  }) async {
    final data = await _request(
      (options) => _dio.post<dynamic>(
        '/api/meal-comparison',
        data: {
          'choices': choices.map((c) => c.toJson()).toList(),
          'requestId': requestId,
          'dateKey': dateKey,
          if (priority != null && priority.isNotEmpty) 'priority': priority,
          'ceilingIdr': ?ceilingIdr,
        },
        options: options,
      ),
    );
    return KalreMealComparisonResult.fromJson(data);
  }

  Future<KalreMealPlan?> getMealPlan() async {
    final data = await _requestRaw(
      (options) => _dio.get<dynamic>('/api/meal-plan', options: options),
    );
    if (data == null) return null;
    if (data is Map) {
      return KalreMealPlan.fromJson(
        data.map((k, v) => MapEntry(k.toString(), v)),
      );
    }
    return null;
  }

  Future<KalreMealPlan> generateMealPlan({
    String period = 'daily',
    String? requestId,
  }) async {
    final data = await _request(
      (options) => _dio.post<dynamic>(
        '/api/meal-plan',
        data: {
          'period': period == 'weekly' ? 'weekly' : 'daily',
          if (requestId != null && requestId.isNotEmpty) 'requestId': requestId,
        },
        options: options,
      ),
    );
    return KalreMealPlan.fromJson(data);
  }

  Future<void> regenerateMealPlanDay({
    required String planId,
    required int dayIndex,
    required int revision,
  }) async {
    await _request(
      (options) => _dio.post<dynamic>(
        '/api/meal-plan/day',
        data: {
          'planId': planId,
          'dayIndex': dayIndex,
          'revision': revision,
        },
        options: options,
      ),
    );
  }

  Future<KalreActivityPlan?> getActivityPlan() async {
    final data = await _requestRaw(
      (options) => _dio.get<dynamic>('/api/activity-plan', options: options),
    );
    if (data == null) return null;
    if (data is Map) {
      return KalreActivityPlan.fromJson(
        data.map((k, v) => MapEntry(k.toString(), v)),
      );
    }
    return null;
  }

  Future<KalreActivityPlan> generateActivityPlan({
    List<int>? restDayIndexes,
  }) async {
    final data = await _request(
      (options) => _dio.post<dynamic>(
        '/api/activity-plan',
        data: {
          'restDayIndexes': ?restDayIndexes,
        },
        options: options,
      ),
    );
    return KalreActivityPlan.fromJson(data);
  }

  Future<void> regenerateActivityPlanDay({
    required String planId,
    required int dayIndex,
    required int revision,
  }) async {
    await _request(
      (options) => _dio.post<dynamic>(
        '/api/activity-plan/day',
        data: {
          'planId': planId,
          'dayIndex': dayIndex,
          'revision': revision,
        },
        options: options,
      ),
    );
  }

  Future<List<KalreWeeklyReview>> getReviews() async {
    final data = await _requestRaw(
      (options) => _dio.get<dynamic>('/api/reviews', options: options),
    );
    if (data is! List) return const [];
    return data
        .whereType<Map>()
        .map(
          (m) => KalreWeeklyReview.fromJson(
            m.map((k, v) => MapEntry(k.toString(), v)),
          ),
        )
        .toList(growable: false);
  }

  Future<KalreWeeklyReview> generateReview({bool force = false}) async {
    final data = await _request(
      (options) => _dio.post<dynamic>(
        '/api/reviews/generate',
        queryParameters: {if (force) 'force': 'true'},
        options: options,
      ),
    );
    return KalreWeeklyReview.fromJson(data);
  }

  Future<List<KalreChatMessage>> getConsultMessages() async {
    final data = await _request(
      (options) => _dio.get<dynamic>('/api/consult', options: options),
    );
    final raw = data['messages'];
    if (raw is! List) return const [];
    return raw
        .whereType<Map>()
        .map(
          (m) => KalreChatMessage.fromJson(
            m.map((k, v) => MapEntry(k.toString(), v)),
          ),
        )
        .toList(growable: false);
  }

  Future<String> consult(String question) async {
    final data = await _request(
      (options) => _dio.post<dynamic>(
        '/api/consult',
        data: {'question': question.trim()},
        options: options,
      ),
    );
    return data['answer']?.toString() ?? '';
  }

  Future<KalreBillingStatus> getBilling() async {
    final data = await _request(
      (options) => _dio.get<dynamic>('/api/billing', options: options),
    );
    return KalreBillingStatus.fromJson(data);
  }

  Future<KalreAccountLinks> getAccountLinks() async {
    final data = await _request(
      (options) => _dio.get<dynamic>('/api/account/links', options: options),
    );
    return KalreAccountLinks.fromJson(data);
  }

  Future<KalreTelegramLinkChallenge> createTelegramLinkChallenge() async {
    final data = await _request(
      (options) => _dio.post<dynamic>(
        '/api/account/link/telegram/challenge',
        options: options,
      ),
    );
    return KalreTelegramLinkChallenge.fromJson(data);
  }

  Future<void> unlinkProvider(String provider) async {
    await _request(
      (options) => _dio.delete<dynamic>(
        '/api/account/links/${Uri.encodeComponent(provider)}',
        options: options,
      ),
    );
  }

  Future<void> updateGoal({
    required String goal,
    String? goalPace,
    double? targetWeightKg,
  }) async {
    await _request(
      (options) => _dio.patch<dynamic>(
        '/api/profile/goal',
        data: {
          'goal': goal,
          'goalPace': ?goalPace,
          'targetWeightKg': ?targetWeightKg,
        },
        options: options,
      ),
    );
  }

  Future<void> updateDietaryPreferences({
    required String dietaryPreferences,
    String? mealRegion,
  }) async {
    await _request(
      (options) => _dio.patch<dynamic>(
        '/api/profile/dietary-preferences',
        data: {
          'dietaryPreferences': dietaryPreferences.trim(),
          'mealRegion': ?mealRegion,
        },
        options: options,
      ),
    );
  }

  Future<void> deleteAccount() async {
    await _request(
      (options) => _dio.delete<dynamic>(
        '/api/account',
        data: const {'confirm': 'DELETE'},
        options: options,
      ),
    );
  }
}

final kalreApiClientProvider = Provider<KalreApiClient>((ref) {
  return KalreApiClient(
    tokenProvider: () => ref.read(kalreAuthProvider.notifier).getIdToken(),
  );
});
