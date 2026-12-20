import 'dart:async';
import 'dart:io';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:kalre_app/core/auth/kalre_auth_provider.dart';
import 'package:kalre_app/core/models/kalre_models.dart';
import 'package:kalre_app/core/settings/app_settings_provider.dart';
import 'package:kalre_app/core/api/kalre_api_client.dart';
import 'package:kalre_app/main.dart';
import 'package:material_ui/material_ui.dart';

class _FakeAuthRepository implements KalreAuthRepository {
  KalreAuthUser? _user;
  final _ctrl = StreamController<KalreAuthUser?>.broadcast();
  bool shouldFail = false;

  @override
  bool get isAvailable => true;

  @override
  KalreAuthUser? get currentUser => _user;

  @override
  Stream<KalreAuthUser?> authStateChanges() => _ctrl.stream;

  @override
  Future<KalreAuthUser> signInWithEmail(String email, String password) async {
    if (shouldFail) throw const KalreAuthException('invalid-credential');
    _user = KalreAuthUser(
      uid: 'uid_test_1',
      email: email,
      displayName: 'Test User',
      emailVerified: true,
    );
    _ctrl.add(_user);
    return _user!;
  }

  @override
  Future<KalreAuthUser> signUpWithEmail(String email, String password) =>
      signInWithEmail(email, password);

  @override
  Future<void> sendPasswordReset(String email) async {}

  @override
  Future<void> sendEmailVerification() async {}

  @override
  Future<KalreAuthUser?> reloadUser() async => _user;

  @override
  Future<String?> getIdToken({bool forceRefresh = false}) async =>
      _user == null ? null : 'fake-id-token';

  @override
  Future<void> signOut() async {
    _user = null;
    _ctrl.add(null);
  }
}

class _FakeKalreApiClient extends KalreApiClient {
  _FakeKalreApiClient() : super(baseUrl: 'https://example.invalid');

  @override
  Future<KalreDashboardPayload> getDashboard({
    int days = 7,
    String? date,
  }) async {
    return KalreDashboardPayload.fromJson({
      'user': {
        'telegramId': 'web_test_1',
        'firstName': 'Ari',
        'language': 'en',
        'goal': 'lose',
        'onboardingStep': 'complete',
        'targets': {
          'method': 'eer-2023',
          'tdee': 2400,
          'calories': 2000,
          'proteinG': 120,
          'carbsG': 220,
          'fatG': 65,
          'fiberG': 28,
        },
      },
      'todayKey': '2026-12-20',
      'selectedDateKey': '2026-12-20',
      'selectedDateTotals': {
        'calories': 500,
        'proteinG': 35,
        'carbsG': 50,
        'fatG': 15,
        'fiberG': 6,
      },
      'selectedDateProgress': {
        'caloriesEaten': 500,
        'caloriesTarget': 2000,
        'caloriesRemaining': 1500,
        'proteinEatenG': 35,
        'proteinTargetG': 120,
        'proteinRemainingG': 85,
      },
      'selectedDateLogs': [
        {
          'id': 'log_1',
          'dateKey': '2026-12-20',
          'loggedAt': '2026-12-20T07:00:00Z',
          'mealType': 'breakfast',
          'items': [
            {
              'name': 'Live Chicken Bowl',
              'grams': 300,
              'calories': 500,
              'proteinG': 35,
              'carbsG': 50,
              'fatG': 15,
              'fiberG': 6,
            },
          ],
          'totals': {
            'calories': 500,
            'proteinG': 35,
            'carbsG': 50,
            'fatG': 15,
            'fiberG': 6,
          },
        },
      ],
      'selectedDateActivities': [],
      'selectedDateActivityTotals': {
        'caloriesBurned': 120,
        'durationMin': 25,
        'sessionsCount': 1,
      },
      'series': [],
      'weights': [],
      'streakDays': 7,
      'aiQuota': {'used': 2, 'limit': 15, 'remaining': 13},
    });
  }
}

