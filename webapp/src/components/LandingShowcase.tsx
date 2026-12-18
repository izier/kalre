import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, ChevronDown, Flame, Send } from 'lucide-react';
import type { Language } from '../i18n/translations';
import { countLabel, nutrientLabel } from '../i18n/labels';
import { formatNumber } from '../utils/numberFormat';
import { siteText } from '../i18n/site';
import { LinkButton, MacroProgressBar, SegmentedControl, SurfaceCard } from './ui';
import { clearDemoHandoff, DEMO_HANDOFF_PARAM, saveDemoHandoff, type DemoPriority } from '../utils/demoHandoff';
import {
  buildComparisonCopy,
  parseBudgetInput,
  parseMinProteinInput,
  parseServingsInput,
  parseWholeLimitInput,
  rankChoices
} from '../../../backend/src/services/mealDecisions';

type SpecimenMode = 'log' | 'check' | 'telegram';
type PortionFactor = 0.5 | 1 | 1.5;
type LunchPresetKey = 'warteg' | 'padang' | 'delivery';

interface SpecimenIngredient {
  nameId: string;
  nameEn: string;
  grams: number;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  source: 'TKPI' | 'USDA';
}

const SPECIMEN_PLATE: readonly SpecimenIngredient[] = [
  { nameId: 'Nasi putih', nameEn: 'Steamed white rice', grams: 120, kcal: 156, protein: 3, carbs: 34, fat: 0.3, fiber: 0.5, source: 'TKPI' },
  { nameId: 'Ayam bakar dada', nameEn: 'Grilled chicken breast', grams: 110, kcal: 182, protein: 32, carbs: 1, fat: 4.5, fiber: 0, source: 'TKPI' },
  { nameId: 'Tempe orek', nameEn: 'Braised tempeh', grams: 50, kcal: 96, protein: 9, carbs: 6, fat: 4.2, fiber: 3, source: 'TKPI' },
  { nameId: 'Sambal & lalapan', nameEn: 'Chili paste & greens', grams: 60, kcal: 42, protein: 1, carbs: 4, fat: 2.5, fiber: 2, source: 'USDA' }
];

const CHECK_ADDONS = [
  { id: 'santan', labelId: '+ Kuah santan', labelEn: '+ Coconut gravy', kcal: 115, protein: 1 },
  { id: 'tea', labelId: '+ Es teh manis', labelEn: '+ Sweet iced tea', kcal: 140, protein: 0 }
] as const;

interface PresetOption {
  id: string;
  labelId: string;
  labelEn: string;
  noteId: string;
  noteEn: string;
  defaultPrice: number;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
  sugarG: number;
}

const DEMO_PRIORITIES: Array<{ key: DemoPriority; labelId: string; labelEn: string }> = [
  { key: 'value', labelId: 'Protein / Rp', labelEn: 'Protein / Rp' },
  { key: 'score', labelId: 'Skor gizi', labelEn: 'Balanced score' },
  { key: 'low_sugar', labelId: 'Rendah gula', labelEn: 'Low sugar' },
  { key: 'low_fat', labelId: 'Rendah lemak', labelEn: 'Low fat' },
  { key: 'low_cal', labelId: 'Kalori ringan', labelEn: 'Lower kcal' },
  { key: 'price', labelId: 'Harga / porsi', labelEn: 'Price / portion' },
  { key: 'protein', labelId: 'Protein tertinggi', labelEn: 'Max protein' }
];

const LUNCH_PRESETS: Record<LunchPresetKey, { labelId: string; labelEn: string; defaultBudget: number; options: PresetOption[] }> = {
  warteg: {
    labelId: 'Warteg',
    labelEn: 'Warteg',
    defaultBudget: 30000,
    options: [
      {
        id: 'w1',
        labelId: 'Nasi ½ + Ayam Bakar + Tempe Orek',
        labelEn: 'Half Rice + Grilled Chicken + Tempeh',
        noteId: 'Dada/paha bakar + 2 ptg tempe + sayur',
        noteEn: 'Grilled chicken + 2 pcs tempeh + greens',
        defaultPrice: 28000,
        calories: 520,
        proteinG: 37,
        carbsG: 50,
        fatG: 16,
        fiberG: 5,
        sugarG: 6
      },
      {
        id: 'w2',
        labelId: 'Nasi + Telur Dadar + Tongkol Balado',
        labelEn: 'Rice + Omelette + Spicy Mackerel',
        noteId: 'Porsi standar warteg + kuah sambal',
        noteEn: 'Standard warteg plate + chili oil',
        defaultPrice: 23000,
        calories: 610,
        proteinG: 26,
        carbsG: 64,
        fatG: 26,
        fiberG: 3,
        sugarG: 4
      },
      {
        id: 'w3',
        labelId: 'Nasi + Lele Goreng + Tahu Goreng',
        labelEn: 'Rice + Fried Catfish + Fried Tofu',
        noteId: 'Digoreng minyak + sambal terasi',
        noteEn: 'Deep-fried fish & tofu + sambal',
        defaultPrice: 24000,
        calories: 660,
        proteinG: 23,
        carbsG: 62,
        fatG: 33,
        fiberG: 3,
        sugarG: 2
      }
    ]
  },
  padang: {
    labelId: 'Nasi Padang',
    labelEn: 'Padang',
    defaultBudget: 35000,
    options: [
      {
        id: 'p1',
        labelId: 'Nasi ½ + Ayam Pop + Daun Singkong',
        labelEn: 'Half Rice + Ayam Pop + Cassava Leaves',
        noteId: 'Tanpa kuah santan kental',
        noteEn: 'Without heavy coconut gravy',
        defaultPrice: 31000,
        calories: 510,
        proteinG: 36,
        carbsG: 48,
        fatG: 18,
        fiberG: 5,
        sugarG: 2
      },
      {
        id: 'p2',
        labelId: 'Nasi + Rendang Sapi + Kuah Gulai',
        labelEn: 'Rice + Beef Rendang + Curry Gravy',
        noteId: '1 potong rendang + kuah santan',
        noteEn: '1 pc beef rendang + coconut gravy',
        defaultPrice: 38000,
        calories: 740,
        proteinG: 30,
        carbsG: 68,
        fatG: 37,
        fiberG: 3,
        sugarG: 4
      },
      {
        id: 'p3',
        labelId: 'Nasi ½ + Ikan Bakar + Telur Bulat',
        labelEn: 'Half Rice + Grilled Fish + Boiled Egg',
        noteId: 'Bumbu kuning bakar + sambal ijo',
        noteEn: 'Spiced grilled fish + green chili',
        defaultPrice: 34000,
        calories: 540,
        proteinG: 40,
        carbsG: 46,
        fatG: 19,
        fiberG: 3,
        sugarG: 3
      }
    ]
  },
  delivery: {
    labelId: 'Pesan antar',
    labelEn: 'Takeout',
    defaultBudget: 35000,
    options: [
      {
        id: 'd1',
        labelId: 'Paket Ayam Panggang + Nasi',
        labelEn: 'Grilled Chicken Rice Combo',
        noteId: 'Harga menu sebelum ongkir & promo',
        noteEn: 'Menu price before delivery & promo',
        defaultPrice: 33000,
        calories: 540,
        proteinG: 38,
        carbsG: 54,
        fatG: 16,
        fiberG: 4,
        sugarG: 4
      },
      {
        id: 'd2',
        labelId: 'Paket Ayam Crispy + Es Teh Manis',
        labelEn: 'Crispy Fried Chicken + Sweet Iced Tea',
        noteId: 'Tepung crispy + minuman manis',
        noteEn: 'Breaded crispy chicken + sweet tea',
        defaultPrice: 29000,
        calories: 790,
        proteinG: 24,
        carbsG: 86,
        fatG: 36,
        fiberG: 2,
        sugarG: 28
      },
      {
        id: 'd3',
        labelId: 'Rice Bowl Sapi Teriyaki + Telur',
        labelEn: 'Beef Teriyaki Rice Bowl + Egg',
        noteId: 'Saus manis + irisan daging sapi',
        noteEn: 'Sweet teriyaki sauce + sliced beef',
        defaultPrice: 42000,
        calories: 650,
        proteinG: 31,
        carbsG: 72,
        fatG: 24,
        fiberG: 3,
        sugarG: 15
      }
    ]
  }
};

