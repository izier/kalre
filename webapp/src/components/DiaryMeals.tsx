import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { api, type ComponentSelection, type DiaryDay, type FoodLog, type MealChoices, type SavedMeal } from '../api/client';
import type { RepeatMealRequest } from '../../../backend/src/types/domain';
import { foodPortionLabel } from '../../../backend/src/services/foodComponents';
import { ComponentEditor } from './ComponentEditor';
import { BottomSheetModal, Button, GroupedSection } from './ui';
import { uiText, type Language } from '../i18n/translations';
import { formatShortDate, shiftDateKey } from '../utils/dateFormat';
import { repeatMealChoices } from '../utils/repeatMealChoices';

const mealTypes = ['breakfast', 'lunch', 'dinner', 'snack'] as const;
const statuses = ['complete', 'partial', 'unsure'] as const;
const statusText = {
  id: { complete: 'Lengkap', partial: 'Sebagian', unsure: 'Belum pasti' },
  en: { complete: 'Complete', partial: 'Partial', unsure: 'Unsure' }
};
const mealLabel = (lang: Language, type: FoodLog['mealType']) => {
  const text = uiText[lang];
  return { breakfast: text.mealBreakfast, lunch: text.mealLunch, dinner: text.mealDinner, snack: text.mealSnack }[type];
};
const mealTitle = (meal: FoodLog | SavedMeal) => 'name' in meal ? meal.name : meal.items.map((item) => item.name).join(', ');

function MealDialog({ title, children, onClose, busy }: { title: string; children: ReactNode; onClose: () => void; busy: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return <dialog className="plan-confirm meal-tools-dialog" ref={dialog} aria-labelledby={heading}
    onCancel={(e) => { e.preventDefault(); if (!busy) onClose(); }}>
    <h2 id={heading}>{title}</h2>{children}
  </dialog>;
}

export function inferDayCompleteness(day: DiaryDay | undefined, logged: FoodLog[], targetCalories = 2000): DiaryDay['status'] {
  if (day && (day.status === 'complete' || day.status === 'partial')) return day.status;
  const totalCalories = logged.reduce((sum, entry) => sum + entry.totals.calories, 0);
  if (logged.length >= 2 || (targetCalories > 0 && totalCalories >= 0.6 * targetCalories)) return 'complete';
  return day?.status ?? 'unsure';
}

export function DiaryStatus({ day, lang, logged, targetCalories = 2000, onRefresh, compact = false }: {
  day: DiaryDay; lang: Language; logged: FoodLog[]; targetCalories?: number; onRefresh: () => Promise<void>; compact?: boolean;
}) {
  const id = lang === 'id';
  const [editing, setEditing] = useState(false);
  const effectiveStatus = inferDayCompleteness(day, logged, targetCalories);
  const [value, setValue] = useState<DiaryDay>({ ...day, status: effectiveStatus });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const coverageStatus = statusText[lang][effectiveStatus] +
    (day.skipped.length > 0 ? ` · ${day.skipped.length} ${id ? 'dilewati' : 'skipped'}` : '');

  async function save() {
    setBusy(true);
    setError('');
    try {
      await api.saveDiaryDay(value);
      await onRefresh();
      setEditing(false);
    } catch { setError(id ? 'Status belum tersimpan. Coba lagi.' : 'Could not save status. Try again.'); }
    finally { setBusy(false); }
  }

  const trigger = compact ? (
    <button
      className="diary-status-inline"
      type="button"
      onClick={() => { setValue({ ...day, status: effectiveStatus }); setError(''); setEditing(true); }}
      aria-label={`${coverageStatus} · ${id ? 'Ubah kelengkapan catatan' : 'Edit diary coverage'}`}
    >
      {coverageStatus}
    </button>
  ) : (
    <>
      <div>
        <strong>{id ? 'Kelengkapan hari' : 'Day status'} · {statusText[lang][effectiveStatus]}</strong>
        {day.skipped.length > 0 && (
          <p className="muted">
            {`${id ? 'Dilewati' : 'Skipped'} · ${day.skipped.map((slot) => mealLabel(lang, slot)).join(', ')}`}
          </p>
        )}
      </div>
      <button className="btn btn-secondary" type="button" onClick={() => { setValue({ ...day, status: effectiveStatus }); setError(''); setEditing(true); }}>
        {id ? 'Ubah' : 'Edit'}
      </button>
    </>
  );

  return <div className={compact ? undefined : 'diary-status'}>
    {trigger}
    <BottomSheetModal
      open={editing}
      onClose={() => { if (!busy) setEditing(false); }}
      title={id ? 'Kelengkapan catatan' : 'Day coverage'}
      closeLabel={id ? 'Tutup' : 'Close'}
    >
      <div className="meal-tools-form">
        <div className="pref-group">
          <span className="pref-label">{id ? 'Status hari ini' : 'Day status'}</span>
          <div className="choice-chip-grid" role="group" aria-label={id ? 'Status hari ini' : 'Day status'}>
            {statuses.map((status) => (
              <button
                key={status}
                type="button"
                className={`choice-chip${value.status === status ? ' active' : ''}`}
                aria-pressed={value.status === status}
                disabled={busy}
                onClick={() => setValue({ ...value, status })}
              >
                {statusText[lang][status]}
              </button>
            ))}
          </div>
        </div>
        <GroupedSection title={id ? 'Waktu makan yang dilewati' : 'Skipped meals'}>
          {mealTypes.map((slot) => {
            const checked = value.skipped.includes(slot);
            const hasLogged = logged.some((log) => log.mealType === slot) && !checked;
            return (
              <button
                key={slot}
                type="button"
                className="ds-list-row"
                role="checkbox"
                aria-checked={checked}
                disabled={busy || hasLogged}
                onClick={() => setValue({
                  ...value,
                  skipped: checked
                    ? value.skipped.filter((entry) => entry !== slot)
                    : [...value.skipped, slot]
                })}
              >
                <span className="ds-list-row-main">
                  <span className="ds-list-row-title">{mealLabel(lang, slot)}</span>
                </span>
                <span
                  aria-hidden="true"
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: 999,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    border: checked ? '1px solid var(--brand-orange)' : '1px solid var(--control-border)',
                    background: checked ? 'var(--brand-orange)' : 'var(--surface-muted)',
                    color: 'var(--on-brand)'
                  }}
                >
                  {checked && <Check size={13} strokeWidth={3} />}
                </span>
              </button>
            );
          })}
        </GroupedSection>
      </div>
      {error && <p role="alert" className="error-banner">{error}</p>}
      <div className="meal-tools-actions">
        <Button variant="primary" disabled={busy} onClick={() => void save()}>
          {busy ? (id ? 'Menyimpan…' : 'Saving…') : (id ? 'Simpan' : 'Save')}
        </Button>
        <Button variant="secondary" disabled={busy} onClick={() => setEditing(false)}>
          {id ? 'Batal' : 'Cancel'}
        </Button>
      </div>
    </BottomSheetModal>
  </div>;
}