void main() {
  testWidgets(
    'Kalre interactive 4-mode landing works across 320px to 1600px in light and dark',
    (tester) async {
      const viewports = [
        Size(320, 568),
        Size(390, 844),
        Size(768, 1024),
        Size(1280, 800),
        Size(1600, 900),
      ];

      for (final size in viewports) {
        for (final mode in [ThemeMode.light, ThemeMode.dark]) {
          tester.view.physicalSize = size;
          tester.view.devicePixelRatio = 1.0;
          addTearDown(() {
            tester.view.resetPhysicalSize();
            tester.view.resetDevicePixelRatio();
          });

          await tester.pumpWidget(
            ProviderScope(
              overrides: [
                kalreSettingsProvider.overrideWith(
                  () => _PresetSettings(mode, const Locale('en')),
                ),
              ],
              child: const KalreApp(),
            ),
          );
          await tester.pumpAndSettle();
          expect(find.byKey(const Key('kalre_demo_stage')), findsOneWidget);
          expect(tester.takeException(), isNull);
        }
      }
    },
  );

  testWidgets(
    'Kalre validates auth, signs in to live dashboard, and supports preview mode + quick log',
    (tester) async {
      tester.view.physicalSize = const Size(1280, 800);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(() {
        tester.view.resetPhysicalSize();
        tester.view.resetDevicePixelRatio();
      });

      final fakeAuth = _FakeAuthRepository();
      final fakeApi = _FakeKalreApiClient();

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            kalreSettingsProvider.overrideWith(
              () => _PresetSettings(ThemeMode.light, const Locale('en')),
            ),
            kalreAuthRepositoryProvider.overrideWithValue(fakeAuth),
            kalreApiClientProvider.overrideWithValue(fakeApi),
          ],
          child: const KalreApp(),
        ),
      );
      await tester.pumpAndSettle();

      // Switch landing modes
      await tester.tap(find.text('1.5x'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('2. Check Before Ordering'));
      await tester.pumpAndSettle();
      expect(find.text('RANKED LUNCH OPTIONS'), findsOneWidget);
      expect(tester.takeException(), isNull, reason: 'after landing Check');

      // Navigate to Auth
      await tester.tap(find.text('Sign in').first);
      await tester.pumpAndSettle();
      expect(find.text('Continue with Google'), findsOneWidget);
      expect(tester.takeException(), isNull, reason: 'after navigating to Auth');

      // Inline validation catches empty email/password
      await tester.tap(find.text('Sign in').last);
      await tester.pumpAndSettle();
      expect(find.text('Enter your email address.'), findsOneWidget);
      expect(find.text('Enter your password.'), findsOneWidget);
      expect(tester.takeException(), isNull, reason: 'after Auth inline errors');

      // Sign in with valid credentials -> live dashboard
      final fields = find.byType(TextField);
      await tester.enterText(fields.at(0), 'ari@kalre.app');
      await tester.enterText(fields.at(1), 'secret123');
      await tester.tap(find.text('Sign in').last);
      await tester.pumpAndSettle();

      expect(find.text('1,500 kcal'), findsOneWidget);
      expect(find.text('Live Chicken Bowl'), findsOneWidget);
      expect(tester.takeException(), isNull, reason: 'after live dashboard');
    },
  );

  testWidgets('Kalre preview mode allows 1-line quick meal log in sheet', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(() {
      tester.view.resetPhysicalSize();
      tester.view.resetDevicePixelRatio();
    });

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          kalreSettingsProvider.overrideWith(
            () => _PresetSettings(ThemeMode.light, const Locale('en')),
          ),
          kalreAuthRepositoryProvider.overrideWithValue(_FakeAuthRepository()),
        ],
        child: const KalreApp(),
      ),
    );
    await tester.pumpAndSettle();

    await tester.tap(find.text('Sign in').first);
    await tester.pumpAndSettle();

    await tester.ensureVisible(find.text('Preview app'));
    await tester.tap(find.text('Preview app'));
    await tester.pumpAndSettle();

    expect(find.text('Preview mode · Sample local data'), findsOneWidget);

    await tester.tap(find.text('Quick Log').first);
    await tester.pumpAndSettle();

    await tester.enterText(find.byType(TextField), 'Iced matcha latte');
    await tester.tap(find.text('Save log'));
    await tester.pumpAndSettle();

    expect(find.text('Iced matcha latte'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets(
    'Kalre Wave 7 Today diary supports date strip, activity/weight/barcode capture, edit/scale/delete, and meal check/compare',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(() {
        tester.view.resetPhysicalSize();
        tester.view.resetDevicePixelRatio();
      });

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            kalreSettingsProvider.overrideWith(
              () => _PresetSettings(ThemeMode.light, const Locale('en')),
            ),
            kalreAuthRepositoryProvider.overrideWithValue(_FakeAuthRepository()),
          ],
          child: const KalreApp(),
        ),
      );
      await tester.pumpAndSettle();

      // Enter preview mode
      await tester.tap(find.text('Sign in').first);
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text('Preview app'));
      await tester.tap(find.text('Preview app'));
      await tester.pumpAndSettle();

      // Date strip previous week button works
      expect(find.byTooltip('Previous week'), findsOneWidget);
      await tester.tap(find.byTooltip('Previous week'));
      await tester.pumpAndSettle();
      expect(find.byTooltip('Next week'), findsOneWidget);
      await tester.tap(find.byTooltip('Next week'));
      await tester.pumpAndSettle();

      // Quick capture -> Activity
      await tester.tap(find.text('Quick Log').first);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Activity'));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField).first, 'Morning jog 20 min');
      await tester.tap(find.text('Save log'));
      await tester.pumpAndSettle();
      expect(find.text('Morning jog 20 min'), findsOneWidget);

      // Quick capture -> Weight validation then valid save
      await tester.tap(find.text('Quick Log').first);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Weight'));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField).first, '10');
      await tester.tap(find.text('Save log'));
      await tester.pumpAndSettle();
      expect(find.text('Enter a weight between 30–300 kg.'), findsOneWidget);
      await tester.enterText(find.byType(TextField).first, '71.5');
      await tester.tap(find.text('Save log'));
      await tester.pumpAndSettle();
      expect(find.text('71.5 kg'), findsOneWidget);

      // Quick capture -> Barcode lookup & log
      await tester.tap(find.text('Quick Log').first);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Barcode'));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField).first, '8992761131015');
      await tester.tap(find.text('Look up'));
      await tester.pumpAndSettle();
      expect(find.text('Low-Fat Protein Milk'), findsOneWidget);
      await tester.tap(find.text('Log product'));
      await tester.pumpAndSettle();
      expect(find.text('Low-Fat Protein Milk'), findsOneWidget);

      // Edit logged meal -> scale 1.5x -> save
      await tester.drag(find.byType(ListView).first, const Offset(0, -400));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text('Grilled chicken rice'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Grilled chicken rice'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('1.5×'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Save'));
      await tester.pumpAndSettle();
      expect(find.text('840 kcal'), findsOneWidget);

      // Edit logged meal -> delete
      await tester.ensureVisible(find.text('Low-Fat Protein Milk'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Low-Fat Protein Milk'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Delete'));
      await tester.pumpAndSettle();
      expect(find.text('Low-Fat Protein Milk'), findsNothing);

      // Meal check -> single check + log full
      await tester.ensureVisible(find.text('Check / Compare'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Check / Compare'));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField).first, 'Salmon poke bowl');
      await tester.tap(find.text('Check now'));
      await tester.pumpAndSettle();
      expect(find.text('Within target'), findsOneWidget);
      await tester.tap(find.text('Log full'));
      await tester.pumpAndSettle();
      expect(find.text('Salmon poke bowl'), findsOneWidget);

      // Meal check -> compare 2 options (let toast auto-dismiss first)
      await tester.pump(const Duration(seconds: 4));
      await tester.pumpAndSettle();
      await tester.drag(find.byType(ListView).first, const Offset(0, 180));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Check / Compare'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Compare'));
      await tester.pumpAndSettle();
      final compareFields = find.byType(TextField);
      await tester.enterText(compareFields.at(0), 'Grilled fish plate');
      await tester.enterText(compareFields.at(1), 'Crispy burger meal');
      await tester.tap(find.text('Compare options'));
      await tester.pumpAndSettle();
      expect(find.text('Top pick'), findsOneWidget);
      expect(find.text('Grilled fish plate'), findsNWidgets(2));
      expect(find.text('420 kcal · P 34g'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'Kalre Wave 8 Plans, Progress (7d/30d + reviews), and Consult tabs work in preview mode',
    (tester) async {
      tester.view.physicalSize = const Size(1280, 800);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(() {
        tester.view.resetPhysicalSize();
        tester.view.resetDevicePixelRatio();
      });

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            kalreSettingsProvider.overrideWith(
              () => _PresetSettings(ThemeMode.light, const Locale('en')),
            ),
            kalreAuthRepositoryProvider.overrideWithValue(_FakeAuthRepository()),
          ],
          child: const KalreApp(),
        ),
      );
      await tester.pumpAndSettle();

      // Enter preview mode
      await tester.tap(find.text('Sign in').first);
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text('Preview app'));
      await tester.tap(find.text('Preview app'));
      await tester.pumpAndSettle();

      // Plans tab -> switch to Weekly -> Regenerate -> switch to Activity
      await tester.tap(find.text('Plans').first);
      await tester.pumpAndSettle();
      expect(find.text('Scrambled eggs & wheat toast'), findsOneWidget);
      await tester.tap(find.text('Weekly'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Regenerate'));
      await tester.pumpAndSettle();
      expect(find.text('Protein oats & berries'), findsOneWidget);
      await tester.tap(find.text('Activity'));
      await tester.pumpAndSettle();
      expect(find.text('Evening brisk walk'), findsOneWidget);
      await tester.tap(find.text('Regenerate day').first);
      await tester.pumpAndSettle();
      expect(find.text('Light cycling'), findsOneWidget);

      // Progress tab -> switch 7d to 30d -> generate review
      await tester.tap(find.text('Progress').first);
      await tester.pumpAndSettle();
      expect(find.text('Calorie trend'), findsOneWidget);
      expect(find.text('Weight trend'), findsOneWidget);
      await tester.tap(find.text('30 days'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Generate review'));
      await tester.pumpAndSettle();
      expect(find.text('Weekly reviews'), findsOneWidget);
      expect(find.text('86% Consistency'), findsWidgets);

      // Consult tab -> tap starter prompt -> send custom message
      await tester.tap(find.text('Consult').first);
      await tester.pumpAndSettle();
      await tester.tap(find.text('High-protein dinner ideas?'));
      await tester.pumpAndSettle();
      expect(find.text('High-protein dinner ideas?'), findsOneWidget);
      expect(
        find.textContaining('25–35g of lean protein'),
        findsOneWidget,
      );
      await tester.enterText(find.byType(TextField), 'What about post-workout?');
      await tester.tap(find.text('Send'));
      await tester.pumpAndSettle();
      expect(find.text('What about post-workout?'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'Kalre Wave 9 Settings sheet covers General, Goals, Billing, and Links without overflow',
    (tester) async {
      for (final size in [const Size(320, 640), const Size(1280, 800)]) {
        for (final mode in [ThemeMode.light, ThemeMode.dark]) {
          tester.view.physicalSize = size;
          tester.view.devicePixelRatio = 1.0;
          addTearDown(() {
            tester.view.resetPhysicalSize();
            tester.view.resetDevicePixelRatio();
          });

          await tester.pumpWidget(
            ProviderScope(
              key: UniqueKey(),
              overrides: [
                kalreSettingsProvider.overrideWith(
                  () => _PresetSettings(mode, const Locale('en')),
                ),
                kalreAuthRepositoryProvider
                    .overrideWithValue(_FakeAuthRepository()),
              ],
              child: const KalreApp(),
            ),
          );
          await tester.pumpAndSettle();

          await tester.tap(find.text('Sign in').first);
          await tester.pumpAndSettle();
          await tester.ensureVisible(find.text('Preview app'));
          await tester.tap(find.text('Preview app'));
          await tester.pumpAndSettle();
          // Let entry toast auto-dismiss so it doesn't cover the 320px app bar button
          await tester.pump(const Duration(seconds: 4));
          await tester.pumpAndSettle();

          await tester.tap(find.byTooltip('Settings').first);
          await tester.pumpAndSettle();

          // Goals tab
          await tester.tap(find.text('Goals'));
          await tester.pumpAndSettle();
          expect(find.text('Primary goal'), findsOneWidget);

          // Billing tab
          await tester.tap(find.text('Billing'));
          await tester.pumpAndSettle();
          expect(find.text('Access status'), findsOneWidget);
          expect(find.text('Monthly'), findsOneWidget);

          // Links tab -> generate Telegram challenge
          await tester.tap(find.text('Links'));
          await tester.pumpAndSettle();
          expect(find.text('LINKED ACCOUNTS'), findsOneWidget);
          await tester.ensureVisible(find.text('Link Telegram'));
          await tester.pumpAndSettle();
          await tester.tap(find.text('Link Telegram'));
          await tester.pumpAndSettle();
          expect(
            find.textContaining('https://t.me/kalrebot?start='),
            findsOneWidget,
          );
          await tester.tap(find.byTooltip('Close'));
          await tester.pumpAndSettle();
          expect(tester.takeException(), isNull);
        }
      }
    },
  );

  testWidgets('Kalre respects reduced motion cleanly', (tester) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1.0;
    tester.platformDispatcher.accessibilityFeaturesTestValue =
        const FakeAccessibilityFeatures(disableAnimations: true);
    addTearDown(() {
      tester.platformDispatcher.clearAccessibilityFeaturesTestValue();
      tester.view.resetPhysicalSize();
      tester.view.resetDevicePixelRatio();
    });

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          kalreSettingsProvider.overrideWith(
            () => _PresetSettings(ThemeMode.light, const Locale('id')),
          ),
        ],
        child: const KalreApp(),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text('Cek'));
    await tester.pumpAndSettle();
    expect(find.text('BANDINGKAN MAKAN SIANG'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  test('Kalre Flutter lib contains zero forbidden cross-brand references', () {
    final files = Directory('lib')
        .listSync(recursive: true)
        .whereType<File>()
        .where((f) => f.path.endsWith('.dart'));
    for (final file in files) {
      final text = file.readAsStringSync().toLowerCase();
      expect(
        text.contains('slera'),
        isFalse,
        reason: 'Found forbidden cross-brand reference in ${file.path}',
      );
    }
  });
}

class _PresetSettings extends KalreSettingsNotifier {
  _PresetSettings(this._mode, this._locale);
  final ThemeMode _mode;
  final Locale _locale;

  @override
  KalreSettingsState build() =>
      KalreSettingsState(themeMode: _mode, locale: _locale);
}
