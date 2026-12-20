import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../api/kalre_api_client.dart';
import '../auth/kalre_auth_provider.dart';
import '../models/kalre_models.dart';
import '../settings/app_settings_provider.dart';

class KalreConsultNotifier extends AsyncNotifier<List<KalreChatMessage>> {
  @override
  Future<List<KalreChatMessage>> build() async {
    final auth = ref.watch(kalreAuthProvider);
    if (auth.status != KalreAuthStatus.authenticated) {
      return const [];
    }
    return ref.read(kalreApiClientProvider).getConsultMessages();
  }

  Future<void> refresh() async {
    final auth = ref.read(kalreAuthProvider);
    if (auth.status != KalreAuthStatus.authenticated) return;
    state = const AsyncLoading();
    state = await AsyncValue.guard(
      () => ref.read(kalreApiClientProvider).getConsultMessages(),
    );
  }

  Future<String> ask(String question) async {
    final trimmed = question.trim();
    final now = DateTime.now();
    final userMsg = KalreChatMessage(
      id: 'u_${now.microsecondsSinceEpoch}',
      role: 'user',
      text: trimmed,
      createdAt: now.toIso8601String(),
    );
    final current = state.asData?.value ?? const [];
    state = AsyncData([...current, userMsg]);

    final auth = ref.read(kalreAuthProvider);
    if (auth.status != KalreAuthStatus.authenticated) {
      final isId = ref.read(kalreSettingsProvider).locale.languageCode == 'id';
      final reply = isId
          ? 'Untuk pertanyaan "$trimmed": fokus pada sumber protein rendah lemak (ayam panggang, ikan, tahu/tempe) sekitar 25–35g per porsi dan seimbangkan dengan sayur berserat tinggi.'
          : 'For "$trimmed": anchor the meal around 25–35g of lean protein (grilled chicken, fish, tofu/tempeh) and pair with fiber-rich vegetables to stay full within target.';
      final botMsg = KalreChatMessage(
        id: 'a_${DateTime.now().microsecondsSinceEpoch}',
        role: 'assistant',
        text: reply,
        createdAt: DateTime.now().toIso8601String(),
      );
      state = AsyncData([...current, userMsg, botMsg]);
      return reply;
    }

    try {
      final answer = await ref.read(kalreApiClientProvider).consult(trimmed);
      final botMsg = KalreChatMessage(
        id: 'a_${DateTime.now().microsecondsSinceEpoch}',
        role: 'assistant',
        text: answer,
        createdAt: DateTime.now().toIso8601String(),
      );
      state = AsyncData([...current, userMsg, botMsg]);
      return answer;
    } catch (_) {
      state = AsyncData(current);
      rethrow;
    }
  }
}

final kalreConsultProvider =
    AsyncNotifierProvider<KalreConsultNotifier, List<KalreChatMessage>>(
      KalreConsultNotifier.new,
    );