export function PinMeal({ log, lang, onPinned }: { log: FoodLog; lang: Language; onPinned: () => void }) {
  const id = lang === 'id';
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(mealTitle(log).slice(0, 100));
  const [vendor, setVendor] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ error: boolean; text: string }>();

  async function save() {
    setBusy(true);
    try {
      await api.pinMeal(log.id, name, vendor);
      setResult({ error: false, text: id ? 'Tersimpan di favorit.' : 'Saved to favorites.' });
      onPinned();
    } catch { setResult({ error: true, text: id ? 'Favorit belum tersimpan.' : 'Could not save the favorite.' }); }
    finally { setBusy(false); }
  }

  return <div className="meal-tools-disclosure">
    <button
      type="button"
      className="disclosure-btn"
      aria-expanded={open}
      onClick={() => setOpen((v) => !v)}
    >
      <span>{id ? 'Simpan ke favorit' : 'Save to favorites'}</span>
      <ChevronDown size={16} className={open ? 'is-open' : ''} aria-hidden="true" />
    </button>
    {open && <div className="meal-tools-form">
      <label>{id ? 'Nama pesanan' : 'Meal name'}<input className="input" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} /></label>
      <label>{id ? 'Penjual (opsional)' : 'Vendor (optional)'}<input className="input" value={vendor} maxLength={100} onChange={(e) => setVendor(e.target.value)} /></label>
      <button className="btn btn-primary" type="button" disabled={!name.trim() || busy || result?.error === false}
        onClick={() => void save()}>{id ? 'Simpan favorit' : 'Save favorite'}</button>
      {result && <p role={result.error ? 'alert' : 'status'}>{result.text}</p>}
    </div>}
  </div>;
}

