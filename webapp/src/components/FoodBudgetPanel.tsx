import { useEffect, useId, useState, type FormEvent } from 'react';
import { api } from '../api/client';
import {
  emptyFoodBudget,
  parseBudgetInput,
  type BudgetStatus,
  type FoodBudget
} from '../../../backend/src/services/mealDecisions';
import type { Language } from '../i18n/translations';

const QUICK_MEAL_LIMITS = [20000, 30000, 45000] as const;

const rp = (value: number, lang: Language) =>
  new Intl.NumberFormat(lang === 'id' ? 'id-ID' : 'en-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0
  }).format(value);

export function FoodBudgetPanel({
  lang,
  budget: controlledBudget,
  onSaved,
  onCancel,
  compact = false
}: {
  lang: Language;
  budget?: BudgetStatus;
  onSaved?: (next: BudgetStatus) => void;
  onCancel?: () => void;
  compact?: boolean;
}) {
  const id = lang === 'id';
  const baseId = useId();
  const [loadedBudget, setLoadedBudget] = useState<BudgetStatus | undefined>(controlledBudget);
  const activeBudget = controlledBudget ?? loadedBudget;

  const currentSavedValue = activeBudget?.limits.meal != null ? String(activeBudget.limits.meal) : '';
  const [draftMeal, setDraftMeal] = useState<string>();
  const mealField = draftMeal ?? currentSavedValue;
  const parsed = parseBudgetInput(mealField);
  const unsaved = Boolean(
    draftMeal !== undefined &&
    activeBudget &&
    (!parsed.valid || parsed.value !== activeBudget.limits.meal)
  );
  const [busy, setBusy] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [statusNote, setStatusNote] = useState('');
  const [fieldError, setFieldError] = useState('');

  useEffect(() => {
    if (controlledBudget) return;
    const controller = new AbortController();
    setLoadFailed(false);
    api.getFoodBudget(controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) setLoadedBudget(res);
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoadFailed(true);
      });
    return () => controller.abort();
  }, [controlledBudget, loadAttempt]);

  function stage(nextValue: string) {
    setDraftMeal(nextValue);
    setStatusNote('');
    setFieldError('');
  }

  function cancel() {
    setDraftMeal(undefined);
    setStatusNote('');
    setFieldError('');
    onCancel?.();
  }

  async function saveLimits(nextLimits: FoodBudget) {
    setBusy(true);
    setFieldError('');
    setStatusNote('');
    try {
      const saved = await api.saveFoodBudget(nextLimits);
      setLoadedBudget(saved);
      setDraftMeal(undefined);
      onSaved?.(saved);
      setStatusNote(id ? 'Batas harga tersimpan.' : 'Meal limit saved.');
    } catch {
      setFieldError(id ? 'Gagal menyimpan batas harga. Coba lagi.' : 'Could not save limit. Try again.');
    } finally {
      setBusy(false);
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!unsaved || busy) return;
    setFieldError('');
    setStatusNote('');
    if (!parsed.valid) {
      setFieldError(id ? 'Nominal tidak valid. Contoh: 30000 atau 30rb.' : 'Invalid amount. E.g. 30000 or 30k.');
      return;
    }
    void saveLimits({
      ...(activeBudget?.limits ?? emptyFoodBudget),
      meal: parsed.value
    });
  }

  const content = (
    <div className="food-budget-panel">
      {compact ? <h3>{id ? 'Batas harga per porsi' : 'Per-meal price limit'}</h3>
        : <h2>{id ? 'Batas harga per makan' : 'Per-meal price limit'}</h2>}

      {loadFailed && !activeBudget && (
        <div>
          <p className="error-banner" role="alert">{id ? 'Gagal memuat batas harga.' : 'Could not load meal limit.'}</p>
          <button className="btn btn-secondary" type="button" onClick={() => setLoadAttempt((value) => value + 1)}>
            {id ? 'Coba muat lagi' : 'Retry'}
          </button>
        </div>
      )}

      {!activeBudget && !loadFailed && <p role="status">{id ? 'Memuat…' : 'Loading…'}</p>}
      {activeBudget && (
        <div className="budget-ceiling-summary">
          <span>{id ? 'Batas aktif per makan' : 'Active per-meal limit'}</span>
          <strong>
            {activeBudget.limits.meal !== null
              ? rp(activeBudget.limits.meal, lang)
              : (id ? 'Tanpa batas' : 'No limit')}
          </strong>
        </div>
      )}

      <div className="budget-quick-chips" role="group" aria-label={id ? 'Pilihan cepat batas per makan' : 'Quick per-meal presets'}>
        {QUICK_MEAL_LIMITS.map((amt) => {
          const isCurrent = mealField.trim() === String(amt);
          return (
            <button
              key={amt}
              type="button"
              className={`choice-chip${isCurrent ? ' active' : ''}`}
              disabled={busy || !activeBudget}
              aria-pressed={isCurrent}
              onClick={() => stage(String(amt))}
            >
              {amt / 1000}{id ? 'rb' : 'k'}
            </button>
          );
        })}
        <button
          type="button"
          className={`choice-chip${mealField.trim() === '' ? ' active' : ''}`}
          disabled={busy || !activeBudget}
          aria-pressed={mealField.trim() === ''}
          onClick={() => stage('')}
        >
          {id ? 'Tanpa batas' : 'No limit'}
        </button>
      </div>

      <form className="meal-tools-form" onSubmit={handleSubmit}>
        <label htmlFor={`${baseId}-meal`}>
          <span>{id ? 'Batas rupiah per makan (opsional)' : 'Per-meal Rp limit (optional)'}</span>
          <input
            id={`${baseId}-meal`}
            className="input"
            inputMode="decimal"
            disabled={busy || !activeBudget}
            aria-invalid={!parsed.valid || undefined}
            placeholder={id ? 'Mis. 30000 atau 30rb' : 'E.g. 30000 or 30k'}
            value={mealField}
            onChange={(event) => stage(event.target.value)}
          />
        </label>

        {fieldError && <p className="field-error-text" role="alert">{fieldError}</p>}
        {(unsaved || statusNote) && <p role="status" className={unsaved ? 'section-meta' : 'coach-status'}>
          {unsaved ? (id ? 'Perubahan belum disimpan' : 'Unsaved changes') : statusNote}
        </p>}

        <div className="meal-tools-actions" style={{ marginTop: 4 }}>
          <button className="btn btn-primary" type="submit" disabled={busy || !unsaved}>
            {busy ? (id ? 'Menyimpan…' : 'Saving…') : (id ? 'Simpan batas' : 'Save limit')}
          </button>
          {(unsaved || onCancel) && <button type="button" className="btn btn-secondary" disabled={busy} onClick={cancel}>
            {id ? 'Batal' : 'Cancel'}
          </button>}
        </div>
      </form>
    </div>
  );

  return compact ? content : <section className="card">{content}</section>;
}
