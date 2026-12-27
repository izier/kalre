import { useMemo, useState } from 'react';
import {
  ArrowRight,
  CalendarCheck,
  Check,
  ChevronRight,
  MessageCircle,
  Send,
  SlidersHorizontal
} from 'lucide-react';
import type { Language } from '../i18n/translations';
import { siteText } from '../i18n/site';
import { formatNumber } from '../utils/numberFormat';
import { saveDemoHandoff, DEMO_HANDOFF_PARAM } from '../utils/demoHandoff';
import { navigateTo, onSpaLinkClick } from '../utils/spaNav';
import {
  BottomSheetModal,
  BrandBackdropSlot,
  Button,
  GroupedSection,
  LinkButton,
  ListRow,
  MacroProgressBar,
  MetricTile,
  SegmentedControl,
  SurfaceCard
} from './ui';

type DemoMode = 'log' | 'check' | 'chat' | 'plan';

interface DishItem {
  source: 'TKPI' | 'USDA' | 'BPOM';
  nameEn: string;
  nameId: string;
  grams: number;
  kcal: number;
}

interface DishPreset {
  id: string;
  labelEn: string;
  labelId: string;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  items: DishItem[];
}

const DISH_PRESETS: DishPreset[] = [
  {
    id: 'padang',
    labelEn: 'Nasi Padang Ayam Pop',
    labelId: 'Nasi Padang Ayam Pop',
    kcal: 610,
    protein: 36,
    carbs: 68,
    fat: 20,
    fiber: 6,
    items: [
      { source: 'TKPI', nameEn: 'Steamed rice', nameId: 'Nasi putih', grams: 180, kcal: 234 },
      { source: 'TKPI', nameEn: 'Ayam pop', nameId: 'Ayam pop', grams: 120, kcal: 212 },
      { source: 'TKPI', nameEn: 'Cassava leaves', nameId: 'Daun singkong', grams: 70, kcal: 64 },
      { source: 'TKPI', nameEn: 'Green chili sambal', nameId: 'Sambal ijo', grams: 30, kcal: 100 }
    ]
  },
  {
    id: 'gado',
    labelEn: 'Gado-Gado + Egg',
    labelId: 'Gado-Gado + Telur',
    kcal: 490,
    protein: 23,
    carbs: 48,
    fat: 22,
    fiber: 9,
    items: [
      { source: 'TKPI', nameEn: 'Boiled egg', nameId: 'Telur rebus', grams: 55, kcal: 85 },
      { source: 'TKPI', nameEn: 'Tofu & tempeh', nameId: 'Tahu & tempe', grams: 90, kcal: 145 },
      { source: 'TKPI', nameEn: 'Blanched greens', nameId: 'Sayur rebus', grams: 140, kcal: 60 },
      { source: 'TKPI', nameEn: 'Peanut sauce', nameId: 'Bumbu kacang', grams: 45, kcal: 200 }
    ]
  },
  {
    id: 'toast',
    labelEn: 'Toast & Kopi Susu',
    labelId: 'Roti & Kopi Susu',
    kcal: 365,
    protein: 14,
    carbs: 47,
    fat: 13,
    fiber: 4,
    items: [
      { source: 'USDA', nameEn: 'Whole wheat toast', nameId: 'Roti gandum', grams: 64, kcal: 172 },
      { source: 'USDA', nameEn: 'Soft-boiled egg', nameId: 'Telur setengah matang', grams: 50, kcal: 72 },
      { source: 'BPOM', nameEn: 'Iced kopi susu', nameId: 'Kopi susu es', grams: 220, kcal: 121 }
    ]
  }
];

const LUNCH_OPTIONS = [
  { id: 'ikan', labelEn: 'Steamed fish + brown rice', labelId: 'Ikan kukus + nasi merah', kcal: 490, proteinG: 38, priceIdr: 28000 },
  { id: 'ayam', labelEn: 'Grilled chicken rice', labelId: 'Nasi ayam bakar', kcal: 560, proteinG: 34, priceIdr: 25000 },
  { id: 'geprek', labelEn: 'Crispy chicken rice', labelId: 'Ayam geprek komplit', kcal: 760, proteinG: 26, priceIdr: 24000 }
] as const;