export function RepeatMeals({ lang, dateKey, todayKey, refreshKey, onRefresh }: {
  lang: Language; dateKey: string; todayKey: string; refreshKey: string; onRefresh: () => Promise<void>;
}) {
  const id = lang === 'id';
  const previousDate = formatShortDate(shiftDateKey(dateKey, -1), lang);
  const [choices, setChoices] = useState<MealChoices>();
  const [reload, setReload] = useState(0);
  const [dialog, setDialog] = useState<'all' | 'manage'>();
  const [undo, setUndo] = useState<{ log: FoodLog; title: string }>();
  const [editing, setEditing] = useState<SavedMeal>();
  const [editPortionsOpen, setEditPortionsOpen] = useState(false);
  const [replaceFavoriteTotal, setReplaceFavoriteTotal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setChoices(undefined);
    void api.getMealChoices(dateKey, controller.signal).then((result) => {
      if (!controller.signal.aborted) setChoices(result);
    }).catch(() => {
      if (!controller.signal.aborted) setError(id ? 'Pilihan catat ulang belum bisa dimuat.' : 'Could not load repeat options.');
    });
    return () => controller.abort();
  }, [dateKey, refreshKey, reload, id]);

  async function logNow(meal: FoodLog | SavedMeal) {
    if (busy) return;
    const request: RepeatMealRequest = {
      source: { id: meal.id, kind: 'name' in meal ? 'saved' : 'log' },
      dateKey,
      requestId: crypto.randomUUID(),
      mealType: meal.mealType
    };
    setBusy(true);
    setError('');
    setDialog(undefined);
    try {
      const logged = await api.repeatMeal(request);
      setUndo({ log: logged, title: mealTitle(meal) });
      await onRefresh();
    } catch {
      setError(id ? 'Makanan belum tercatat. Coba lagi.' : 'Could not log the meal. Try again.');
    } finally {
      setBusy(false);
    }
  }

  async function undoRepeat() {
    if (!undo || busy) return;
    setBusy(true);
    setError('');
    try {
      await api.deleteFoodLog(undo.log.id);
      setUndo(undefined);
      await onRefresh();
    } catch { setError(id ? 'Belum bisa mengurungkan catatan.' : 'Could not undo the entry.'); }
    finally { setBusy(false); }
  }

  async function saveFavorite(components?: ComponentSelection) {
    if (!editing) return;
    setBusy(true);
    setError('');
    try {
      await api.editSavedMeal(editing.id, {
        name: editing.name,
        vendor: editing.vendor,
        mealType: editing.mealType,
        expectedUpdatedAt: editing.updatedAt,
        components,
        ...(components && replaceFavoriteTotal && { replaceManualTotals: true })
      });
      setEditing(undefined);
      setEditPortionsOpen(false);
      setReload((value) => value + 1);
    } catch { setError(id ? 'Favorit belum tersimpan.' : 'Could not save favorite.'); }
    finally { setBusy(false); }
  }

  async function deleteFavorite(idToDelete: string) {
    setBusy(true);
    setError('');
    try {
      await api.deleteSavedMeal(idToDelete);
      setEditing(undefined);
      setEditPortionsOpen(false);
      setReload((value) => value + 1);
    } catch { setError(id ? 'Favorit belum terhapus.' : 'Could not delete favorite.'); }
    finally { setBusy(false); }
  }

  const close = () => { setDialog(undefined); setEditing(undefined); setEditPortionsOpen(false); setError(''); };
  const library = choices && repeatMealChoices(choices);
  const groups = library && [
    { label: id ? 'Favorit' : 'Favorites', meals: library.saved },
    { label: dateKey === todayKey ? (id ? 'Kemarin' : 'Yesterday') : previousDate, meals: library.yesterday },
    { label: id ? 'Terbaru' : 'Recent', meals: library.recent }
  ];

  function choice(meal: FoodLog | SavedMeal, inLibrary = false) {
    const title = mealTitle(meal);
    const portion = meal.items.length === 1 ? foodPortionLabel(meal.items[0], lang, 'multiplier' in meal ? meal.multiplier : 1) : '';
    const vendor = 'vendor' in meal && meal.vendor;
    const detail = [inLibrary && mealLabel(lang, meal.mealType), vendor, portion, `${meal.totals.calories} ${id ? 'kkal' : 'kcal'}`].filter(Boolean).join(' · ');
    return <button type="button" className="repeat-choice" key={meal.id} title={title}
      disabled={busy} onClick={() => void logNow(meal)}>
      <span className="repeat-choice-name">{title}</span><small>{detail}</small>
    </button>;
  }

  return <div className="repeat-meals">
    {Boolean(library?.shortcuts.length) && <div className="repeat-shortcuts">
      <div className="repeat-shortcuts-heading">
        <h3>{id ? 'Catat cepat (1 ketuk)' : '1-tap repeat'}</h3>
        <button type="button" className="context-action" disabled={busy}
          onClick={() => { setError(''); setDialog('all'); }}>{id ? 'Semua makanan' : 'All meals'}</button>
      </div>
      <div className="repeat-choice-list">{library?.shortcuts.map((meal) => choice(meal))}</div>
    </div>}
    {undo && <div className="kalre-toast" role="status">
      <span>{id ? `Tercatat · ${undo.title}` : `Logged · ${undo.title}`}</span>
      <div className="meal-tools-actions">
        <button className="btn btn-secondary" type="button" disabled={busy} onClick={() => void undoRepeat()}>
          {id ? 'Urungkan' : 'Undo'}
        </button>
        <button className="btn btn-ghost" type="button" disabled={busy} onClick={() => setUndo(undefined)} aria-label={id ? 'Tutup' : 'Dismiss'}>
          {id ? 'Tutup' : 'Dismiss'}
        </button>
      </div>
    </div>}
    {error && !dialog && <p role="alert" className="error-banner">{error}</p>}
    {dialog && <MealDialog title={dialog === 'all' ? (id ? 'Semua makanan' : 'All meals') :
      (id ? 'Kelola favorit' : 'Manage favorites')} onClose={close} busy={busy}>
      {dialog === 'all' && groups?.map(({ label, meals }) => meals.length > 0 && <section key={label} className="repeat-library-group">
        <div className="repeat-shortcuts-heading">
          <h3>{label}</h3>
          {meals === library?.saved && <button type="button" className="context-action"
            onClick={() => setDialog('manage')}>{id ? 'Kelola favorit' : 'Manage favorites'}</button>}
        </div>
        <div className="repeat-choice-list">{meals.map((meal) => choice(meal, true))}</div>
      </section>)}
      {dialog === 'manage' && !editing && <div className="meal-tools-actions">
        {choices?.saved.map((meal) => <button className="btn btn-secondary" type="button" key={meal.id}
          onClick={() => { setError(''); setReplaceFavoriteTotal(false); setEditPortionsOpen(false); setEditing(meal); }}>{meal.name}</button>)}
      </div>}
      {editing && <>
        <div className="meal-tools-form">
          <label>{id ? 'Nama pesanan' : 'Meal name'}<input className="input" value={editing.name} maxLength={100} disabled={busy}
            onChange={(e) => setEditing({ ...editing, name: e.target.value })} /></label>
          <label>{id ? 'Penjual (opsional)' : 'Vendor (optional)'}<input className="input" value={editing.vendor} maxLength={100}
            disabled={busy} onChange={(e) => setEditing({ ...editing, vendor: e.target.value })} /></label>
          <div className="pref-group">
            <span className="pref-label">{id ? 'Waktu makan' : 'Meal type'}</span>
            <div className="choice-chip-grid" role="group" aria-label={id ? 'Waktu makan' : 'Meal type'}>
              {mealTypes.map((type) => (
                <button
                  key={type}
                  type="button"
                  className={`choice-chip${editing.mealType === type ? ' active' : ''}`}
                  aria-pressed={editing.mealType === type}
                  disabled={busy}
                  onClick={() => setEditing({ ...editing, mealType: type })}
                >
                  {mealLabel(lang, type)}
                </button>
              ))}
            </div>
          </div>
          <div className="meal-tools-actions">
            <button className="btn btn-primary" type="button" disabled={busy || !editing.name.trim()}
              onClick={() => void saveFavorite()}>{id ? 'Simpan detail' : 'Save details'}</button>
            <button className="btn btn-danger-outline" type="button" disabled={busy}
              onClick={() => void deleteFavorite(editing.id)}>{id ? 'Hapus favorit' : 'Delete favorite'}</button>
          </div>
        </div>
        <div className="meal-tools-disclosure">
          <button type="button" className="disclosure-btn" aria-expanded={editPortionsOpen}
            onClick={() => setEditPortionsOpen((v) => !v)}>
            <span>{id ? 'Ubah porsi favorit' : 'Edit favorite portions'}</span>
            <ChevronDown size={16} className={editPortionsOpen ? 'is-open' : ''} aria-hidden="true" />
          </button>
          {editPortionsOpen && (
            <>
              {editing.nutritionOverride && <label className="terms-check">
                <input type="checkbox" checked={replaceFavoriteTotal} disabled={busy}
                  onChange={(event) => setReplaceFavoriteTotal(event.target.checked)} />
                {id ? 'Ganti total manual saat menghitung ulang.' : 'Replace manual total when recalculating.'}
              </label>}
              {(!editing.nutritionOverride || replaceFavoriteTotal) && <ComponentEditor key={editing.id} lang={lang}
                items={editing.items} totals={editing.nutritionOverride?.originalTotals ?? editing.totals}
                onSave={saveFavorite} onCancel={() => setEditing(undefined)} />}
            </>
          )}
        </div>
      </>}
      {error && <p role="alert" className="error-banner">{error}</p>}
      <button className="btn btn-secondary" type="button" disabled={busy} onClick={close}>{uiText[lang].closeDialog}</button>
    </MealDialog>}
  </div>;
}
