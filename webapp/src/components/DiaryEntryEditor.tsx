import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ChevronDown, Trash2, X } from 'lucide-react';
import { api, ApiError, type ActivityLog, type FoodLog, type MacroTotals } from '../api/client';
import { foodPortionLabel, itemsWithPortionStatus } from '../../../backend/src/services/foodComponents';
import { parseRupiah } from '../../../backend/src/services/mealDecisions';
import { uiText, type Language } from '../i18n/translations';
import { activityDurationLabel } from '../i18n/labels';
import { FoodEvidenceLabel, FoodReferenceNote } from './FoodEvidence';
import { ComponentEditor } from './ComponentEditor';
import { PinMeal } from './DiaryMeals';
import { MealSpendEditor } from './AdaptiveMeals';
import { formatDisplayDate } from '../utils/dateFormat';

interface CommonEditorProps {
  lang: Language;
  trigger?: HTMLElement | null;
  initialDelete?: boolean;
  onClose: () => void;
  onUpdated: () => Promise<void>;
}

const mealTypeOptions = ['breakfast', 'lunch', 'dinner', 'snack'] as const;
const intensityOptions = ['low', 'moderate', 'high'] as const;

function useEditorActions(lang: Language) {
  const id = lang === 'id';
  const saving = useRef(false);
  const prior = useRef<{ key: string; id: string } | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ message: string; retry?: () => void }>();
  const alert = useRef<HTMLDivElement>(null);
  const status = useRef<HTMLParagraphElement>(null);
  const initiator = useRef<HTMLElement | null>(null);
  const returnFocus = useRef(false);
  useEffect(() => {
    if (failure) alert.current?.focus();
    else if (busy) status.current?.focus();
    else if (returnFocus.current) {
      returnFocus.current = false;
      initiator.current?.focus();
    }
  }, [busy, failure]);

  async function run(key: string, perform: (editId: string) => Promise<void>) {
    if (saving.current) return;
    const attempt = prior.current?.key === key ? prior.current : { key, id: crypto.randomUUID() };
    prior.current = attempt;
    if (document.activeElement instanceof HTMLElement && !alert.current?.contains(document.activeElement)) {
      initiator.current = document.activeElement;
    }
    saving.current = true;
    setBusy(true);
    setFailure(undefined);
    try {
      await perform(attempt.id);
      prior.current = undefined;
      returnFocus.current = true;
    } catch (error) {
      const code = error instanceof ApiError ? error.code : undefined;
      const status = error instanceof ApiError ? error.status : undefined;
      const retryable = status === undefined || status >= 500;
      setFailure({
        message: retryable
          ? (id ? 'Perubahan belum tersimpan. Isianmu masih ada, coba lagi.'
            : 'Could not confirm save. Your changes are still here.')
          : error instanceof Error ? error.message : (id ? 'Periksa isianmu.' : 'Check your changes.'),
        ...(retryable && code !== 'DIARY_EDIT_STALE' && { retry: () => void run(key, perform) })
      });
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return {
    busy, run, clearFailure: () => setFailure(undefined), fail: (message: string) => setFailure({ message }),
    message: <>
      {busy && <p role="status" ref={status} tabIndex={-1}>{id ? 'Menyimpan…' : 'Saving…'}</p>}
      {failure && <div ref={alert} tabIndex={-1} className="error-banner" role="alert">
        <p>{failure.message}</p>
        {failure.retry && <button type="button" className="btn btn-secondary" onClick={failure.retry}>
          {id ? 'Coba simpan lagi' : 'Retry save'}
        </button>}
      </div>}
    </>
  };
}

function DiaryEditorDialog({ title, kind, deleting, date, lang, children, trigger, busy, onClose }: {
  title: string; kind: 'meal' | 'workout'; deleting: boolean; date: string; lang: Language; children: ReactNode;
  trigger?: HTMLElement | null; busy: boolean; onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const dateId = useId();
  const promptId = useId();
  const txt = uiText[lang];
  const action = kind === 'meal'
    ? deleting ? txt.deleteMealEntry : txt.editMealEntry
    : deleting ? txt.deleteWorkoutEntry : txt.editWorkoutEntry;
  useEffect(() => {
    const dialog = ref.current;
    const opener = trigger ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    const row = opener?.closest('.meal-item');
    const fallback = [
      row?.nextElementSibling?.querySelector<HTMLElement>('[data-diary-edit]'),
      row?.previousElementSibling?.querySelector<HTMLElement>('[data-diary-edit]'),
      opener?.closest('[data-diary-list]')?.querySelector('h2'),
      document.getElementById('quick-log-title')
    ];
    dialog?.showModal();
    (dialog?.querySelector<HTMLElement>('[data-delete-cancel]') ?? heading.current)?.focus();
    return () => {
      dialog?.close();
      [opener, ...fallback].find((element) => element?.isConnected)?.focus();
    };
  }, [trigger]);
  return <dialog className="modal-sheet entry-editor" ref={ref} aria-labelledby={titleId}
    aria-describedby={deleting ? `${dateId} ${promptId}` : dateId}
    onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}
    onKeyDown={(event) => {
      if (event.key !== 'Tab') return;
      const available = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
        'a[href], button, input, select, textarea, summary, [tabindex]'
      )).filter((element) => element.tabIndex >= 0 && element.getClientRects().length > 0 &&
        !element.matches(':disabled') && !element.closest('[hidden], [inert]'));
      const active = document.activeElement;
      const direction = event.shiftKey ? Node.DOCUMENT_POSITION_PRECEDING : Node.DOCUMENT_POSITION_FOLLOWING;
      if (!active || !event.currentTarget.contains(active) || !available.some((element) => active.compareDocumentPosition(element) & direction)) {
        event.preventDefault();
        (event.shiftKey ? available.at(-1) : available[0])?.focus();
      }
    }}>
    <div className="card-title">
      <h2 id={titleId} ref={heading} tabIndex={-1}>{title
        ? <><span className="sr-only">{action} · </span>{title}</> : action}</h2>
      <button className="btn btn-ghost" type="button" aria-label={txt.closeDialog} aria-disabled={busy}
        onClick={() => { if (!busy) onClose(); }}><X size={18} aria-hidden="true" /></button>
    </div>
    <p className="section-meta" id={dateId}><time dateTime={date}>{formatDisplayDate(date, lang)}</time></p>
    {deleting && <p id={promptId}>{lang === 'id' ? 'Hapus catatan ini dari buku harian?' : 'Remove this entry from the diary?'}</p>}
    {children}
  </dialog>;
}

