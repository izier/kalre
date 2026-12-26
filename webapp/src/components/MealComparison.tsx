import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Share2, X } from 'lucide-react';
import { api, ApiError, type CheckedMeal, type Goal, type MealComparison as ComparisonResult } from '../api/client';
import {
  buildComparisonCopy,
  comparisonMealChoice,
  effectiveCeiling,
  missingNutrientLabel,
  parseBudgetInput,
  parseMinProteinInput,
  parseRupiah,
  parseServingsInput,
  parseWholeLimitInput,
  rankChoices,
  type BudgetStatus,
  type ChoiceEligibility,
  type MealPriority,
  type MenuScan
} from '../../../backend/src/services/mealDecisions';
import { scoreMealForGoal } from '../../../backend/src/services/mealScore';
import type { DailyTargets } from '../../../backend/src/types/domain';
import type { Language } from '../i18n/translations';
import { nutrientLabel } from '../i18n/labels';
import { apiErrorMessage } from '../i18n/apiFeedback';
import { formatNumber, formatRupiah } from '../utils/numberFormat';

export { formatRupiah };

export function ScannedOrder({ scan, lang }: { scan: MenuScan; lang: Language }) {
  if (scan.type === 'menu') return null;
  const id = lang === 'id';
  const fields = [
    [id ? 'Ongkir' : 'Shipping', scan.deliveryIdr],
    [id ? 'Biaya layanan' : 'Fees', scan.feesIdr],
    [id ? 'Diskon' : 'Discount', scan.discountIdr],
    [id ? 'Total terlihat' : 'Visible total', scan.totalIdr]
  ] as const;
  return <dl className="comparison-totals">
    {fields.map(([label, amount]) => <div key={label}>
      <dt>{label}</dt><dd>{amount === undefined ? (id ? 'Belum diketahui' : 'Unknown') : formatRupiah(amount, lang)}</dd>
    </div>)}
  </dl>;
}

type ComparisonPriority =
  | 'score'
  | 'protein'
  | 'value'
  | 'price'
  | 'low_sugar'
  | 'low_fat'
  | 'low_cal'
  | 'high_fiber';

const COMPARISON_PRIORITIES: readonly ComparisonPriority[] = [
  'score',
  'protein',
  'value',
  'price',
  'low_sugar',
  'low_fat',
  'low_cal',
  'high_fiber'
];
const QUICK_BUDGETS = [20000, 30000, 45000] as const;

const priorityLabels: Record<Language, Record<ComparisonPriority, string>> = {
  id: {
    score: 'Paling cocok',
    protein: 'Protein tertinggi',
    value: 'Protein / Rp',
    price: 'Harga / porsi',
    low_sugar: 'Rendah gula',
    low_fat: 'Rendah lemak',
    low_cal: 'Kalori ringan',
    high_fiber: 'Serat tertinggi'
  },
  en: {
    score: 'Best match',
    protein: 'Highest protein',
    value: 'Protein / Rp',
    price: 'Lowest price',
    low_sugar: 'Low sugar',
    low_fat: 'Low fat',
    low_cal: 'Lowest kcal',
    high_fiber: 'Highest fiber'
  }
};

function toComparisonPriority(value?: MealPriority): ComparisonPriority {
  return COMPARISON_PRIORITIES.includes(value as ComparisonPriority)
    ? (value as ComparisonPriority)
    : 'score';
}

const MAX_CHOICES = 6;

interface ChoiceFields {
  label: string;
  price: string;
  servings: string;
  available: boolean;
  scanned?: boolean;
  details?: string;
}

const emptyChoice = (): ChoiceFields => ({ label: '', price: '', servings: '1', available: true });