const CHAT_SAMPLES = [
  {
    promptEn: '1 plate nasi uduk + spicy egg + unsweetened tea',
    promptId: 'Nasi uduk 1 piring + telur balado + teh tawar',
    line1En: 'Total: 510 kcal · 13 g protein',
    line1Id: 'Total: 510 kkal · 13 g protein',
    line2En: 'Saved to Breakfast',
    line2Id: 'Tersimpan ke Sarapan'
  },
  {
    promptEn: '30 min easy jog',
    promptId: 'Joging santai 30 menit',
    line1En: 'Activity: -245 kcal',
    line1Id: 'Aktivitas: -245 kkal',
    line2En: 'Synced to Web & Telegram',
    line2Id: 'Tersinkron ke Web & Telegram'
  }
] as const;

export function InteractiveLandingDemo({
  lang,
  signupUrl,
  telegramLink
}: {
  lang: Language;
  signupUrl: string;
  telegramLink: string;
}) {
  const id = lang === 'id';
  const txt = siteText[lang];
  const n = (v: number) => formatNumber(v, lang);
  const rp = (v: number) => `Rp${Math.round(v / 1000)}${id ? 'rb' : 'k'}`;
  const dec = (v: number, digits = 2) => {
    const fixed = v.toFixed(digits);
    return id ? fixed.replace('.', ',') : fixed;
  };
  const kcalUnit = id ? 'kkal' : 'kcal';

  const [mode, setMode] = useState<DemoMode>('log');
  const [dishIdx, setDishIdx] = useState(0);
  const [portion, setPortion] = useState<0.5 | 1 | 1.5>(1);
  const [budget, setBudget] = useState<number>(30000);
  const [addGravy, setAddGravy] = useState(false);
  const [addTea, setAddTea] = useState(false);
  const [showCustom, setShowCustom] = useState(false);
  const [minProtein, setMinProtein] = useState('30');
  const [chatIdx, setChatIdx] = useState(0);
  const [goal, setGoal] = useState<'lose' | 'maintain' | 'gain'>('lose');
  const [pace, setPace] = useState(0.5);
  const [infoSheet, setInfoSheet] = useState<'beta' | 'basis' | 'faq' | null>(null);

  const steps = useMemo(
    () => [
      {
        mode: 'log' as const,
        label: txt.modeLog,
        title: id ? '1. Foto & Rincian' : '1. Log & Breakdown',
        desc: id
          ? 'Rincian gram dan makro dari TKPI, USDA, dan label kemasan BPOM.'
          : 'Instant grams and macros grounded in TKPI, USDA, and BPOM labels.',
        Icon: CalendarCheck
      },
      {
        mode: 'check' as const,
        label: txt.modeCheck,
        title: id ? '2. Cek Sebelum Pesan' : '2. Check Before Ordering',
        desc: id
          ? 'Bandingkan opsi makan siang sesuai batas harga dan tambahan kalori.'
          : 'Rank lunch choices by budget ceiling and hidden add-ons.',
        Icon: Check
      },
      {
        mode: 'chat' as const,
        label: txt.modeChat,
        title: id ? '3. Chat Satu Baris' : '3. One-Line Chat Log',
        desc: id
          ? 'Ketik makan atau aktivitas santai di Web maupun Telegram.'
          : 'Type meals or workouts naturally across Web and Telegram.',
        Icon: MessageCircle
      },
      {
        mode: 'plan' as const,
        label: txt.modePlan,
        title: id ? '4. Target Realistis' : '4. EER-2023 Target Plan',
        desc: id
          ? 'Atur kecepatan mingguan untuk target harian dan protein.'
          : 'Tune weekly pace to compute daily kcal and protein targets.',
        Icon: SlidersHorizontal
      }
    ],
    [id, txt.modeChat, txt.modeCheck, txt.modeLog, txt.modePlan]
  );

  const activeStep = steps.find((s) => s.mode === mode) ?? steps[0]!;
  const activeDish = DISH_PRESETS[dishIdx] ?? DISH_PRESETS[0]!;
  const scaledItems = useMemo(
    () =>
      activeDish.items.map((item) => ({
        ...item,
        scaledGrams: Math.round(item.grams * portion),
        scaledKcal: Math.round(item.kcal * portion)
      })),
    [activeDish, portion]
  );
  const totals = useMemo(
    () => ({
      kcal: scaledItems.reduce((sum, item) => sum + item.scaledKcal, 0),
      protein: Math.round(activeDish.protein * portion),
      carbs: Math.round(activeDish.carbs * portion),
      fat: Math.round(activeDish.fat * portion),
      fiber: Math.round(activeDish.fiber * portion)
    }),
    [activeDish, portion, scaledItems]
  );

  const remaining = Math.max(0, 2000 - totals.kcal);
  const ringRadius = 30;
  const ringCirc = 2 * Math.PI * ringRadius;
  const ringOffset = ringCirc * (1 - Math.min(1, totals.kcal / 2000));

  const extraKcal = (addGravy ? 115 : 0) + (addTea ? 140 : 0);
  const extraPriceIdr = addTea ? 5000 : 0;
  const trimmedMinProtein = minProtein.trim();
  const minProteinValid = trimmedMinProtein === '' || /^\d{1,3}$/.test(trimmedMinProtein);
  const parsedMinProtein = minProteinValid && trimmedMinProtein !== '' ? Number(trimmedMinProtein) : 0;
  const effectiveMinProtein = Math.min(200, Math.max(0, parsedMinProtein));
  const minProteinInRange = minProteinValid && (trimmedMinProtein === '' || parsedMinProtein <= 200);

  const qualifyingOptions = useMemo(
    () =>
      LUNCH_OPTIONS.filter(
        (o) => o.priceIdr + extraPriceIdr <= budget && o.proteinG >= effectiveMinProtein
      ),
    [budget, effectiveMinProtein, extraPriceIdr]
  );

  const bestOption = useMemo(() => {
    if (qualifyingOptions.length === 0) return null;
    return qualifyingOptions.reduce(
      (best, cur) => (cur.proteinG > best.proteinG ? cur : best),
      qualifyingOptions[0]!
    );
  }, [qualifyingOptions]);

  const closestOption = useMemo(
    () =>
      LUNCH_OPTIONS.reduce(
        (best, cur) => (cur.proteinG > best.proteinG ? cur : best),
        LUNCH_OPTIONS[0]!
      ),
    []
  );

  const carryLimitsToSignup = () => {
    saveDemoHandoff({
      budgetIdr: budget,
      minProteinG: minProteinInRange && trimmedMinProtein !== '' ? effectiveMinProtein : null,
      priority: 'protein'
    });
    const sep = signupUrl.includes('?') ? '&' : '?';
    navigateTo(`${signupUrl}${sep}${DEMO_HANDOFF_PARAM}=1`);
  };

  const sample = CHAT_SAMPLES[chatIdx] ?? CHAT_SAMPLES[0]!;
  const targetKcal =
    goal === 'maintain'
      ? 2120
      : goal === 'lose'
        ? Math.round(2120 - pace * 1100)
        : Math.round(2120 + pace * 1100);
  const proteinGoal = goal === 'lose' ? 128 : goal === 'gain' ? 136 : 112;
  const weeks = Math.max(4, Math.round(4 / Math.max(0.25, pace)));

  return (
    <BrandBackdropSlot className="lk3-backdrop">
      <div className="lk3-viewport page-width">
        {/* Desktop Left / Mobile Caption Column */}
        <section className="lk3-left" aria-label={txt.heroSubtitle}>
          <h1 className="lk3-headline">{id ? 'Foto. Catat.' : 'Snap it. Track it.'}</h1>
          <p className="lk3-desc">{activeStep.desc}</p>

          {/* Desktop 4-Step Selector */}
          <div className="lk3-step-list">
            <GroupedSection>
              {steps.map(({ mode: stepMode, title, Icon }) => {
                const selected = mode === stepMode;
                return (
                  <button
                    key={stepMode}
                    type="button"
                    aria-pressed={selected}
                    className={`lk3-step-row${selected ? ' is-active' : ''}`}
                    onClick={() => setMode(stepMode)}
                  >
                    <span className="lk3-step-icon">
                      <Icon size={17} aria-hidden="true" />
                    </span>
                    <span className="lk3-step-title">{title}</span>
                    {selected && <ChevronRight size={15} aria-hidden="true" />}
                  </button>
                );
              })}
            </GroupedSection>
          </div>

          <div className="lk3-desktop-ctas">
            <LinkButton variant="primary" size="lg" href={signupUrl} onClick={onSpaLinkClick(signupUrl)}>
              {txt.heroPrimaryCta}
              <ArrowRight size={16} aria-hidden="true" />
            </LinkButton>
            <LinkButton variant="secondary" size="lg" href="/app?mode=guest" onClick={onSpaLinkClick('/app?mode=guest')}>
              {txt.continueAsGuest}
            </LinkButton>
            <LinkButton variant="ghost" size="lg" href={telegramLink} target="_blank" rel="noreferrer">
              <Send size={15} aria-hidden="true" />
              {txt.heroSecondaryCta}
            </LinkButton>
          </div>

          <nav className="lk3-quiet-links" aria-label={txt.footerInfoLabel}>
            <button type="button" onClick={() => setInfoSheet('beta')}>{txt.stripBetaTitle}</button>
            <button type="button" onClick={() => setInfoSheet('basis')}>{txt.stripBasisTitle}</button>
            <button type="button" onClick={() => setInfoSheet('faq')}>{txt.stripFaqTitle}</button>
            <a href="/terms" onClick={onSpaLinkClick('/terms')}>{txt.terms}</a>
            <a href="/privacy" onClick={onSpaLinkClick('/privacy')}>{txt.privacy}</a>
          </nav>
        </section>

        {/* Right / Mobile Primary Interactive App Stage */}
        <section className="lk3-stage-col" aria-label={id ? 'Demo interaktif Kalre' : 'Kalre interactive walkthrough'}>
          <div className="lk3-mobile-switcher">
            <SegmentedControl<DemoMode>
              fullWidth
              size="sm"
              ariaLabel={id ? 'Pilih langkah demo' : 'Choose demo step'}
              value={mode}
              onChange={setMode}
              options={steps.map((s) => ({ value: s.mode, label: s.label }))}
            />
          </div>

          <SurfaceCard variant="stage" className="lk3-stage-card">
            {mode === 'log' && (
              <div key="log" className="lk3-pane">
                <div className="lk3-chip-scroll" role="group" aria-label={id ? 'Pilih contoh makanan' : 'Choose sample meal'}>
                  {DISH_PRESETS.map((dish, idx) => (
                    <button
                      key={dish.id}
                      type="button"
                      aria-pressed={idx === dishIdx}
                      className={`lk3-chip${idx === dishIdx ? ' is-active' : ''}`}
                      onClick={() => setDishIdx(idx)}
                    >
                      {id ? dish.labelId : dish.labelEn}
                    </button>
                  ))}
                </div>

                <SegmentedControl<'0.5' | '1' | '1.5'>
                  fullWidth
                  size="sm"
                  ariaLabel={id ? 'Pilih porsi' : 'Select portion'}
                  value={String(portion) as '0.5' | '1' | '1.5'}
                  onChange={(v) => setPortion(Number(v) as 0.5 | 1 | 1.5)}
                  options={[
                    { value: '0.5', label: '½x' },
                    { value: '1', label: '1x' },
                    { value: '1.5', label: '1.5x' }
                  ]}
                />

                <div className="lk3-obsidian-hero">
                  <div>
                    <span className="lk3-hero-kicker">{id ? 'Sisa hari ini' : 'Left today'}</span>
                    <strong className="lk3-hero-val tabular-nums">
                      {n(remaining)} {kcalUnit}
                    </strong>
                  </div>
                  <div className="lk3-ring-wrap">
                    <svg width="72" height="72" viewBox="0 0 72 72" aria-hidden="true">
                      <circle cx="36" cy="36" r={ringRadius} className="lk3-ring-track" />
                      <circle
                        cx="36"
                        cy="36"
                        r={ringRadius}
                        className="lk3-ring-fill"
                        strokeDasharray={ringCirc}
                        strokeDashoffset={ringOffset}
                      />
                    </svg>
                    <span className="lk3-ring-val tabular-nums">{n(totals.kcal)}</span>
                  </div>
                </div>

                <div className="lk3-macro-grid">
                  <MacroProgressBar label="Protein" valueLabel={`${totals.protein}/120g`} ratio={totals.protein / 120} color="var(--macro-protein)" />
                  <MacroProgressBar label={id ? 'Karbo' : 'Carbs'} valueLabel={`${totals.carbs}/205g`} ratio={totals.carbs / 205} color="var(--macro-carbs)" />
                  <MacroProgressBar label={id ? 'Lemak' : 'Fat'} valueLabel={`${totals.fat}/60g`} ratio={totals.fat / 60} color="var(--macro-fat)" />
                  <MacroProgressBar label={id ? 'Serat' : 'Fiber'} valueLabel={`${n(totals.fiber)}/28g`} ratio={totals.fiber / 28} color="var(--macro-fiber)" />
                </div>

                <GroupedSection title={id ? 'Rincian bahan' : 'Ingredient breakdown'}>
                  {scaledItems.map((item) => (
                    <div key={item.nameEn} className="lk3-ing-row">
                      <span className="lk3-ing-left">
                        <span className="lk3-src-badge">{item.source}</span>
                        <span>
                          {id ? item.nameId : item.nameEn}{' '}
                          <span className="lk3-ing-grams tabular-nums">({item.scaledGrams} g)</span>
                        </span>
                      </span>
                      <span className="lk3-ing-right tabular-nums">
                        {n(item.scaledKcal)} {kcalUnit}
                      </span>
                    </div>
                  ))}
                </GroupedSection>
              </div>
            )}

            {mode === 'check' && (
              <div key="check" className="lk3-pane">
                <div className="lk3-chip-scroll" role="group" aria-label={id ? 'Pilih batas harga' : 'Pick budget ceiling'}>
                  {[25000, 30000, 40000].map((val) => (
                    <button
                      key={val}
                      type="button"
                      aria-pressed={budget === val}
                      className={`lk3-chip tabular-nums${budget === val ? ' is-active' : ''}`}
                      onClick={() => setBudget(val)}
                    >
                      {rp(val)}
                    </button>
                  ))}
                </div>
                <div className="lk3-chip-scroll">
                  <button
                    type="button"
                    aria-pressed={addGravy}
                    className={`lk3-addon${addGravy ? ' is-active' : ''}`}
                    onClick={() => setAddGravy((v) => !v)}
                  >
                    {id ? '+ Kuah santan (+115)' : '+ Coconut gravy (+115)'}
                  </button>
                  <button
                    type="button"
                    aria-pressed={addTea}
                    className={`lk3-addon${addTea ? ' is-active' : ''}`}
                    onClick={() => setAddTea((v) => !v)}
                  >
                    {id ? '+ Es teh (+140 · +Rp5rb)' : '+ Iced tea (+140 · +Rp5k)'}
                  </button>
                </div>

                {bestOption === null && (
                  <p className="lk3-nomatch-banner" role="status">
                    {id
                      ? `Belum ada yang cocok ≤ ${rp(budget)} dan ≥ ${effectiveMinProtein} g protein. Terdekat: ${closestOption.labelId} (${rp(closestOption.priceIdr + extraPriceIdr)}, ${closestOption.proteinG} g P).`
                      : `No option meets ≤ ${rp(budget)} and ≥ ${effectiveMinProtein} g protein. Closest: ${closestOption.labelEn} (${rp(closestOption.priceIdr + extraPriceIdr)}, ${closestOption.proteinG} g P).`}
                  </p>
                )}

                <GroupedSection title={id ? 'Bandingkan makan siang' : 'Ranked lunch options'}>
                  {LUNCH_OPTIONS.map((opt) => {
                    const effectivePrice = opt.priceIdr + extraPriceIdr;
                    const isBest = bestOption?.id === opt.id;
                    const withinBudget = effectivePrice <= budget;
                    const meetsProtein = opt.proteinG >= effectiveMinProtein;
                    return (
                      <div key={opt.id} className="lk3-rank-row">
                        <div className="lk3-rank-copy">
                          <div className="lk3-rank-title">
                            {isBest && <span className="lk3-best-badge">{id ? 'Terbaik' : 'Best'}</span>}
                            <span>{id ? opt.labelId : opt.labelEn}</span>
                          </div>
                          <span className="lk3-rank-meta tabular-nums">
                            {n(opt.kcal + extraKcal)} {kcalUnit} · {opt.proteinG} g P
                            {!meetsProtein && (
                              <span className="lk3-rank-warn">
                                {id ? ` · kurang ${effectiveMinProtein - opt.proteinG} g P` : ` · ${effectiveMinProtein - opt.proteinG} g P short`}
                              </span>
                            )}
                          </span>
                        </div>
                        <span className={`lk3-rank-price tabular-nums ${withinBudget ? 'is-ok' : 'is-over'}`}>
                          {rp(effectivePrice)}
                        </span>
                      </div>
                    );
                  })}
                </GroupedSection>

                <button
                  type="button"
                  className="lk3-inline-toggle"
                  aria-expanded={showCustom}
                  onClick={() => setShowCustom((v) => !v)}
                >
                  {txt.customLimitsToggle}
                </button>
                {showCustom && (
                  <div className="lk3-custom-box">
                    <label>
                      {id ? 'Min protein (g)' : 'Min protein (g)'}
                      <input
                        type="text"
                        inputMode="numeric"
                        aria-invalid={!minProteinInRange}
                        value={minProtein}
                        onChange={(e) => setMinProtein(e.target.value.replace(/[^\d]/g, '').slice(0, 3))}
                      />
                    </label>
                    <Button variant="primary" size="sm" onClick={carryLimitsToSignup}>
                      {txt.carryToSignup} <ArrowRight size={15} aria-hidden="true" />
                    </Button>
                  </div>
                )}
              </div>
            )}

            {mode === 'chat' && (
              <div key="chat" className="lk3-pane">
                <SegmentedControl<'0' | '1'>
                  fullWidth
                  size="sm"
                  ariaLabel={id ? 'Pilih contoh pesan' : 'Choose sample message'}
                  value={String(chatIdx) as '0' | '1'}
                  onChange={(v) => setChatIdx(Number(v))}
                  options={[
                    { value: '0', label: id ? 'Makan' : 'Meal' },
                    { value: '1', label: id ? 'Olahraga' : 'Workout' }
                  ]}
                />
                <div className="lk3-bubble-user">{id ? sample.promptId : sample.promptEn}</div>
                <div className="lk3-bubble-bot">
                  <span className="lk3-bot-kicker">kalre · Web &amp; Telegram</span>
                  <strong className="tabular-nums">{id ? sample.line1Id : sample.line1En}</strong>
                  <strong className="tabular-nums">{id ? sample.line2Id : sample.line2En}</strong>
                </div>
              </div>
            )}

            {mode === 'plan' && (
              <div key="plan" className="lk3-pane">
                <SegmentedControl<'lose' | 'maintain' | 'gain'>
                  fullWidth
                  size="sm"
                  ariaLabel={id ? 'Pilih tujuan' : 'Choose goal'}
                  value={goal}
                  onChange={setGoal}
                  options={[
                    { value: 'lose', label: id ? 'Turun' : 'Lose' },
                    { value: 'maintain', label: id ? 'Jaga' : 'Maintain' },
                    { value: 'gain', label: id ? 'Naik' : 'Gain' }
                  ]}
                />
                <div className="lk3-metric-pair">
                  <MetricTile
                    label={id ? 'Target harian' : 'Daily target'}
                    value={n(targetKcal)}
                    sublabel={`${kcalUnit} · EER-2023`}
                  />
                  <MetricTile
                    label="Protein"
                    value={`${proteinGoal} g`}
                    sublabel={id ? 'per hari' : 'per day'}
                  />
                </div>
                {goal !== 'maintain' ? (
                  <label className="lk3-pace-box">
                    <span className="lk3-pace-head">
                      <strong>{id ? 'Kecepatan (kg / minggu)' : 'Pace (kg / week)'}</strong>
                      <span className="tabular-nums">
                        ±{dec(pace)} kg · ~{weeks} {id ? 'mgg (±4 kg)' : 'wks (±4 kg)'}
                      </span>
                    </span>
                    <input
                      type="range"
                      min={0.25}
                      max={0.75}
                      step={0.25}
                      value={pace}
                      onChange={(e) => setPace(Number(e.target.value))}
                    />
                  </label>
                ) : (
                  <p className="lk3-plan-note">
                    {id ? 'Asupan seimbang untuk menjaga berat badan saat ini.' : 'Balanced intake designed to maintain current weight.'}
                  </p>
                )}
              </div>
            )}
          </SurfaceCard>
        </section>
      </div>

      {/* Always-visible Mobile bottom CTA bar */}
      <div className="lk3-mobile-dock">
        <div className="lk3-mobile-dock-pill">
          <LinkButton variant="primary" href={signupUrl} onClick={onSpaLinkClick(signupUrl)}>
            {txt.heroPrimaryCta}
          </LinkButton>
          <LinkButton variant="secondary" href="/app?mode=guest" onClick={onSpaLinkClick('/app?mode=guest')}>
            {txt.continueAsGuest}
          </LinkButton>
        </div>
      </div>

      <BottomSheetModal
        open={infoSheet === 'beta'}
        onClose={() => setInfoSheet(null)}
        title={txt.stripBetaTitle}
        closeLabel={txt.closeLabel}
      >
        <GroupedSection>
          <ListRow
            title={txt.betaPrice}
            subtitle={id ? 'Tanpa kartu kredit dan tanpa perpanjangan otomatis.' : 'No credit card required and nothing auto-renews.'}
          />
          <ListRow
            title={id ? '15 cek & pindai otomatis' : '15 automated checks & scans'}
            subtitle={id ? 'Foto piring, barcode, label BPOM, dan cek menu sebelum pesan.' : 'Plate photos, barcodes, BPOM labels, and pre-meal checks.'}
          />
          <ListRow
            title={id ? 'Catat ulang tanpa batas' : 'Unlimited quick repeats'}
            subtitle={id ? 'Ulangi makanan favorit tanpa memakai kuota.' : 'Repeat favorite meals without using quota.'}
          />
        </GroupedSection>
      </BottomSheetModal>

      <BottomSheetModal
        open={infoSheet === 'basis'}
        onClose={() => setInfoSheet(null)}
        title={txt.stripBasisTitle}
        closeLabel={txt.closeLabel}
      >
        <GroupedSection>
          <ListRow
            title="EER-2023 & MET"
            subtitle={id ? 'Target harian dan estimasi aktivitas berbasis referensi publik.' : 'Daily targets and workout estimates use published equations.'}
          />
          <ListRow
            title="TKPI & USDA"
            subtitle={id ? '282 bahan referensi lokal dan global bisa diedit per gram.' : '282 local and global reference ingredients editable in grams.'}
          />
          <ListRow
            title="Atwater (4P + 4K + 9L)"
            subtitle={id ? 'Memeriksa kewajaran label kemasan BPOM secara otomatis.' : 'Sanity-checks packaged BPOM nutrition labels automatically.'}
          />
        </GroupedSection>
      </BottomSheetModal>

      <BottomSheetModal
        open={infoSheet === 'faq'}
        onClose={() => setInfoSheet(null)}
        title={txt.stripFaqTitle}
        closeLabel={txt.closeLabel}
      >
        <GroupedSection>
          <ListRow
            title={id ? 'Apakah Web & Telegram tersinkron?' : 'Are Web and Telegram synced?'}
            subtitle={id ? 'Ya. Satu akun berbagi riwayat makan, rencana, dan target yang sama.' : 'Yes. One account shares the exact same diary, plans, and targets.'}
          />
          <ListRow
            title={id ? 'Bagaimana setelah uji coba selesai?' : 'What happens after the trial?'}
            subtitle={id ? 'Tidak ada tagihan otomatis; seluruh catatan tetap bisa dibaca.' : 'Nothing is charged automatically; all logs stay readable in history.'}
          />
        </GroupedSection>
      </BottomSheetModal>
    </BrandBackdropSlot>
  );
}
