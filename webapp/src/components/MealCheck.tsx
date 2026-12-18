import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Camera, ScanLine, X } from 'lucide-react';
import { api, ApiError, type CheckedMeal, type ComponentSelection, type FoodLog, type Goal, type MealCheckResult, type SplitMealConfirmation } from '../api/client';
import { parseBudgetInput, parseRupiah, type BudgetStatus, type MealPriority, type MenuScan } from '../../../backend/src/services/mealDecisions';
import { scoreMealForGoal } from '../../../backend/src/services/mealScore';
import { componentTotals, pricePerServing, selectMealServing, servingFit, type ServingShare } from '../../../backend/src/services/foodComponents';
import type { DailyTargets } from '../../../backend/src/types/domain';
import { formatRupiah, MealComparison, ScannedOrder } from './MealComparison';
import { ComponentEditor } from './ComponentEditor';
import { ClarifyFood, FoodEvidenceLabel } from './FoodEvidence';
import type { Language } from '../i18n/translations';
import { apiErrorMessage } from '../i18n/apiFeedback';
import { formatNumber } from '../utils/numberFormat';
import { formatDisplayDate } from '../utils/dateFormat';
import { triggerHaptic } from '../utils/native';
import { preparePhoto } from '../utils/photo';
import { clearDemoHandoff, type DemoHandoff } from '../utils/demoHandoff';
import type { SharedIntake } from '../utils/shareTarget';

