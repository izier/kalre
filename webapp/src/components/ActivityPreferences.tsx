import { useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle, Check } from 'lucide-react';
import { api, type ActivityPreferenceKind, type ActivityPreferences as Preferences } from '../api/client';
import type { Language } from '../i18n/translations';

const kinds: Array<[ActivityPreferenceKind, string, string]> = [
  ['walking', 'Jalan kaki', 'Walking'],
  ['running', 'Lari', 'Running'],
  ['cycling', 'Bersepeda', 'Cycling'],
  ['strength', 'Latihan kekuatan', 'Strength'],
  ['mobility', 'Peregangan / yoga', 'Stretching / yoga'],
  ['swimming', 'Berenang', 'Swimming']
];

const defaults: Preferences = {
  preferred: [],
  approved: [],
  restrictions: '',
  noEquipment: false,
  poolAccess: false,
  lowImpact: false,
  maxMinutes: null,
  maxIntensity: 'high'
};

export function hasIncompleteActivityRestrictions(value?: Preferences): boolean {
  if (!value?.restrictions?.trim()) return false;
  return !value.approved.length || !value.maxMinutes || value.maxIntensity === 'high';
}

export function ActivityPreferences({
  value,
  lang,
  disabled,
  editing,
  onEdit,
  onRefresh
}: {
  value?: Preferences;
  lang: Language;
  disabled: boolean;
  editing: boolean;
  onEdit: (editing: boolean) => void;
  onRefresh: () => Promise<void>;
}) {
  const id = lang === 'id';
  const [draft, setDraft] = useState<Preferences>(value ?? defaults);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (editing) setDraft(value ?? defaults);
  }, [editing, value]);

  const titles = (entries: ActivityPreferenceKind[]) =>
    kinds.filter(([key]) => entries.includes(key)).map((entry) => entry[id ? 1 : 2]).join(', ');

  const toggle = (field: 'preferred' | 'approved', key: ActivityPreferenceKind) =>
    setDraft((prev) => ({
      ...prev,
      [field]: prev[field].includes(key) ? prev[field].filter((item) => item !== key) : [...prev[field], key]
    }));

  const handleRestrictionsChange = (nextText: string) => {
    setDraft((prev) => {
      const hadText = Boolean(prev.restrictions.trim());
      const hasText = Boolean(nextText.trim());
      if (!hadText && hasText) {
        return {
          ...prev,
          restrictions: nextText,
          approved: prev.approved.length ? prev.approved : ['walking', 'mobility'],
          maxMinutes: prev.maxMinutes ?? 30,
          maxIntensity: prev.maxIntensity === 'high' ? 'moderate' : prev.maxIntensity
        };
      }
      return { ...prev, restrictions: nextText };
    });
  };

  const applySafeDefaults = () => {
    setDraft((prev) => ({
      ...prev,
      approved: prev.approved.length ? prev.approved : ['walking', 'mobility'],
      maxMinutes: prev.maxMinutes ?? 30,
      maxIntensity: prev.maxIntensity === 'high' ? 'moderate' : prev.maxIntensity
    }));
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const cleanedRestrictions = draft.restrictions.trim();
    if (cleanedRestrictions && (!draft.approved.length || !draft.maxMinutes || draft.maxIntensity === 'high')) {
      setError(
        id
          ? 'Lengkapi aktivitas yang disetujui, batas durasi (menit), dan pilih intensitas Rendah atau Sedang.'
          : 'Select at least one cleared activity, enter max minutes, and choose Low or Moderate intensity.'
      );
      return;
    }
    setSaving(true);
    setError('');
    try {
      await api.setActivityPreferences({ ...draft, restrictions: cleanedRestrictions });
      await onRefresh();
      onEdit(false);
    } catch {
      setError(id ? 'Preferensi belum tersimpan. Coba lagi.' : 'Could not save your preferences. Try again.');
    } finally {
      setSaving(false);
    }
  };

  const chipGroup = (field: 'preferred' | 'approved') => (
    <div className="choice-chip-grid">
      {kinds.map(([key, labelId, labelEn]) => {
        const active = draft[field].includes(key);
        return (
          <button
            key={key}
            type="button"
            className={`choice-chip${active ? ' active' : ''}`}
            aria-pressed={active}
            onClick={() => toggle(field, key)}
          >
            {active && <Check size={14} aria-hidden="true" />}
            <span>{id ? labelId : labelEn}</span>
          </button>
        );
      })}
    </div>
  );

  const incomplete = hasIncompleteActivityRestrictions(value);
  const draftRestricted = Boolean(draft.restrictions.trim());

  return (
    <section className="card activity-preferences" aria-labelledby="activity-preferences-title">
      <div className="dashboard-card-heading">
        <h2 className="dashboard-section-title" id="activity-preferences-title">
          {id ? 'Preferensi aktivitas' : 'Activity preferences'}
        </h2>
        {!editing && (
          <button
            type="button"
            className="btn btn-secondary"
            disabled={disabled}
            onClick={() => {
              setDraft(value ?? defaults);
              setError('');
              onEdit(true);
            }}
          >
            {id ? 'Ubah' : 'Edit'}
          </button>
        )}
      </div>

      {editing ? (
        <form onSubmit={(event) => void save(event)}>
          <fieldset className="activity-preference-fields" disabled={saving || disabled}>
            <div className="pref-group">
              <span className="pref-label">{id ? 'Aktivitas yang disukai' : 'Activities you enjoy'}</span>
              {chipGroup('preferred')}
            </div>

            <div className="pref-group">
              <span className="pref-label">{id ? 'Fasilitas & gaya gerak' : 'Equipment & impact'}</span>
              <div className="choice-chip-grid">
                <button
                  type="button"
                  className={`choice-chip${draft.noEquipment ? ' active' : ''}`}
                  aria-pressed={draft.noEquipment}
                  onClick={() => setDraft({ ...draft, noEquipment: !draft.noEquipment })}
                >
                  {draft.noEquipment && <Check size={14} aria-hidden="true" />}
                  <span>{id ? 'Tanpa alat' : 'No equipment'}</span>
                </button>
                <button
                  type="button"
                  className={`choice-chip${draft.poolAccess ? ' active' : ''}`}
                  aria-pressed={draft.poolAccess}
                  onClick={() => setDraft({ ...draft, poolAccess: !draft.poolAccess })}
                >
                  {draft.poolAccess && <Check size={14} aria-hidden="true" />}
                  <span>{id ? 'Punya akses kolam' : 'Pool access'}</span>
                </button>
                <button
                  type="button"
                  className={`choice-chip${draft.lowImpact ? ' active' : ''}`}
                  aria-pressed={draft.lowImpact}
                  onClick={() => setDraft({ ...draft, lowImpact: !draft.lowImpact })}
                >
                  {draft.lowImpact && <Check size={14} aria-hidden="true" />}
                  <span>{id ? 'Benturan rendah' : 'Low impact'}</span>
                </button>
              </div>
            </div>

            <label className="pref-group">
              <span className="pref-label">{id ? 'Catatan batasan kesehatan atau gerak (opsional)' : 'Health or movement restrictions (optional)'}</span>
              <textarea
                className="input"
                value={draft.restrictions}
                maxLength={500}
                rows={2}
                placeholder={id ? 'Misalnya asma atau kaki mudah lelah' : 'For example asthma or leg weakness'}
                onChange={(e) => handleRestrictionsChange(e.target.value)}
              />
            </label>

            {draftRestricted && (
              <div className="restricted-callout">
                <div className="restricted-callout-head">
                  <strong>{id ? 'Aktivitas yang disetujui tenaga kesehatanmu' : 'Activities cleared by your clinician'}</strong>
                  <button type="button" className="pill-btn" onClick={applySafeDefaults}>
                    {id ? 'Isi aman otomatis' : 'Fill safe defaults'}
                  </button>
                </div>
                <p className="muted">
                  {id
                    ? 'Saat ada catatan batasan, pilih minimal 1 aktivitas aman, isi batas durasi, dan gunakan intensitas Rendah atau Sedang.'
                    : 'With restrictions noted, pick at least 1 safe activity, set a duration cap, and use Low or Moderate intensity.'}
                </p>
                {chipGroup('approved')}
              </div>
            )}

            <div className="activity-limits">
              <label>
                {id ? 'Maks. menit / hari aktif' : 'Max minutes / active day'}
                {draftRestricted && ' *'}
                <input
                  className="input"
                  type="number"
                  min={5}
                  max={120}
                  required={draftRestricted}
                  placeholder={draftRestricted ? '30' : (id ? 'Opsional' : 'Optional')}
                  value={draft.maxMinutes ?? ''}
                  onChange={(e) => setDraft({ ...draft, maxMinutes: e.target.value ? Number(e.target.value) : null })}
                />
              </label>
              <div className="pref-group">
                <span className="pref-label">
                  {id ? 'Intensitas maksimum' : 'Maximum intensity'}
                  {draftRestricted && ' *'}
                </span>
                <div className="choice-chip-grid" role="radiogroup" aria-label={id ? 'Intensitas maksimum' : 'Maximum intensity'}>
                  {([
                    ['low', id ? 'Rendah' : 'Low'],
                    ['moderate', id ? 'Sedang' : 'Moderate'],
                    ...(!draftRestricted ? [['high', id ? 'Tinggi' : 'High']] as const : [])
                  ] as Array<[Preferences['maxIntensity'], string]>).map(([opt, label]) => (
                    <button
                      key={opt}
                      type="button"
                      role="radio"
                      aria-checked={draft.maxIntensity === opt}
                      className={`choice-chip${draft.maxIntensity === opt ? ' active' : ''}`}
                      onClick={() => setDraft({ ...draft, maxIntensity: opt })}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {error && <p className="error-banner" role="alert">{error}</p>}
            <div className="quick-form">
              <button className="btn btn-primary" type="submit">
                {saving ? '…' : id ? 'Simpan preferensi' : 'Save preferences'}
              </button>
              <button className="btn btn-secondary" type="button" onClick={() => onEdit(false)}>
                {id ? 'Batal' : 'Cancel'}
              </button>
            </div>
          </fieldset>
        </form>
      ) : (
        <div className="pref-summary">
          <p className="muted">
            {value?.preferred.length
              ? titles(value.preferred)
              : id
                ? 'Sesuaikan olahraga dengan aktivitas, alat, dan kemampuanmu.'
                : 'Set preferred activities, available equipment, and movement limits.'}
          </p>
          {value?.restrictions && (
            <div className="pref-tags">
              <span className="meal-badge">{value.restrictions}</span>
              {value.maxMinutes && <span className="meal-badge">≤ {value.maxMinutes} {id ? 'mnt' : 'min'}</span>}
              {value.maxIntensity !== 'high' && (
                <span className="meal-badge">
                  {id ? 'Maks. ' : 'Max '}
                  {value.maxIntensity === 'low' ? (id ? 'Rendah' : 'Low') : (id ? 'Sedang' : 'Moderate')}
                </span>
              )}
            </div>
          )}
          {incomplete && (
            <div className="inline-warn-callout" role="status">
              <AlertTriangle size={16} aria-hidden="true" />
              <div>
                <p>
                  {id
                    ? 'Agar rencana aktivitas bisa dibuat untuk batasanmu, pilih aktivitas aman, durasi maks, dan intensitas Rendah/Sedang.'
                    : 'To generate a plan with your restrictions, pick cleared activities, a duration cap, and Low/Moderate intensity.'}
                </p>
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ marginTop: 8 }}
                  onClick={() => {
                    setDraft({
                      ...(value ?? defaults),
                      approved: value?.approved.length ? value.approved : ['walking', 'mobility'],
                      maxMinutes: value?.maxMinutes ?? 30,
                      maxIntensity: value?.maxIntensity === 'high' ? 'moderate' : (value?.maxIntensity ?? 'moderate')
                    });
                    setError('');
                    onEdit(true);
                  }}
                >
                  {id ? 'Lengkapi batas aktivitas' : 'Complete activity limits'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
