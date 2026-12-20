import 'package:cupertino_ui/cupertino_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart' show ThemeMode;

import '../../app/router.dart';
import '../../core/api/kalre_api_client.dart';
import '../../core/auth/kalre_auth_provider.dart';
import '../../core/dashboard/kalre_dashboard_provider.dart';
import '../../core/i18n/kalre_strings.dart';
import '../../core/models/kalre_models.dart';
import '../../core/settings/app_settings_provider.dart';
import '../../design_system/kalre_ds.dart';

Future<void> showKalreSettingsSheet(BuildContext context) {
  final s = KalreStrings.of(context);
  return KalreDetachedSheet.show<void>(
    context: context,
    title: s.settings,
    closeTooltip: s.close,
    child: const _KalreSettingsSheetBody(),
  );
}

class _KalreSettingsSheetBody extends ConsumerStatefulWidget {
  const _KalreSettingsSheetBody();

  @override
  ConsumerState<_KalreSettingsSheetBody> createState() =>
      _KalreSettingsSheetBodyState();
}

class _KalreSettingsSheetBodyState
    extends ConsumerState<_KalreSettingsSheetBody> {
  String _section = 'general';

  late String _goal;
  late String _pace;
  final _targetWeightCtrl = TextEditingController();
  final _dietaryCtrl = TextEditingController();
  final _deleteConfirmCtrl = TextEditingController();

  bool _savingGoals = false;
  bool _loadingRemote = false;
  bool _deleting = false;
  bool _showDeleteForm = false;
  String? _goalsError;
  String? _deleteError;
  KalreTelegramLinkChallenge? _tgChallenge;
  KalreBillingStatus? _billing;
  KalreAccountLinks? _links;

  @override
  void initState() {
    super.initState();
    final profile = ref.read(kalreDashboardProvider).asData?.value.user;
    _goal = switch (profile?.goal) {
      'maintain' => 'maintain',
      'gain' => 'gain',
      _ => 'lose',
    };
    _pace = switch (profile?.goalPace) {
      'gentle' => 'gentle',
      'faster' => 'faster',
      _ => 'moderate',
    };
    if (profile?.targetWeightKg != null) {
      _targetWeightCtrl.text = profile!.targetWeightKg!.toStringAsFixed(1);
    }
    _loadAccountData();
  }

  @override
  void dispose() {
    _targetWeightCtrl.dispose();
    _dietaryCtrl.dispose();
    _deleteConfirmCtrl.dispose();
    super.dispose();
  }

  void _toast(String message, KalreToastTone tone) {
    if (!mounted) return;
    KalreLiquidToast.show(context, message: message, tone: tone);
  }

  Future<void> _loadAccountData() async {
    final auth = ref.read(kalreAuthProvider);
    final isId = ref.read(kalreSettingsProvider).locale.languageCode == 'id';
    if (!auth.isAuthenticated) {
      setState(() {
        _billing = KalreBillingStatus.preview(isId: isId);
        _links = KalreAccountLinks.preview();
      });
      return;
    }

    setState(() => _loadingRemote = true);
    try {
      final api = ref.read(kalreApiClientProvider);
      final results = await Future.wait([
        api.getBilling(),
        api.getAccountLinks(),
      ]);
      if (!mounted) return;
      setState(() {
        _billing = results[0] as KalreBillingStatus;
        _links = results[1] as KalreAccountLinks;
        _loadingRemote = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() => _loadingRemote = false);
    }
  }

  Future<void> _saveGoals(KalreStrings s) async {
    if (_savingGoals) return;
    final rawTarget = _targetWeightCtrl.text.trim().replaceAll(',', '.');
    double? targetKg;
    if (rawTarget.isNotEmpty) {
      targetKg = double.tryParse(rawTarget);
      if (targetKg == null || targetKg < 30 || targetKg > 300) {
        setState(() => _goalsError = s.weightInvalid);
        return;
      }
    }

    setState(() {
      _savingGoals = true;
      _goalsError = null;
    });

    final auth = ref.read(kalreAuthProvider);
    if (!auth.isAuthenticated) {
      if (mounted) setState(() => _savingGoals = false);
      _toast(s.goalsSaved, KalreToastTone.success);
      return;
    }

    try {
      final api = ref.read(kalreApiClientProvider);
      await api.updateGoal(
        goal: _goal,
        goalPace: _pace,
        targetWeightKg: targetKg,
      );
      if (_dietaryCtrl.text.trim().isNotEmpty) {
        await api.updateDietaryPreferences(
          dietaryPreferences: _dietaryCtrl.text.trim(),
        );
      }
      await ref.read(kalreDashboardProvider.notifier).refresh();
      _toast(s.goalsSaved, KalreToastTone.success);
    } on KalreApiException catch (e) {
      if (mounted) setState(() => _goalsError = e.message);
      _toast(s.goalsFailed, KalreToastTone.error);
    } catch (_) {
      _toast(s.goalsFailed, KalreToastTone.error);
    } finally {
      if (mounted) setState(() => _savingGoals = false);
    }
  }

  Future<void> _startTelegramLink(KalreStrings s) async {
    final auth = ref.read(kalreAuthProvider);
    if (!auth.isAuthenticated) {
      setState(() {
        _tgChallenge = const KalreTelegramLinkChallenge(
          challenge: 'preview_code_1234',
          telegramUrl: 'https://t.me/kalrebot?start=preview_code_1234',
        );
      });
      _toast(s.telegramLinkReady, KalreToastTone.info);
      return;
    }
    try {
      final res =
          await ref.read(kalreApiClientProvider).createTelegramLinkChallenge();
      if (!mounted) return;
      setState(() => _tgChallenge = res);
      _toast(s.telegramLinkReady, KalreToastTone.success);
    } on KalreApiException catch (e) {
      _toast(e.message, KalreToastTone.error);
    } catch (_) {
      _toast(s.planFailed, KalreToastTone.error);
    }
  }

  Future<void> _unlink(KalreStrings s, String provider) async {
    try {
      await ref.read(kalreApiClientProvider).unlinkProvider(provider);
      await _loadAccountData();
      _toast(s.unlinked, KalreToastTone.success);
    } on KalreApiException catch (e) {
      _toast(e.message, KalreToastTone.error);
    } catch (_) {
      _toast(s.deleteFailed, KalreToastTone.error);
    }
  }

  Future<void> _deleteAccount(KalreStrings s) async {
    if (_deleteConfirmCtrl.text.trim() != 'DELETE') {
      setState(() => _deleteError = s.confirmWordInvalid);
      return;
    }
    setState(() {
      _deleting = true;
      _deleteError = null;
    });
    final auth = ref.read(kalreAuthProvider);
    if (!auth.isAuthenticated) {
      if (!mounted) return;
      Navigator.of(context).pop();
      _toast(s.deleteAccountSuccess, KalreToastTone.info);
      return;
    }
    try {
      await ref.read(kalreApiClientProvider).deleteAccount();
      await ref.read(kalreAuthProvider.notifier).signOut();
      if (!mounted) return;
      final router = GoRouter.of(context);
      Navigator.of(context).pop();
      router.go(KalreRoutes.landing);
    } on KalreApiException catch (e) {
      if (mounted) {
        setState(() {
          _deleting = false;
          _deleteError = e.message;
        });
      }
      _toast(s.deleteAccountFailed, KalreToastTone.error);
    } catch (_) {
      if (mounted) setState(() => _deleting = false);
      _toast(s.deleteAccountFailed, KalreToastTone.error);
    }
  }

  Widget _buildGeneral(KalreStrings s, KalreThemeExtension ext) {
    final settings = ref.watch(kalreSettingsProvider);
    final settingsNotifier = ref.read(kalreSettingsProvider.notifier);
    final auth = ref.watch(kalreAuthProvider);

    Future<void> changeLang(String code) async {
      settingsNotifier.setLocaleCode(code);
      if (auth.isAuthenticated) {
        try {
          await ref.read(kalreApiClientProvider).updateLanguage(code);
        } catch (_) {}
      }
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        KalreSurfaceCard(
          variant: KalreSurfaceVariant.muted,
          padding: const EdgeInsets.all(14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                s.accountLabel,
                style: KalreTypography.overline.copyWith(color: ext.textTertiary),
              ),
              const SizedBox(height: 4),
              Text(
                auth.isAuthenticated
                    ? (auth.user?.email ?? '')
                    : s.previewBanner,
                style: KalreTypography.subheadStrong.copyWith(
                  color: ext.textPrimary,
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 14),
        Text(
          s.appearance,
          style: KalreTypography.footnote.copyWith(
            fontWeight: FontWeight.w600,
            color: ext.textSecondary,
          ),
        ),
        const SizedBox(height: 6),
        KalreSegmentedControl<String>(
          expand: true,
          value: settings.themeMode == ThemeMode.dark ? 'dark' : 'light',
          onChanged: (next) => settingsNotifier.setThemeMode(
            next == 'dark' ? ThemeMode.dark : ThemeMode.light,
          ),
          options: [
            KalreSegmentOption(value: 'light', label: s.lightMode),
            KalreSegmentOption(value: 'dark', label: s.darkMode),
          ],
        ),
        const SizedBox(height: 14),
        Text(
          s.language,
          style: KalreTypography.footnote.copyWith(
            fontWeight: FontWeight.w600,
            color: ext.textSecondary,
          ),
        ),
        const SizedBox(height: 6),
        KalreSegmentedControl<String>(
          expand: true,
          value: settings.locale.languageCode,
          onChanged: changeLang,
          options: const [
            KalreSegmentOption(value: 'id', label: 'Bahasa Indonesia'),
            KalreSegmentOption(value: 'en', label: 'English'),
          ],
        ),
        const SizedBox(height: 18),
        KalreButton.secondary(
          fullWidth: true,
          icon: Icon(
            auth.isAuthenticated
                ? CupertinoIcons.square_arrow_right
                : CupertinoIcons.person_circle,
          ),
          label: auth.isAuthenticated ? s.signOut : s.signIn,
          onPressed: () async {
            final router = GoRouter.of(context);
            Navigator.of(context).pop();
            await ref.read(kalreAuthProvider.notifier).signOut();
            router.go(
              auth.isAuthenticated ? KalreRoutes.landing : KalreRoutes.auth,
            );
          },
        ),
        if (auth.isAuthenticated) ...[
          const SizedBox(height: 16),
          Text(
            s.dangerZone,
            style: KalreTypography.footnote.copyWith(
              fontWeight: FontWeight.w600,
              color: ext.danger,
            ),
          ),
          const SizedBox(height: 6),
          if (!_showDeleteForm)
            KalreButton.ghost(
              fullWidth: true,
              icon: Icon(CupertinoIcons.trash, color: ext.danger),
              label: s.deleteAccount,
              onPressed: () => setState(() => _showDeleteForm = true),
            )
          else ...[
            KalreTextField(
              controller: _deleteConfirmCtrl,
              label: s.deleteAccount,
              hint: 'DELETE',
              errorText: _deleteError ?? s.deleteAccountHint,
              onChanged: (_) {
                if (_deleteError != null) setState(() => _deleteError = null);
              },
            ),
            const SizedBox(height: 8),
            KalreButton.secondary(
              fullWidth: true,
              loading: _deleting,
              icon: Icon(CupertinoIcons.trash, color: ext.danger),
              label: s.deleteAccount,
              onPressed: _deleting ? null : () => _deleteAccount(s),
            ),
          ],
        ],
      ],
    );
  }

  Widget _buildGoals(KalreStrings s, KalreThemeExtension ext) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          s.goalLabel,
          style: KalreTypography.footnote.copyWith(
            fontWeight: FontWeight.w600,
            color: ext.textSecondary,
          ),
        ),
        const SizedBox(height: 6),
        KalreSegmentedControl<String>(
          expand: true,
          value: _goal,
          onChanged: (v) => setState(() => _goal = v),
          options: [
            KalreSegmentOption(value: 'lose', label: s.goalLose),
            KalreSegmentOption(value: 'maintain', label: s.goalMaintain),
            KalreSegmentOption(value: 'gain', label: s.goalGain),
          ],
        ),
        const SizedBox(height: 12),
        Text(
          s.goalPaceLabel,
          style: KalreTypography.footnote.copyWith(
            fontWeight: FontWeight.w600,
            color: ext.textSecondary,
          ),
        ),
        const SizedBox(height: 6),
        KalreSegmentedControl<String>(
          expand: true,
          value: _pace,
          onChanged: (v) => setState(() => _pace = v),
          options: [
            KalreSegmentOption(value: 'gentle', label: s.paceGentle),
            KalreSegmentOption(value: 'moderate', label: s.paceModerate),
            KalreSegmentOption(value: 'faster', label: s.paceFaster),
          ],
        ),
        const SizedBox(height: 12),
        KalreTextField(
          controller: _targetWeightCtrl,
          label: s.targetWeightLabel,
          keyboardType: const TextInputType.numberWithOptions(decimal: true),
          errorText: _goalsError,
          onChanged: (_) {
            if (_goalsError != null) setState(() => _goalsError = null);
          },
        ),
        const SizedBox(height: 10),
        KalreTextField(
          controller: _dietaryCtrl,
          label: s.dietaryPrefsLabel,
          hint: s.dietaryPrefsHint,
        ),
        const SizedBox(height: 14),
        KalreButton.primary(
          fullWidth: true,
          loading: _savingGoals,
          label: s.saveGoals,
          onPressed: _savingGoals ? null : () => _saveGoals(s),
        ),
      ],
    );
  }

  Widget _buildBilling(KalreStrings s, KalreThemeExtension ext) {
    if (_loadingRemote && _billing == null) {
      return const Padding(
        padding: EdgeInsets.symmetric(vertical: 24),
        child: Center(child: CupertinoActivityIndicator()),
      );
    }

    final billing = _billing;
    final statusLabel = billing == null || !billing.allowed
        ? s.statusExpired
        : (billing.source == 'trial' ? s.statusTrial : s.statusActive);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        KalreSurfaceCard(
          variant: KalreSurfaceVariant.muted,
          padding: const EdgeInsets.all(14),
          child: Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      s.membershipStatus,
                      style: KalreTypography.overline.copyWith(
                        color: ext.textTertiary,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      statusLabel,
                      style: KalreTypography.headline.copyWith(
                        color: ext.textPrimary,
                      ),
                    ),
                  ],
                ),
              ),
              if (billing?.expiresAt != null)
                Text(
                  billing!.expiresAt!.split('T').first,
                  style: KalreTypography.captionStrong.copyWith(
                    color: ext.textSecondary,
                    fontFeatures: KalreTypography.tabular,
                  ),
                ),
            ],
          ),
        ),
        if (billing != null && billing.plans.isNotEmpty) ...[
          const SizedBox(height: 12),
          KalreGroupedSection(
            children: [
              for (final plan in billing.plans)
                KalreListRow(
                  icon: CupertinoIcons.sparkles,
                  title: plan.label,
                  subtitle: plan.durationDays != null
                      ? '${plan.durationDays} ${s.daySingular}'
                      : null,
                  trailing: Text(
                    plan.priceLabel,
                    style: KalreTypography.subheadStrong.copyWith(
                      color: ext.primaryText,
                      fontFeatures: KalreTypography.tabular,
                    ),
                  ),
                ),
            ],
          ),
        ],
        const SizedBox(height: 12),
        KalreSurfaceCard(
          variant: KalreSurfaceVariant.muted,
          padding: const EdgeInsets.all(12),
          child: Text(
            s.iapPendingNotice,
            style: KalreTypography.footnote.copyWith(color: ext.textSecondary),
          ),
        ),
      ],
    );
  }

  Widget _buildLinks(KalreStrings s, KalreThemeExtension ext) {
    if (_loadingRemote && _links == null) {
      return const Padding(
        padding: EdgeInsets.symmetric(vertical: 24),
        child: Center(child: CupertinoActivityIndicator()),
      );
    }

    final links = _links;
    final hasGoogle = links?.providers.any(
          (p) => p.signInProvider == 'google.com',
        ) ??
        false;
    final hasEmail = (links?.hasFirebase ?? false) &&
        ((links?.providers.any((p) => p.signInProvider == 'password') ?? false) ||
            !hasGoogle);
    final hasTg = links?.hasTelegram ?? false;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        KalreGroupedSection(
          header: s.linkedAccountsTitle,
          children: [
            KalreListRow(
              icon: CupertinoIcons.mail_solid,
              title: s.emailPasswordTitle,
              subtitle: hasEmail
                  ? (links?.currentEmail ?? s.linked)
                  : s.notLinked,
              trailing: (links?.canUnlinkFirebase ?? false) && hasEmail && !hasGoogle
                  ? KalreButton.ghost(
                      size: KalreButtonSize.sm,
                      label: s.unlink,
                      onPressed: () => _unlink(s, 'firebase'),
                    )
                  : hasEmail
                  ? Text(
                      s.linked,
                      style: KalreTypography.captionStrong.copyWith(
                        color: ext.success,
                      ),
                    )
                  : KalreButton.ghost(
                      size: KalreButtonSize.sm,
                      label: s.linkEmail,
                      onPressed: () => _toast(
                        s.oauthNativeLater,
                        KalreToastTone.info,
                      ),
                    ),
            ),
            KalreListRow(
              icon: CupertinoIcons.globe,
              title: 'Google',
              subtitle: hasGoogle
                  ? (links?.currentEmail ?? s.linked)
                  : s.notLinked,
              trailing: hasGoogle
                  ? Text(
                      s.linked,
                      style: KalreTypography.captionStrong.copyWith(
                        color: ext.success,
                      ),
                    )
                  : KalreButton.ghost(
                      size: KalreButtonSize.sm,
                      label: s.linkGoogle,
                      onPressed: () => _toast(
                        s.oauthNativeLater,
                        KalreToastTone.info,
                      ),
                    ),
            ),
            KalreListRow(
              icon: CupertinoIcons.paperplane_fill,
              title: 'Telegram',
              subtitle: hasTg ? s.linked : s.notLinked,
              trailing: (links?.canUnlinkTelegram ?? false)
                  ? KalreButton.ghost(
                      size: KalreButtonSize.sm,
                      label: s.unlink,
                      onPressed: () => _unlink(s, 'telegram'),
                    )
                  : Text(
                      hasTg ? s.linked : s.notLinked,
                      style: KalreTypography.captionStrong.copyWith(
                        color: hasTg ? ext.success : ext.textTertiary,
                      ),
                    ),
            ),
          ],
        ),
        if (!hasTg) ...[
          const SizedBox(height: 12),
          KalreButton.secondary(
            fullWidth: true,
            icon: const Icon(CupertinoIcons.paperplane),
            label: s.linkTelegram,
            onPressed: () => _startTelegramLink(s),
          ),
        ],
        if (_tgChallenge != null) ...[
          const SizedBox(height: 10),
          KalreSurfaceCard(
            variant: KalreSurfaceVariant.muted,
            padding: const EdgeInsets.all(12),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  s.telegramLinkReady,
                  style: KalreTypography.footnote.copyWith(
                    color: ext.textPrimary,
                    fontWeight: FontWeight.w600,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  _tgChallenge!.telegramUrl,
                  style: KalreTypography.caption.copyWith(
                    color: ext.primaryText,
                  ),
                ),
              ],
            ),
          ),
        ],
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final s = KalreStrings.of(context);
    final ext = KalreThemeExtension.of(context);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        KalreSegmentedControl<String>(
          compact: true,
          expand: true,
          value: _section,
          onChanged: (next) => setState(() => _section = next),
          options: [
            KalreSegmentOption(value: 'general', label: s.settingsTabGeneral),
            KalreSegmentOption(value: 'goals', label: s.settingsTabGoals),
            KalreSegmentOption(value: 'billing', label: s.settingsTabBilling),
            KalreSegmentOption(value: 'links', label: s.settingsTabLinks),
          ],
        ),
        const SizedBox(height: 14),
        switch (_section) {
          'goals' => _buildGoals(s, ext),
          'billing' => _buildBilling(s, ext),
          'links' => _buildLinks(s, ext),
          _ => _buildGeneral(s, ext),
        },
      ],
    );
  }
}
