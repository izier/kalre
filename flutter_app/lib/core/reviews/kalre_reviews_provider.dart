import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../api/kalre_api_client.dart';
import '../auth/kalre_auth_provider.dart';
import '../models/kalre_models.dart';
import '../settings/app_settings_provider.dart';

class KalreReviewsNotifier extends AsyncNotifier<List<KalreWeeklyReview>> {
  @override
  Future<List<KalreWeeklyReview>> build() async {
    final auth = ref.watch(kalreAuthProvider);
    final isId =
        ref.watch(kalreSettingsProvider.select((s) => s.locale.languageCode)) ==
        'id';

    if (auth.status != KalreAuthStatus.authenticated) {
      return [KalreWeeklyReview.preview(isId: isId)];
    }

    return ref.read(kalreApiClientProvider).getReviews();
  }

  Future<void> refresh() async {
    final auth = ref.read(kalreAuthProvider);
    if (auth.status != KalreAuthStatus.authenticated) return;
    state = const AsyncLoading();
    state = await AsyncValue.guard(
      () => ref.read(kalreApiClientProvider).getReviews(),
    );
  }

  Future<KalreWeeklyReview> generate({bool force = false}) async {
    final auth = ref.read(kalreAuthProvider);
    final isId = ref.read(kalreSettingsProvider).locale.languageCode == 'id';
    final current = state.asData?.value ?? const [];

    if (auth.status != KalreAuthStatus.authenticated) {
      final preview = KalreWeeklyReview.preview(isId: isId);
      final updated = [
        KalreWeeklyReview(
          id: 'preview_review_${DateTime.now().microsecondsSinceEpoch}',
          weekStart: preview.weekStart,
          weekEnd: preview.weekEnd,
          createdAt: DateTime.now().toIso8601String(),
          stats: preview.stats,
          summary: preview.summary,
          highlights: preview.highlights,
          improvements: preview.improvements,
          nextWeekFocus: preview.nextWeekFocus,
        ),
        ...current,
      ];
      state = AsyncData(updated.take(4).toList(growable: false));
      return updated.first;
    }

    final review =
        await ref.read(kalreApiClientProvider).generateReview(force: force);
    final rest = current.where((r) => r.id != review.id).toList(growable: false);
    state = AsyncData([review, ...rest]);
    return review;
  }
}

final kalreReviewsProvider =
    AsyncNotifierProvider<KalreReviewsNotifier, List<KalreWeeklyReview>>(
      KalreReviewsNotifier.new,
    );
