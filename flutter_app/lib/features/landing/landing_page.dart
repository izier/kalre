import 'package:cupertino_ui/cupertino_ui.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../app/router.dart';
import '../../core/i18n/kalre_strings.dart';
import '../../core/settings/app_settings_provider.dart';
import '../../design_system/kalre_ds.dart';

enum _DemoMode { log, check, chat, plan }

class _DemoDish {
  const _DemoDish({
    required this.nameEn,
    required this.nameId,
    required this.kcal,
    required this.protein,
    required this.carbs,
    required this.fat,
    required this.fiber,
    required this.items,
  });

  final String nameEn;
  final String nameId;
  final int kcal;
  final int protein;
  final int carbs;
  final int fat;
  final int fiber;
  final List<(String, String, String, int, int)> items;
}

const _dishes = <_DemoDish>[
  _DemoDish(
    nameEn: 'Nasi Padang Ayam Pop',
    nameId: 'Nasi Padang Ayam Pop',
    kcal: 610,
    protein: 36,
    carbs: 68,
    fat: 20,
    fiber: 6,
    items: [
      ('TKPI', 'Steamed rice', 'Nasi putih', 180, 234),
      ('TKPI', 'Ayam pop', 'Ayam pop', 120, 212),
      ('TKPI', 'Cassava leaves', 'Daun singkong', 70, 64),
      ('USDA', 'Green chili sambal', 'Sambal ijo', 30, 100),
    ],
  ),
  _DemoDish(
    nameEn: 'Gado-Gado + Egg',
    nameId: 'Gado-Gado + Telur',
    kcal: 490,
    protein: 23,
    carbs: 48,
    fat: 22,
    fiber: 9,
    items: [
      ('TKPI', 'Boiled egg', 'Telur rebus', 55, 85),
      ('TKPI', 'Tofu & tempeh', 'Tahu & tempe', 90, 145),
      ('TKPI', 'Blanched greens', 'Sayur rebus', 140, 60),
      ('TKPI', 'Peanut sauce', 'Bumbu kacang', 45, 200),
    ],
  ),
  _DemoDish(
    nameEn: 'Toast & Kopi Susu',
    nameId: 'Roti & Kopi Susu',
    kcal: 365,
    protein: 14,
    carbs: 47,
    fat: 13,
    fiber: 4,
    items: [
      ('USDA', 'Whole wheat toast', 'Roti gandum', 64, 172),
      ('USDA', 'Soft egg', 'Telur setengah matang', 50, 72),
      ('BPOM', 'Iced kopi susu', 'Kopi susu es', 220, 121),
    ],
  ),
];

const _lunches = <(String, String, int, int, int)>[
  ('Steamed fish + brown rice', 'Ikan kukus + nasi merah', 490, 38, 28000),
  ('Grilled chicken rice', 'Nasi ayam bakar', 560, 34, 25000),
  ('Crispy chicken rice', 'Ayam geprek komplit', 760, 26, 24000),
];

/// Non-scrolling, full-viewport Liquid Native v3.0 interactive app walkthrough.
class KalreLandingPage extends ConsumerStatefulWidget {
  const KalreLandingPage({super.key});

  @override
  ConsumerState<KalreLandingPage> createState() => _KalreLandingPageState();
}

class _KalreLandingPageState extends ConsumerState<KalreLandingPage> {
  final PageController _pageController = PageController();
  int _stepIndex = 0;
  int _dishIdx = 0;
  double _portion = 1.0;
  int _budget = 30000;
  bool _addGravy = false;
  bool _addTea = false;
  int _chatIdx = 0;
  String _goal = 'lose';
  double _pace = 0.5;

  @override
  void dispose() {
    _pageController.dispose();
    super.dispose();
  }

  void _goToStep(int index) {
    if (index == _stepIndex) return;
    HapticFeedback.selectionClick();
    setState(() => _stepIndex = index);
    if (_pageController.hasClients) {
      if (KalreAnimations.isReducedMotion(context)) {
        _pageController.jumpToPage(index);
      } else {
        _pageController.animateToPage(
          index,
          duration: KalreAnimations.medium,
          curve: KalreAnimations.springCurve,
        );
      }
    }
  }

  String _rp(int val) => 'Rp${(val / 1000).round()}rb';

