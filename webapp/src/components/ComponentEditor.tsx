import { useState } from 'react';
import { api, type ComponentSelection, type FoodItem, type MacroTotals } from '../api/client';
import { componentTotals, foodPortionLabel, parseMeasuredPortion, portionGrams, scaleComponent, type ComponentEdit } from '../../../backend/src/services/foodComponents';
import type { Language } from '../i18n/translations';
import { formatNumber } from '../utils/numberFormat';
import { FoodEvidenceLabel } from './FoodEvidence';
import { isReferenceItem } from '../../../backend/src/services/foodEvidence';

interface Props {
  lang: Language;
  items: FoodItem[];
  totals: Pick<MacroTotals, 'calories' | 'proteinG'>;
  revision?: number;
  onSave: (selection: ComponentSelection) => Promise<void>;
  onCancel: () => void;
}

type Row = { key: number; edit: ComponentEdit; item: FoodItem };
const quickFactors = [0.5, 1, 1.5, 2] as const;

function GramInput({ grams, baseGrams, unit, busy, label, onFactor }: {
  grams: number; baseGrams: number; unit: 'g' | 'ml'; busy: boolean; label: string; onFactor: (factor: number) => void;
}) {
  const [draft, setDraft] = useState(String(grams));
  return <label className="component-grams">
    <input className="input" type="number" step="any" min={baseGrams * .05} max={baseGrams * 5}
      aria-label={label} value={draft} disabled={busy}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        const factor = Number(draft) / baseGrams;
        if (!Number.isFinite(factor) || factor < .05 || factor > 5) { setDraft(String(grams)); return; }
        onFactor(Math.abs(factor - 1) < 1e-8 ? 1 : factor);
      }}
      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } }} />
    {unit}
  </label>;
}

