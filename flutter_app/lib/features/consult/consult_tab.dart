import 'package:cupertino_ui/cupertino_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/auth/kalre_auth_provider.dart';
import '../../core/consult/kalre_consult_provider.dart';
import '../../core/i18n/kalre_strings.dart';
import '../../core/models/kalre_models.dart';
import '../../design_system/kalre_ds.dart';

class KalreConsultTab extends ConsumerStatefulWidget {
  const KalreConsultTab({
    super.key,
    required this.dashboardData,
  });

  final KalreDashboardPayload dashboardData;

  @override
  ConsumerState<KalreConsultTab> createState() => _KalreConsultTabState();
}

class _KalreConsultTabState extends ConsumerState<KalreConsultTab> {
  final _inputCtrl = TextEditingController();
  bool _sending = false;
  String? _inlineError;

  @override
  void dispose() {
    _inputCtrl.dispose();
    super.dispose();
  }

  Future<void> _send(KalreStrings s, [String? preset]) async {
    final text = (preset ?? _inputCtrl.text).trim();
    if (text.isEmpty || _sending) return;
    if (preset == null) _inputCtrl.clear();

    setState(() {
      _sending = true;
      _inlineError = null;
    });
    try {
      await ref.read(kalreConsultProvider.notifier).ask(text);
    } on KalreApiException catch (e) {
      if (!mounted) return;
      setState(() => _inlineError = e.message);
    } catch (_) {
      if (!mounted) return;
      setState(() => _inlineError = s.consultFailed);
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = KalreStrings.of(context);
    final ext = KalreThemeExtension.of(context);
    final auth = ref.watch(kalreAuthProvider);
    final messagesAsync = ref.watch(kalreConsultProvider);
    final data = widget.dashboardData;
    final quota = data.aiQuota;
    final unverifiedBlocked =
        auth.isAuthenticated && auth.user?.emailVerified == false;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        KalreSurfaceCard(
          padding: const EdgeInsets.all(14),
          child: Row(
            children: [
              Container(
                width: 36,
                height: 36,
                decoration: BoxDecoration(
                  color: ext.primarySoft,
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Icon(
                  CupertinoIcons.sparkles,
                  size: 18,
                  color: ext.primaryText,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    if (quota != null)
                      Text(
                        '${quota.remaining} / ${quota.limit} ${s.aiChecksLeft}',
                        style: KalreTypography.subheadStrong.copyWith(
                          color: ext.primaryText,
                          fontFeatures: KalreTypography.tabular,
                        ),
                      ),
                    if (data.selectedDateInsight != null &&
                        data.selectedDateInsight!.headline.isNotEmpty)
                      Text(
                        data.selectedDateInsight!.headline,
                        style: KalreTypography.caption.copyWith(
                          color: ext.textSecondary,
                        ),
                      ),
                  ],
                ),
              ),
            ],
          ),
        ),
        if (unverifiedBlocked) ...[
          const SizedBox(height: 10),
          KalreSurfaceCard(
            variant: KalreSurfaceVariant.muted,
            borderColor: ext.warning,
            padding: const EdgeInsets.all(12),
            child: Text(
              s.consultVerifyWarning,
              style: KalreTypography.footnote.copyWith(
                color: ext.warning,
                fontWeight: FontWeight.w600,
              ),
            ),
          ),
        ],
        const SizedBox(height: 12),
        messagesAsync.when(
          loading: () => const KalreSurfaceCard(
            child: Padding(
              padding: EdgeInsets.symmetric(vertical: 24),
              child: Center(child: CupertinoActivityIndicator()),
            ),
          ),
          error: (_, _) => KalreSurfaceCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  s.consultFailed,
                  style: KalreTypography.subhead.copyWith(color: ext.danger),
                ),
                const SizedBox(height: 8),
                KalreButton.secondary(
                  size: KalreButtonSize.sm,
                  label: s.retry,
                  onPressed: () =>
                      ref.read(kalreConsultProvider.notifier).refresh(),
                ),
              ],
            ),
          ),
          data: (messages) {
            if (messages.isEmpty) {
              return Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  KalreSurfaceCard(
                    variant: KalreSurfaceVariant.muted,
                    padding: const EdgeInsets.all(16),
                    child: Text(
                      s.consultEmpty,
                      style: KalreTypography.subhead.copyWith(
                        color: ext.textSecondary,
                      ),
                    ),
                  ),
                  const SizedBox(height: 10),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      for (final prompt in s.consultStarters)
                        KalreButton.secondary(
                          size: KalreButtonSize.sm,
                          label: prompt,
                          onPressed: unverifiedBlocked || _sending
                              ? null
                              : () => _send(s, prompt),
                        ),
                    ],
                  ),
                ],
              );
            }

            return Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                for (var i = 0; i < messages.length; i++) ...[
                  if (i > 0) const SizedBox(height: 8),
                  _MessageBubble(message: messages[i], ext: ext),
                ],
              ],
            );
          },
        ),
        const SizedBox(height: 14),
        KalreSurfaceCard(
          padding: const EdgeInsets.all(12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              KalreTextField(
                controller: _inputCtrl,
                label: s.tabConsult,
                hint: s.consultInputHint,
                errorText: _inlineError,
                onChanged: (_) {
                  if (_inlineError != null) {
                    setState(() => _inlineError = null);
                  }
                },
              ),
              const SizedBox(height: 8),
              KalreButton.primary(
                fullWidth: true,
                loading: _sending,
                icon: const Icon(CupertinoIcons.arrow_up_circle_fill),
                label: s.consultSend,
                onPressed: unverifiedBlocked || _sending ? null : () => _send(s),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

class _MessageBubble extends StatelessWidget {
  const _MessageBubble({
    required this.message,
    required this.ext,
  });

  final KalreChatMessage message;
  final KalreThemeExtension ext;

  @override
  Widget build(BuildContext context) {
    final isUser = message.isUser;
    return Align(
      alignment: isUser ? Alignment.centerRight : Alignment.centerLeft,
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 420),
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
          decoration: BoxDecoration(
            color: isUser ? KalreColors.brand : ext.surface,
            borderRadius: BorderRadius.circular(16),
            border: isUser ? null : Border.all(color: ext.border),
          ),
          child: Text(
            message.text,
            style: KalreTypography.subhead.copyWith(
              color: isUser ? KalreColors.onBrand : ext.textPrimary,
            ),
          ),
        ),
      ),
    );
  }
}