  @override
  Widget build(BuildContext context) {
    final s = KalreStrings.of(context);
    final ext = KalreThemeExtension.of(context);
    final settings = ref.watch(kalreSettingsProvider);
    final notifier = ref.read(kalreSettingsProvider.notifier);
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final width = MediaQuery.sizeOf(context).width;
    final isDesktop = width >= 1024;
    final isMini = width < 360;
    final topInset = MediaQuery.paddingOf(context).top;
    final bottomInset = MediaQuery.paddingOf(context).bottom;

    final steps = [
      (
        mode: _DemoMode.log,
        label: s.modeLog,
        title: s.isId ? '1. Foto & Rincian' : '1. Log & Breakdown',
        desc: s.isId
            ? 'Rincian gram dan makro dari TKPI, USDA, dan label BPOM.'
            : 'Instant grams and macros grounded in TKPI, USDA, and BPOM.',
        icon: CupertinoIcons.camera,
      ),
      (
        mode: _DemoMode.check,
        label: s.modeCheck,
        title: s.isId ? '2. Cek Sebelum Pesan' : '2. Check Before Ordering',
        desc: s.isId
            ? 'Bandingkan opsi makan siang sesuai batas harga dan tambahan kalori.'
            : 'Rank lunch choices by budget ceiling and hidden add-ons.',
        icon: CupertinoIcons.check_mark_circled,
      ),
      (
        mode: _DemoMode.chat,
        label: s.modeChat,
        title: s.isId ? '3. Chat Satu Baris' : '3. One-Line Chat Log',
        desc: s.isId
            ? 'Ketik makan atau aktivitas santai di Web maupun Telegram.'
            : 'Type meals or workouts naturally across Web and Telegram.',
        icon: CupertinoIcons.chat_bubble_2,
      ),
      (
        mode: _DemoMode.plan,
        label: s.modePlan,
        title: s.isId ? '4. Target Realistis' : '4. EER-2023 Target Plan',
        desc: s.isId
            ? 'Atur kecepatan mingguan untuk target harian dan protein.'
            : 'Tune weekly pace to compute daily kcal and protein targets.',
        icon: CupertinoIcons.slider_horizontal_3,
      ),
    ];

    return Scaffold(
      backgroundColor: ext.bgGrouped,
      body: KalreBrandBackdropSlot(
        child: Stack(
          children: [
            Positioned.fill(
              child: Padding(
                padding: EdgeInsets.fromLTRB(
                  isDesktop ? 32 : (isMini ? 12 : 16),
                  topInset + 74,
                  isDesktop ? 32 : (isMini ? 12 : 16),
                  bottomInset + (isDesktop ? 24 : 14),
                ),
                child: isDesktop
                    ? _buildDesktopWalkthrough(context, s, ext, steps)
                    : _buildCompactWalkthrough(context, s, ext, isMini, steps),
              ),
            ),

            // Floating frosted top pill appbar
            Positioned(
              top: 0,
              left: 0,
              right: 0,
              child: KalreLiquidAppBar(
                maxWidth: isDesktop ? 1160 : double.infinity,
                outerHorizontalPadding: isDesktop ? 32 : (isMini ? 12 : 16),
                innerHorizontalPadding: 10,
                leading: const KalreBrandMark(size: KalreBrandSize.sm),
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

  Widget _buildDesktopWalkthrough(
    BuildContext context,
    KalreStrings s,
    KalreThemeExtension ext,
    List<({
      _DemoMode mode,
      String label,
      String title,
      String desc,
      IconData icon,
    })> steps,
  ) {
    final active = steps[_stepIndex];
    return Center(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 1120),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.center,
          children: [
            Expanded(
              flex: 5,
              child: SingleChildScrollView(
                physics: const BouncingScrollPhysics(),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      s.tagline,
                      style: KalreTypography.heroDisplay.copyWith(
                        fontSize: 48,
                        letterSpacing: -1.8,
                        height: 1.04,
                        color: ext.textPrimary,
                      ),
                    ),
                    const SizedBox(height: 12),
                    Text(
                      active.desc,
                      style: KalreTypography.body.copyWith(
                        color: ext.textSecondary,
                      ),
                    ),
                    const SizedBox(height: 22),
                    KalreGroupedSection(
                      children: [
                        for (var i = 0; i < steps.length; i++)
                          _KalreDesktopStepRow(
                            icon: steps[i].icon,
                            title: steps[i].title,
                            selected: i == _stepIndex,
                            ext: ext,
                            onTap: () => _goToStep(i),
                          ),
                      ],
                    ),
                    const SizedBox(height: 24),
                    Wrap(
                      spacing: 10,
                      runSpacing: 10,
                      children: [
                        KalreButton.primary(
                          size: KalreButtonSize.lg,
                          label: s.startTrial,
                          onPressed: () =>
                              context.go('${KalreRoutes.auth}?mode=signup'),
                        ),
                        KalreButton.secondary(
                          size: KalreButtonSize.lg,
                          label: s.signIn,
                          onPressed: () => context.go(KalreRoutes.auth),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(width: 48),
            Expanded(
              flex: 5,
              child: Center(
                child: ConstrainedBox(
                  constraints: const BoxConstraints(
                    maxWidth: 440,
                    maxHeight: 540,
                  ),
                  child: KalreSurfaceCard(
                    key: const Key('kalre_demo_stage'),
                    variant: KalreSurfaceVariant.stage,
                    padding: EdgeInsets.zero,
                    child: PageView.builder(
                      controller: _pageController,
                      physics: const BouncingScrollPhysics(),
                      itemCount: steps.length,
                      onPageChanged: (idx) => setState(() => _stepIndex = idx),
                      itemBuilder: (_, idx) => SingleChildScrollView(
                        physics: const BouncingScrollPhysics(),
                        padding: const EdgeInsets.all(22),
                        child: _buildModeContent(steps[idx].mode, s, ext),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildCompactWalkthrough(
    BuildContext context,
    KalreStrings s,
    KalreThemeExtension ext,
    bool isMini,
    List<({
      _DemoMode mode,
      String label,
      String title,
      String desc,
      IconData icon,
    })> steps,
  ) {
    final active = steps[_stepIndex];
    final reduce = KalreAnimations.isReducedMotion(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        KalreSegmentedControl<int>(
          compact: true,
          expand: true,
          value: _stepIndex,
          onChanged: _goToStep,
          options: [
            for (var i = 0; i < steps.length; i++)
              KalreSegmentOption(value: i, label: steps[i].label),
          ],
        ),
        const SizedBox(height: 12),
        Expanded(
          child: KalreSurfaceCard(
            key: const Key('kalre_demo_stage'),
            variant: KalreSurfaceVariant.stage,
            padding: EdgeInsets.zero,
            child: PageView.builder(
              controller: _pageController,
              physics: const BouncingScrollPhysics(),
              itemCount: steps.length,
              onPageChanged: (idx) => setState(() => _stepIndex = idx),
              itemBuilder: (_, idx) => SingleChildScrollView(
                physics: const BouncingScrollPhysics(),
                padding: EdgeInsets.all(isMini ? 14 : 18),
                child: _buildModeContent(steps[idx].mode, s, ext),
              ),
            ),
          ),
        ),
        const SizedBox(height: 12),
        AnimatedSwitcher(
          duration: reduce ? Duration.zero : KalreAnimations.fast,
          child: Text(
            active.title,
            key: ValueKey('k_title_$_stepIndex'),
            textAlign: TextAlign.center,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: KalreTypography.headline.copyWith(color: ext.textPrimary),
          ),
        ),
        const SizedBox(height: 6),
        Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            for (var i = 0; i < steps.length; i++)
              GestureDetector(
                onTap: () => _goToStep(i),
                child: AnimatedContainer(
                  duration: reduce ? Duration.zero : KalreAnimations.fast,
                  curve: KalreAnimations.springCurve,
                  width: i == _stepIndex ? 22 : 7,
                  height: 7,
                  margin: const EdgeInsets.symmetric(horizontal: 3),
                  decoration: BoxDecoration(
                    color: i == _stepIndex
                        ? KalreColors.brand
                        : ext.textTertiary.withValues(alpha: 0.28),
                    borderRadius: KalreRadius.pillRadius,
                  ),
                ),
              ),
          ],
        ),
        const SizedBox(height: 12),
        KalreButton.primary(
          fullWidth: true,
          label: s.startTrial,
          onPressed: () => context.go('${KalreRoutes.auth}?mode=signup'),
        ),
        const SizedBox(height: 8),
        KalreButton.secondary(
          fullWidth: true,
          label: s.signIn,
          onPressed: () => context.go(KalreRoutes.auth),
        ),
      ],
    );
  }

  Widget _buildModeContent(
    _DemoMode mode,
    KalreStrings s,
    KalreThemeExtension ext,
  ) {
    return switch (mode) {
      _DemoMode.log => _buildLogPane(s, ext),
      _DemoMode.check => _buildCheckPane(s, ext),
      _DemoMode.chat => _buildChatPane(s, ext),
      _DemoMode.plan => _buildPlanPane(s, ext),
    };
  }

  Widget _buildLogPane(KalreStrings s, KalreThemeExtension ext) {
    final dish = _dishes[_dishIdx];
    final kcal = (dish.kcal * _portion).round();
    final protein = (dish.protein * _portion).round();
    final carbs = (dish.carbs * _portion).round();
    final fat = (dish.fat * _portion).round();
    final fiber = (dish.fiber * _portion).round();
    final rem = (2000 - kcal).clamp(0, 2000);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          physics: const BouncingScrollPhysics(),
          child: Row(
            children: [
              for (var i = 0; i < _dishes.length; i++) ...[
                if (i > 0) const SizedBox(width: 6),
                _SelectChip(
                  label: s.isId ? _dishes[i].nameId : _dishes[i].nameEn,
                  selected: i == _dishIdx,
                  onTap: () => setState(() => _dishIdx = i),
                ),
              ],
            ],
          ),
        ),
        const SizedBox(height: 10),
        KalreSegmentedControl<double>(
          compact: true,
          expand: true,
          value: _portion,
          onChanged: (v) => setState(() => _portion = v),
          options: const [
            KalreSegmentOption(value: 0.5, label: '½x'),
            KalreSegmentOption(value: 1.0, label: '1x'),
            KalreSegmentOption(value: 1.5, label: '1.5x'),
          ],
        ),
        const SizedBox(height: 14),
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: ext.heroBg,
            borderRadius: BorderRadius.circular(22),
          ),
          child: Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      s.remainingToday,
                      style: KalreTypography.caption.copyWith(
                        color: KalreColors.heroTextMuted,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      '$rem ${s.kcalUnit}',
                      style: KalreTypography.title2.copyWith(
                        color: KalreColors.heroText,
                      ),
                    ),
                  ],
                ),
              ),
              SizedBox(
                width: 66,
                height: 66,
                child: Stack(
                  alignment: Alignment.center,
                  children: [
                    CircularProgressIndicator(
                      value: (kcal / 2000).clamp(0.0, 1.0),
                      strokeWidth: 7,
                      backgroundColor: KalreColors.ringTrack,
                      color: KalreColors.brand,
                      strokeCap: StrokeCap.round,
                    ),
                    Text(
                      '$kcal',
                      style: KalreTypography.subhead.copyWith(
                        color: KalreColors.heroText,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 14),
        KalreMacroBar(
          label: s.protein,
          valueLabel: '$protein/120g',
          ratio: protein / 120,
          color: ext.macroProtein,
        ),
        const SizedBox(height: 8),
        KalreMacroBar(
          label: s.carbs,
          valueLabel: '$carbs/205g',
          ratio: carbs / 205,
          color: ext.macroCarbs,
        ),
        const SizedBox(height: 8),
        KalreMacroBar(
          label: s.fat,
          valueLabel: '$fat/60g',
          ratio: fat / 60,
          color: ext.macroFat,
        ),
        const SizedBox(height: 8),
        KalreMacroBar(
          label: s.fiber,
          valueLabel: '$fiber/28g',
          ratio: fiber / 28,
          color: ext.macroFiber,
        ),
        const SizedBox(height: 14),
        KalreGroupedSection(
          children: [
            for (final item in dish.items)
              Padding(
                padding: const EdgeInsets.symmetric(
                  horizontal: 12,
                  vertical: 9,
                ),
                child: Row(
                  children: [
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 6,
                        vertical: 2,
                      ),
                      decoration: BoxDecoration(
                        color: ext.surfaceMuted,
                        borderRadius: BorderRadius.circular(6),
                      ),
                      child: Text(
                        item.$1,
                        style: KalreTypography.overline.copyWith(
                          color: ext.textSecondary,
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        s.isId ? item.$3 : item.$2,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: KalreTypography.subhead.copyWith(
                          color: ext.textPrimary,
                        ),
                      ),
                    ),
                    Text(
                      '${(item.$5 * _portion).round()} ${s.kcalUnit}',
                      style: KalreTypography.caption.copyWith(
                        color: ext.textSecondary,
                      ),
                    ),
                  ],
                ),
              ),
          ],
        ),
      ],
    );
  }

  Widget _buildCheckPane(KalreStrings s, KalreThemeExtension ext) {
    final extra = (_addGravy ? 115 : 0) + (_addTea ? 140 : 0);
    final within = _lunches.where((l) => l.$5 <= _budget).toList();
    final best = within.isNotEmpty
        ? within.reduce((a, b) => a.$4 >= b.$4 ? a : b)
        : _lunches.first;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: Row(
            children: [
              for (final b in [25000, 30000, 40000]) ...[
                _SelectChip(
                  label: _rp(b),
                  selected: _budget == b,
                  onTap: () => setState(() => _budget = b),
                ),
                const SizedBox(width: 6),
              ],
            ],
          ),
        ),
        const SizedBox(height: 8),
        Wrap(
          spacing: 6,
          runSpacing: 6,
          children: [
            _SelectChip(
              label: s.isId ? '+ Kuah santan (+115)' : '+ Coconut gravy (+115)',
              selected: _addGravy,
              onTap: () => setState(() => _addGravy = !_addGravy),
            ),
            _SelectChip(
              label: s.isId ? '+ Es teh manis (+140)' : '+ Sweet iced tea (+140)',
              selected: _addTea,
              onTap: () => setState(() => _addTea = !_addTea),
            ),
          ],
        ),
        const SizedBox(height: 14),
        KalreGroupedSection(
          header: s.isId ? 'Bandingkan makan siang' : 'Ranked lunch options',
          children: [
            for (final opt in _lunches)
              Padding(
                padding: const EdgeInsets.symmetric(
                  horizontal: 14,
                  vertical: 12,
                ),
                child: Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            '${opt == best ? '★ ' : ''}${s.isId ? opt.$2 : opt.$1}',
                            style: KalreTypography.subhead.copyWith(
                              color: ext.textPrimary,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                          Text(
                            '${opt.$3 + extra} ${s.kcalUnit} · ${opt.$4} g P',
                            style: KalreTypography.caption.copyWith(
                              color: ext.textSecondary,
                            ),
                          ),
                        ],
                      ),
                    ),
                    Text(
                      _rp(opt.$5),
                      style: KalreTypography.subhead.copyWith(
                        fontWeight: FontWeight.w700,
                        color: opt.$5 <= _budget ? ext.success : ext.danger,
                      ),
                    ),
                  ],
                ),
              ),
          ],
        ),
      ],
    );
  }

  Widget _buildChatPane(KalreStrings s, KalreThemeExtension ext) {
    final samples = [
      (
        s.isId
            ? 'Nasi uduk 1 piring + telur balado + teh tawar'
            : '1 plate nasi uduk + spicy egg + unsweetened tea',
        s.isId ? 'Total: 540 kkal · 18 g P' : 'Total: 540 kcal · 18 g P',
        s.isId ? 'Tersimpan ke Sarapan' : 'Saved to Breakfast',
      ),
      (
        s.isId ? 'Joging santai 30 menit' : '30 min easy jog',
        s.isId ? 'Aktivitas: -245 kkal' : 'Activity: -245 kcal',
        s.isId ? 'Tersinkron Web & Telegram' : 'Synced to Web & Telegram',
      ),
    ];
    final active = samples[_chatIdx];

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        KalreSegmentedControl<int>(
          compact: true,
          expand: true,
          value: _chatIdx,
          onChanged: (v) => setState(() => _chatIdx = v),
          options: [
            KalreSegmentOption(value: 0, label: s.isId ? 'Makan' : 'Meal'),
            KalreSegmentOption(value: 1, label: s.isId ? 'Olahraga' : 'Workout'),
          ],
        ),
        const SizedBox(height: 16),
        Align(
          alignment: Alignment.centerRight,
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
            decoration: BoxDecoration(
              color: ext.surfaceMuted,
              borderRadius: BorderRadius.circular(18),
            ),
            child: Text(
              active.$1,
              style: KalreTypography.subhead.copyWith(color: ext.textPrimary),
            ),
          ),
        ),
        const SizedBox(height: 10),
        Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: ext.primarySoft,
            borderRadius: BorderRadius.circular(18),
            border: Border.all(color: ext.primaryBorder),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'kalre · Web & Telegram',
                style: KalreTypography.caption.copyWith(
                  color: ext.primaryText,
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: 4),
              Text(
                active.$2,
                style: KalreTypography.headline.copyWith(
                  color: ext.textPrimary,
                ),
              ),
              Text(
                active.$3,
                style: KalreTypography.caption.copyWith(
                  color: ext.textSecondary,
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildPlanPane(KalreStrings s, KalreThemeExtension ext) {
    final target = _goal == 'maintain'
        ? 2120
        : (_goal == 'lose'
              ? (2120 - (_pace * 1100)).round()
              : (2120 + (_pace * 900)).round());
    final protein = _goal == 'lose' ? 128 : (_goal == 'gain' ? 136 : 112);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        KalreSegmentedControl<String>(
          compact: true,
          expand: true,
          value: _goal,
          onChanged: (v) => setState(() => _goal = v),
          options: [
            KalreSegmentOption(value: 'lose', label: s.isId ? 'Turun' : 'Lose'),
            KalreSegmentOption(
              value: 'maintain',
              label: s.isId ? 'Jaga' : 'Maintain',
            ),
            KalreSegmentOption(value: 'gain', label: s.isId ? 'Naik' : 'Gain'),
          ],
        ),
        const SizedBox(height: 14),
        Row(
          children: [
            Expanded(
              child: KalreMetricTile(
                label: s.isId ? 'Target harian' : 'Daily target',
                value: '$target',
                subtitle: '${s.kcalUnit} · EER-2023',
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: KalreMetricTile(
                label: 'Protein',
                value: '$protein g',
                subtitle: s.isId ? 'per hari' : 'per day',
              ),
            ),
          ],
        ),
        if (_goal != 'maintain') ...[
          const SizedBox(height: 14),
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: ext.surfaceMuted,
              borderRadius: BorderRadius.circular(16),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  '${s.isId ? 'Kecepatan' : 'Pace'}: ±${_pace.toStringAsFixed(2)} kg/${s.isId ? 'mgg' : 'wk'}',
                  style: KalreTypography.subhead.copyWith(
                    fontWeight: FontWeight.w700,
                    color: ext.textPrimary,
                  ),
                ),
                Slider(
                  value: _pace,
                  min: 0.25,
                  max: 0.75,
                  divisions: 2,
                  activeColor: KalreColors.brand,
                  onChanged: (v) => setState(() => _pace = v),
                ),
              ],
            ),
          ),
        ],
      ],
    );
  }
}

class _SelectChip extends StatelessWidget {
  const _SelectChip({
    required this.label,
    required this.selected,
    required this.onTap,
  });

  final String label;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final ext = KalreThemeExtension.of(context);
    return GestureDetector(
      onTap: () {
        HapticFeedback.selectionClick();
        onTap();
      },
      child: AnimatedContainer(
        duration: KalreAnimations.resolve(context, KalreAnimations.fast),
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
        decoration: BoxDecoration(
          color: selected ? ext.primarySoft : ext.surfaceMuted,
          borderRadius: KalreRadius.pillRadius,
          border: Border.all(
            color: selected ? ext.primaryBorder : ext.border,
          ),
        ),
        child: Text(
          label,
          style: KalreTypography.caption.copyWith(
            fontWeight: FontWeight.w700,
            color: selected ? ext.primaryText : ext.textSecondary,
          ),
        ),
      ),
    );
  }
}

class _KalreDesktopStepRow extends StatelessWidget {
  const _KalreDesktopStepRow({
    required this.icon,
    required this.title,
    required this.selected,
    required this.ext,
    required this.onTap,
  });

  final IconData icon;
  final String title;
  final bool selected;
  final KalreThemeExtension ext;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: selected ? ext.primarySoft : KalreColors.transparent,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
          child: Row(
            children: [
              Container(
                width: 36,
                height: 36,
                decoration: BoxDecoration(
                  color: selected ? ext.primarySoft : ext.surfaceMuted,
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Icon(
                  icon,
                  size: 18,
                  color: selected ? ext.primaryText : ext.textSecondary,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Text(
                  title,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: KalreTypography.subhead.copyWith(
                    fontWeight: FontWeight.w700,
                    color: selected ? ext.primaryText : ext.textPrimary,
                  ),
                ),
              ),
              if (selected)
                Icon(
                  CupertinoIcons.chevron_forward,
                  size: 15,
                  color: ext.primaryText,
                ),
            ],
          ),
        ),
      ),
    );
  }
}