export function MealCheck({
  lang,
  dateKey,
  targets,
  goal,
  initialMode,
  initialShare,
  initialDemoHandoff,
  onClose,
  onRestartToday,
  onLogged
}: {
  lang: Language;
  dateKey: string;
  targets?: Pick<DailyTargets, 'calories' | 'proteinG' | 'fatG' | 'fiberG'>;
  goal?: Goal;
  initialMode?: 'single' | 'comparison';
  initialShare?: SharedIntake | null;
  initialDemoHandoff?: DemoHandoff | null;
  onClose: () => void;
  onRestartToday: (mode: 'single' | 'comparison') => void;
  onBudgetSaved?: () => Promise<void>;
  onLogged: (log: FoodLog) => Promise<void>;
}) {
  const id = lang === 'id';
  const title = useId();
  const fileId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const [text, setText] = useState('');
  const [result, setResult] = useState<MealCheckResult>();
  const [editing, setEditing] = useState(false);
  const [comparing, setComparing] = useState(() => !initialShare && (Boolean(initialDemoHandoff) || initialMode === 'comparison'));
  const [comparisonOpened, setComparisonOpened] = useState(comparing);
  const comparisonRow = useRef<HTMLButtonElement | null>(null);
  const comparisonTab = useRef<HTMLButtonElement>(null);
  const [compareBudget, setCompareBudget] = useState(() =>
    initialDemoHandoff?.budgetIdr != null ? String(initialDemoHandoff.budgetIdr) : ''
  );
  const [comparePriority, setComparePriority] = useState<MealPriority>(() =>
    initialDemoHandoff?.priority ?? 'score'
  );
  const [minProteinInput, setMinProteinInput] = useState(() =>
    initialDemoHandoff?.minProteinG != null ? String(initialDemoHandoff.minProteinG) : ''
  );
  const [maxSugarInput, setMaxSugarInput] = useState(() =>
    initialDemoHandoff?.maxSugarG != null ? String(initialDemoHandoff.maxSugarG) : ''
  );
  const [maxFatInput, setMaxFatInput] = useState(() =>
    initialDemoHandoff?.maxFatG != null ? String(initialDemoHandoff.maxFatG) : ''
  );
  const [maxCaloriesInput, setMaxCaloriesInput] = useState(() =>
    initialDemoHandoff?.maxCalories != null ? String(initialDemoHandoff.maxCalories) : ''
  );
  const [scan, setScan] = useState<MenuScan>();
  const [budgetStatus, setBudgetStatus] = useState<BudgetStatus>();
  const [paid, setPaid] = useState('');
  const [scannedPrice, setScannedPrice] = useState<number | null>(null);
  const [comparisonServing, setComparisonServing] = useState<{ servings: number; totalPriceIdr: number | null }>();
  const [share, setShare] = useState<ServingShare>(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [blocked, setBlocked] = useState<'date' | 'stale'>();
  const markDateChanged = useCallback(() => setBlocked('date'), []);
  const dateLabel = formatDisplayDate(dateKey, lang);
  const handledShare = useRef(false);
  const number = (value: number) => formatNumber(value, lang);
  const estimate = result?.kind === 'meal' ? result : undefined;
  const selected = estimate && comparisonServing
    ? selectMealServing(estimate.items, { servings: comparisonServing.servings, share }) : undefined;
  const review = estimate && selected ? {
    ...estimate,
    items: selected.items,
    calories: selected.totals.calories,
    proteinG: selected.totals.proteinG,
    ...servingFit(selected.items, selected.totals, estimate.remainingCalories, estimate.remainingProteinG)
  } : estimate;
  const estimatedMenuPrice = comparisonServing
    ? pricePerServing(comparisonServing.totalPriceIdr, comparisonServing.servings) : scannedPrice;
  const calorieBalance = (value: number) => value >= 0 ? (id ? `${number(value)} kkal tersisa` : `${number(value)} kcal left`)
    : (id ? `${number(-value)} kkal di atas target` : `${number(-value)} kcal over target`);

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const element = dialog.current;
    element?.showModal();
    return () => {
      element?.close();
      previousFocus?.focus?.();
    };
  }, []);

  useEffect(() => {
    if (initialDemoHandoff && !initialShare) {
      clearDemoHandoff();
    }
  }, [initialDemoHandoff, initialShare]);

  useEffect(() => {
    const controller = new AbortController();
    api.getFoodBudget(controller.signal, dateKey).then((status) => {
      if (!controller.signal.aborted) setBudgetStatus(status);
    }).catch((err) => {
      if (controller.signal.aborted) return;
      if (err instanceof ApiError && err.code === 'MEAL_CHECK_DATE_CHANGED') markDateChanged();
    });
    return () => controller.abort();
  }, [dateKey, markDateChanged]);

  function handleStaleCheck(err: unknown): boolean {
    if (!(err instanceof ApiError)) return false;
    if (err.code === 'MEAL_CHECK_DATE_CHANGED') markDateChanged();
    else if (err.code === 'MEAL_CHECK_STALE') setBlocked('stale');
    else return false;
    return true;
  }

  const run = async (input: () => Promise<{ text: string; context?: string } | { imageBase64: string }>, menuPriceIdr?: number | null) => {
    if (busy || blocked) return;
    setBusy(true); setError(''); setResult(undefined); setEditing(false); setPaid('');
    setComparisonServing(undefined);
    setScannedPrice(menuPriceIdr ?? null);
    try {
      const payload = await input();
      const checked = await api.checkMeal(payload, dateKey);
      if (checked.kind === 'meal' && checked.dateKey !== dateKey) { markDateChanged(); return; }
      setResult(checked);
      if (checked.kind === 'menu') setScan(checked.scan ?? { type: 'menu', items: checked.options.map((name) => ({ name, priceIdr: null })) });
      else if ('imageBase64' in payload) setScan(undefined);
      if (checked.kind === 'meal') setComparing(false);
    }
    catch (err) { if (!handleStaleCheck(err)) setError(apiErrorMessage(err, lang, 'MEAL_CHECK_FAILED')); }
    finally { setBusy(false); }
  };

  useEffect(() => {
    if (!initialShare || handledShare.current) return;
    handledShare.current = true;
    if (initialShare.source === 'handoff') {
      if (initialShare.text) setText(initialShare.text);
      return;
    }
    if (initialShare.file) {
      if (initialShare.text) setText(initialShare.text);
      void run(async () => ({ imageBase64: await preparePhoto(initialShare.file!) }));
    } else if (initialShare.text) {
      const sharedText = initialShare.text;
      setText(sharedText);
      void run(async () => ({ text: sharedText }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialShare]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (text.trim()) void run(async () => ({ text: text.trim() }));
  };

  const save = async (portion: 1 | .5 | ComponentSelection) => {
    if (busy || blocked || result?.kind !== 'meal') return;
    if (result.dateKey !== dateKey) { markDateChanged(); return; }
    const paidIdr = parseRupiah(paid);
    if (paid.trim() && paidIdr === null) {
      const msg = id ? 'Periksa nominal rupiah.' : 'Check the amount paid.';
      if (editing) throw new Error(msg);
      setError(msg);
      return;
    }
    setBusy(true); setError('');
    const confirmation: ServingShare | ComponentSelection | SplitMealConfirmation = comparisonServing ? {
      revision: (typeof portion === 'object' ? portion.revision : result.revision) ?? 0,
      servingSelection: { servings: comparisonServing.servings, share },
      ...(typeof portion === 'object' ? { componentEdits: portion.edits } : {})
    } : portion;
    try {
      const logged = await api.logCheckedMeal(result.id, confirmation, {
        dateKey: result.dateKey, revision: result.revision ?? 0, paidIdr: paidIdr ?? undefined
      });
      void triggerHaptic('success');
      onClose();
      await onLogged(logged);
    } catch (err) {
      if (!handleStaleCheck(err)) {
        const msg = apiErrorMessage(err, lang, 'MEAL_CHECK_SAVE_FAILED');
        if (editing) throw new Error(msg);
        setError(msg);
      }
    } finally { setBusy(false); }
  };

  async function refine(detail: string) {
    if (busy || blocked || result?.kind !== 'meal') return;
    setBusy(true);
    try {
      const refined = await api.refineMealCheck(result.id, detail, dateKey, result.revision ?? 0);
      if (refined.dateKey !== dateKey) { markDateChanged(); return; }
      setResult(refined);
      setEditing(false);
    } catch (err) {
      if (!handleStaleCheck(err)) throw err;
    } finally { setBusy(false); }
  }

  useEffect(() => {
    if (!comparing || !comparisonRow.current) return;
    (comparisonRow.current.isConnected ? comparisonRow.current : comparisonTab.current)?.focus();
    comparisonRow.current = null;
  }, [comparing]);

  function openComparison() {
    setComparisonOpened(true);
    setComparing(true);
  }

  function choose(meal: CheckedMeal, label: string, selection: { servings: number; totalPriceIdr: number | null }, row: HTMLButtonElement) {
    if (meal.dateKey !== dateKey) { markDateChanged(); return; }
    setResult(meal);
    setText(label);
    comparisonRow.current = row;
    setComparing(false);
    setEditing(false);
    setError('');
    setPaid('');
    setComparisonServing(selection);
    setShare(1);
    window.requestAnimationFrame(() => reviewHeading.current?.focus());
  }

  return <dialog className={`plan-confirm meal-check-dialog kalre-sheet${comparing ? ' comparison-dialog' : ''}`} ref={dialog} aria-labelledby={title}
    onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}>
    <header>
      <h2 id={title}>{id ? 'Cek Menu' : 'Check Meal'}</h2>
      <button type="button" className="pill-btn" aria-label={id ? 'Tutup' : 'Close'} disabled={busy} onClick={onClose}><X size={18} /></button>
    </header>
    <p className="section-meta"><time dateTime={dateKey}>{dateLabel}</time></p>
    {blocked && <div className="meal-check-result">
      <p role="alert" className="error-banner">{blocked === 'date'
        ? (id ? 'Tanggal sudah berganti. Cek ulang untuk hari ini.' : 'The date changed. Re-check for today.')
        : (id ? 'Hidangan ini berubah. Cek ulang sebelum mencatat.' : 'This meal changed. Check again before logging.')}</p>
      <button type="button" className="btn btn-primary" onClick={() => {
        if (blocked === 'date') onRestartToday(comparing || comparisonServing ? 'comparison' : 'single');
        else {
          setBlocked(undefined);
          setResult(undefined);
          setEditing(false);
          setPaid('');
          setComparisonServing(undefined);
          setError('');
        }
      }}>{blocked === 'date' ? (id ? 'Buka hari ini' : 'Open today') : (id ? 'Cek ulang' : 'Check again')}</button>
    </div>}
    <div className="meal-check-content" hidden={Boolean(blocked)}>
    <div className="segmented meal-check-mode-bar" role="group" aria-label={id ? 'Mode cek menu' : 'Meal check mode'}>
      <button type="button" aria-pressed={!comparing} className={!comparing ? 'active' : ''} disabled={busy}
        onClick={() => setComparing(false)}>{id ? 'Cek 1 menu' : 'Check one dish'}</button>
      <button type="button" aria-pressed={comparing} className={comparing ? 'active' : ''} disabled={busy}
        ref={comparisonTab} onClick={openComparison}>{id ? 'Bandingkan menu' : 'Compare options'}</button>
    </div>
    {!comparing && <form className="meal-check-form" onSubmit={submit}>
      <input className="input" value={text} onChange={(event) => setText(event.target.value)} maxLength={500} disabled={busy}
        aria-label={id ? 'Nama makanan dan porsi' : 'Dish and portion'} placeholder={id ? 'Mis. nasi Padang, 1 piring' : 'E.g. nasi Padang, 1 plate'} />
      <button className="btn btn-primary" disabled={busy || !text.trim()}><ScanLine size={16} />{id ? 'Cek' : 'Check'}</button>
    </form>}
    {!comparing && initialShare?.source === 'handoff' && !result && !busy && (
      <p className="section-meta" role="status">
        {id ? 'Resep dari handoff siap ditinjau sebelum dicek atau dicatat.' : 'Handoff meal prefilled. Review before checking or logging.'}
      </p>
    )}
    <input id={fileId} className="photo-input" type="file" accept="image/*" disabled={busy} onChange={(event) => {
      const file = event.currentTarget.files?.[0];
      event.currentTarget.value = '';
      if (file) void run(async () => ({ imageBase64: await preparePhoto(file) }));
    }} />
    <label className="btn btn-secondary meal-check-upload" htmlFor={fileId}><Camera size={17} />{id ? 'Foto makanan, menu, atau struk' : 'Upload food, menu, or receipt'}</label>
    {busy && <p role="status" className="section-meta">{id ? 'Sedang menghitung…' : 'Analyzing…'}</p>}
    {error && <p className="error-banner" role="alert">{error}</p>}
    {comparisonOpened && <div hidden={!comparing}>
      <MealComparison
        lang={lang}
        dateKey={dateKey}
        active={comparing && !blocked}
        scan={scan}
        targets={targets}
        goal={goal}
        choiceBudget={compareBudget}
        onChoiceBudgetChange={setCompareBudget}
        priority={comparePriority}
        onPriorityChange={setComparePriority}
        minProteinInput={minProteinInput}
        onMinProteinInputChange={setMinProteinInput}
        maxSugarInput={maxSugarInput}
        onMaxSugarInputChange={setMaxSugarInput}
        maxFatInput={maxFatInput}
        onMaxFatInputChange={setMaxFatInput}
        maxCaloriesInput={maxCaloriesInput}
        onMaxCaloriesInputChange={setMaxCaloriesInput}
        budget={budgetStatus}
        onBudgetChange={setBudgetStatus}
        onDateChanged={markDateChanged}
        onChoose={choose}
      />
    </div>}
    {!comparing && scan && <ScannedOrder scan={scan} lang={lang} />}
    {!comparing && result?.kind === 'menu' && <section className="meal-check-result" aria-live="polite">
      {scan?.restaurantContext && <p className="muted">{scan.restaurantContext}</p>}
      {result.options.length > 0 ? <h3>{id ? 'Pilih satu atau bandingkan' : 'Pick one or compare'}</h3> :
        <p className="muted">{id ? 'Menu kurang jelas. Ketik nama makanan dan porsinya.' :
          'Menu was unclear. Type a dish and portion.'}</p>}
      {result.options.length >= 2 && (
        <button className="btn btn-primary" type="button" onClick={openComparison} style={{ marginBottom: 8 }}>
          {id ? 'Bandingkan pilihan di menu' : 'Compare menu items'}
        </button>
      )}
      <div className="meal-check-options">{result.options.map((option) => {
        const scannedItem = scan?.items.find((item) => item.name === option);
        const contextParts = [scannedItem?.details, scan?.restaurantContext].filter(Boolean).join(' | ');
        return <button key={option} type="button" className="btn btn-secondary"
          disabled={busy || scannedItem?.availability === 'sold-out'}
          onClick={() => {
            setText(option);
            void run(async () => ({ text: option, ...(contextParts ? { context: contextParts } : {}) }), scannedItem?.priceIdr ?? null);
          }}>
          {option}{scannedItem?.priceIdr != null ? ` · Rp${number(scannedItem.priceIdr)}` : ''}
        </button>;
      })}</div>
    </section>}
    {!comparing && review && <section className="meal-check-result" aria-live="polite">
      {comparisonServing && <button type="button" className="btn btn-secondary" disabled={busy} onClick={openComparison}>
        {id ? 'Kembali ke perbandingan' : 'Back to comparison'}
      </button>}
      <h3 ref={reviewHeading} tabIndex={-1}>{id ? 'Perkiraan porsi' : 'Estimated serving'}</h3>
      {comparisonServing && !editing && (
        <div className="segmented meal-check-mode-bar" role="group" aria-label={id ? 'Porsi yang dimakan' : 'Amount eaten'}>
          <button type="button" aria-pressed={share === 1} className={share === 1 ? 'active' : ''}
            disabled={busy} onClick={() => setShare(1)}>{id ? 'Satu porsi' : 'One serving'}</button>
          <button type="button" aria-pressed={share === 0.5} className={share === 0.5 ? 'active' : ''}
            disabled={busy} onClick={() => setShare(0.5)}>{id ? 'Setengah porsi' : 'Half serving'}</button>
        </div>
      )}
      <ul>{review.items.map((item, index) => <li key={index}>{item.name} · {item.portion}
        <FoodEvidenceLabel item={item} lang={lang} /></li>)}</ul>
      <strong>{number(review.calories)} {id ? 'kkal' : 'kcal'} · {number(review.proteinG)} g protein</strong>
      {(() => {
        const totals = componentTotals(review.items);
        const mealScore = scoreMealForGoal({
          totals: { ...totals, calories: review.calories, proteinG: review.proteinG },
          targets,
          goal,
          lang
        });
        return (
          <div className="meal-score-box">
            <div className="meal-score-box-head">
              <span>{id ? 'Kecocokan target' : 'Goal match'}</span>
              <span className={`meal-score-pill tone-${mealScore.tone}`}>
                {mealScore.score}/100
              </span>
            </div>
            <ul className="meal-score-tips">
              {mealScore.reasons.map((reason, idx) => (
                <li key={idx}>
                  <i className={reason.tone === 'good' ? 'dot-good' : reason.tone === 'warn' ? 'dot-warn' : 'dot-bad'} />
                  <span>{reason.text}</span>
                </li>
              ))}
            </ul>
          </div>
        );
      })()}
      {review.aiNote && <p className="muted">{review.aiNote}</p>}
      {!editing && review.clarification && <ClarifyFood key={review.revision} lang={lang} question={review.clarification} onRefine={refine} />}
      <div className="meal-check-balance">
        <p><strong>{id ? 'Setelah makan' : 'After eating'}</strong> · {calorieBalance(review.afterCalories)} · {number(review.afterProteinG)} g {id ? 'sisa protein' : 'protein left'}</p>
      </div>
      {estimatedMenuPrice !== null && (
        <div className="meal-price-carryover">
          <small className="muted">
            {id
              ? `Harga menu ${formatRupiah(estimatedMenuPrice, lang)} (sebelum ongkir/promo)`
              : `Menu price ${formatRupiah(estimatedMenuPrice, lang)} (before shipping/promos)`}
          </small>
          <button
            type="button"
            className="pill-btn"
            disabled={busy}
            onClick={() => setPaid(String(estimatedMenuPrice))}
          >
            {id ? 'Pakai harga ini' : 'Use this price'}
          </button>
        </div>
      )}
      <label className="meal-tools-form">{id ? 'Harga dibayar (Rp, opsional)' : 'Amount paid (Rp, optional)'}
        <input className="input" inputMode="decimal" placeholder={estimatedMenuPrice !== null ? String(estimatedMenuPrice) : (id ? 'Opsional · edit ongkir/promo' : 'Optional · adjust shipping/promos')} value={paid} disabled={busy} onChange={(event) => setPaid(event.target.value)} /></label>
      {(() => {
        if (!budgetStatus) return null;
        const paidCheck = parseBudgetInput(paid);
        if (!paidCheck.valid) return null;
        const amount = paidCheck.valid && paidCheck.value !== null ? paidCheck.value : estimatedMenuPrice;
        const mealLimit = budgetStatus.limits.meal;
        if (mealLimit == null || amount === null) return null;
        return (
          <div className="meal-check-balance">
            <p>
              {amount <= mealLimit
                ? (id ? `Masuk batas per makan (${formatRupiah(mealLimit, lang)}).` : `Within per-meal limit (${formatRupiah(mealLimit, lang)}).`)
                : (id ? `Melewati batas per makan ${formatRupiah(amount - mealLimit, lang)}.` : `Over per-meal limit by ${formatRupiah(amount - mealLimit, lang)}.`)}
            </p>
          </div>
        );
      })()}
      {editing ? <ComponentEditor lang={lang} items={review.items} revision={review.revision}
        totals={{ calories: review.calories, proteinG: review.proteinG }} onSave={save} onCancel={() => setEditing(false)} />
        : <div className="meal-check-log-actions">
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void save(comparisonServing ? share : 1)}
            aria-label={comparisonServing ? undefined : id ? `Catat porsi penuh: ${text || 'hidangan'}` : `Log full serving: ${text || 'dish'}`}>
            {comparisonServing ? (id ? 'Catat porsi ini' : 'Log this serving') : (id ? 'Catat porsi penuh' : 'Log full serving')}
          </button>
          {!comparisonServing && <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void save(.5)}
            aria-label={id ? `Catat setengah porsi: ${text || 'hidangan'}` : `Log half serving: ${text || 'dish'}`}>
            {id ? 'Catat ½ porsi' : 'Log half serving'}
          </button>}
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => setEditing(true)}
            aria-label={id ? `Ubah komponen: ${text || 'hidangan'}` : `Edit components: ${text || 'dish'}`}>
            {id ? 'Ubah komponen' : 'Edit components'}
          </button>
        </div>}
    </section>}
    </div>
  </dialog>;
}
