import 'package:cupertino_ui/cupertino_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../app/router.dart';
import '../../core/auth/kalre_auth_provider.dart';
import '../../core/i18n/kalre_strings.dart';
import '../../core/settings/app_settings_provider.dart';
import '../../design_system/kalre_ds.dart';

class KalreAuthPage extends ConsumerStatefulWidget {
  const KalreAuthPage({super.key, this.initialMode = 'signin'});

  final String initialMode;

  @override
  ConsumerState<KalreAuthPage> createState() => _KalreAuthPageState();
}

class _KalreAuthPageState extends ConsumerState<KalreAuthPage> {
  final _emailCtrl = TextEditingController();
  final _passwordCtrl = TextEditingController();
  late String _mode = widget.initialMode == 'signup'
      ? 'signup'
      : (widget.initialMode == 'reset' ? 'reset' : 'signin');
  bool _obscure = true;
  String? _emailError;
  String? _passwordError;

  @override
  void dispose() {
    _emailCtrl.dispose();
    _passwordCtrl.dispose();
    super.dispose();
  }

  bool _validate(KalreStrings s) {
    final email = _emailCtrl.text.trim();
    final password = _passwordCtrl.text;
    String? emailErr;
    String? passErr;

    if (email.isEmpty) {
      emailErr = s.emailRequired;
    } else if (!email.contains('@') || !email.contains('.')) {
      emailErr = s.emailInvalid;
    }

    if (_mode != 'reset') {
      if (password.isEmpty) {
        passErr = s.passwordRequired;
      } else if (_mode == 'signup' && password.length < 6) {
        passErr = s.passwordMin;
      }
    }

    setState(() {
      _emailError = emailErr;
      _passwordError = passErr;
    });
    return emailErr == null && passErr == null;
  }

  Future<void> _submit(KalreStrings s) async {
    if (!_validate(s)) return;
    final auth = ref.read(kalreAuthProvider.notifier);
    final email = _emailCtrl.text.trim();
    final password = _passwordCtrl.text;

    if (_mode == 'reset') {
      final ok = await auth.sendPasswordReset(email);
      if (!mounted) return;
      if (ok) {
        KalreLiquidToast.show(
          context,
          message: s.resetSentMsg,
          tone: KalreToastTone.success,
        );
        setState(() => _mode = 'signin');
      } else {
        final code = ref.read(kalreAuthProvider).errorCode;
        KalreLiquidToast.show(
          context,
          message: kalreAuthErrorLabel(code, isId: s.isId),
          tone: KalreToastTone.error,
        );
      }
      return;
    }

    final ok = _mode == 'signup'
        ? await auth.signUpWithEmail(email, password)
        : await auth.signInWithEmail(email, password);
    if (!mounted) return;
    if (ok) {
      context.go(KalreRoutes.app);
    } else {
      final code = ref.read(kalreAuthProvider).errorCode;
      KalreLiquidToast.show(
        context,
        message: kalreAuthErrorLabel(code, isId: s.isId),
        tone: KalreToastTone.error,
      );
    }
  }

  void _enterPreview(KalreStrings s) {
    ref.read(kalreAuthProvider.notifier).enterPreviewMode();
    KalreLiquidToast.show(
      context,
      message: s.previewAuthNotice,
      tone: KalreToastTone.info,
    );
    context.go(KalreRoutes.app);
  }

  void _notifyOAuthPending(KalreStrings s) {
    KalreLiquidToast.show(
      context,
      message: s.oauthNativeLater,
      tone: KalreToastTone.info,
    );
  }