function DeleteEntry({ kind, pending, confirm, busy, lang, onChoose, onCancel }: {
  kind: 'meal' | 'workout'; pending: boolean; confirm: () => void; busy: boolean;
  lang: Language; onChoose: () => void; onCancel: () => void;
}) {
  const txt = uiText[lang];
  const label = kind === 'meal' ? txt.deleteMealEntry : txt.deleteWorkoutEntry;
  const choice = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const prevPending = useRef(pending);
  useEffect(() => {
    if (pending !== prevPending.current) (pending ? cancel : choice).current?.focus();
    prevPending.current = pending;
  }, [pending]);
  return <div className="meal-tools-actions diary-delete">
    {pending ? <>
      <button type="button" className="btn btn-danger" disabled={busy} onClick={confirm}>{label}</button>
      <button ref={cancel} type="button" className="btn btn-secondary" data-delete-cancel disabled={busy} onClick={onCancel}>{txt.cancel}</button>
    </> : <button ref={choice} type="button" className="btn btn-ghost" disabled={busy} onClick={onChoose}><Trash2 size={15} /> {label}</button>}
  </div>;
}

function NumberField({ label, value, setValue, step = '1', min = 0, max }: {
  label: string; value: string; setValue: (value: string) => void; step?: string; min?: number; max?: number;
}) {
  return <label><span className="field-label">{label}</span><input className="input" type="number" required
    min={min} max={max} step={step} value={value} onChange={(event) => setValue(event.target.value)} /></label>;
}