export function ComponentEditor({ lang, items, totals, revision = 0, onSave, onCancel }: Props) {
  const id = lang === 'id';
  const kcalUnit = id ? 'kkal' : 'kcal';
  const initial = (): Row[] => items.map((item, index) => ({ key: index, edit: { kind: 'existing', index, factor: 1 }, item }));
  const [rows, setRows] = useState(initial);
  const [nextKey, setNextKey] = useState(items.length);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState<'reference' | 'manual'>();
  const [matches, setMatches] = useState<{ name: string; source: 'TKPI' | 'USDA' | 'Kalre' }[]>();
  const [name, setName] = useState('');
  const [portion, setPortion] = useState('');
  const [grams, setGrams] = useState('100');
  const [nutrition, setNutrition] = useState({ calories: '', proteinG: '', carbsG: '', fatG: '' });
  const format = (value: number) => formatNumber(value, lang);
  const preview = componentTotals(rows.map(({ item, edit }) => scaleComponent(item, edit.factor)));
  const unchanged = rows.length === items.length && rows.every(({ edit }, index) =>
    edit.kind === 'existing' && edit.index === index && edit.factor === 1);

  function append(edit: ComponentEdit, item: FoodItem) {
    setRows((current) => [...current, { key: nextKey, edit, item }]);
    setNextKey(nextKey + 1);
    setName('');
    setPortion('');
    setNutrition({ calories: '', proteinG: '', carbsG: '', fatG: '' });
    setAdding(undefined);
  }

  async function addItem() {
    setError('');
    if (adding === 'manual') {
      if (!name.trim() || !portion.trim() || Object.values(nutrition).some((value) => !value.trim() ||
        !Number.isFinite(Number(value)) || Number(value) < 0 || Number(value) > 2000)) {
        setError(id ? 'Isi nama, porsi, kalori, dan semua makro.' : 'Enter a name, serving, calories, and each macro.');
        return;
      }
      const item = { name, portion, calories: Number(nutrition.calories), proteinG: Number(nutrition.proteinG),
        carbsG: Number(nutrition.carbsG), fatG: Number(nutrition.fatG) };
      append({ kind: 'manual', item, factor: 1 }, { ...item, evidence: { kind: 'manual' } });
      return;
    }
    const weight = Number(grams);
    if (!name.trim() || !Number.isFinite(weight) || weight < 1 || weight > 2000) {
      setError(id ? 'Masukkan nama makanan dan berat 1–2.000 g.' : 'Enter a food name and a weight of 1–2,000 g.');
      return;
    }
    setBusy(true);
    try {
      const { item } = await api.referenceMealComponent(name, weight);
      if (item) append({ kind: 'reference', query: name, grams: weight, factor: 1 }, item);
      else setError(id ? 'Referensi belum ada. Coba nasi putih, telur rebus, atau isi manual.' :
        'No reference found. Try cooked white rice, hard-boiled egg, or enter nutrition manually.');
    } catch {
      setError(id ? 'Referensi belum bisa dimuat.' : 'Could not load the reference.');
    } finally { setBusy(false); }
  }

  async function findReferences() {
    setBusy(true);
    setError('');
    try {
      const result = await api.searchMealComponents(name);
      setMatches(result.matches);
    } catch { setError(id ? 'Referensi belum bisa dimuat.' : 'Could not load the references.'); }
    finally { setBusy(false); }
  }

  async function save() {
    setBusy(true);
    setError('');
    try { await onSave({ revision, edits: rows.map(({ edit }) => edit) }); }
    catch (err) { setError(err instanceof Error ? err.message : id ? 'Perubahan belum tersimpan.' : 'Could not save the changes.'); }
    finally { setBusy(false); }
  }

  return <section className="component-editor" aria-label={id ? 'Ubah komponen makanan' : 'Edit meal components'}>
    {items.some((item) => item.portionUnverified) && <p className="muted">{id
      ? 'Tambahkan bahan dengan takaran yang diketahui lalu hapus bahan lama jika porsi belum pasti.'
      : 'To correct an unverified portion, add the ingredient with a known amount and remove the old one.'}</p>}
    {items.length === 1 && !isReferenceItem(items[0]) && <p className="muted">{id
      ? 'Catatan ini memiliki satu komponen. Tambahkan rincian sendiri lalu hapus komponen awal jika perlu.'
      : 'This entry has one component. Add your own breakdown and remove the original component if needed.'}</p>}
    {rows.map(({ key, item, edit }) => {
      const scaled = scaleComponent(item, edit.factor);
      const baseGrams = portionGrams(item) ?? 0;
      const measuredUnit = parseMeasuredPortion(item.portionBasis?.portion ?? item.portion)?.unit ?? 'g';
      const scaledGrams = Number((portionGrams(scaled) ?? 0).toFixed(2));
      const setFactor = (factor: number) => setRows((current) =>
        current.map((row) => row.key === key ? { ...row, edit: { ...row.edit, factor } } : row));
      return <div className="component-row" key={key}>
        <div><strong>{item.name}</strong><span>{foodPortionLabel(scaled, lang)} · {format(Math.round(scaled.calories))} {kcalUnit} · {format(scaled.proteinG)} g protein</span>
          <FoodEvidenceLabel item={item} lang={lang} /></div>
        <div className="meal-tools-actions">
          <div className="choice-chip-grid" role="group" aria-label={(id ? 'Porsi ' : 'Serving for ') + item.name}>
            {quickFactors.map((factor) => (
              <button
                key={factor}
                type="button"
                className={`choice-chip${Math.abs(edit.factor - factor) < 0.01 ? ' active' : ''}`}
                aria-pressed={Math.abs(edit.factor - factor) < 0.01}
                disabled={busy}
                onClick={() => setFactor(factor)}
              >
                {factor === 0.5 ? '½×' : `${format(factor)}×`}
              </button>
            ))}
          </div>
          {baseGrams > 0 && scaledGrams > 0 && <GramInput key={`${scaledGrams}:${edit.factor}`} grams={scaledGrams}
            baseGrams={baseGrams} unit={measuredUnit} busy={busy}
            label={`${item.name} (${measuredUnit === 'ml' ? 'ml' : id ? 'gram' : 'grams'})`} onFactor={setFactor} />}
          <button type="button" className="btn btn-secondary" disabled={busy} aria-label={(id ? 'Hapus ' : 'Remove ') + item.name}
            onClick={() => setRows((current) => current.filter((row) => row.key !== key))}>{id ? 'Hapus' : 'Remove'}</button>
        </div>
      </div>;
    })}
    <div className="meal-tools-actions">
      <button type="button" className="btn btn-secondary" disabled={busy || rows.length >= 30}
        onClick={() => setAdding(adding ? undefined : 'reference')}>{id ? 'Tambah bahan' : 'Add ingredient'}</button>
      <button type="button" className="btn btn-secondary" disabled={busy || unchanged}
        onClick={() => { setRows(initial()); setError(''); }}>{id ? 'Pulihkan awal' : 'Reset edits'}</button>
    </div>
    {adding && <div className="meal-tools-form">
      <div className="pref-group">
        <span className="pref-label">{id ? 'Sumber nilai' : 'Nutrition source'}</span>
        <div className="choice-chip-grid" role="group" aria-label={id ? 'Sumber nilai' : 'Nutrition source'}>
          <button type="button" className={`choice-chip${adding === 'reference' ? ' active' : ''}`}
            aria-pressed={adding === 'reference'} disabled={busy} onClick={() => setAdding('reference')}>
            TKPI / USDA / Kalre
          </button>
          <button type="button" className={`choice-chip${adding === 'manual' ? ' active' : ''}`}
            aria-pressed={adding === 'manual'} disabled={busy} onClick={() => setAdding('manual')}>
            {id ? 'Isi manual' : 'Manual entry'}
          </button>
        </div>
      </div>
      <label>{id ? 'Nama bahan' : 'Ingredient name'}<input className="input" maxLength={120} value={name}
        disabled={busy} onChange={(e) => { setName(e.target.value); setMatches(undefined); }} /></label>
      {adding === 'reference' ? <>
        <button type="button" className="btn btn-secondary" disabled={busy}
          onClick={() => void findReferences()}>{id ? 'Cari pangan acuan' : 'Find a reference food'}</button>
        {matches && <div className="meal-tools-actions" aria-live="polite">
          {!matches.length && <span>{id ? 'Pangan acuan tidak ditemukan.' : 'No reference food found.'}</span>}
          {matches.map((match) => <button type="button" className="btn btn-secondary" key={match.name}
            onClick={() => { setName(match.name); setMatches(undefined); }}>{match.name} · {match.source}</button>)}
        </div>}
        <label>{id ? 'Berat bagian yang dimakan (g)' : 'Edible weight (g)'}<input className="input" type="number" min={1} max={2000}
          value={grams} disabled={busy} onChange={(e) => setGrams(e.target.value)} /></label>
      </> : <>
        <label>{id ? 'Deskripsi porsi' : 'Serving description'}<input className="input" value={portion}
          maxLength={80} disabled={busy} onChange={(e) => setPortion(e.target.value)} /></label>
        {([['calories', kcalUnit], ['proteinG', 'Protein (g)'],
          ['carbsG', id ? 'Karbohidrat (g)' : 'Carbs (g)'], ['fatG', id ? 'Lemak (g)' : 'Fat (g)']] as const)
          .map(([key, label]) => <label key={key}>{label}<input className="input" type="number" min={0} step="any"
            value={nutrition[key]} disabled={busy} onChange={(e) => setNutrition({ ...nutrition, [key]: e.target.value })} /></label>)}
      </>}
      <button className="btn btn-secondary" type="button" disabled={busy || rows.length >= 30}
        onClick={() => void addItem()}>{id ? 'Tambah ke porsi' : 'Add to serving'}</button>
    </div>}
    <p aria-live="polite">{id ? 'Sebelum' : 'Before'} · {format(totals.calories)} {kcalUnit} · {format(totals.proteinG)} g protein<br />
      <strong>{id ? 'Setelah' : 'After'} · {format(unchanged ? totals.calories : preview.calories)} {kcalUnit} · {format(unchanged ? totals.proteinG : preview.proteinG)} g protein</strong></p>
    {error && <p className="error-banner" role="alert">{error}</p>}
    <div className="meal-tools-actions">
      <button type="button" className="btn btn-primary" disabled={busy || !rows.length || unchanged}
        onClick={() => void save()}>{id ? 'Simpan porsi' : 'Save portions'}</button>
      <button type="button" className="btn btn-secondary" disabled={busy} onClick={onCancel}>{id ? 'Batal' : 'Cancel'}</button>
    </div>
  </section>;
}