  @override
  Widget build(BuildContext context) {
    final s = KalreStrings.of(context);
    final ext = KalreThemeExtension.of(context);
    final settings = ref.watch(kalreSettingsProvider);
    final authState = ref.watch(kalreAuthProvider);
    final notifier = ref.read(kalreSettingsProvider.notifier);
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final topInset = MediaQuery.paddingOf(context).top;
    final bottomInset = MediaQuery.paddingOf(context).bottom;
    final reduce = KalreAnimations.isReducedMotion(context);
    final isBusy = authState.isBusy;

    final passwordSection = _mode != 'reset'
        ? Padding(
            padding: const EdgeInsets.only(top: 12),
            child: KalreTextField(
              controller: _passwordCtrl,
              label: s.password,
              obscureText: _obscure,
              prefixIcon: CupertinoIcons.lock,
              errorText: _passwordError,
              onChanged: (_) {
                if (_passwordError != null) {
                  setState(() => _passwordError = null);
                }
              },
              suffix: IconButton(
                onPressed: () => setState(() => _obscure = !_obscure),
                icon: Icon(
                  _obscure ? CupertinoIcons.eye_slash : CupertinoIcons.eye,
                  size: 18,
                  color: ext.textTertiary,
                ),
              ),
            ),
          )
        : const SizedBox.shrink();

    final oauthSection = _mode != 'reset'
        ? Column(
            children: [
              Row(
                children: [
                  Expanded(child: Divider(color: ext.border)),
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 10),
                    child: Text(
                      s.orContinueWith,
                      style: KalreTypography.caption.copyWith(color: ext.textTertiary),
                    ),
                  ),
                  Expanded(child: Divider(color: ext.border)),
                ],
              ),
              const SizedBox(height: 12),
              KalreButton.secondary(
                fullWidth: true,
                icon: Container(
                  width: 20,
                  height: 20,
                  decoration: BoxDecoration(
                    color: ext.surface,
                    shape: BoxShape.circle,
                    border: Border.all(color: ext.borderStrong),
                  ),
                  alignment: Alignment.center,
                  child: Text(
                    'G',
                    style: KalreTypography.caption.copyWith(
                      fontWeight: FontWeight.w800,
                      color: ext.textPrimary,
                      height: 1.0,
                    ),
                  ),
                ),
                label: s.continueGoogle,
                onPressed: isBusy ? null : () => _notifyOAuthPending(s),
              ),
              const SizedBox(height: 8),
              KalreButton.secondary(
                fullWidth: true,
                icon: Icon(
                  CupertinoIcons.paperplane_fill,
                  size: 17,
                  color: ext.primaryText,
                ),
                label: s.continueTelegram,
                onPressed: isBusy ? null : () => _notifyOAuthPending(s),
              ),
            ],
          )
        : const SizedBox.shrink();

    return Scaffold(
      backgroundColor: ext.bgGrouped,
      body: KalreBrandBackdropSlot(
        child: Stack(
          children: [
            LayoutBuilder(
              builder: (context, constraints) => SingleChildScrollView(
                physics: const BouncingScrollPhysics(
                  parent: AlwaysScrollableScrollPhysics(),
                ),
                padding: EdgeInsets.fromLTRB(
                  16,
                  topInset + 76,
                  16,
                  bottomInset + 24,
                ),
                child: ConstrainedBox(
                  constraints: BoxConstraints(
                    minHeight: (constraints.maxHeight - topInset - bottomInset - 100)
                        .clamp(0.0, double.infinity),
                  ),
                  child: Center(
                    child: ConstrainedBox(
                      constraints: const BoxConstraints(maxWidth: 420),
                      child: KalreSurfaceCard(
                        variant: KalreSurfaceVariant.stage,
                        padding: const EdgeInsets.all(22),
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            const Center(
                              child: KalreBrandMark(size: KalreBrandSize.lg),
                            ),
                            const SizedBox(height: 12),
                            Text(
                              _mode == 'reset'
                                  ? s.resetPassword
                                  : (_mode == 'signup' ? s.signUp : s.signIn),
                              textAlign: TextAlign.center,
                              style: KalreTypography.title2.copyWith(
                                color: ext.textPrimary,
                              ),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              _mode == 'reset'
                                  ? s.authSubtitleReset
                                  : (_mode == 'signup'
                                        ? s.authSubtitleSignUp
                                        : s.authSubtitleSignIn),
                              textAlign: TextAlign.center,
                              style: KalreTypography.subhead.copyWith(
                                color: ext.textSecondary,
                              ),
                            ),
                            const SizedBox(height: 16),

                            if (_mode != 'reset') ...[
                              KalreSegmentedControl<String>(
                                expand: true,
                                value: _mode,
                                onChanged: (next) => setState(() {
                                  _mode = next;
                                  _emailError = null;
                                  _passwordError = null;
                                }),
                                options: [
                                  KalreSegmentOption(value: 'signin', label: s.signIn),
                                  KalreSegmentOption(value: 'signup', label: s.signUp),
                                ],
                              ),
                              const SizedBox(height: 14),
                            ],

                            KalreTextField(
                              controller: _emailCtrl,
                              label: s.email,
                              hint: 'you@example.com',
                              prefixIcon: CupertinoIcons.mail,
                              keyboardType: TextInputType.emailAddress,
                              errorText: _emailError,
                              onChanged: (_) {
                                if (_emailError != null) {
                                  setState(() => _emailError = null);
                                }
                              },
                            ),
                            if (reduce)
                              passwordSection
                            else
                              AnimatedSize(
                                duration: KalreAnimations.medium,
                                curve: KalreAnimations.springCurve,
                                alignment: Alignment.topCenter,
                                child: passwordSection,
                              ),
                            const SizedBox(height: 14),
                            KalreButton.primary(
                              fullWidth: true,
                              size: KalreButtonSize.lg,
                              loading: isBusy,
                              label: _mode == 'reset'
                                  ? s.sendReset
                                  : (_mode == 'signup' ? s.signUp : s.signIn),
                              onPressed: isBusy ? null : () => _submit(s),
                            ),
                            if (_mode == 'signin') ...[
                              const SizedBox(height: 4),
                              Center(
                                child: KalreButton.ghost(
                                  size: KalreButtonSize.sm,
                                  label: s.forgotPassword,
                                  onPressed: isBusy
                                      ? null
                                      : () => setState(() {
                                          _mode = 'reset';
                                          _passwordError = null;
                                        }),
                                ),
                              ),
                            ] else if (_mode == 'reset') ...[
                              const SizedBox(height: 4),
                              Center(
                                child: KalreButton.ghost(
                                  size: KalreButtonSize.sm,
                                  label: s.signIn,
                                  onPressed: isBusy
                                      ? null
                                      : () => setState(() => _mode = 'signin'),
                                ),
                              ),
                            ],
                            if (_mode != 'reset') ...[
                              const SizedBox(height: 12),
                              oauthSection,
                            ],
                            const SizedBox(height: 8),
                            Center(
                              child: KalreButton.ghost(
                                size: KalreButtonSize.sm,
                                icon: const Icon(CupertinoIcons.sparkles),
                                label: s.tryDemo,
                                onPressed: isBusy ? null : () => _enterPreview(s),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),

            // Floating Liquid-Glass Top AppBar
            Positioned(
              top: 0,
              left: 0,
              right: 0,
              child: KalreLiquidAppBar(
                maxWidth: 460,
                innerHorizontalPadding: 8,
                leading: KalreButton.ghost(
                  size: KalreButtonSize.sm,
                  icon: const Icon(CupertinoIcons.chevron_back),
                  label: s.backHome,
                  onPressed: () => context.go(KalreRoutes.landing),
                ),
                trailing: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    KalreSegmentedControl<String>(
                      compact: true,
                      value: settings.locale.languageCode,
                      onChanged: notifier.setLocaleCode,
                      options: const [
                        KalreSegmentOption(value: 'id', label: 'ID'),
                        KalreSegmentOption(value: 'en', label: 'EN'),
                      ],
                    ),
                    const SizedBox(width: 6),
                    KalreIconCircleButton(
                      size: 36,
                      icon: isDark
                          ? CupertinoIcons.sun_max_fill
                          : CupertinoIcons.moon_fill,
                      onPressed: notifier.toggleTheme,
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