export function MealComparison({
  lang,
  dateKey,
  active,
  scan,
  targets,
  goal,
  choiceBudget: controlledBudget,
  onChoiceBudgetChange,
  priority: controlledPriority,
  onPriorityChange,
  minProteinInput: controlledMinProtein,
  onMinProteinInputChange,
  maxSugarInput: controlledMaxSugar,
  onMaxSugarInputChange,
  maxFatInput: controlledMaxFat,
  onMaxFatInputChange,
  maxCaloriesInput: controlledMaxCalories,
  onMaxCaloriesInputChange,
  budget,
  onBudgetChange,
  onDateChanged,
  onChoose
}: {
  lang: Language;
  dateKey: string;
  active: boolean;
  scan?: MenuScan;
  targets?: Pick<DailyTargets, 'calories' | 'proteinG' | 'fatG' | 'fiberG'>;
  goal?: Goal;
  choiceBudget?: string;
  onChoiceBudgetChange?: (value: string) => void;
  priority?: MealPriority;
  onPriorityChange?: (value: MealPriority) => void;
  minProteinInput?: string;
  onMinProteinInputChange?: (value: string) => void;
  maxSugarInput?: string;
  onMaxSugarInputChange?: (value: string) => void;
  maxFatInput?: string;
  onMaxFatInputChange?: (value: string) => void;
  maxCaloriesInput?: string;
  onMaxCaloriesInputChange?: (value: string) => void;
  budget?: BudgetStatus;
  onBudgetChange: (next: BudgetStatus) => void;
  onDateChanged: () => void;
  onChoose: (meal: CheckedMeal, label: string, selection: { servings: number; totalPriceIdr: number | null }, row: HTMLButtonElement) => void;
}) {
  const id = lang === 'id';
  const baseId = useId();
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const focusResult = useRef(false);
  const lastSpokenResult = useRef('');
  const budgetTouched = useRef(false);
  const [fields, setFields] = useState<ChoiceFields[]>([emptyChoice(), emptyChoice()]);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [result, setResult] = useState<ComparisonResult>();
  const [localBudget, setLocalBudget] = useState('');
  const [localPriority, setLocalPriority] = useState<ComparisonPriority>('score');
  const [localMinProtein, setLocalMinProtein] = useState('');
  const [localMaxSugar, setLocalMaxSugar] = useState('');
  const [localMaxFat, setLocalMaxFat] = useState('');
  const [localMaxCalories, setLocalMaxCalories] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [announcement, setAnnouncement] = useState('');

  const choiceBudget = controlledBudget ?? localBudget;
  const setChoiceBudget = onChoiceBudgetChange ?? setLocalBudget;

  useEffect(() => {
    if (budgetTouched.current || controlledBudget !== undefined) return;
    if (!localBudget && budget?.limits.meal != null && budget.limits.meal > 0) {
      setLocalBudget(String(Math.round(budget.limits.meal)));
    }
  }, [budget?.limits.meal, controlledBudget, localBudget]);
  const priority: ComparisonPriority = toComparisonPriority(controlledPriority ?? localPriority);
  const setPriority = (next: ComparisonPriority) => {
    setLocalPriority(next);
    onPriorityChange?.(next);
  };
  const minProteinInput = controlledMinProtein ?? localMinProtein;
  const setMinProteinInput = onMinProteinInputChange ?? setLocalMinProtein;
  const maxSugarInput = controlledMaxSugar ?? localMaxSugar;
  const setMaxSugarInput = onMaxSugarInputChange ?? setLocalMaxSugar;
  const maxFatInput = controlledMaxFat ?? localMaxFat;
  const setMaxFatInput = onMaxFatInputChange ?? setLocalMaxFat;
  const maxCaloriesInput = controlledMaxCalories ?? localMaxCalories;
  const setMaxCaloriesInput = onMaxCaloriesInputChange ?? setLocalMaxCalories;

  const categories = useMemo(() => {
    if (!scan) return [];
    const seen = [...new Set(scan.items.map((item) => item.category?.trim()).filter((c): c is string => Boolean(c)))];
    return seen.length > 1 ? seen : [];
  }, [scan]);

  const visibleScanItems = useMemo(() => {
    if (!scan) return [];
    if (!categories.includes(categoryFilter)) return scan.items;
    return scan.items.filter((item) => item.category?.trim() === categoryFilter);
  }, [scan, categoryFilter, categories]);

  const number = (value: number) => formatNumber(value, lang);
  const price = (value: number | null | undefined) => value == null ? (id ? 'Harga belum ada' : 'No price') : formatRupiah(value, lang);

  const budgetParse = parseBudgetInput(choiceBudget);
  const minProteinParse = parseMinProteinInput(minProteinInput);
  const maxSugarParse = parseWholeLimitInput(maxSugarInput, 0, 300);
  const maxFatParse = parseWholeLimitInput(maxFatInput, 0, 300);
  const maxCalParse = parseWholeLimitInput(maxCaloriesInput, 0, 5000);
  const limitsValid = minProteinParse.valid && maxSugarParse.valid && maxFatParse.valid && maxCalParse.valid;
  const invalidItemRow = fields.some(
    (item) => item.label.trim() && (!parseBudgetInput(item.price).valid || !parseServingsInput(item.servings).valid)
  );
  const inputsValid = budgetParse.valid && limitsValid && !invalidItemRow;

  const fallbackMealKcal = result?.mealTargetKcal ?? (targets ? Math.round(targets.calories / 3) : null);
  const fallbackMealProtein = result?.mealTargetProteinG ?? (targets ? Math.round(targets.proteinG / 3) : null);
  const targetKcal = result?.targetKcal ?? fallbackMealKcal;
  const targetProteinG = result?.targetProteinG ?? fallbackMealProtein;
  const ceiling = effectiveCeiling(budget?.ceiling ?? budget?.limits.meal ?? null, budgetParse.valid ? budgetParse.value : null);
  const minProteinG = minProteinParse.valid ? minProteinParse.value : null;
  const maxSugarG = maxSugarParse.valid ? maxSugarParse.value : null;
  const maxFatG = maxFatParse.valid ? maxFatParse.value : null;
  const maxCalories = maxCalParse.valid ? maxCalParse.value : null;

  const ranked = result && inputsValid ? rankChoices(
    result.choices.map((row) => comparisonMealChoice(row, row.estimate)),
    priority, ceiling, targetKcal, '', targetProteinG, minProteinG, {
    minProteinG,
    maxSugarG,
    maxFatG,
    maxCalories,
    goal,
    targets,
    lang
  }) : undefined;

  const winner = ranked?.recommended ?? null;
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
  const spokenResult = liveCopy?.spoken ?? '';

  useLayoutEffect(() => {
    if (!active || !focusResult.current || !resultHeading.current) return;
    focusResult.current = false;
    lastSpokenResult.current = spokenResult;
    setAnnouncement('');
    resultHeading.current.focus();
    resultHeading.current.scrollIntoView({ block: 'start' });
  }, [active, result, spokenResult]);

  useEffect(() => {
    if (!active || !spokenResult) {
      setAnnouncement('');
      return;
    }
    if (spokenResult === lastSpokenResult.current) return;
    const timer = window.setTimeout(() => {
      if (spokenResult === lastSpokenResult.current) return;
      lastSpokenResult.current = spokenResult;
      setAnnouncement(spokenResult);
    }, 500);
    return () => window.clearTimeout(timer);
  }, [active, spokenResult]);

  const summaryStillAligned = Boolean(
    result?.coachSummary &&
    winner !== null &&
    result.rankedWith &&
    result.rankedWith.priority === priority &&
    result.rankedWith.ceilingIdr === ceiling &&
    (result.rankedWith.minProteinG ?? null) === minProteinG &&
    (result.rankedWith.maxSugarG ?? null) === maxSugarG &&
    (result.rankedWith.maxFatG ?? null) === maxFatG &&
    (result.rankedWith.maxCalories ?? null) === maxCalories &&
    result.rankedWith.prices.length === result.choices.length &&
    result.rankedWith.prices.every((p, idx) => p === result.choices[idx]?.priceIdr) &&
    (!result.rankedWith.servings || result.rankedWith.servings.every((s, idx) => s === (result.choices[idx]?.servings ?? 1)))
  );

  function change(index: number, patch: Partial<ChoiceFields>) {
    setFields((current) => current.map((row, i) => i === index ? { ...row, ...patch } : row));
    const keys = Object.keys(patch);
    const liveOnly = keys.every((k) => k === 'price' || k === 'servings');
    if (liveOnly && result) {
      const nextRow = { ...fields[index]!, ...patch };
      if (!nextRow.label.trim()) return;
      const priceParsed = parseBudgetInput(nextRow.price);
      const servingsParsed = parseServingsInput(nextRow.servings);
      if (!priceParsed.valid || !servingsParsed.valid) {
        setAnnouncement('');
        return;
      }
      const resultIndex = fields.slice(0, index).filter((item) => item.label.trim()).length;
      setResult((current) => current && ({
        ...current,
        choices: current.choices.map((choice, i) => i === resultIndex
          ? { ...choice, priceIdr: priceParsed.value, servings: servingsParsed.value }
          : choice)
      }));
      return;
    }
    setResult(undefined);
    setAnnouncement('');
  }

  function removeRow(index: number) {
    if (fields.length <= 2) return;
    setFields((current) => current.filter((_, i) => i !== index));
    setResult(undefined);
    setAnnouncement('');
  }

  const emptyChoiceWithSource = () => ({ ...emptyChoice(), scanned: false, details: undefined });

  function toggleScan(item: MenuScan['items'][number]) {
    const existing = fields.findIndex(({ label, scanned }) => scanned && label === item.name);
    if (existing >= 0) {
      if (fields.length > 2) {
        setFields((current) => current.filter((_, i) => i !== existing));
        setResult(undefined);
      } else {
        change(existing, emptyChoiceWithSource());
      }
      return;
    }
    const open = fields.findIndex(({ label }) => !label.trim());
    const candidate: ChoiceFields = {
      label: item.name,
      price: item.priceIdr?.toString() ?? '',
      servings: '1',
      available: item.availability !== 'sold-out',
      scanned: true,
      details: item.details
    };
    if (open >= 0) change(open, candidate);
    else if (fields.length < MAX_CHOICES) { setFields([...fields, candidate]); setResult(undefined); }
    else setError(id ? `Maksimal ${MAX_CHOICES} pilihan sekaligus.` : `Up to ${MAX_CHOICES} choices at once.`);
  }

  async function runComparison(selected: ChoiceFields[]) {
    const filled = selected.filter((item) => item.label.trim());
    const choices = filled.map((item) => ({
      label: item.label.trim(),
      ...(item.details ? { details: item.details } : {}),
      priceIdr: parseRupiah(item.price),
      servings: parseServingsInput(item.servings).value,
      available: item.available
    }));
    if (!budgetParse.valid) {
      setError('');
      document.getElementById(`${baseId}-budget`)?.focus();
      return;
    }
    if (!limitsValid) {
      setError(id ? 'Periksa batas nutrisi (angka bulat yang valid).' : 'Check nutrition limits (enter valid whole numbers).');
      return;
    }
    if (
      choices.length < 2 ||
      filled.some((item, index) => (item.price.trim() && choices[index].priceIdr === null) || !parseServingsInput(item.servings).valid)
    ) {
      setError(id ? `Isi minimal 2 menu (maks ${MAX_CHOICES}) dengan harga & porsi yang valid.` : `Enter 2 to ${MAX_CHOICES} choices with valid prices and servings.`);
      return;
    }
    setBusy(true);
    setError('');
    setResult(undefined);
    setAnnouncement('');
    try {
      const response = await api.compareMeals(choices, crypto.randomUUID(), scan?.restaurantContext, {
        dateKey,
        priority,
        ceilingIdr: ceiling,
        minProteinG,
        maxSugarG,
        maxFatG,
        maxCalories
      });
      if (response.dateKey !== dateKey) { onDateChanged(); return; }
      onBudgetChange(response.budget);
      focusResult.current = true;
      setResult(response);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'MEAL_CHECK_DATE_CHANGED') onDateChanged();
      else setError(apiErrorMessage(err, lang, 'MEAL_COMPARISON_FAILED'));
    } finally {
      setBusy(false);
    }
  }

  async function compare(event: FormEvent) {
    event.preventDefault();
    if (inputsValid && result) {
      lastSpokenResult.current = spokenResult;
      setAnnouncement('');
      resultHeading.current?.focus();
      resultHeading.current?.scrollIntoView({ block: 'start' });
      return;
    }
    await runComparison(fields);
  }

  function autoCompareVisible() {
    const eligible = visibleScanItems.filter((item) => item.availability !== 'sold-out').slice(0, 4);
    if (eligible.length < 2) return;
    const picked: ChoiceFields[] = eligible.map((item) => ({
      label: item.name,
      price: item.priceIdr?.toString() ?? '',
      servings: '1',
      available: true,
      scanned: true,
      details: item.details
    }));
    setFields(picked);
    void runComparison(picked);
  }

  const missingEstimates = result?.choices.some((row) => row.available && !row.estimate);
  const best = winner !== null ? result?.choices[winner] : undefined;
  const closestPrice = ranked?.aboveBudgetClosest?.portionPriceIdr;

  const whatsappShareUrl = useMemo(() => {
    if (!result || !ranked) return '';
    const orderedIndexes = [...ranked.ranked, ...ranked.rows.map(({ index }) => index).filter((i) => !ranked.ranked.includes(i))];
    const lines = orderedIndexes.map((idx, rankPos) => {
      const row = result.choices[idx]!;
      const rRow = ranked.rows[idx]!;
      const mark = winner === idx ? (id ? '[Terbaik]' : '[Best]') : `${rankPos + 1}.`;
      const pPrice = rRow.portionPriceIdr != null ? ` · ${formatRupiah(rRow.portionPriceIdr, lang)}` : '';
      const macros = row.estimate
        ? ` · ${number(Math.round(rRow.portionCalories))} ${id ? 'kkal' : 'kcal'} · ${number(rRow.portionProteinG)}g protein`
        : '';
      return `${mark} ${row.label}${macros}${pPrice}`;
    });
    const title = id ? 'Perbandingan Menu Kalre' : 'Kalre Menu Comparison';
    const text = [title, ...lines, liveCopy?.summary].filter(Boolean).join('\n');
    return `https://wa.me/?text=${encodeURIComponent(text)}`;
  }, [result, ranked, winner, id, lang, liveCopy, number]);

  return <section className="meal-comparison" aria-label={id ? 'Bandingkan makanan' : 'Compare meals'}>
    {scan && <div className="comparison-scan">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <h3>{scan.type === 'receipt' ? (id ? 'Struk' : 'Receipt') : scan.type === 'checkout' ? (id ? 'Ringkasan pesanan' : 'Order summary') : (id ? 'Menu terbaca' : 'Scanned menu')}</h3>
        {visibleScanItems.filter((i) => i.availability !== 'sold-out').length >= 2 && (
          <button type="button" className="btn btn-primary" disabled={busy} onClick={autoCompareVisible}>
            {id
              ? `Bandingkan ${Math.min(4, visibleScanItems.filter((i) => i.availability !== 'sold-out').length)} teratas`
              : `Compare top ${Math.min(4, visibleScanItems.filter((i) => i.availability !== 'sold-out').length)}`}
          </button>
        )}
      </div>
      {scan.restaurantContext && <p className="muted" style={{ marginTop: 4 }}>{scan.restaurantContext}</p>}
      {categories.length > 0 && (
        <div className="meal-tools-actions" style={{ marginTop: 6 }}>
          <button type="button" className={`pill-btn${categoryFilter === 'all' ? ' active' : ''}`} onClick={() => setCategoryFilter('all')}>
            {id ? 'Semua' : 'All'} ({scan.items.length})
          </button>
          {categories.map((cat) => (
            <button key={cat} type="button" className={`pill-btn${categoryFilter === cat ? ' active' : ''}`} onClick={() => setCategoryFilter(cat)}>
              {cat}
            </button>
          ))}
        </div>
      )}
      <div className="meal-tools-actions">
        {visibleScanItems.map((item) => <button key={item.name} className="btn btn-secondary" type="button" disabled={busy || item.availability === 'sold-out'}
          aria-pressed={fields.some(({ scanned, label }) => scanned && label === item.name)}
          onClick={() => toggleScan(item)}>
          {item.name} · {item.availability === 'sold-out' ? (id ? 'Habis' : 'Sold out') : price(item.priceIdr)}
        </button>)}
      </div>
      <ScannedOrder scan={scan} lang={lang} />
    </div>}

    <form className="meal-tools-form" onSubmit={(event) => void compare(event)}>
      <fieldset className="compare-priority-fieldset">
        <legend className="compare-priority-legend">{id ? 'Prioritas' : 'Priority'}</legend>
        <div id={`${baseId}-priorities`} className="choice-chip-grid" role="group" aria-label={id ? 'Prioritas perbandingan' : 'Comparison priority'}>
          {COMPARISON_PRIORITIES.map((value) => (
            <button
              key={value}
              type="button"
              className={`choice-chip${priority === value ? ' active' : ''}`}
              aria-pressed={priority === value}
              disabled={busy}
              onClick={() => setPriority(value)}
            >
              {priorityLabels[lang][value]}
            </button>
          ))}
        </div>
      </fieldset>

      <div className="comparison-budget-box">
        <label htmlFor={`${baseId}-budget`}>{id ? 'Batas harga per porsi (Rp, opsional)' : 'Per-meal limit (Rp, optional)'}
          <input
            id={`${baseId}-budget`}
            name="compareBudgetIdr"
            className="input"
            inputMode="decimal"
            placeholder={id ? 'Mis. 30000 atau 30rb' : 'E.g. 30000 or 30k'}
            value={choiceBudget}
            aria-invalid={!budgetParse.valid || undefined}
            aria-describedby={!budgetParse.valid ? `${baseId}-budget-err` : undefined}
            onChange={(event) => {
              budgetTouched.current = true;
              setChoiceBudget(event.target.value);
              if (!parseBudgetInput(event.target.value).valid) setAnnouncement('');
            }}
          />
        </label>
        <div className="budget-quick-chips" role="group" aria-label={id ? 'Pilihan cepat batas harga' : 'Quick price limits'}>
          {QUICK_BUDGETS.map((amt) => (
            <button
              key={amt}
              type="button"
              className={`choice-chip${choiceBudget.trim() === String(amt) ? ' active' : ''}`}
              aria-pressed={choiceBudget.trim() === String(amt)}
              disabled={busy}
              onClick={() => { budgetTouched.current = true; setChoiceBudget(String(amt)); }}
            >
              {amt / 1000}{id ? 'rb' : 'k'}
            </button>
          ))}
          <button
            type="button"
            className={`choice-chip${choiceBudget.trim() === '' ? ' active' : ''}`}
            aria-pressed={choiceBudget.trim() === ''}
            disabled={busy}
            onClick={() => { budgetTouched.current = true; setChoiceBudget(''); }}
          >
            {id ? 'Tanpa batas' : 'No limit'}
          </button>
        </div>
        {!budgetParse.valid && (
          <small id={`${baseId}-budget-err`} role="alert" className="field-error-text">
            {id ? 'Masukkan nominal rupiah bulat, misalnya 25000 atau 25rb.' : 'Enter a whole rupiah amount, e.g. 25000 or 25k.'}
          </small>
        )}

        <div className="comparison-limits-grid" role="group" aria-label={id ? 'Batas nutrisi opsional' : 'Optional nutrition limits'}>
          <label htmlFor={`${baseId}-min-protein`}>
            <span>{id ? 'Min protein (g)' : 'Min protein (g)'}</span>
            <input
              id={`${baseId}-min-protein`}
              name="compareMinProteinG"
              className="input"
              inputMode="numeric"
              disabled={busy}
              placeholder={id ? 'Mis. 25' : 'E.g. 25'}
              value={minProteinInput}
              aria-invalid={!minProteinParse.valid || undefined}
              aria-describedby={!minProteinParse.valid ? `${baseId}-min-protein-err` : undefined}
              onChange={(event) => {
                setMinProteinInput(event.target.value);
                if (!parseMinProteinInput(event.target.value).valid) setAnnouncement('');
              }}
            />
            {!minProteinParse.valid && (
              <small id={`${baseId}-min-protein-err`} role="alert" className="field-error-text">
                {id ? '0–200 g' : '0–200 g'}
              </small>
            )}
          </label>
          <label htmlFor={`${baseId}-max-sugar`}>
            <span>{id ? 'Maks gula (g)' : 'Max sugar (g)'}</span>
            <input
              id={`${baseId}-max-sugar`}
              name="compareMaxSugarG"
              className="input"
              inputMode="numeric"
              disabled={busy}
              placeholder={id ? 'Mis. 10' : 'E.g. 10'}
              value={maxSugarInput}
              aria-invalid={!maxSugarParse.valid || undefined}
              aria-describedby={!maxSugarParse.valid ? `${baseId}-max-sugar-err` : undefined}
              onChange={(event) => {
                setMaxSugarInput(event.target.value);
                if (!parseWholeLimitInput(event.target.value, 0, 300).valid) setAnnouncement('');
              }}
            />
            {!maxSugarParse.valid && (
              <small id={`${baseId}-max-sugar-err`} role="alert" className="field-error-text">
                {id ? '0–300 g' : '0–300 g'}
              </small>
            )}
          </label>
          <label htmlFor={`${baseId}-max-fat`}>
            <span>{id ? 'Maks lemak (g)' : 'Max fat (g)'}</span>
            <input
              id={`${baseId}-max-fat`}
              name="compareMaxFatG"
              className="input"
              inputMode="numeric"
              disabled={busy}
              placeholder={id ? 'Mis. 20' : 'E.g. 20'}
              value={maxFatInput}
              aria-invalid={!maxFatParse.valid || undefined}
              aria-describedby={!maxFatParse.valid ? `${baseId}-max-fat-err` : undefined}
              onChange={(event) => {
                setMaxFatInput(event.target.value);
                if (!parseWholeLimitInput(event.target.value, 0, 300).valid) setAnnouncement('');
              }}
            />
            {!maxFatParse.valid && (
              <small id={`${baseId}-max-fat-err`} role="alert" className="field-error-text">
                {id ? '0–300 g' : '0–300 g'}
              </small>
            )}
          </label>
          <label htmlFor={`${baseId}-max-cal`}>
            <span>{id ? 'Maks kalori (kkal)' : 'Max kcal'}</span>
            <input
              id={`${baseId}-max-cal`}
              name="compareMaxCalories"
              className="input"
              inputMode="numeric"
              disabled={busy}
              placeholder={id ? 'Mis. 600' : 'E.g. 600'}
              value={maxCaloriesInput}
              aria-invalid={!maxCalParse.valid || undefined}
              aria-describedby={!maxCalParse.valid ? `${baseId}-max-cal-err` : undefined}
              onChange={(event) => {
                setMaxCaloriesInput(event.target.value);
                if (!parseWholeLimitInput(event.target.value, 0, 5000).valid) setAnnouncement('');
              }}
            />
            {!maxCalParse.valid && (
              <small id={`${baseId}-max-cal-err`} role="alert" className="field-error-text">
                {id ? '0–5000' : '0–5000'}
              </small>
            )}
          </label>
        </div>
      </div>

      <div className="comparison-fields">
        {fields.map((item, index) => {
          const dishTitle = item.label.trim() || `${id ? 'Pilihan' : 'Choice'} ${index + 1}`;
          const rowPriceCheck = parseBudgetInput(item.price);
          const rowServingsCheck = parseServingsInput(item.servings);
          const rowPriceInvalid = Boolean(item.label.trim() && !rowPriceCheck.valid);
          const rowServingsInvalid = Boolean(item.label.trim() && !rowServingsCheck.valid);
          const perPortionPreview = rowPriceCheck.valid && rowPriceCheck.value !== null && rowServingsCheck.value > 1
            ? Math.round(rowPriceCheck.value / rowServingsCheck.value)
            : null;
          return <div className="comparison-choice" key={index}>
            <div className="comparison-choice-top">
              <span className="muted" style={{ fontSize: 12, fontWeight: 700 }}>{id ? 'Pilihan' : 'Choice'} {index + 1}</span>
              {fields.length > 2 && (
                <button
                  type="button"
                  className="pill-btn comparison-remove-btn"
                  disabled={busy}
                  aria-label={id ? `Hapus ${dishTitle}` : `Remove ${dishTitle}`}
                  onClick={() => removeRow(index)}
                >
                  <X size={13} />
                </button>
              )}
            </div>
            <label htmlFor={`${baseId}-dish-${index}`}>{id ? 'Nama makanan / paket' : 'Dish or bundle'}
              <input id={`${baseId}-dish-${index}`} name={`dish_${index + 1}`} className="input" value={item.label} maxLength={170} disabled={busy}
                placeholder={id ? 'Nasi + ayam bakar' : 'Rice + grilled chicken'} onChange={(event) => change(index, { label: event.target.value })} />
            </label>
            <div className="comparison-price-servings">
              <label htmlFor={`${baseId}-price-${index}`}>{id ? 'Harga (Rp)' : 'Price (Rp)'}
                <input id={`${baseId}-price-${index}`} name={`price_${index + 1}`} className="input" inputMode="decimal" value={item.price} placeholder={id ? 'Mis. 28rb' : 'E.g. 28k'} disabled={busy}
                  aria-label={id ? `Harga (Rp) ${dishTitle}` : `Price (Rp) for ${dishTitle}`}
                  aria-invalid={rowPriceInvalid || undefined}
                  onChange={(event) => change(index, { price: event.target.value })} />
              </label>
              <label htmlFor={`${baseId}-servings-${index}`}>{id ? 'Porsi' : 'Servings'}
                <input id={`${baseId}-servings-${index}`} name={`servings_${index + 1}`} className="input" inputMode="numeric" value={item.servings} disabled={busy}
                  aria-label={id ? `Jumlah porsi ${dishTitle}` : `Servings for ${dishTitle}`}
                  aria-invalid={rowServingsInvalid || undefined}
                  onChange={(event) => change(index, { servings: event.target.value })} />
              </label>
            </div>
            {perPortionPreview !== null && (
              <small className="muted" style={{ fontWeight: 700 }}>
                {formatRupiah(perPortionPreview, lang)}{id ? ' / porsi' : ' / portion'}
              </small>
            )}
            <label className="diary-checkbox" htmlFor={`${baseId}-avail-${index}`}>
              <input id={`${baseId}-avail-${index}`} type="checkbox" checked={item.available} disabled={busy}
                onChange={(event) => change(index, { available: event.target.checked })} />{id ? 'Tersedia' : 'Available'}
            </label>
          </div>;
        })}
      </div>

      <div className="meal-tools-actions">
        {fields.length < MAX_CHOICES && <button className="btn btn-secondary" type="button" disabled={busy} onClick={() => setFields([...fields, emptyChoice()])}>
          {id ? `Tambah pilihan (${fields.length}/${MAX_CHOICES})` : `Add choice (${fields.length}/${MAX_CHOICES})`}</button>}
        <button className="btn btn-primary" disabled={busy}>{busy ? (id ? 'Membandingkan…' : 'Comparing…')
          : result && inputsValid ? (id ? 'Lihat hasil' : 'View results') : (id ? 'Bandingkan sekarang' : 'Compare now')}</button>
        {missingEstimates && <button type="button" className="btn btn-secondary" disabled={busy || !inputsValid}
          onClick={() => void runComparison(fields)}>{id ? 'Coba lagi' : 'Retry missing'}</button>}
      </div>
    </form>

    {error && <p role="alert" className="error-banner">{error}</p>}
    <div className="sr-only" role="status" aria-atomic="true">{announcement}</div>

    {result && ranked && <section className="comparison-results" aria-labelledby={`${baseId}-answer`}>
      {liveCopy && (
        <div className="comparison-answer">
          <h3 id={`${baseId}-answer`} ref={resultHeading} tabIndex={-1} aria-describedby={`${baseId}-answer-summary`}>
            {best ? (id ? 'Pilihan terbaik' : 'Best match') : (id ? 'Belum ada pilihan yang cocok' : 'No matching meal')}
          </h3>
          <p id={`${baseId}-answer-summary`}>{liveCopy.summary}</p>
          <div className="meal-tools-actions">
            {best?.estimate && winner !== null && <button type="button" className="btn btn-primary"
              aria-label={id ? `Lihat porsi rekomendasi · ${best.label}` : `Review best match · ${best.label}`}
              onClick={(event) => onChoose(best.estimate!, best.label,
                { servings: ranked.rows[winner].servings, totalPriceIdr: best.priceIdr }, event.currentTarget)}>
              {id ? 'Pilih & catat' : 'Choose & log'}
            </button>}
            {whatsappShareUrl && (
              <a
                className="btn btn-secondary"
                href={whatsappShareUrl}
                target="_blank"
                rel="noreferrer"
              >
                <Share2 size={15} aria-hidden="true" />
                {id ? 'Bagikan ke WhatsApp' : 'Share to WhatsApp'}
              </a>
            )}
          </div>
          {!best && closestPrice != null && (
            <button type="button" className="btn btn-secondary" onClick={() => {
              focusResult.current = true;
              setChoiceBudget(String(closestPrice));
            }}>
              {id ? `Naikkan batas ke ${formatRupiah(closestPrice, lang)}` : `Raise limit to ${formatRupiah(closestPrice, lang)}`}
            </button>
          )}
        </div>
      )}
      {ranked.closeCall && (
        <p className="section-meta">{id
          ? 'Selisih tipis dengan pilihan kedua.'
          : 'Close call with runner-up.'}</p>
      )}
      <div className="comparison-fields">
        {[...ranked.ranked, ...ranked.rows.map(({ index }) => index).filter((index) => !ranked.ranked.includes(index))]
          .map((index) => {
            const row = result.choices[index];
            const rRow = ranked.rows[index]!;
            const estimate = row.estimate;
            const eligibility = rRow.eligibility;
            const div = rRow.servings;
            const totals = rRow.servingTotals ?? {
              calories: Math.round(rRow.portionCalories),
              proteinG: rRow.portionProteinG,
              carbsG: rRow.portionCarbsG,
              fatG: rRow.portionFatG,
              fiberG: rRow.portionFiberG,
              ...(rRow.portionSugarG !== null ? { sugarG: rRow.portionSugarG } : {})
            };

            const mealScore = estimate ? scoreMealForGoal({
              totals,
              targets,
              goal,
              lang
            }) : null;

            const perPortionPrice = rRow.portionPriceIdr;
            const eligibilityLabel = (state: ChoiceEligibility): string | null => {
              switch (state) {
                case 'over-budget':
                  return id ? 'Melebihi batas harga' : 'Over price limit';
                case 'price-unknown':
                  return id ? 'Harga belum diisi' : 'Price needed';
                case 'below-protein':
                  return minProteinG !== null
                    ? (id ? `Di bawah min ${minProteinG} g protein` : `Below ${minProteinG} g min protein`)
                    : (id ? 'Protein di bawah batas' : 'Below protein limit');
                case 'above-sugar':
                  return maxSugarG !== null
                    ? (id ? `Melebihi ${maxSugarG} g gula` : `Over ${maxSugarG} g sugar`)
                    : (id ? 'Gula melebihi batas' : 'Over sugar limit');
                case 'above-fat':
                  return maxFatG !== null
                    ? (id ? `Melebihi ${maxFatG} g lemak` : `Over ${maxFatG} g fat`)
                    : (id ? 'Lemak melebihi batas' : 'Over fat limit');
                case 'above-calories':
                  return maxCalories !== null
                    ? (id ? `Melebihi ${maxCalories} kkal` : `Over ${maxCalories} kcal`)
                    : (id ? 'Kalori melebihi batas' : 'Over calorie limit');
                case 'sugar-unknown':
                  return missingNutrientLabel('sugar', lang);
                case 'fat-unknown':
                  return missingNutrientLabel('fat', lang);
                case 'sold-out':
                  return row.available ? null : (id ? 'Habis' : 'Sold out');
                default:
                  return null;
              }
            };
            const badgeTexts = (rRow.breaches.length > 0
              ? rRow.breaches.map((b) => eligibilityLabel(b))
              : [eligibilityLabel(eligibility)]
            ).filter((text): text is string => Boolean(text));
            const pillTone = mealScore
              ? (eligibility !== 'eligible' && mealScore.tone === 'good' ? 'moderate' : mealScore.tone)
              : null;

            return <div className={`comparison-choice${winner === index ? ' comparison-winner' : ''}`} key={index}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                <strong>{row.label}</strong>
                {mealScore && pillTone && <span className={`meal-score-pill tone-${pillTone}`}>{mealScore.score}/100</span>}
              </div>
              <span style={{ fontWeight: 600 }}>
                {perPortionPrice !== null && div > 1
                  ? `${formatRupiah(perPortionPrice, lang)}${id ? ' / porsi' : ' / portion'}`
                  : price(row.priceIdr)}
              </span>
              {estimate && (
                <>
                  <span>
                    {number(totals.calories)} {id ? 'kkal' : 'kcal'} · {nutrientLabel('protein', totals.proteinG, lang)}
                    {div > 1 && (id ? ' / porsi' : ' / serving')}
                  </span>
                  <small className="muted">
                    {nutrientLabel('carbs', rRow.portionCarbsG, lang)} · {nutrientLabel('fat', rRow.fatKnown ? rRow.portionFatG : null, lang)} · {nutrientLabel('fiber', rRow.portionFiberG, lang)} · {nutrientLabel('sugar', rRow.portionSugarG, lang)}
                  </small>
                </>
              )}
              {row.reason && summaryStillAligned && eligibility === 'eligible' && <small className="muted">{row.reason}</small>}
              {badgeTexts.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                  {badgeTexts.map((text) => (
                    <small key={text} className="comparison-eligibility-badge">{text}</small>
                  ))}
                </div>
              )}
              {!estimate && row.available && <small>{id ? 'Estimasi belum tersedia.' : 'Estimate unavailable.'}</small>}
              {estimate && <button className="btn btn-secondary" type="button"
                aria-label={id ? `Pilih & catat · ${row.label}` : `Select & log · ${row.label}`}
                onClick={(event) => onChoose(estimate, row.label, { servings: div, totalPriceIdr: row.priceIdr }, event.currentTarget)}>
                {id ? 'Pilih & catat' : 'Select & log'}</button>}
            </div>;
          })}
      </div>
    </section>}
  </section>;
}
