import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { ChevronDown } from 'lucide-react';
import { api, type AdaptivePreview, type DashboardPayload, type FoodLog, type MealPlan, type SavedMeal } from '../api/client';
import { parseRupiah } from '../../../backend/src/services/mealDecisions';
import { portionGrams } from '../../../backend/src/services/foodComponents';
import { formatRupiah } from './MealComparison';
import { countLabel, mealLabel } from '../i18n/labels';
import type { Language } from '../i18n/translations';
import { formatNumber } from '../utils/numberFormat';

interface Props {
  data: DashboardPayload;
  lang: Language;
  onRefresh: () => Promise<void>;
}

const mainMealOrder = ['breakfast', 'lunch', 'dinner'];

export function AdaptiveMeals({ data, lang, onRefresh }: Props) {
  const plan = data.latestMealPlan;
  const dayIndex = data.activeMealPlanDay ?? -1;
  const day = plan?.days[dayIndex];
  const id = lang === 'id';
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [proposed, setProposed] = useState<AdaptivePreview>();
  const [choices, setChoices] = useState<number[]>([]);
  const [prices, setPrices] = useState<string[]>([]);
  const [pantry, setPantry] = useState('');
  const [leftovers, setLeftovers] = useState('');
  const [substituteAway, setSubstituteAway] = useState('');
  const [favorites, setFavorites] = useState<SavedMeal[]>([]);
  const [favoriteId, setFavoriteId] = useState('');
  const [time, setTime] = useState('');
  const [pantryOnly, setPantryOnly] = useState(false);
  const [moreOptionsOpen, setMoreOptionsOpen] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const kcalUnit = id ? 'kkal' : 'kcal';
  const skipped = data.diaryDay?.dateKey === data.todayKey ? data.diaryDay.skipped : [];
  const logged = new Set([...data.todayLogs.map(({ mealType }) => mealType), ...skipped]);
  const latestMain = Math.max(-1, ...data.todayLogs.map(({ mealType }) => mainMealOrder.indexOf(mealType)));
  const eligible = day?.meals.map((meal, index) => ({ meal, index })).filter(({ meal }) => !logged.has(meal.mealType)) ?? [];
  const remaining = eligible.filter(({ meal }) => meal.mealType === 'snack' || mainMealOrder.indexOf(meal.mealType) > latestMain);

  useEffect(() => {
    const element = dialog.current;
    if (open) element?.showModal();
    return () => element?.close();
  }, [open]);
  if (!plan || !day || plan.isStale || (!eligible.length && !day.adaptation)) return null;
  const selection = { planId: plan.id, dayIndex, revision: day.revision ?? 0 };
  const undo = day.adaptation?.dateKey === data.todayKey && day.adaptation.previous.every(({ meal }) => !logged.has(meal.mealType));
  const showingLunchPrompt = data.todayLogs.some((entry) => entry.mealType === 'lunch' && !entry.planned);
  const activeKey = `${plan.id}:${dayIndex}:${day.revision ?? 0}`;

  function begin() {
    setOpen(true);
    setProposed(undefined);
    setNotice('');
    setError('');
    setChoices((remaining.length ? remaining : eligible).map(({ index }) => index));
    setFavoriteId('');
    void api.getMealChoices(data.todayKey).then(({ saved }) => setFavorites(saved.filter((meal) =>
      meal.items.length && meal.items.every((item) => item.referenceId !== undefined && /^\d+ g$/.test(item.portion))
    ).slice(0, 10))).catch(() => setFavorites([]));
  }

  async function preview(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await api.previewMealAdaptation({ selection, itemIndexes: choices, pantry,
        leftovers, substituteAway, savedMealId: choices.length === 1 && !time ? favoriteId || undefined : undefined,
        pantryOnly, maxMinutes: time ? Number(time) : null });
      setProposed(result);
      setPrices(result.meals.map(() => ''));
    } catch (error) { setError(error instanceof Error ? error.message : (id ? 'Pratinjau gagal.' : 'Could not preview changes.')); }
    finally { setBusy(false); }
  }

  async function change(action: 'apply' | 'undo') {
    if (action === 'apply' && !proposed) return;
    const amounts = prices.map(parseRupiah);
    if (action === 'apply' && prices.some((quote, index) => quote.trim() && amounts[index] === null)) {
      setError(id ? 'Periksa biaya dalam rupiah.' : 'Check the amounts in rupiah.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      if (action === 'apply' && proposed) await api.applyMealAdaptation(proposed.token, amounts);
      else await api.undoMealAdaptation(selection);
      setOpen(false);
      setProposed(undefined);
      setNotice(action === 'apply' ? (id ? 'Rencana hari ini diperbarui.' : 'Today’s plan was updated.') :
        (id ? 'Perubahan diurungkan.' : 'The change was undone.'));
      await onRefresh();
    } catch (error) { setError(error instanceof Error ? error.message : (id ? 'Perubahan belum disimpan.' : 'Could not save the changes.')); }
    finally { setBusy(false); }
  }

  return <div className="adaptive-meals" data-plan={activeKey}>
    {showingLunchPrompt && !!remaining.length && <p className="muted">
      {id ? 'Makan siangmu berbeda dari rencana. Sesuaikan sisa hari ini jika perlu.' :
        'You logged a lunch outside the plan. Adjust the remaining meals if you want.'}</p>}
    <div className="meal-tools-actions">
      {!!eligible.length && <button className="btn btn-secondary" type="button" disabled={busy} onClick={begin}>
        {id ? 'Sesuaikan makan hari ini' : 'Adjust today’s meals'}</button>}
      {undo && <button className="btn btn-secondary" type="button" disabled={busy} onClick={() => void change('undo')}>
        {id ? 'Urungkan perubahan rencana' : 'Undo plan change'}</button>}
    </div>
    {notice && <p role="status">{notice}</p>}
    {!open && error && <p className="error-banner" role="alert">{error}</p>}
    {open && <dialog className="plan-confirm meal-tools-dialog meal-check-dialog" ref={dialog} aria-labelledby={heading}
      onCancel={(event) => { event.preventDefault(); if (!busy) setOpen(false); }}>
      <h2 id={heading}>{id ? 'Sesuaikan makan hari ini' : 'Adjust today’s meals'}</h2>
      {!proposed ? <form className="meal-tools-form" onSubmit={(event) => void preview(event)}>
        <fieldset><legend>{id ? 'Pilih waktu makan' : 'Choose meal slots'}</legend>
          {eligible.map(({ meal, index }) => <label className="diary-checkbox" key={index}>
            <input type="checkbox" checked={choices.includes(index)} disabled={busy} onChange={(event) =>
              setChoices(event.target.checked ? [...choices, index] : choices.filter((value) => value !== index))} />
            {mealLabel(meal.mealType, lang)} · {meal.title}</label>)}
        </fieldset>
        <label>{id ? 'Bahan yang tersedia di rumah (opsional)' : 'Ingredients on hand (optional)'}
          <input className="input" value={pantry} maxLength={350} disabled={busy}
            placeholder={id ? 'Mis. telur, tahu, bayam' : 'E.g. eggs, tofu, spinach'}
            onChange={(event) => setPantry(event.target.value)} /></label>
        <div className="meal-tools-disclosure">
          <button type="button" className="disclosure-btn" aria-expanded={moreOptionsOpen}
            onClick={() => setMoreOptionsOpen((v) => !v)}>
            <span>{id ? 'Filter tambahan (opsional)' : 'More options (optional)'}</span>
            <ChevronDown size={16} className={moreOptionsOpen ? 'is-open' : ''} aria-hidden="true" />
          </button>
          {moreOptionsOpen && <div className="meal-tools-form" style={{ marginTop: 8 }}>
            <label className="diary-checkbox"><input type="checkbox" checked={pantryOnly} disabled={busy}
              onChange={(event) => setPantryOnly(event.target.checked)} />
              {id ? 'Hanya bahan yang tersedia atau sisa makanan' : 'Use only ingredients on hand or leftovers'}</label>
            <label>{id ? 'Sisa bahan yang sudah siap, mis. nasi putih' : 'Ready-to-use leftovers, e.g. cooked white rice'}
              <input className="input" value={leftovers} maxLength={350} disabled={busy} onChange={(event) => setLeftovers(event.target.value)} /></label>
            <label>{id ? 'Bahan yang ingin diganti (pisahkan dengan koma)' : 'Ingredients to replace (comma-separated)'}
              <input className="input" value={substituteAway} maxLength={350} disabled={busy} onChange={(event) => setSubstituteAway(event.target.value)} /></label>
            <label>{id ? 'Waktu maksimal per porsi (menit)' : 'Maximum prep time per meal (minutes)'}
              <input className="input" type="number" min={1} max={180} value={time} disabled={busy} onChange={(event) => setTime(event.target.value)} />
            </label>
            {!!favorites.length && choices.length === 1 && !time && <div className="pref-group">
              <span className="pref-label">{id ? 'Gunakan favorit yang bisa diperiksa' : 'Use a verifiable favorite'}</span>
              <div className="choice-chip-grid" role="group" aria-label={id ? 'Pilihan favorit' : 'Favorite choices'}>
                <button type="button" className={`choice-chip${favoriteId === '' ? ' active' : ''}`}
                  aria-pressed={favoriteId === ''} disabled={busy} onClick={() => setFavoriteId('')}>
                  {id ? 'Sarankan pilihan baru' : 'Suggest a new option'}
                </button>
                {favorites.map((meal) => (
                  <button key={meal.id} type="button" className={`choice-chip${favoriteId === meal.id ? ' active' : ''}`}
                    aria-pressed={favoriteId === meal.id} disabled={busy} onClick={() => setFavoriteId(meal.id)}>
                    {meal.name}
                  </button>
                ))}
              </div>
            </div>}
          </div>}
        </div>
        <div className="meal-tools-actions">
          <button className="btn btn-primary" disabled={busy || !choices.length}>
            {busy ? (id ? 'Menyusun…' : 'Preparing…') : (id ? 'Lihat pratinjau' : 'Preview changes')}</button>
          <button className="btn btn-secondary" type="button" disabled={busy} onClick={() => setOpen(false)}>
            {id ? 'Pertahankan rencana' : 'Keep plan'}</button>
        </div>
      </form> : <div className="meal-tools-form">
        <p className="muted">{id ? `Tercatat hari ini ${proposed.recordedCalories} ${kcalUnit}.` : `Recorded today ${proposed.recordedCalories} kcal.`}
          {' '}{proposed.basedOnPartialDiary && (id ? 'Catatan belum lengkap. Porsi mengikuti alokasi rencana.' :
            'Diary coverage is incomplete. Portions use your plan’s allocations.')}</p>
        {proposed.budget.ceiling !== null && <p className="muted">
          {id ? 'Masukkan biaya tiap pilihan untuk memeriksa sisa anggaran.' : 'Enter a price for each choice to check the remaining budget.'}
        </p>}
        {proposed.meals.map(({ itemIndex, meal }, index) => <div className="comparison-choice" key={itemIndex}>
          <strong>{mealLabel(meal.mealType, lang)} · {meal.title}</strong>
          <span>{meal.description}</span>
          <small>{day.meals[itemIndex].calories} → {meal.calories} {kcalUnit} · {meal.proteinG} g protein
            {meal.prepMinutes && ` · ~${meal.prepMinutes} ${id ? 'menit' : 'min'}`}</small>
          <label>{id ? 'Perkiraan biaya (Rp)' : 'Quoted or estimated cost (Rp)'}
            <input className="input" inputMode="decimal" disabled={busy} value={prices[index]}
              onChange={(event) => setPrices(prices.map((value, i) => i === index ? event.target.value : value))} /></label>
        </div>)}
        <div className="meal-tools-actions">
          <button className="btn btn-primary" type="button" disabled={busy} onClick={() => void change('apply')}>
            {id ? 'Terapkan perubahan' : 'Apply changes'}</button>
          <button className="btn btn-secondary" type="button" disabled={busy} onClick={() => setProposed(undefined)}>
            {id ? 'Kembali' : 'Back'}</button>
          <button className="btn btn-secondary" type="button" disabled={busy} onClick={() => setOpen(false)}>
            {id ? 'Pertahankan rencana' : 'Keep plan'}</button>
        </div>
      </div>}
      {error && <p className="error-banner" role="alert">{error}</p>}
    </dialog>}
  </div>;
}

