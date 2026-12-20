import 'package:cupertino_ui/cupertino_ui.dart' show GlobalCupertinoLocalizations;
import 'package:flutter_localizations/flutter_localizations.dart'
    show GlobalWidgetsLocalizations;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'app/router.dart';
import 'core/config/firebase_config.dart';
import 'core/settings/app_settings_provider.dart';
import 'design_system/kalre_ds.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await tryInitializeKalreFirebase();
  runApp(const ProviderScope(child: KalreApp()));
}

class KalreApp extends ConsumerWidget {
  const KalreApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final settings = ref.watch(kalreSettingsProvider);
    final router = ref.watch(kalreRouterProvider);

    return MaterialApp.router(
      debugShowCheckedModeBanner: false,
      title: 'kalre',
      theme: kalreLightTheme,
      darkTheme: kalreDarkTheme,
      themeMode: settings.themeMode,
      locale: settings.locale,
      supportedLocales: const [Locale('en'), Locale('id')],
      localizationsDelegates: const [
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      scrollBehavior: const KalreScrollBehavior(),
      routerConfig: router,
    );
  }
}