export function FoodEntryEditor({ log, lang, trigger, initialDelete, onClose, onUpdated, onRemoved, onPinned }: Omit<CommonEditorProps, 'onUpdated'> & {
  log: FoodLog; onUpdated: (log: FoodLog) => Promise<void>; onRemoved: () => Promise<void>; onPinned: () => void;
}) {
  const id = lang === 'id';
  const txt = uiText[lang];
  const action = useEditorActions(lang);
  const [meal, setMeal] = useState(log);
  const round1 = (value: number) => String(Math.round(value * 10) / 10);
  const [fields, setFields] = useState(() => ({
    calories: String(Math.round(log.totals.calories)),
    proteinG: round1(log.totals.proteinG),
    carbsG: round1(log.totals.carbsG),
    fatG: round1(log.totals.fatG),
    fiberG: round1(log.totals.fiberG)
  }));
  const [type, setType] = useState(log.mealType);
  const [correction, setCorrection] = useState('');
  const [allowReplace, setAllowReplace] = useState(false);
  const [ingredientsOpen, setIngredientsOpen] = useState(false);
  const [componentsOpen, setComponentsOpen] = useState(false);
  const componentsTrigger = useRef<HTMLButtonElement>(null);
  const [deleting, setDeleting] = useState(Boolean(initialDelete));
  const [spendNotice, setSpendNotice] = useState('');
  const replace = meal.nutritionOverride && allowReplace ? { replaceManualTotals: true as const } : {};
  const canRecalculate = !meal.nutritionOverride || allowReplace;
  const guard = (editRequestId: string) => ({ revision: meal.revision ?? 0, editRequestId });
  const mealNames = {
    breakfast: txt.mealBreakfast,
    lunch: txt.mealLunch,
    dinner: txt.mealDinner,
    snack: txt.mealSnack
  };
  const changeField = (key: keyof typeof fields, value: string) => {
    action.clearFailure();
    setFields((previous) => ({ ...previous, [key]: value }));
  };

  function edit(payload: Parameters<typeof api.updateFoodLog>[1]) {
    return action.run(JSON.stringify(['meal', meal.revision, payload]), async (editId) => {
      const saved = await api.updateFoodLog(meal.id, { ...payload, ...guard(editId) });
      onClose();
      void onUpdated(saved);
    });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const manualTotals: MacroTotals = {
      calories: Number(fields.calories), proteinG: Number(fields.proteinG), carbsG: Number(fields.carbsG),
      fatG: Number(fields.fatG), fiberG: Number(fields.fiberG)
    };
    if (manualTotals.fiberG > manualTotals.carbsG) {
      action.fail(id ? 'Serat tidak boleh melebihi karbohidrat total.' : 'Fiber must fit within total carbohydrate.');
      return;
    }
    void edit({ mealType: type, manualTotals });
  }

  return <DiaryEditorDialog title={meal.items.map((item) => item.name).join(', ')} date={meal.dateKey}
    kind="meal" deleting={deleting} lang={lang} trigger={trigger} busy={action.busy} onClose={onClose}>
    {action.message}
    <div hidden={deleting} inert={action.busy}>
        <form onSubmit={submit}>
          <fieldset disabled={action.busy} onChange={action.clearFailure}>
            <legend>{id ? 'Total nutrisi' : 'Nutrition totals'}</legend>
            {meal.nutritionOverride && (
              <p className="section-meta"><strong>{id ? 'Total manual' : 'Manual total'}</strong></p>
            )}
            <div className="pref-group">
              <span className="field-label">{id ? 'Waktu makan' : 'Meal type'}</span>
              <div className="choice-chip-grid" role="group" aria-label={id ? 'Waktu makan' : 'Meal type'}>
                {mealTypeOptions.map((option) => (
                  <button
                    key={option}
                    type="button"
                    className={`choice-chip${type === option ? ' active' : ''}`}
                    aria-pressed={type === option}
                    onClick={() => setType(option)}
                  >
                    {mealNames[option]}
                  </button>
                ))}
              </div>
            </div>
            <div className="field-grid">
              <NumberField label={txt.caloriesLabel} value={fields.calories} max={10000} setValue={(value) => changeField('calories', value)} />
              <NumberField label={txt.protein + ' (g)'} value={fields.proteinG} step="0.1" max={2000} setValue={(value) => changeField('proteinG', value)} />
              <NumberField label={txt.carbs + ' (g)'} value={fields.carbsG} step="0.1" max={2000} setValue={(value) => changeField('carbsG', value)} />
              <NumberField label={txt.fat + ' (g)'} value={fields.fatG} step="0.1" max={2000} setValue={(value) => changeField('fatG', value)} />
              <NumberField label={id ? 'Serat (g)' : 'Fiber (g)'} value={fields.fiberG} step="0.1" max={2000} setValue={(value) => changeField('fiberG', value)} />
            </div>
            <button type="submit" className="btn btn-primary">{txt.saveChanges}</button>
          </fieldset>
        </form>
        {meal.nutritionOverride && <div className="meal-tools-actions">
          <button type="button" className="btn btn-secondary" disabled={action.busy} onClick={() => void edit({ restoreOriginalTotals: true })}>
            {id ? 'Pulihkan total asli' : 'Restore original total'}
          </button>
        </div>}
        <div className="meal-tools-disclosure">
          <button type="button" className="disclosure-btn" aria-expanded={ingredientsOpen} onClick={() => setIngredientsOpen((v) => !v)}>
            <span>{id ? `Lihat bahan (${meal.items.length})` : `View ingredients (${meal.items.length})`}</span>
            <ChevronDown size={16} className={ingredientsOpen ? 'is-open' : ''} aria-hidden="true" />
          </button>
          {ingredientsOpen && (
            <div className="meal-tools-form">
              <ul className="meal-evidence-list">{meal.items.map((item, index) =>
                <li key={index}>{item.name} · {foodPortionLabel(item, lang, meal.multiplier)}<FoodEvidenceLabel item={item} lang={lang} /></li>)}</ul>
              <FoodReferenceNote items={meal.items} lang={lang} personal={meal.repeated} />
              {meal.clarification && <p className="muted">{meal.clarification}</p>}
            </div>
          )}
        </div>
        <MealSpendEditor meal={meal} lang={lang} busy={action.busy} note={spendNotice}
          onChange={() => { setSpendNotice(''); action.clearFailure(); }}
          onSaveAmount={(value) => {
            const paidIdr = parseRupiah(value);
            if (value.trim() && paidIdr === null) {
              action.fail(id ? 'Periksa nominal rupiah.' : 'Check the rupiah amount.');
              return;
            }
            void action.run(JSON.stringify(['spend', meal.revision, paidIdr]), async (editId) => {
              const saved = await api.savePaidAmount(meal.id, paidIdr, guard(editId));
              setMeal(saved);
              setSpendNotice(id ? 'Pengeluaran tersimpan.' : 'Recorded spend saved.');
              void onUpdated(saved);
            });
          }} />
        <div className="meal-tools-disclosure">
          <button ref={componentsTrigger} type="button" className="disclosure-btn" aria-expanded={componentsOpen}
            onClick={() => setComponentsOpen((v) => !v)}>
            <span>{id ? 'Ubah komponen' : 'Edit components'}</span>
            <ChevronDown size={16} className={componentsOpen ? 'is-open' : ''} aria-hidden="true" />
          </button>
          {componentsOpen && (
            <>
              {meal.nutritionOverride && <label className="terms-check">
                <input type="checkbox" checked={allowReplace} disabled={action.busy} onChange={(event) => {
                  setAllowReplace(event.target.checked); action.clearFailure();
                }} />
                {id ? 'Ganti total manual saat menghitung ulang.' : 'Replace manual total when recalculating.'}
              </label>}
              {canRecalculate && <fieldset disabled={action.busy} onChange={action.clearFailure}>
                <ComponentEditor lang={lang} items={itemsWithPortionStatus(meal)}
                  totals={meal.nutritionOverride?.originalTotals ?? meal.totals} revision={meal.revision}
                  onSave={(selection) => action.run(JSON.stringify(['components', selection]), async (editId) => {
                    const saved = await api.editMealComponents(meal.id, { ...selection, ...replace, editRequestId: editId });
                    onClose();
                    void onUpdated(saved);
                  })}
                  onCancel={() => { setComponentsOpen(false); componentsTrigger.current?.focus(); }} />
              </fieldset>}
            </>
          )}
        </div>
        <PinMeal log={meal} lang={lang} onPinned={onPinned} />
        <fieldset disabled={action.busy || !canRecalculate} onChange={action.clearFailure}>
          <legend>{id ? 'Hitung ulang porsi' : 'Scale or update portion'}</legend>
          {!canRecalculate && <p className="section-meta">{id
            ? 'Izinkan penggantian total manual di Ubah komponen untuk menghitung ulang.'
            : 'Allow manual total replacement under Edit components to recalculate.'}</p>}
          <div className="meal-tools-actions">{[0.5, 1, 1.5, 2].map((mult) => (
            <button key={mult} type="button" className={`choice-chip${meal.multiplier === mult ? ' active' : ''}`}
              onClick={() => void edit({ scaleMultiplier: mult, ...replace })}>{mult === 0.5 ? '½x' : `${mult}x`}</button>
          ))}</div>
          <label><span className="field-label">{id ? 'Koreksi rincian makanan' : 'Adjust ingredients or portion'}</span><input className="input" maxLength={500}
            value={correction} onChange={(event) => setCorrection(event.target.value)} placeholder={txt.aiReviseFoodPlaceholder} /></label>
          <button type="button" className="btn btn-secondary" disabled={!correction.trim()}
            onClick={() => void edit({ correction: correction.trim(), ...replace })}>{id ? 'Perbarui estimasi' : 'Update estimate'}</button>
        </fieldset>
    </div>
    <DeleteEntry kind="meal" lang={lang} busy={action.busy} pending={deleting}
      onChoose={() => { action.clearFailure(); setDeleting(true); }}
      onCancel={() => { action.clearFailure(); if (initialDelete) onClose(); else setDeleting(false); }}
      confirm={() => void action.run('delete meal', async () => { await api.deleteFoodLog(meal.id); await onRemoved(); onClose(); })} />
  </DiaryEditorDialog>;
}