export function LandingHero({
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
  const [mode, setMode] = useState<SpecimenMode>('log');
  const [portion, setPortion] = useState<PortionFactor>(1);
  const [selectedAddons, setSelectedAddons] = useState<Record<string, boolean>>({ santan: false, tea: false });

  const n = (v: number) => formatNumber(v, lang);
  const kcalUnit = id ? 'kkal' : 'kcal';

  const plateTotals = useMemo(() => {
    const sum = SPECIMEN_PLATE.reduce(
      (acc, item) => ({
        kcal: acc.kcal + item.kcal * portion,
        protein: acc.protein + item.protein * portion,
        carbs: acc.carbs + item.carbs * portion,
        fat: acc.fat + item.fat * portion,
        fiber: acc.fiber + item.fiber * portion
      }),
      { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 }
    );
    return {
      kcal: Math.round(sum.kcal),
      protein: Math.round(sum.protein),
      carbs: Math.round(sum.carbs),
      fat: Math.round(sum.fat),
      fiber: Math.round(sum.fiber * 10) / 10
    };
  }, [portion]);

  const remainingKcal = 640;
  const remainingProtein = 42;
  const baseDishKcal = 410;
  const baseDishProtein = 28;
  const addonKcal = CHECK_ADDONS.reduce((s, a) => (selectedAddons[a.id] ? s + a.kcal : s), 0);
  const addonProtein = CHECK_ADDONS.reduce((s, a) => (selectedAddons[a.id] ? s + a.protein : s), 0);
  const checkedKcal = baseDishKcal + addonKcal;
  const checkedProtein = baseDishProtein + addonProtein;
  const deltaAfterDish = remainingKcal - checkedKcal;
  const fitsBudget = deltaAfterDish >= 0;

  return (
    <section className="lk-hero page-width" aria-labelledby="main-title">
      <div className="lk-hero-grid">
        <div className="lk-hero-copy">
          <h1 id="main-title">{txt.heroTitle}</h1>
          <p className="lk-hero-sub">{txt.heroSubtitle}</p>
          <div className="lk-hero-cta">
            <LinkButton variant="primary" size="lg" href={signupUrl}>
              {txt.heroPrimaryCta} <ArrowRight size={18} aria-hidden="true" />
            </LinkButton>
            <LinkButton variant="secondary" size="lg" href={telegramLink}>
              <Send size={16} aria-hidden="true" /> {txt.heroSecondaryCta}
            </LinkButton>
          </div>
          <p className="lk-hero-trust">
            <Check size={14} aria-hidden="true" />
            <span>{txt.heroTrust}</span>
          </p>
        </div>

        <SurfaceCard variant="stage" className="lk-specimen" aria-label={id ? 'Pratinjau harian Kalre' : 'Kalre daily workflow preview'}>
          <div className="lk-specimen-head">
            <div className="lk-specimen-meta">
              <span className="lk-specimen-label">{id ? 'Hari ini di Kalre' : 'Today in Kalre'}</span>
              <strong className="tabular-nums">
                {id ? `Target ${n(1850)} ${kcalUnit} · ${n(120)} g protein` : `Target ${n(1850)} ${kcalUnit} · ${n(120)} g protein`}
              </strong>
            </div>
            <SegmentedControl
              size="sm"
              ariaLabel={id ? 'Pilih mode pratinjau' : 'Choose preview mode'}
              value={mode}
              onChange={setMode}
              options={[
                { value: 'log', label: id ? 'Catat' : 'Log' },
                { value: 'check', label: id ? 'Cek Menu' : 'Check' },
                { value: 'telegram', label: 'Telegram' }
              ]}
            />
          </div>

          {mode === 'log' && (
            <div key="log" className="lk-specimen-body">
              <div className="lk-specimen-row-head">
                <div>
                  <strong>{id ? 'Makan Siang · Ayam Bakar & Tempe' : 'Lunch · Grilled Chicken & Tempeh'}</strong>
                  <span className="lk-specimen-sub tabular-nums">
                    {n(plateTotals.kcal)} {kcalUnit} · {nutrientLabel('protein', plateTotals.protein, lang)}
                  </span>
                </div>
                <div className="lk-portion-group" role="group" aria-label={id ? 'Skala porsi' : 'Portion size'}>
                  {([0.5, 1, 1.5] as const).map((factor) => {
                    const active = portion === factor;
                    const label = factor === 0.5 ? '½x' : factor === 1 ? '1x' : '1.5x';
                    return (
                      <button
                        key={factor}
                        type="button"
                        aria-pressed={active}
                        className={`lk-portion-btn tabular-nums${active ? ' is-active' : ''}`}
                        onClick={() => setPortion(factor)}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="lk-specimen-bars">
                <MacroProgressBar
                  label={id ? 'Protein' : 'Protein'}
                  valueLabel={`${plateTotals.protein} / 120 g`}
                  ratio={plateTotals.protein / 120}
                  color="var(--macro-protein)"
                />
                <MacroProgressBar
                  label={id ? 'Karbo' : 'Carbs'}
                  valueLabel={`${plateTotals.carbs} / 205 g`}
                  ratio={plateTotals.carbs / 205}
                  color="var(--macro-carbs)"
                />
                <MacroProgressBar
                  label={id ? 'Lemak' : 'Fat'}
                  valueLabel={`${plateTotals.fat} / 60 g`}
                  ratio={plateTotals.fat / 60}
                  color="var(--macro-fat)"
                />
                <MacroProgressBar
                  label={id ? 'Serat' : 'Fiber'}
                  valueLabel={`${n(plateTotals.fiber)} / 28 g`}
                  ratio={plateTotals.fiber / 28}
                  color="var(--macro-fiber)"
                />
              </div>

              <ul className="lk-specimen-list">
                {SPECIMEN_PLATE.map((item) => (
                  <li key={item.nameEn}>
                    <span className="lk-ing-name">
                      <span className="lk-ref-badge">{item.source}</span>
                      <span>{id ? item.nameId : item.nameEn}</span>
                    </span>
                    <span className="lk-ing-val tabular-nums">
                      {n(Math.round(item.grams * portion))} g · {n(Math.round(item.kcal * portion))} {kcalUnit}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {mode === 'check' && (
            <div key="check" className="lk-specimen-body">
              <div className="lk-check-balance">
                <span>{id ? 'Sisa target hari ini' : 'Remaining today'}</span>
                <strong className="tabular-nums">
                  {n(remainingKcal)} {kcalUnit} · {nutrientLabel('protein', remainingProtein, lang)}
                </strong>
              </div>

              <div className="lk-check-dish">
                <div className="lk-check-dish-top">
                  <div>
                    <strong>{id ? 'Soto Ayam + Nasi ½' : 'Chicken Soto + ½ Rice'}</strong>
                    <span className="lk-specimen-sub tabular-nums">
                      {n(checkedKcal)} {kcalUnit} · {nutrientLabel('protein', checkedProtein, lang)}
                    </span>
                  </div>
                  <span className={`lk-fit-badge ${fitsBudget ? 'is-good' : 'is-warn'}`}>
                    {fitsBudget
                      ? (id ? `Sisa ${n(deltaAfterDish)} ${kcalUnit}` : `${n(deltaAfterDish)} ${kcalUnit} left`)
                      : (id ? `Lewat ${n(Math.abs(deltaAfterDish))} ${kcalUnit}` : `${n(Math.abs(deltaAfterDish))} ${kcalUnit} over`)}
                  </span>
                </div>

                <div className="lk-addon-row" role="group" aria-label={id ? 'Tambahan tersembunyi' : 'Hidden calorie add-ons'}>
                  {CHECK_ADDONS.map((addon) => {
                    const active = Boolean(selectedAddons[addon.id]);
                    return (
                      <button
                        key={addon.id}
                        type="button"
                        aria-pressed={active}
                        className={`lk-addon-chip${active ? ' is-active' : ''}`}
                        onClick={() => setSelectedAddons((prev) => ({ ...prev, [addon.id]: !prev[addon.id] }))}
                      >
                        {id ? addon.labelId : addon.labelEn} (+{addon.kcal})
                      </button>
                    );
                  })}
                </div>
              </div>

              <p className="lk-specimen-note">
                {id
                  ? 'Di dalam aplikasi, kamu bisa kirim foto menu atau pilih /canieat di Telegram sebelum memesan.'
                  : 'In the app, snap any menu photo or run /canieat on Telegram before you order.'}
              </p>
            </div>
          )}

          {mode === 'telegram' && (
            <div key="telegram" className="lk-specimen-body">
              <div className="lk-tg-thread">
                <div className="lk-tg-msg is-user">
                  <span className="lk-tg-role">{id ? 'Kamu → @kalre_bot' : 'You → @kalre_bot'}</span>
                  <p>
                    {id
                      ? 'Pagi 2 telur rebus + kopi hitam, siang nasi ayam bakar'
                      : 'Breakfast 2 boiled eggs + black coffee, lunch grilled chicken rice'}
                  </p>
                </div>
                <div className="lk-tg-msg is-bot">
                  <span className="lk-tg-role">kalre</span>
                  <ul>
                    <li className="tabular-nums">
                      <span>{id ? 'Sarapan' : 'Breakfast'}</span>
                      <strong>155 {kcalUnit} · 13 g P</strong>
                    </li>
                    <li className="tabular-nums">
                      <span>{id ? 'Makan Siang' : 'Lunch'}</span>
                      <strong>520 {kcalUnit} · 36 g P</strong>
                    </li>
                  </ul>
                  <p className="lk-tg-sync">
                    {id ? 'Tersimpan ke dasbor Web & Telegram (/today)' : 'Synced to Web dashboard & Telegram (/today)'}
                  </p>
                </div>
              </div>
              <p className="lk-specimen-note">
                {id
                  ? 'Masuk lewat QR Telegram atau email. Keduanya berbagi riwayat makanan, rencana, dan target yang sama.'
                  : 'Sign in with Telegram QR or email. Both share the exact same meal diary, plans, and targets.'}
              </p>
            </div>
          )}
        </SurfaceCard>
      </div>
    </section>
  );
}

export function CapabilitiesLedger({ lang }: { lang: Language }) {
  const id = lang === 'id';
  const txt = siteText[lang];

  const rows = id
    ? [
        {
          num: '01',
          title: 'Catat makanan dari foto, barcode, chat, atau 1 ketuk ulang',
          body: 'Kirim foto piring, pindai barcode EAN/UPC atau tabel gizi BPOM, cari di katalog 282 bahan TKPI & USDA, tulis satu baris di chat, atau ulangi menu kemarin tanpa memakai kuota AI.'
        },
        {
          num: '02',
          title: 'Rincian per bahan yang terbuka dan bisa disesuaikan',
          body: 'Kalre memisahkan nasi, lauk, minyak, dan pendamping dengan acuan Kemenkes TKPI dan USDA, memvalidasi label kemasan memakai aturan Atwater (4P + 4K + 9L), dan membiarkanmu menggeser gram tiap komponen.'
        },
        {
          num: '03',
          title: 'Cek dan bandingkan pilihan sebelum membeli makan siang',
          body: 'Pakai Cek menu atau /canieat untuk melihat kecocokan hidangan dengan sisa kalori dan protein hari ini, atau bandingkan 2–6 pilihan warteg, Padang, dan pesan antar berdasarkan batas Rupiah lalu bagikan ke WhatsApp.'
        },
        {
          num: '04',
          title: 'Target harian, rencana 7 hari, olahraga, dan ulasan Minggu',
          body: 'Hitung target EER-2023 untuk turun, jaga, atau naik berat badan; buat rencana makan lokal dan jadwal olahraga; catat latihan dari foto jam tangan atau durasi MET; lalu terima evaluasi tren berat badan tiap Minggu.'
        }
      ]
    : [
        {
          num: '01',
          title: 'Log by plate photo, barcode, BPOM label, chat, or 1-tap repeat',
          body: 'Snap a plated meal, scan EAN/UPC barcodes or BPOM nutrition panels, search the 282-item TKPI & USDA catalog, send a one-line batch message, or repeat yesterday’s lunch with zero AI quota spent.'
        },
        {
          num: '02',
          title: 'Transparent ingredient rows you can edit in grams',
          body: 'Kalre breaks dishes into rice, protein, cooking oil, and sides against Indonesian TKPI and USDA values, sanity-checks packaged labels via Atwater math (4P + 4C + 9F), and lets you adjust every gram.'
        },
        {
          num: '03',
          title: 'Check and compare options before paying for lunch',
          body: 'Run a pre-meal check (/canieat) against today’s remaining calories and protein, or rank 2–6 warteg, Padang, or delivery choices within a Rupiah budget and share the comparison straight to WhatsApp.'
        },
        {
          num: '04',
          title: 'Targets, 7-day plans, workouts, and adaptive Sunday reviews',
          body: 'Calculate EER-2023 targets for weight loss, maintenance, or gain; generate 1-day or 7-day local meal and activity plans; log workouts from watch photos or MET duration; and get Sunday trend-based adjustments.'
        }
      ];

  return (
    <section className="lk-section page-width" id="fitur" aria-labelledby="ledger-title">
      <div className="lk-ledger-grid">
        <div className="lk-ledger-intro">
          <p className="lk-kicker">{txt.ledgerKicker}</p>
          <h2 id="ledger-title">{txt.ledgerTitle}</h2>
          <p>{txt.ledgerSubtitle}</p>
        </div>

        <ol className="lk-ledger-list">
          {rows.map((row) => (
            <li key={row.num} className="lk-ledger-item">
              <span className="lk-ledger-num tabular-nums" aria-hidden="true">{row.num}</span>
              <div>
                <h3>{row.title}</h3>
                <p>{row.body}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

export function MealComparatorSection({ lang, signupUrl }: { lang: Language; signupUrl: string }) {
  const id = lang === 'id';
  const txt = siteText[lang];
  const baseId = useId();
  const budgetInputRef = useRef<HTMLInputElement>(null);
  const guardInputRef = useRef<HTMLInputElement>(null);
  const [preset, setPreset] = useState<LunchPresetKey>('warteg');
  const [budgetInput, setBudgetInput] = useState('30000');
  const [budgetEdited, setBudgetEdited] = useState(false);
  const [minProteinInput, setMinProteinInput] = useState('25');
  const [maxSugarInput, setMaxSugarInput] = useState('');
  const [maxFatInput, setMaxFatInput] = useState('');
  const [maxCaloriesInput, setMaxCaloriesInput] = useState('');
  const [priority, setPriority] = useState<DemoPriority>('value');
  const [priceMap, setPriceMap] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const group of Object.values(LUNCH_PRESETS)) {
      for (const opt of group.options) initial[opt.id] = String(opt.defaultPrice);
    }
    return initial;
  });
  const [servingsMap, setServingsMap] = useState<Record<string, string>>({});
  const [announcement, setAnnouncement] = useState('');
  const [handoffNotice, setHandoffNotice] = useState('');
  const [notesOpen, setNotesOpen] = useState(false);

  const n = (v: number) => formatNumber(v, lang);
  const rp = (v: number) => `Rp${new Intl.NumberFormat('id-ID').format(v)}`;
  const activeGroup = LUNCH_PRESETS[preset];
  const budgetParse = parseBudgetInput(budgetInput);

  const guardMode: 'protein' | 'sugar' | 'fat' | 'calories' =
    priority === 'low_sugar' ? 'sugar'
    : priority === 'low_fat' ? 'fat'
    : priority === 'low_cal' ? 'calories'
    : 'protein';

  const minProteinParse = parseMinProteinInput(minProteinInput);
  const maxSugarParse = parseWholeLimitInput(maxSugarInput, 0, 300);
  const maxFatParse = parseWholeLimitInput(maxFatInput, 0, 300);
  const maxCalParse = parseWholeLimitInput(maxCaloriesInput, 0, 5000);

  const activeGuardParse =
    guardMode === 'sugar' ? maxSugarParse
    : guardMode === 'fat' ? maxFatParse
    : guardMode === 'calories' ? maxCalParse
    : minProteinParse;

  const itemPriceInvalid = activeGroup.options.some((opt) => !parseBudgetInput(priceMap[opt.id] ?? '').valid);
  const itemServingsInvalid = activeGroup.options.some((opt) => !parseServingsInput(servingsMap[opt.id] ?? '').valid);
  const inputsValid = budgetParse.valid && activeGuardParse.valid && !itemPriceInvalid && !itemServingsInvalid;
  const ceiling = budgetParse.valid ? budgetParse.value : null;

  const minProteinG = guardMode === 'protein' && minProteinParse.valid ? minProteinParse.value : null;
  const maxSugarG = guardMode === 'sugar' && maxSugarParse.valid ? maxSugarParse.value : null;
  const maxFatG = guardMode === 'fat' && maxFatParse.valid ? maxFatParse.value : null;
  const maxCalories = guardMode === 'calories' && maxCalParse.valid ? maxCalParse.value : null;

  const choices = useMemo(
    () => activeGroup.options.map((opt) => ({
      label: id ? opt.labelId : opt.labelEn,
      priceIdr: parseBudgetInput(priceMap[opt.id] ?? '').value,
      servings: parseServingsInput(servingsMap[opt.id] ?? '').value,
      available: true,
      calories: opt.calories,
      proteinG: opt.proteinG,
      carbsG: opt.carbsG,
      fatG: opt.fatG,
      fiberG: opt.fiberG,
      sugarG: opt.sugarG,
      components: [opt.labelId]
    })),
    [activeGroup, id, priceMap, servingsMap]
  );

  const ranked = useMemo(
    () => (inputsValid
      ? rankChoices(choices, priority, ceiling, 550, '', 30, minProteinG, {
        minProteinG,
        maxSugarG,
        maxFatG,
        maxCalories,
        lang
      })
      : null),
    [inputsValid, choices, priority, ceiling, minProteinG, maxSugarG, maxFatG, maxCalories, lang]
  );
  const winnerIdx = ranked?.recommended ?? null;
  const liveCopy = useMemo(() => (
    ranked ? buildComparisonCopy({
      result: ranked,
      priority,
      lang,
      ceiling,
      minProteinG,
      maxSugarG,
      maxFatG,
      maxCalories
    }) : null
  ), [ranked, priority, lang, ceiling, minProteinG, maxSugarG, maxFatG, maxCalories]);

  useEffect(() => {
    if (!liveCopy) {
      setAnnouncement('');
      return;
    }
    const timer = window.setTimeout(() => {
      setAnnouncement(liveCopy.spoken);
    }, 500);
    return () => window.clearTimeout(timer);
  }, [liveCopy]);

  const switchPreset = (next: LunchPresetKey) => {
    setAnnouncement('');
    setHandoffNotice('');
    setPreset(next);
    if (!budgetEdited) {
      setBudgetInput(String(LUNCH_PRESETS[next].defaultBudget));
    }
  };

  const restoreSampleBudget = () => {
    setBudgetEdited(false);
    setBudgetInput(String(activeGroup.defaultBudget));
    setHandoffNotice('');
  };

  const guardValue =
    guardMode === 'sugar' ? maxSugarInput
    : guardMode === 'fat' ? maxFatInput
    : guardMode === 'calories' ? maxCaloriesInput
    : minProteinInput;

  const handleGuardChange = (next: string) => {
    setHandoffNotice('');
    if (guardMode === 'sugar') {
      setMaxSugarInput(next);
      if (!parseWholeLimitInput(next, 0, 300).valid) setAnnouncement('');
    } else if (guardMode === 'fat') {
      setMaxFatInput(next);
      if (!parseWholeLimitInput(next, 0, 300).valid) setAnnouncement('');
    } else if (guardMode === 'calories') {
      setMaxCaloriesInput(next);
      if (!parseWholeLimitInput(next, 0, 5000).valid) setAnnouncement('');
    } else {
      setMinProteinInput(next);
      if (!parseMinProteinInput(next).valid) setAnnouncement('');
    }
  };

  const guardMeta = {
    protein: {
      label: id ? 'Minimal protein (g)' : 'Min protein (g)',
      placeholder: id ? 'Kosong = bebas' : 'Blank = any',
      error: id ? 'Isi angka bulat 0 sampai 200 gram.' : 'Enter a whole number from 0 to 200 grams.'
    },
    sugar: {
      label: id ? 'Maks gula (g)' : 'Max sugar (g)',
      placeholder: id ? 'Mis. 15' : 'E.g. 15',
      error: id ? 'Isi angka bulat 0 sampai 300 gram.' : 'Enter a whole number from 0 to 300 grams.'
    },
    fat: {
      label: id ? 'Maks lemak (g)' : 'Max fat (g)',
      placeholder: id ? 'Mis. 25' : 'E.g. 25',
      error: id ? 'Isi angka bulat 0 sampai 300 gram.' : 'Enter a whole number from 0 to 300 grams.'
    },
    calories: {
      label: id ? 'Maks kalori (kkal)' : 'Max calories (kcal)',
      placeholder: id ? 'Mis. 600' : 'E.g. 600',
      error: id ? 'Isi angka bulat 0 sampai 5000 kkal.' : 'Enter a whole number from 0 to 5000 kcal.'
    }
  }[guardMode];

  const activeLimit = { protein: minProteinG, sugar: maxSugarG, fat: maxFatG, calories: maxCalories }[guardMode];
  const limitsSummary = [
    ceiling === null ? (id ? 'Tanpa batas harga' : 'No price limit') : (id ? `Maks ${rp(ceiling)} per porsi` : `Up to ${rp(ceiling)} per serving`),
    activeLimit === null ? null : `${guardMeta.label.replace(/ \((g|kkal|kcal)\)$/, '')} ${n(activeLimit)} ${guardMode === 'calories' ? (id ? 'kkal' : 'kcal') : 'g'}`
  ].filter(Boolean).join(' · ');

  const handleOwnMenuClick = (event: React.MouseEvent<HTMLAnchorElement>) => {
    setHandoffNotice('');
    if (!budgetParse.valid) {
      event.preventDefault();
      budgetInputRef.current?.focus();
      return;
    }
    if (!activeGuardParse.valid) {
      event.preventDefault();
      guardInputRef.current?.focus();
      return;
    }
    if (itemPriceInvalid || itemServingsInvalid) {
      event.preventDefault();
      setHandoffNotice(id ? 'Periksa harga menu atau jumlah porsi sebelum melanjutkan, misalnya Rp28000 / 1 porsi.' : 'Check item price or servings before continuing.');
      return;
    }
    const saved = saveDemoHandoff({
      budgetIdr: ceiling,
      minProteinG,
      maxSugarG,
      maxFatG,
      maxCalories,
      priority
    });
    if (!saved) {
      clearDemoHandoff();
      setHandoffNotice(id ? 'Penyimpanan browser diblokir. Lanjut daftar, lalu masukkan ulang batasmu di dalam aplikasi.' : 'Browser storage is blocked. Continue to sign up and re-enter your limits inside the app.');
    }
  };

  return (
    <section className="lk-section lk-band-grouped" id="coba" aria-labelledby="comparator-title">
      <div className="page-width">
        <div className="lk-band-head">
          <div>
            <p className="lk-kicker">{txt.comparatorKicker}</p>
            <h2 id="comparator-title">{txt.comparatorTitle}</h2>
            <p className="lk-band-sub">{txt.comparatorSubtitle}</p>
          </div>
          <fieldset className="lk-venue-tabs">
            <legend className="sr-only">{id ? 'Pilih contoh tempat makan' : 'Choose meal venue preset'}</legend>
            {(Object.keys(LUNCH_PRESETS) as LunchPresetKey[]).map((key) => {
              const selected = preset === key;
              return (
                <label key={key} className={`lk-venue-pill${selected ? ' is-active' : ''}`}>
                  <input
                    type="radio"
                    name={`${baseId}-venue`}
                    value={key}
                    checked={selected}
                    onChange={() => switchPreset(key)}
                    className="sr-only"
                  />
                  <span>{id ? LUNCH_PRESETS[key].labelId : LUNCH_PRESETS[key].labelEn}</span>
                </label>
              );
            })}
          </fieldset>
        </div>

        <SurfaceCard variant="stage" className="lk-lunch-lab" aria-label={id ? 'Simulasi bandingkan makan siang' : 'Interactive lunch comparator'}>
          <fieldset className="lk-priority-strip">
            <legend className="lk-priority-legend">{id ? 'Prioritas perbandingan' : 'Compare by'}</legend>
            <div className="lk-priority-chips">
              {DEMO_PRIORITIES.map((opt) => {
                const selected = priority === opt.key;
                return (
                  <label key={opt.key} className={`lk-priority-chip${selected ? ' is-active' : ''}`}>
                    <input
                      type="radio"
                      name={`${baseId}-priority`}
                      value={opt.key}
                      checked={selected}
                      onChange={() => {
                        setPriority(opt.key);
                        setAnnouncement('');
                        setHandoffNotice('');
                      }}
                      className="sr-only"
                    />
                    <span>{id ? opt.labelId : opt.labelEn}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <div className="lk-lunch-controls">
            <div className="lk-control-col">
              <label htmlFor={`${baseId}-budget`}>
                <span>{id ? 'Batas harga per porsi (Rp)' : 'Max price per portion (Rp)'}</span>
                <input
                  ref={budgetInputRef}
                  id={`${baseId}-budget`}
                  name="demoBudgetIdr"
                  type="text"
                  inputMode="numeric"
                  className="tabular-nums"
                  value={budgetInput}
                  placeholder={id ? 'Kosong = tanpa batas' : 'Blank = no limit'}
                  aria-invalid={!budgetParse.valid || undefined}
                  aria-describedby={!budgetParse.valid ? `${baseId}-budget-error` : undefined}
                  onChange={(e) => {
                    setBudgetEdited(true);
                    setHandoffNotice('');
                    setBudgetInput(e.target.value);
                    if (!parseBudgetInput(e.target.value).valid) setAnnouncement('');
                  }}
                />
              </label>
              {!budgetParse.valid && (
                <small id={`${baseId}-budget-error`} role="alert" className="field-error-text">
                  {id ? 'Masukkan nominal rupiah bulat, misalnya 25000.' : 'Enter a whole rupiah amount, e.g. 25000.'}
                </small>
              )}
              {budgetEdited && (
                <button type="button" className="lk-inline-reset" onClick={restoreSampleBudget}>
                  {id ? `Gunakan anggaran contoh (${rp(activeGroup.defaultBudget)})` : `Use sample budget (${rp(activeGroup.defaultBudget)})`}
                </button>
              )}
            </div>
            <label htmlFor={`${baseId}-guard`} className="lk-control-col">
              <span>{guardMeta.label}</span>
              <input
                ref={guardInputRef}
                id={`${baseId}-guard`}
                name="demoNutritionGuard"
                type="text"
                inputMode="numeric"
                className="tabular-nums"
                value={guardValue}
                placeholder={guardMeta.placeholder}
                aria-invalid={!activeGuardParse.valid || undefined}
                aria-describedby={!activeGuardParse.valid ? `${baseId}-guard-error` : undefined}
                onChange={(e) => handleGuardChange(e.target.value)}
              />
              {!activeGuardParse.valid && (
                <small id={`${baseId}-guard-error`} role="alert" className="field-error-text">
                  {guardMeta.error}
                </small>
              )}
            </label>
          </div>

          <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">{announcement}</div>

          <div className="lk-lunch-verdict">
            {!inputsValid || !ranked || !liveCopy ? (
              <>
                <span className="lk-verdict-badge is-warn">{id ? 'Periksa isian terlebih dahulu' : 'Check inputs above'}</span>
                <p>{id ? 'Perbaiki nominal budget, batas gizi, porsi, atau harga menu yang tidak valid untuk melihat rekomendasi.' : 'Fix any invalid budget, nutrition limit, servings, or item price above to see a recommendation.'}</p>
              </>
            ) : winnerIdx !== null ? (
              <>
                <span className="lk-verdict-badge">{id ? `Rekomendasi dari ${choices.length} menu ini` : `Best of these ${choices.length} choices`}</span>
                <strong>{choices[winnerIdx]!.label}</strong>
                <p className="tabular-nums">
                  <span aria-hidden="true">
                    {ranked.rows[winnerIdx]!.portionPriceIdr !== null
                      ? `${rp(ranked.rows[winnerIdx]!.portionPriceIdr!)}${ranked.rows[winnerIdx]!.servings > 1 ? (id ? '/porsi' : '/portion') : ''} · `
                      : `${id ? 'Harga belum diketahui' : 'Price unknown'} · `}
                    ~{n(Math.round(ranked.rows[winnerIdx]!.portionCalories))} {id ? 'kkal' : 'kcal'} · <b>{Math.round(ranked.rows[winnerIdx]!.portionProteinG)}g P</b>
                    {` · ${id ? 'Gula' : 'Sugar'} ~${Math.round(ranked.rows[winnerIdx]!.portionSugarG ?? 0)}g · ${id ? 'L' : 'F'} ${Math.round(ranked.rows[winnerIdx]!.portionFatG)}g`}
                    {priority === 'value' && ranked.rows[winnerIdx]!.portionPriceIdr
                      ? ` (${n(Math.round((ranked.rows[winnerIdx]!.portionProteinG / ranked.rows[winnerIdx]!.portionPriceIdr!) * 100000) / 10)}g / Rp10${id ? 'rb' : 'k'})`
                      : priority === 'score'
                        ? ` · ${id ? 'Skor' : 'Score'} ${Math.round(ranked.rows[winnerIdx]!.score)}/100`
                        : ''}
                  </span>
                  <span className="sr-only">{liveCopy.spoken}</span>
                </p>
                {ranked.closeCall && (
                  <small className="lk-verdict-note">
                    {id ? 'Selisih tipis. Porsi nasi, saus, atau kuah di warung bisa mengubah hasil.' : 'Close call. Real portion differences in rice, sauce, or gravy could flip this.'}
                  </small>
                )}
              </>
            ) : (
              <>
                <span className="lk-verdict-badge is-warn">{id ? 'Belum ada yang masuk syarat' : 'No option qualifies yet'}</span>
                <p>{liveCopy.summary}</p>
                <div className="lk-verdict-actions">
                  {ranked.aboveBudgetClosest?.portionPriceIdr != null && (
                    <button
                      type="button"
                      className="ds-btn ds-btn--ink ds-btn--sm tabular-nums"
                      onClick={() => {
                        setBudgetEdited(true);
                        setBudgetInput(String(ranked.aboveBudgetClosest!.portionPriceIdr));
                      }}
                    >
                      {id ? `Naikkan batas ke ${rp(ranked.aboveBudgetClosest.portionPriceIdr)}` : `Raise limit to ${rp(ranked.aboveBudgetClosest.portionPriceIdr)}`}
                    </button>
                  )}
                  <button
                    type="button"
                    className="ds-btn ds-btn--secondary ds-btn--sm"
                    onClick={() => budgetInputRef.current?.focus()}
                  >
                    {id ? 'Ubah sendiri' : 'Edit manually'}
                  </button>
                </div>
                <small className="lk-verdict-note">
                  {id
                    ? 'Perkiraan porsi dapat berbeda di tempat makan; harga contoh pesan antar belum termasuk ongkir dan promo.'
                    : 'Actual portions vary by vendor; sample prices exclude delivery fees and promotions.'}
                </small>
              </>
            )}
          </div>

          <div className="lk-lunch-grid">
            {activeGroup.options.map((opt, idx) => {
              const row = ranked?.rows[idx];
              const isWin = winnerIdx === idx;
              const dishName = id ? opt.labelId : opt.labelEn;
              const rawPrice = priceMap[opt.id] ?? '';
              const rawServings = servingsMap[opt.id] ?? '1';
              const priceCheck = parseBudgetInput(rawPrice);
              const servingsCheck = parseServingsInput(rawServings);
              const servingsVal = servingsCheck.value;
              const perPortionPrice = priceCheck.valid && priceCheck.value !== null ? Math.round(priceCheck.value / servingsVal) : null;

              const calShown = Math.round(opt.calories / servingsVal);
              const protShown = Math.round(opt.proteinG / servingsVal);
              const sugarShown = Math.round(opt.sugarG / servingsVal);
              const fatShown = Math.round(opt.fatG / servingsVal);
              const carbsShown = Math.round(opt.carbsG / servingsVal);

              return (
                <article key={opt.id} className={`lk-lunch-option${isWin ? ' is-winner' : ''}${row && row.eligibility !== 'eligible' ? ' is-disqualified' : ''}`}>
                  <div className="lk-lunch-option-top">
                    <strong>{dishName}</strong>
                    {isWin && <span className="lk-win-pill">{id ? 'Terbaik' : 'Top pick'}</span>}
                    {row?.eligibility === 'over-budget' && <span className="lk-out-pill">{id ? 'Di atas budget' : 'Over budget'}</span>}
                    {row?.eligibility === 'price-unknown' && <span className="lk-out-pill">{id ? 'Harga belum diketahui' : 'Price unknown'}</span>}
                    {row?.eligibility === 'below-protein' && (
                      <span className="lk-out-pill tabular-nums">
                        <span aria-hidden="true">{`< ${minProteinG}g P`}</span>
                        <span className="sr-only">{id ? `Di bawah minimal ${minProteinG} gram protein` : `Below ${minProteinG} grams minimum protein`}</span>
                      </span>
                    )}
                    {row?.eligibility === 'above-sugar' && (
                      <span className="lk-out-pill tabular-nums">{id ? `> ${maxSugarG}g gula` : `> ${maxSugarG}g sugar`}</span>
                    )}
                    {row?.eligibility === 'above-fat' && (
                      <span className="lk-out-pill tabular-nums">{id ? `> ${maxFatG}g lemak` : `> ${maxFatG}g fat`}</span>
                    )}
                    {row?.eligibility === 'above-calories' && (
                      <span className="lk-out-pill tabular-nums">{id ? `> ${maxCalories} kkal` : `> ${maxCalories} kcal`}</span>
                    )}
                  </div>
                  <small className="lk-lunch-sub">{id ? opt.noteId : opt.noteEn}</small>
                  <div className="lk-lunch-macros tabular-nums">
                    <span aria-hidden="true"><Flame size={13} /> ~{n(calShown)} {id ? 'kkal' : 'kcal'}</span>
                    <b aria-hidden="true" className={row?.eligibility === 'below-protein' ? 'is-metric-fail' : undefined}>{`Protein ${protShown}g`}</b>
                    <span aria-hidden="true">{id ? `Gula ~${sugarShown}g` : `Sugar ~${sugarShown}g`}</span>
                    <span aria-hidden="true">{id ? 'K' : 'C'} {carbsShown}g · {id ? 'L' : 'F'} {fatShown}g</span>
                    <span className="sr-only">
                      {id
                        ? `Per porsi sekitar ${n(calShown)} kilokalori, ${protShown} gram protein, ${sugarShown} gram gula, ${carbsShown} gram karbohidrat, ${fatShown} gram lemak`
                        : `Per portion estimated ${n(calShown)} kilocalories, ${protShown} grams protein, ${sugarShown} grams sugar, ${carbsShown} grams carbohydrates, ${fatShown} grams fat`}
                    </span>
                  </div>
                  <div className="lk-lunch-edit-group">
                    <label className="lk-lunch-price-edit" htmlFor={`${baseId}-price-${opt.id}`}>
                      <span>{id ? 'Harga total (Rp)' : 'Total price (Rp)'}</span>
                      <input
                        id={`${baseId}-price-${opt.id}`}
                        name={`demoPrice_${opt.id}`}
                        type="text"
                        inputMode="numeric"
                        className="tabular-nums"
                        aria-label={id ? `Edit harga (Rp) untuk ${dishName}` : `Edit price (Rp) for ${dishName}`}
                        aria-invalid={!priceCheck.valid || undefined}
                        value={rawPrice}
                        placeholder={id ? 'Kosong' : 'Blank'}
                        onChange={(e) => {
                          setHandoffNotice('');
                          setPriceMap((prev) => ({ ...prev, [opt.id]: e.target.value }));
                          if (!parseBudgetInput(e.target.value).valid) setAnnouncement('');
                        }}
                      />
                    </label>
                    <label className="lk-lunch-price-edit lk-lunch-servings-edit" htmlFor={`${baseId}-servings-${opt.id}`}>
                      <span>{id ? 'Dibagi (porsi)' : 'Servings'}</span>
                      <input
                        id={`${baseId}-servings-${opt.id}`}
                        name={`demoServings_${opt.id}`}
                        type="text"
                        inputMode="numeric"
                        className="tabular-nums"
                        aria-label={id ? `Jumlah porsi untuk ${dishName}` : `Servings for ${dishName}`}
                        aria-invalid={!servingsCheck.valid || undefined}
                        value={rawServings}
                        onChange={(e) => {
                          setHandoffNotice('');
                          setServingsMap((prev) => ({ ...prev, [opt.id]: e.target.value }));
                        }}
                      />
                    </label>
                    {perPortionPrice !== null && servingsVal > 1 && (
                      <small className="lk-portion-price-hint tabular-nums">
                        {rp(perPortionPrice)} {id ? 'per porsi' : 'per serving'} ({countLabel(servingsVal, 'serving', lang)})
                      </small>
                    )}
                  </div>
                  {!priceCheck.valid && (
                    <small role="alert" className="field-error-text">
                      {id ? 'Masukkan nominal rupiah bulat.' : 'Enter a whole rupiah amount.'}
                    </small>
                  )}
                  {!servingsCheck.valid && (
                    <small role="alert" className="field-error-text">
                      {id ? 'Jumlah porsi 1–20.' : 'Servings must be 1–20.'}
                    </small>
                  )}
                </article>
              );
            })}
          </div>

          {handoffNotice && <p role="alert" className="field-error-text">{handoffNotice}</p>}
          <div className="lk-lunch-foot">
            <p id={`${baseId}-handoff-limits`} className="tabular-nums">{inputsValid
              ? <><strong>{id ? 'Batas yang dibawa' : 'Limits carried over'}</strong> · {limitsSummary}</>
              : (id ? 'Periksa isian contoh sebelum melanjutkan.' : 'Check the sample inputs before continuing.')}</p>
            <div className="lk-lunch-foot-cta">
              <LinkButton
                variant="ink"
                href={`${signupUrl}${signupUrl.includes('?') ? '&' : '?'}${DEMO_HANDOFF_PARAM}=1`}
                aria-describedby={`${baseId}-handoff-limits ${baseId}-handoff-trial`}
                onClick={handleOwnMenuClick}
              >
                {id ? 'Lanjut dengan menu aslimu' : 'Continue with your own menu'} <ArrowRight size={16} aria-hidden="true" />
              </LinkButton>
              <p id={`${baseId}-handoff-trial`}>{id ? 'Gratis 7 hari · 15 cek & pindai · Catat ulang tanpa batas' :
                '7 days free · 15 checks & scans · Unlimited repeat logging'}</p>
            </div>
            <div className="lk-example-notes">
              <button
                type="button"
                className="lk-inline-reset"
                aria-expanded={notesOpen}
                onClick={() => setNotesOpen((prev) => !prev)}
              >
                {id ? 'Tentang angka contoh' : 'About the sample values'}
              </button>
              {notesOpen && (
                <p>
                  {id
                    ? 'Nilai gizi adalah perkiraan dari referensi makanan lokal. Harga contoh belum termasuk ongkir.'
                    : 'Nutrition values are estimates from local food references. Sample prices exclude delivery fees.'}
                </p>
              )}
            </div>
          </div>
        </SurfaceCard>
      </div>
    </section>
  );
}

export function MethodsAndBetaSection({
  lang,
  signupUrl,
  telegramLink,
  showTrial = true
}: {
  lang: Language;
  signupUrl: string;
  telegramLink: string;
  showTrial?: boolean;
}) {
  const id = lang === 'id';
  const txt = siteText[lang];

  const references = id
    ? [
        {
          term: 'Target energi & makro',
          detail: 'Menggunakan persamaan EER-2023 untuk usia 19+ (lantai kalori 1.500 kkal pria / 1.200 kkal wanita) serta rata-rata tren berat 7 hari saat evaluasi Minggu. Jika melewati setup cepat, target awal memakai 2.000 kkal / 100 g protein.'
        },
        {
          term: 'Katalog makanan & label BPOM',
          detail: 'Pencocokan bahan merujuk pada TKPI Kemenkes RI dan USDA FoodData Central. Pemindaian barcode memakai Open Food Facts, dan foto tabel BPOM divalidasi dengan konversi Atwater (4P + 4K + 9L).'
        },
        {
          term: 'Aktivitas fisik',
          detail: 'Pembakaran kalori dihitung dari berat badan, durasi, dan nilai MET Adult & Older Adult Compendium—bisa ditulis langsung atau diimpor dari tangkapan layar jam tangan olahraga.'
        },
        {
          term: 'Satu akun di Web & Telegram',
          detail: 'Masuk lewat email, Google, Apple, atau kode QR Telegram—riwayat makan, aktivitas, berat badan, dan rencana tetap sinkron dalam satu akun.'
        }
      ]
    : [
        {
          term: 'Energy & macro targets',
          detail: 'Maintenance and goals use adult EER-2023 equations for ages 19+ (1,500 kcal male / 1,200 kcal female floors) plus 7-day rolling weight averages during Sunday reviews. Skipping quick setup starts with 2,000 kcal / 100 g protein.'
        },
        {
          term: 'Food catalog & BPOM labels',
          detail: 'Dish components match against Indonesian Kemenkes TKPI and USDA FoodData Central. Barcodes resolve via Open Food Facts, and BPOM nutrition panel OCR checks Atwater macro sanity (4P + 4C + 9F).'
        },
        {
          term: 'Workouts & METs',
          detail: 'Workout expenditure combines body weight, duration, and Adult / Older Adult Compendium METs—entered as text or parsed from fitness watch screenshots.'
        },
        {
          term: 'One synced account across Web & Telegram',
          detail: 'Sign in with email, Google, Apple, or Telegram QR—your meals, workouts, weigh-ins, and plans stay synced across every surface.'
        }
      ];

  const included = id
    ? [
        'Uji coba 7 hari (15 cek & pindai otomatis + catat ulang tanpa batas)',
        'Pemindai barcode kemasan & pembaca tabel nilai gizi BPOM',
        'Cek menu sebelum membeli dan bandingkan pilihan',
        'Katalog 282 bahan TKPI & USDA + geser gram per komponen',
        'Catatan olahraga, tren 7/30 hari, rencana makan & evaluasi Minggu',
        'Satu akun tersinkron di Web dan bot/Mini App Telegram'
      ]
    : [
        '7-day trial (15 automated checks & scans + unlimited quick repeat)',
        'Barcode scanner & BPOM nutrition label photo reader',
        'Pre-meal check and side-by-side menu comparison',
        '282-item TKPI & USDA catalog + per-ingredient gram edits',
        'Workout logging, 7/30-day trends, meal plans & Sunday reviews',
        'One synced account across Web and Telegram bot / Mini App'
      ];

  return (
    <section className="lk-section page-width" id="paket" aria-labelledby="pricing-title">
      <div className="lk-spec-grid">
        <div className="lk-methods-col">
          <p className="lk-kicker">{txt.methodsKicker}</p>
          <h2>{txt.methodsTitle}</h2>
          <dl className="lk-methods-list">
            {references.map((item) => (
              <div key={item.term}>
                <dt>{item.term}</dt>
                <dd>{item.detail}</dd>
              </div>
            ))}
          </dl>
        </div>

        <SurfaceCard variant="stage" className="lk-beta-card">
          <div className="lk-beta-head">
            <div>
              <p className="lk-kicker">{txt.pricingKicker}</p>
              <h2 id="pricing-title">{txt.pricingTitle}</h2>
            </div>
            <span className="lk-beta-pill">{txt.betaTag}</span>
          </div>
          <p className="lk-beta-price tabular-nums">{txt.betaPrice}</p>
          <p className="lk-beta-sub">{txt.pricingSubtitle}</p>

          <strong className="lk-included-label">{txt.includedTitle}</strong>
          <ul className="lk-included-list">
            {included.map((item) => (
              <li key={item}>
                <Check size={15} aria-hidden="true" />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          {showTrial && (
            <div className="lk-beta-actions">
              <LinkButton variant="primary" size="lg" fullWidth href={signupUrl}>
                {txt.pricingCta} <ArrowRight size={18} aria-hidden="true" />
              </LinkButton>
              <LinkButton variant="secondary" fullWidth href={telegramLink}>
                <Send size={15} aria-hidden="true" /> {txt.telegramLink}
              </LinkButton>
            </div>
          )}
          <p className="lk-beta-note">{txt.pricingNote}</p>
        </SurfaceCard>
      </div>
    </section>
  );
}

export function FaqSection({ lang }: { lang: Language }) {
  const id = lang === 'id';
  const txt = siteText[lang];
  const [openIdx, setOpenIdx] = useState<number | null>(null);
  const items = id
    ? [
        {
          q: 'Kalre itu apa dan dipakai di mana saja?',
          a: 'Kalre adalah catatan makan, kalori, 4 makro, aktivitas, dan rencana makan yang terhubung dalam satu akun di Web (kalre.web.app) dan Telegram (bot serta Mini App).'
        },
        {
          q: 'Apakah cocok untuk makanan Indonesia seperti warteg atau nasi Padang?',
          a: 'Ya. Kalre memadukan katalog TKPI Indonesia dan USDA untuk bahan umum dengan penguraian komponen hidangan campuran, lalu tiap gram bahan bisa kamu ubah dalam satu ketukan.'
        },
        {
          q: 'Kalau sudah tahu kalori dari kemasan, apakah Kalre langsung mengikutinya?',
          a: 'Ya. Tulis angkanya langsung di chat (misalnya “roti coklat 40g 150kkal”), pindai barcode, atau foto tabel gizi BPOM agar Kalre memakai nilai pasti tersebut.'
        },
        {
          q: 'Bagaimana aturan uji coba 7 hari selama beta tertutup?',
          a: 'Kamu langsung mendapat 7 hari gratis berisi 15 cek & pindai otomatis plus catat ulang, barcode, katalog TKPI/USDA, dan edit porsi tanpa batas. Tidak perlu kartu kredit dan tidak ada perpanjangan otomatis; perpanjangan opsional tersedia lewat Telegram Stars.'
        },
        {
          q: 'Apakah Kalre untuk diet turun berat badan saja, dan apakah ini saran medis?',
          a: 'Kalre mendukung tujuan turun, jaga, maupun naik berat badan bagi pengguna dewasa 19+. Semua estimasi bersifat edukatif untuk kebiasaan sehari-hari dan bukan pengganti diagnosis dokter atau ahli gizi.'
        }
      ]
    : [
        {
          q: 'What is Kalre and where does it run?',
          a: 'Kalre is a calorie, four-macro, workout, and meal planning companion synced under one account across the Web app and Telegram (both the bot and Mini App).'
        },
        {
          q: 'Does it work reliably for Indonesian meals like warteg or Nasi Padang?',
          a: 'Yes. Kalre pairs Indonesian TKPI and USDA food tables with component-level breakdowns for mixed plates, and lets you adjust individual ingredient grams in one tap.'
        },
        {
          q: 'What if I already know the calories on a nutrition label?',
          a: 'Type them directly in chat (for example “chocolate bread 40g 150kcal”), scan the barcode, or snap the BPOM nutrition facts label—Kalre honors those exact numbers.'
        },
        {
          q: 'How does the 7-day closed-beta trial work?',
          a: 'You start with 7 free days including 15 automated checks & scans plus unlimited quick repeat, barcode lookup, TKPI/USDA search, and portion edits. No credit card is asked and nothing auto-renews; optional extensions are one-time via Telegram Stars.'
        },
        {
          q: 'Is Kalre only for weight loss, and is it medical advice?',
          a: 'Kalre supports weight loss, maintenance, and weight or muscle gain for adults aged 19 and older. Estimates are educational for daily habits and do not replace a doctor or registered dietitian.'
        }
      ];

  return (
    <section className="lk-section page-width lk-faq" id="faq" aria-labelledby="faq-title">
      <div className="lk-faq-grid">
        <div className="lk-faq-intro">
          <p className="lk-kicker">{txt.faqKicker}</p>
          <h2 id="faq-title">{txt.faqTitle}</h2>
        </div>
        <div className="lk-faq-list">
          {items.map((item, idx) => {
            const isOpen = openIdx === idx;
            return (
              <div key={item.q} className={`lk-faq-item${isOpen ? ' is-open' : ''}`}>
                <button
                  type="button"
                  className="lk-faq-trigger"
                  aria-expanded={isOpen}
                  onClick={() => setOpenIdx(isOpen ? null : idx)}
                >
                  <span>{item.q}</span>
                  <ChevronDown size={18} aria-hidden="true" />
                </button>
                <div className="lk-faq-panel" aria-hidden={!isOpen}>
                  <div className="lk-faq-panel-inner">
                    <p>{item.a}</p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