type PrepMeal = MealPlan['days'][number]['meals'][number];
type PrepChecks = Record<string, string>;

const groceryTextKey = (text: string) => text.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
function groceryItems(meals: PrepMeal[]) {
  const groceries = new Map<string, { name: string; grams?: number; portions?: string[] }>();
  for (const meal of meals) {
    if (!meal.ingredients?.length) {
      if (meal.description.trim()) groceries.set(`description:${groceryTextKey(meal.description)}`, { name: meal.description });
      continue;
    }
    for (const item of meal.ingredients) {
      const cleanName = item.name
        .replace(/\s*\(gunakan ayam bersertifikat halal\)/gi, '')
        .replace(/\s*\(use halal-certified chicken\)/gi, '')
        .replace(/\s*\(timbang sebelum dimasak, lalu masak polos\)/gi, '')
        .replace(/\s*\(weigh before cooking, then cook plain\)/gi, '').trim();
      const evidence = item.evidence;
      const ingredient = item.referenceId != null ? `id:${item.referenceId}` :
        evidence?.kind === 'reference' || evidence?.kind === 'catalog' ? `${evidence.source}:${evidence.code}` :
          `name:${groceryTextKey(cleanName)}`;
      const grams = portionGrams(item);
      if (grams === undefined) {
        const key = `portion:${ingredient}`;
        groceries.set(key, { name: cleanName, portions: [...(groceries.get(key)?.portions ?? []), item.portion] });
      } else {
        const key = `grams:${ingredient}`;
        groceries.set(key, { name: cleanName, grams: (groceries.get(key)?.grams ?? 0) + grams });
      }
    }
  }
  return groceries;
}