export function ActivityEntryEditor({ activity, lang, trigger, initialDelete, onClose, onUpdated }: CommonEditorProps & {
  activity: ActivityLog;
}) {
  const id = lang === 'id';
  const txt = uiText[lang];
  const action = useEditorActions(lang);
  const [name, setName] = useState(activity.name);
  const [duration, setDuration] = useState(String(activity.durationMin));
  const [calories, setCalories] = useState(String(activity.caloriesBurned));
  const [intensity, setIntensity] = useState<ActivityLog['intensity']>(activity.intensity);
  const [correction, setCorrection] = useState('');
  const [deleting, setDeleting] = useState(Boolean(initialDelete));
  const intensityNames = {
    low: txt.intensityLow,
    moderate: txt.intensityModerate,
    high: txt.intensityHigh
  };

  function edit(payload: Parameters<typeof api.updateActivityLog>[1]) {
    return action.run(JSON.stringify(['workout', activity.revision, payload]), async (editRequestId) => {
      await api.updateActivityLog(activity.id, { ...payload, revision: activity.revision ?? 0, editRequestId });
      onClose();
      void onUpdated();
    });
  }

  return <DiaryEditorDialog title={activity.name} date={activity.dateKey} kind="workout" deleting={deleting}
    lang={lang} trigger={trigger} busy={action.busy} onClose={onClose}>
    {action.message}
    <div hidden={deleting} inert={action.busy}>
        <form onSubmit={(event) => {
          event.preventDefault();
          if (!name.trim()) { action.fail(id ? 'Isi nama aktivitas.' : 'Enter the workout name.'); return; }
          void edit({ name: name.trim(), durationMin: Number(duration), caloriesBurned: Number(calories), intensity: intensity ?? undefined });
        }}>
          <fieldset disabled={action.busy} onChange={action.clearFailure}>
            <legend>{id ? 'Detail aktivitas' : 'Workout details'}</legend>
            <label><span className="field-label">{txt.activityNameLabel}</span><input className="input" required
              maxLength={120} value={name} onChange={(event) => setName(event.target.value)} /></label>
            <div className="field-grid">
              <NumberField label={txt.durationLabel} value={duration} min={1} setValue={setDuration} />
              <NumberField label={txt.caloriesLabel} value={calories} setValue={setCalories} />
            </div>
            {activity.reportedDurationSeconds !== undefined && <p className="section-meta">
              {id ? 'Durasi tercatat' : 'Recorded duration'} · {activityDurationLabel(activity, lang)}
            </p>}
            <div className="pref-group">
              <span className="field-label">{txt.intensityLabel}</span>
              <div className="choice-chip-grid" role="group" aria-label={txt.intensityLabel}>
                {intensityOptions.map((option) => (
                  <button
                    key={option}
                    type="button"
                    className={`choice-chip${intensity === option ? ' active' : ''}`}
                    aria-pressed={intensity === option}
                    onClick={() => setIntensity(option)}
                  >
                    {intensityNames[option]}
                  </button>
                ))}
              </div>
            </div>
            <button type="submit" className="btn btn-primary">{txt.saveChanges}</button>
          </fieldset>
        </form>
        <fieldset disabled={action.busy} onChange={action.clearFailure}>
          <legend>{id ? 'Sesuaikan durasi' : 'Adjust duration'}</legend>
          <div className="meal-tools-actions">{[-15, -5, 5, 15].map((deltaMin) => (
            <button type="button" className="btn btn-secondary" key={deltaMin} onClick={() => void edit({ deltaMin })}>
              {deltaMin > 0 ? '+' : ''}{deltaMin} min
            </button>
          ))}</div>
          <label><span className="field-label">{id ? 'Koreksi aktivitas' : 'Update workout details'}</span><input className="input" value={correction} maxLength={500}
            placeholder={txt.aiReviseActPlaceholder} onChange={(event) => setCorrection(event.target.value)} /></label>
          <button type="button" className="btn btn-secondary" disabled={!correction.trim()}
            onClick={() => void edit({ correction: correction.trim() })}>{id ? 'Perbarui estimasi' : 'Update estimate'}</button>
        </fieldset>
    </div>
    <DeleteEntry kind="workout" lang={lang} busy={action.busy} pending={deleting}
      onChoose={() => { action.clearFailure(); setDeleting(true); }}
      onCancel={() => { action.clearFailure(); if (initialDelete) onClose(); else setDeleting(false); }}
      confirm={() => void action.run('delete workout', async () => { await api.deleteActivityLog(activity.id); await onUpdated(); onClose(); })} />
  </DiaryEditorDialog>;
}
