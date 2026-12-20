import 'dart:convert';
import 'dart:math' as math;
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:kalre_app/core/api/kalre_api_client.dart';
import 'package:kalre_app/core/models/kalre_models.dart';
import 'package:kalre_app/design_system/tokens/kalre_colors.dart';
import 'package:material_ui/material_ui.dart';

class _StubAdapter implements HttpClientAdapter {
  _StubAdapter(this.handler);

  final ResponseBody Function(RequestOptions options) handler;

  @override
  void close({bool force = false}) {}

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    return handler(options);
  }
}

double _linearize(double c) =>
    c <= 0.03928 ? c / 12.92 : math.pow((c + 0.055) / 1.055, 2.4).toDouble();

double _luminance(Color c) =>
    0.2126 * _linearize(c.r) +
    0.7152 * _linearize(c.g) +
    0.0722 * _linearize(c.b);

double _contrast(Color fg, Color bg) {
  final l1 = _luminance(fg);
  final l2 = _luminance(bg);
  return (math.max(l1, l2) + 0.05) / (math.min(l1, l2) + 0.05);
}

void main() {
  test('KalreApiClient attaches Bearer token and parses /api/dashboard', () async {
    String? seenAuth;
    String? seenClient;
    final dio = Dio(BaseOptions(baseUrl: 'https://kalre.web.app'));
    dio.httpClientAdapter = _StubAdapter((options) {
      seenAuth = options.headers['Authorization']?.toString();
      seenClient = options.headers['X-Kalre-Client']?.toString();
      return ResponseBody.fromString(
        jsonEncode({
          'user': {
            'telegramId': 'web_123',
            'language': 'en',
            'onboardingStep': 'complete',
          },
          'todayKey': '2026-12-20',
          'selectedDateKey': '2026-12-20',
          'selectedDateTotals': {'calories': 420, 'proteinG': 28},
          'selectedDateProgress': {
            'caloriesEaten': 420,
            'caloriesTarget': 2000,
            'caloriesRemaining': 1580,
            'proteinEatenG': 28,
            'proteinTargetG': 110,
            'proteinRemainingG': 82,
          },
          'selectedDateLogs': [],
          'selectedDateActivities': [],
          'selectedDateActivityTotals': {},
          'series': [],
          'weights': [],
          'streakDays': 3,
        }),
        200,
        headers: {Headers.contentTypeHeader: ['application/json']},
      );
    });

    final client = KalreApiClient(
      dio: dio,
      tokenProvider: () async => 'tok_abc',
    );
    final payload = await client.getDashboard(days: 7);

    expect(seenAuth, 'Bearer tok_abc');
    expect(seenClient, 'flutter-mobile');
    expect(payload.user.telegramId, 'web_123');
    expect(payload.selectedDateProgress.caloriesRemaining, 1580);
    expect(payload.streakDays, 3);
  });

  test('KalreApiClient maps HTTP 403 JSON error into KalreApiException', () async {
    final dio = Dio(BaseOptions(baseUrl: 'https://kalre.web.app'));
    dio.httpClientAdapter = _StubAdapter((_) {
      return ResponseBody.fromString(
        jsonEncode({
          'code': 'EMAIL_VERIFICATION_REQUIRED',
          'reason': 'unverified',
          'message': 'Verify your email first.',
        }),
        403,
        headers: {Headers.contentTypeHeader: ['application/json']},
      );
    });

    final client = KalreApiClient(dio: dio);
    await expectLater(
      () => client.consult('What should I eat?'),
      throwsA(
        isA<KalreApiException>()
            .having((e) => e.statusCode, 'statusCode', 403)
            .having((e) => e.code, 'code', 'EMAIL_VERIFICATION_REQUIRED')
            .having((e) => e.reason, 'reason', 'unverified'),
      ),
    );
  });

  test('KalreColors text and primary tokens pass WCAG AA (>= 4.5:1)', () {
    for (final bg in [
      KalreColors.bgLight,
      KalreColors.bgGroupedLight,
      KalreColors.surfaceMutedLight,
    ]) {
      for (final fg in [
        KalreColors.textPrimaryLight,
        KalreColors.textSecondaryLight,
        KalreColors.textTertiaryLight,
        KalreColors.primaryLight,
      ]) {
        expect(_contrast(fg, bg), greaterThanOrEqualTo(4.5));
      }
    }

    for (final bg in [
      KalreColors.bgDark,
      KalreColors.surfaceDark,
      KalreColors.surfaceElevatedDark,
    ]) {
      for (final fg in [
        KalreColors.textPrimaryDark,
        KalreColors.textSecondaryDark,
        KalreColors.textTertiaryDark,
        KalreColors.primaryDark,
      ]) {
        expect(_contrast(fg, bg), greaterThanOrEqualTo(4.5));
      }
    }
  });

  test('KalreApiClient uses verified Wave 7 backend routes and payloads', () async {
    final recorded = <(String, String, dynamic)>[];
    final dio = Dio(BaseOptions(baseUrl: 'https://kalre.web.app'));
    dio.httpClientAdapter = _StubAdapter((options) {
      recorded.add((options.method, options.path, options.data));
      final body = switch (options.path) {
        '/api/weight' => {'dateKey': '2026-12-20', 'weightKg': 71.5},
        '/api/barcode/8992761131015' => {
          'found': true,
          'code': '8992761131015',
          'product': {
            'code': '8992761131015',
            'name': 'Low-Fat Milk',
            'calories': 120,
            'proteinG': 8,
            'carbsG': 12,
            'fatG': 4,
            'fiberG': 0,
          },
        },
        '/api/barcode/00000000' => {
          'found': false,
          'code': '00000000',
          'promptLabelScan': true,
        },
        '/api/meal-check' => {
          'kind': 'meal',
          'id': 'chk_1',
          'dateKey': '2026-12-20',
          'revision': 2,
          'calories': 450,
          'proteinG': 30,
          'carbsG': 45,
          'fatG': 15,
          'fiberG': 4,
          'fit': 'within',
          'remainingCalories': 1200,
          'afterCalories': 750,
        },
        '/api/meal-comparison' => {
          'dateKey': '2026-12-20',
          'choices': [
            {
              'label': 'Chicken bowl',
              'reason': 'Best protein ratio',
              'estimate': {
                'kind': 'meal',
                'calories': 420,
                'proteinG': 35,
              },
            },
            {
              'label': 'Fried rice',
              'reason': 'Higher calories',
              'estimate': {
                'kind': 'meal',
                'calories': 680,
                'proteinG': 18,
              },
            },
          ],
        },
        '/api/logs/log_1/scale' => {
          'id': 'log_1',
          'dateKey': '2026-12-20',
          'loggedAt': '2026-12-20T07:00:00Z',
          'mealType': 'lunch',
          'multiplier': 1.5,
          'items': [],
          'totals': {'calories': 600, 'proteinG': 40},
        },
        '/api/logs/log_1/meal-type' => {
          'id': 'log_1',
          'dateKey': '2026-12-20',
          'loggedAt': '2026-12-20T07:00:00Z',
          'mealType': 'dinner',
          'multiplier': 1.5,
          'items': [],
          'totals': {'calories': 600, 'proteinG': 40},
        },
        _ => <String, dynamic>{},
      };
      return ResponseBody.fromString(
        jsonEncode(body),
        200,
        headers: {Headers.contentTypeHeader: ['application/json']},
      );
    });

    final client = KalreApiClient(dio: dio);

    final weight = await client.logWeight(71.5, note: 'morning');
    expect(weight.weightKg, 71.5);
    await client.updateLanguage('en');
    await client.consult('High protein dinner?');
    final scaled = await client.scaleFoodLog('log_1', 1.5);
    expect(scaled.multiplier, 1.5);
    final moved = await client.updateFoodMealType('log_1', 'dinner');
    expect(moved.mealType, 'dinner');
    final found = await client.lookupBarcode('8992761131015');
    expect(found.found, isTrue);
    expect(found.product?.name, 'Low-Fat Milk');
    final missing = await client.lookupBarcode('00000000');
    expect(missing.found, isFalse);
    expect(missing.product, isNull);
    final checked = await client.checkMeal('Teriyaki bowl', dateKey: '2026-12-20');
    expect(checked.fit, 'within');
    expect(checked.revision, 2);
    final compared = await client.compareMeals(
      choices: const [
        KalreComparisonChoiceInput(label: 'Chicken bowl'),
        KalreComparisonChoiceInput(label: 'Fried rice'),
      ],
      requestId: 'req_1',
      dateKey: '2026-12-20',
    );
    expect(compared.choices, hasLength(2));
    expect(compared.choices.first.label, 'Chicken bowl');
    expect(compared.choices.first.estimate?.calories, 420);

    expect(recorded[0].$1, 'POST');
    expect(recorded[0].$2, '/api/weight');
    expect(recorded[0].$3, equals({'weightKg': 71.5, 'note': 'morning'}));
    expect(recorded[1].$1, 'PATCH');
    expect(recorded[1].$2, '/api/profile/language');
    expect(recorded[1].$3, equals({'language': 'en'}));
    expect(recorded[2].$1, 'POST');
    expect(recorded[2].$2, '/api/consult');
    expect(recorded[2].$3, equals({'question': 'High protein dinner?'}));
    expect(recorded[3].$1, 'PATCH');
    expect(recorded[3].$2, '/api/logs/log_1/scale');
    expect(recorded[3].$3, equals({'multiplier': 1.5}));
    expect(recorded[4].$1, 'PATCH');
    expect(recorded[4].$2, '/api/logs/log_1/meal-type');
    expect(recorded[4].$3, equals({'mealType': 'dinner'}));
    expect(recorded[5].$1, 'GET');
    expect(recorded[5].$2, '/api/barcode/8992761131015');
    expect(recorded[6].$2, '/api/barcode/00000000');
    expect(recorded[7].$1, 'POST');
    expect(recorded[7].$2, '/api/meal-check');
    expect(
      recorded[7].$3,
      equals({'text': 'Teriyaki bowl', 'dateKey': '2026-12-20'}),
    );
    expect(recorded[8].$1, 'POST');
    expect(recorded[8].$2, '/api/meal-comparison');
  });

  test('KalreApiClient parses Wave 8 Plans, Reviews array, null plans, and Consult', () async {
    final recorded = <(String, String, Map<String, dynamic>, dynamic)>[];
    final dio = Dio(BaseOptions(baseUrl: 'https://kalre.web.app'));
    dio.httpClientAdapter = _StubAdapter((options) {
      recorded.add((
        options.method,
        options.path,
        Map<String, dynamic>.from(options.queryParameters),
        options.data,
      ));
      dynamic body;
      if (options.method == 'GET' && options.path == '/api/meal-plan') {
        body = null;
      } else if (options.method == 'POST' && options.path == '/api/meal-plan') {
        body = {
          'id': 'mp_1',
          'period': 'weekly',
          'createdAt': '2026-12-20T00:00:00Z',
          'summaryNote': 'High protein week',
          'days': [
            {
              'dayLabel': 'Day 1',
              'revision': 1,
              'totalCalories': 1800,
              'meals': [
                {
                  'mealType': 'lunch',
                  'title': 'Chicken Rice',
                  'description': 'Lean breast and rice',
                  'calories': 600,
                  'proteinG': 42,
                  'carbsG': 62,
                  'fatG': 16,
                },
              ],
            },
          ],
        };
      } else if (options.method == 'GET' && options.path == '/api/activity-plan') {
        body = {
          'id': 'ap_1',
          'createdAt': '2026-12-20T00:00:00Z',
          'summaryNote': '3x strength + walking',
          'days': [
            {
              'dayLabel': 'Mon',
              'revision': 0,
              'isRestDay': false,
              'totalDurationMin': 30,
              'totalCalories': 180,
              'activities': [
                {
                  'title': 'Brisk Walk',
                  'category': 'cardio',
                  'durationMin': 30,
                  'intensity': 'moderate',
                  'estimatedCalories': 180,
                  'description': 'Steady pace',
                },
              ],
            },
          ],
        };
      } else if (options.method == 'GET' && options.path == '/api/reviews') {
        body = [
          {
            'id': '2026-12-20',
            'weekStart': '2026-12-14',
            'weekEnd': '2026-12-20',
            'createdAt': '2026-12-20T00:00:00Z',
            'summary': 'Great week',
            'highlights': ['Logged 6/7 days'],
            'improvements': ['Track snacks'],
            'nextWeekFocus': 'Hit 115g protein',
            'stats': {
              'weekStart': '2026-12-14',
              'weekEnd': '2026-12-20',
              'daysLogged': 6,
              'consistencyPct': 86,
              'avgCalories': 1920,
              'targetCalories': 2000,
              'avgProteinG': 110,
              'avgCarbsG': 200,
              'avgFatG': 62,
              'totalMealsLogged': 18,
              'totalCaloriesBurned': 720,
              'totalActiveMinutes': 140,
              'workoutSessions': 4,
            },
          },
        ];
      } else if (options.method == 'POST' && options.path == '/api/reviews/generate') {
        body = {
          'id': '2026-12-20',
          'weekStart': '2026-12-14',
          'weekEnd': '2026-12-20',
          'createdAt': '2026-12-20T01:00:00Z',
          'summary': 'Regenerated review',
          'highlights': [],
          'improvements': [],
          'nextWeekFocus': 'Keep steady',
          'stats': {},
        };
      } else if (options.method == 'GET' && options.path == '/api/consult') {
        body = {
          'messages': [
            {
              'id': 'm1',
              'role': 'user',
              'text': 'Best snack?',
              'createdAt': '2026-12-20T01:00:00Z',
            },
            {
              'id': 'm2',
              'role': 'assistant',
              'text': 'Greek yogurt with fruit.',
              'createdAt': '2026-12-20T01:00:01Z',
            },
          ],
        };
      } else if (options.method == 'POST' && options.path == '/api/consult') {
        body = {'answer': 'Aim for 30g protein at dinner.'};
      } else {
        body = {'ok': true};
      }

      return ResponseBody.fromString(
        jsonEncode(body),
        200,
        headers: {Headers.contentTypeHeader: ['application/json']},
      );
    });

    final client = KalreApiClient(dio: dio);

    expect(await client.getMealPlan(), isNull);
    final mp = await client.generateMealPlan(period: 'weekly');
    expect(mp.period, 'weekly');
    expect(mp.days.first.meals.first.title, 'Chicken Rice');
    await client.regenerateMealPlanDay(planId: 'mp_1', dayIndex: 0, revision: 1);

    final ap = await client.getActivityPlan();
    expect(ap?.days.first.activities.first.title, 'Brisk Walk');
    await client.regenerateActivityPlanDay(planId: 'ap_1', dayIndex: 0, revision: 0);

    final reviews = await client.getReviews();
    expect(reviews, hasLength(1));
    expect(reviews.first.stats.consistencyPct, 86);

    final regen = await client.generateReview(force: true);
    expect(regen.summary, 'Regenerated review');
    expect(recorded.last.$3['force'], 'true');

    final msgs = await client.getConsultMessages();
    expect(msgs, hasLength(2));
    expect(msgs.last.isUser, isFalse);

    final reply = await client.consult('Dinner tip?');
    expect(reply, 'Aim for 30g protein at dinner.');
  });

  test('KalreApiClient handles Wave 9 Billing, Links, Goals, and Delete Account', () async {
    final recorded = <(String, String, dynamic)>[];
    final dio = Dio(BaseOptions(baseUrl: 'https://kalre.web.app'));
    dio.httpClientAdapter = _StubAdapter((options) {
      recorded.add((options.method, options.path, options.data));
      final body = switch (options.path) {
        '/api/billing' => {
          'status': {
            'allowed': true,
            'expiresAt': '2026-12-27T00:00:00Z',
            'source': 'trial',
          },
          'iapAvailable': false,
          'pppCatalog': {
            'plans': [
              {
                'id': 'monthly',
                'label': 'Monthly',
                'currency': 'IDR',
                'amount': 49000,
                'days': 30,
              },
            ],
          },
        },
        '/api/account/links' => {
          'currentProvider': 'firebase',
          'currentEmail': 'ari@kalre.app',
          'canUnlinkTelegram': true,
          'canUnlinkFirebase': false,
          'providers': [
            {
              'provider': 'firebase',
              'email': 'ari@kalre.app',
              'signInProvider': 'password',
            },
            {'provider': 'telegram', 'username': 'arikalre'},
          ],
        },
        '/api/account/link/telegram/challenge' => {
          'challenge': 'chg_123',
          'telegramUrl': 'https://t.me/kalrebot?start=chg_123',
        },
        _ => {'ok': true},
      };
      return ResponseBody.fromString(
        jsonEncode(body),
        200,
        headers: {Headers.contentTypeHeader: ['application/json']},
      );
    });

    final client = KalreApiClient(dio: dio);

    final billing = await client.getBilling();
    expect(billing.allowed, isTrue);
    expect(billing.source, 'trial');
    expect(billing.plans, hasLength(1));
    expect(billing.plans.first.priceLabel, 'IDR 49000');

    final links = await client.getAccountLinks();
    expect(links.hasFirebase, isTrue);
    expect(links.hasTelegram, isTrue);
    expect(links.canUnlinkTelegram, isTrue);

    final challenge = await client.createTelegramLinkChallenge();
    expect(challenge.challenge, 'chg_123');

    await client.unlinkProvider('telegram');
    await client.updateGoal(
      goal: 'lose',
      goalPace: 'moderate',
      targetWeightKg: 67.5,
    );
    await client.updateDietaryPreferences(dietaryPreferences: 'halal');
    await client.deleteAccount();

    expect(recorded[3].$1, 'DELETE');
    expect(recorded[3].$2, '/api/account/links/telegram');
    expect(recorded[4].$1, 'PATCH');
    expect(recorded[4].$2, '/api/profile/goal');
    expect(
      recorded[4].$3,
      equals({'goal': 'lose', 'goalPace': 'moderate', 'targetWeightKg': 67.5}),
    );
    expect(recorded[5].$2, '/api/profile/dietary-preferences');
    expect(recorded[6].$1, 'DELETE');
    expect(recorded[6].$2, '/api/account');
    expect(recorded[6].$3, equals({'confirm': 'DELETE'}));
  });
}