function readPrepChecks(key: string): PrepChecks | undefined {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? '{}');
    return value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).filter(([, signature]) => typeof signature === 'string')) : {};
  } catch { return undefined; }
}

export function PlanPrepList({ owner, plan, lang, activeIndex, completed }: {
  owner: string; plan: MealPlan; lang: Language; activeIndex: number; completed: Set<string>;
}) {
  const id = lang === 'id';
  const storageKey = `kalre-plan-prep:${encodeURIComponent(owner)}:${encodeURIComponent(plan.id)}`;
  const [prepOpen, setPrepOpen] = useState(false);
  const [prepView, setPrepView] = useState<'groceries' | 'schedule'>('groceries');
  const [checks, setChecks] = useState(() => readPrepChecks(storageKey) ?? {});
  const [confirmReset, setConfirmReset] = useState(false);
  useEffect(() => {
    const update = (event: StorageEvent) => {
      if (event.key === storageKey || event.key === null) setChecks(readPrepChecks(storageKey) ?? {});
    };
    window.addEventListener('storage', update);
    return () => window.removeEventListener('storage', update);
  }, [storageKey]);
  const updateChecks = (change: (next: PrepChecks) => void) => {
    const next = { ...(readPrepChecks(storageKey) ?? checks) };
    change(next);
    setChecks(next);
    try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* Still usable for this visit. */ }
  };
  const toggleItem = (key: string, signature: string) => updateChecks((next) => {
    if (next[key] === signature) delete next[key];
    else next[key] = signature;
  });
  const first = Math.max(0, activeIndex);
  const days = plan.days.slice(first);
  const visible = (meal: PrepMeal, index: number) => !(index === 0 && activeIndex >= 0 && completed.has(meal.mealType));
  const groceries = groceryItems(days.flatMap((day, index) => day.meals.filter((meal) => visible(meal, index))));
  // Finishing a meal changes the remaining quantity, while a plan edit changes the checklist baseline.
  const wholePlan = groceryItems(plan.days.flatMap((day) => day.meals));
  const groceryRows = [...groceries].map(([key, item]) => {
    const total = wholePlan.get(key);
    const signature = total?.grams?.toFixed(6) ?? JSON.stringify(total?.portions?.map(groceryTextKey).sort() ?? []);
    return { key, item, signature, checked: checks[key] === signature, changed: checks[key] !== undefined && checks[key] !== signature };
  });
  const checkedCount = groceryRows.filter((item) => item.checked).length;
  const hasGroceryChecks = Object.keys(checks).some((key) => !key.startsWith('prep:'));
  return <section className="card prep-card">
    <button type="button" className="disclosure-btn prep-summary" aria-expanded={prepOpen} onClick={() => setPrepOpen((v) => !v)}>
      <span>
        <strong>{id ? 'Belanja & persiapan' : 'Shopping & meal prep'}</strong>
        <span className="section-meta">{formatNumber(checkedCount, lang)}/{countLabel(groceries.size, 'ingredient', lang)} {id ? 'ditandai' : 'checked'}
          {' · '}{countLabel(days.length, 'day', lang)}</span>
      </span>
      <ChevronDown size={19} className={prepOpen ? 'is-open' : ''} aria-hidden="true" />
    </button>
    {prepOpen && <div className="prep-body">
      <div className="segmented" role="tablist" style={{ marginBottom: 12 }}>
        <button type="button" role="tab" aria-selected={prepView === 'groceries'} className={prepView === 'groceries' ? 'active' : ''}
          onClick={() => setPrepView('groceries')}>{id ? 'Daftar belanja' : 'Grocery list'}</button>
        <button type="button" role="tab" aria-selected={prepView === 'schedule'} className={prepView === 'schedule' ? 'active' : ''}
          onClick={() => setPrepView('schedule')}>{id ? 'Jadwal masak' : 'Prep schedule'}</button>
      </div>
      {prepView === 'groceries' ? (
        <>
          <p className="muted" style={{ marginBottom: 10 }}>
            {id ? 'Tandai bahan yang sudah tersedia di dapurmu.' : 'Check off ingredients you already have in your kitchen.'}
          </p>
          <ul className="prep-checklist">
            {groceryRows.map(({ key, item, signature, checked, changed }) => (
              <li key={key} className={checked ? 'is-checked' : ''}>
                <label className="kalre-check-row">
                  <input type="checkbox" checked={checked} onChange={() => toggleItem(key, signature)} />
                  <span>{item.name}</span>
                  <small className="muted">{item.grams === undefined ? item.portions?.join(' + ') : `${formatNumber(item.grams, lang)} g`}</small>
                  {changed && <small className="prep-quantity-change">{id ? 'Jumlah berubah · Periksa kembali' : 'Quantity changed · Review amount'}</small>}
                </label>
              </li>
            ))}
          </ul>
          {hasGroceryChecks && (confirmReset ? <div className="meal-tools-actions">
            <p>{id ? 'Hapus semua tanda belanja untuk rencana ini?' : 'Clear all grocery checks for this plan?'}</p>
            <button className="btn btn-secondary" type="button" onClick={() => setConfirmReset(false)}>{id ? 'Batal' : 'Cancel'}</button>
            <button className="btn btn-secondary" type="button" onClick={() => {
              updateChecks((next) => { for (const key of Object.keys(next)) if (!key.startsWith('prep:')) delete next[key]; });
              setConfirmReset(false);
            }}>{id ? 'Hapus tanda' : 'Clear checks'}</button>
          </div> : <button className="btn btn-secondary" type="button" onClick={() => setConfirmReset(true)}>
            {id ? 'Atur ulang daftar belanja' : 'Reset grocery checks'}</button>)}
        </>
      ) : (
        <div className="prep-schedule-groups">
          {days.map((day, index) => (
            <div key={index} className="prep-day-group">
              <strong>{day.dayLabel}</strong>
              <ul className="prep-checklist">
                {day.meals.filter((meal) => visible(meal, index)).map((meal) => {
                  const k = `prep:${first + index}:${meal.mealType}`;
                  const signature = JSON.stringify([meal.revision ?? 0, meal.title, meal.description]);
                  const checked = checks[k] === signature;
                  return <li key={meal.mealType} className={checked ? 'is-checked' : ''}>
                    <label className="kalre-check-row">
                      <input type="checkbox" checked={checked} onChange={() => toggleItem(k, signature)} />
                      <span>{mealLabel(meal.mealType, lang)} · {meal.title}</span>
                    </label>
                  </li>;
                })}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>}
  </section>;
}

export function MealSpendEditor({ meal, lang, busy, note, onSaveAmount, onChange }: {
  meal: FoodLog; lang: Language; busy: boolean; note: string; onSaveAmount: (amount: string) => void; onChange: () => void;
}) {
  const id = lang === 'id';
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(meal.paidIdr?.toString() ?? '');
  return <div className="meal-tools-disclosure">
    <button type="button" className="disclosure-btn" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
      <span>{id ? 'Pengeluaran' : 'Recorded spend'}{meal.paidIdr != null && ` · ${formatRupiah(meal.paidIdr, lang)}`}</span>
      <ChevronDown size={16} className={open ? 'is-open' : ''} aria-hidden="true" />
    </button>
    {open && <div className="meal-tools-form">
      <label>{id ? 'Jumlah yang dibayar (Rp)' : 'Amount paid (Rp)'}
        <input className="input" inputMode="decimal" value={amount} disabled={busy} onChange={(event) => {
          setAmount(event.target.value);
          onChange();
        }} /></label>
      <small className="muted">{id ? 'Catat total pesanan sekali. Kosongkan untuk menghapus biaya.' :
        'Record an order total once. Leave this blank to clear the amount.'}</small>
      <button className="btn btn-secondary" type="button" disabled={busy} onClick={() => onSaveAmount(amount)}>
        {id ? 'Simpan biaya' : 'Save amount'}</button>
      {note && <p role="status">{note}</p>}
    </div>}
  </div>;
}
