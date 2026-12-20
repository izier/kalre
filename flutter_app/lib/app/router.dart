import 'package:cupertino_ui/cupertino_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../core/auth/kalre_auth_provider.dart';
import '../features/auth/auth_page.dart';
import '../features/landing/landing_page.dart';
import '../features/shell/kalre_app_shell_page.dart';

class KalreRoutes {
  KalreRoutes._();

  static const String landing = '/landing';
  static const String auth = '/auth';
  static const String app = '/app';
}

final kalreRouterProvider = Provider<GoRouter>((ref) {
  final authRefresh = ValueNotifier<int>(0);
  ref.listen<KalreAuthState>(kalreAuthProvider, (_, _) {
    authRefresh.value++;
  });
  ref.onDispose(authRefresh.dispose);

  final router = GoRouter(
    initialLocation: KalreRoutes.landing,
    refreshListenable: authRefresh,
    redirect: (context, state) {
      final auth = ref.read(kalreAuthProvider);
      final location = state.matchedLocation;

      if (location == KalreRoutes.app && !auth.canAccessApp) {
        return KalreRoutes.auth;
      }
      if (location == KalreRoutes.auth && auth.isAuthenticated) {
        return KalreRoutes.app;
      }
      return null;
    },
    routes: [
      GoRoute(
        path: '/',
        redirect: (_, _) => KalreRoutes.landing,
      ),
      GoRoute(
        path: KalreRoutes.landing,
        pageBuilder: (context, state) => const CupertinoPage(
          child: KalreLandingPage(),
        ),
      ),
      GoRoute(
        path: KalreRoutes.auth,
        pageBuilder: (context, state) => CupertinoPage(
          child: KalreAuthPage(
            initialMode: state.uri.queryParameters['mode'] ?? 'signin',
          ),
        ),
      ),
      GoRoute(
        path: KalreRoutes.app,
        pageBuilder: (context, state) => const CupertinoPage(
          child: KalreAppShellPage(),
        ),
      ),
    ],
  );
  ref.onDispose(router.dispose);
  return router;
});
