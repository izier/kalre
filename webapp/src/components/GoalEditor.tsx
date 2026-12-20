import { useId, useRef, useState, type FormEvent } from 'react';
import { api, ApiError, type DashboardPayload, type Goal, type GoalPace } from '../api/client';
import { goalTargetConflict, goalTargetMessage, parseTargetWeightKg } from '../../../backend/src/services/goalTarget';
import { coachingText } from '../i18n/coaching';
import type { Language } from '../i18n/translations';

export function GoalEditor({ user, lang, onRefresh }: {
  user: DashboardPayload['user'];
  lang: Language;
  onRefresh: () => Promise<void>;
}) {
  const id = lang === 'id';
  const kcalUnit = id ? 'kkal' : 'kcal';
  const txt = coachingText[lang];
  const [editing, setEditing] = useState(false);
  const [goal, setGoal] = useState<Goal>('maintain');
  const [pace, setPace] = useState<GoalPace>('moderate');
  const [weight, setWeight] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [weightError, setWeightError] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const firstGoalBtn = useRef<HTMLButtonElement>(null);
  const errorId = useId();
  if (user.onboardingStep !== 'done') return null;

  const reached = user.goal != null && goalTargetConflict(user.goal, user.targetWeightKg, user.weightKg);
  const maintenanceLabel = id ? 'Pilih jaga berat' : 'Choose maintenance';
  const paceLabels: Record<GoalPace, string> = id
    ? { gentle: 'Santai', moderate: 'Sedang', faster: 'Cepat' }
    : { gentle: 'Gentle', moderate: 'Steady', faster: 'Faster' };
  const paceOptions: Array<[GoalPace, string]> = goal === 'gain'
    ? (id
      ? [['gentle', 'Santai (+3% surplus)'], ['moderate', 'Sedang (+5% surplus)'], ['faster', 'Cepat (+8% surplus)']]
      : [['gentle', 'Gentle (+3% surplus)'], ['moderate', 'Steady (+5% surplus)'], ['faster', 'Faster (+8% surplus)']])
    : (id
      ? [['gentle', 'Santai (−0,25 kg/mgg)'], ['moderate', 'Sedang (−0,5 kg/mgg)'], ['faster', 'Cepat (−0,75 kg/mgg)']]
      : [['gentle', 'Gentle (−0.25 kg/wk)'], ['moderate', 'Steady (−0.5 kg/wk)'], ['faster', 'Faster (−0.75 kg/wk)']]);

  const open = (nextGoal: Goal) => {
    setGoal(nextGoal);
    setPace(user.goalPace ?? 'moderate');
    setWeight(nextGoal !== 'maintain' && user.targetWeightKg != null ? String(user.targetWeightKg) : '');
    setError('');
    setWeightError(false);
    setEditing(true);
    window.requestAnimationFrame(() => firstGoalBtn.current?.focus());
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const target = goal === 'maintain' ? null : parseTargetWeightKg(weight);
    const conflict = (goal !== user.goal || target !== user.targetWeightKg) && goalTargetConflict(goal, target, user.weightKg);
    if (goal !== 'maintain' && (conflict || (weight.trim() && target === null))) {
      setWeightError(true);
      setError(conflict ? goalTargetMessage(goal, lang) :
        id ? 'Masukkan berat target 30–300 kg, misalnya 65,5.' : 'Enter a target between 30 and 300 kg, for example 65.5.');
      field.current?.focus();
      return;
    }
    setSaving(true);
    setError('');
    setWeightError(false);
    try {
      await api.setGoal(goal, target, goal === 'maintain' ? undefined : pace);
      await onRefresh();
      setEditing(false);
    } catch (err) {
      const invalidGoal = err instanceof ApiError && err.code === 'GOAL_TARGET_CONFLICT';
      setWeightError(invalidGoal);
      setError(invalidGoal ? err.message : txt.tryAgain);
    } finally {
      setSaving(false);
    }
  };

  const targets = user.targets;
  return (
    <section className="goal-settings" aria-label={txt.goalLabel}>
      <div className="coaching-heading">
        <strong>
          {user.goal ? txt.goal[user.goal] : txt.goalLabel}
          {user.goal && user.goal !== 'maintain' && user.goalPace && ` · ${paceLabels[user.goalPace]}`}
        </strong>
        {!editing && <button className="btn btn-secondary" type="button" onClick={() => open(user.goal ?? 'maintain')}>{txt.editGoal}</button>}
      </div>
      {targets && targets.tdee > 0 && (
        <p className="muted">{txt.maintenance} {new Intl.NumberFormat(id ? 'id-ID' : 'en-US').format(targets.tdee)} {kcalUnit} · {targets.calories - targets.tdee > 0 ? '+' : ''}{new Intl.NumberFormat(id ? 'id-ID' : 'en-US').format(targets.calories - targets.tdee)} {kcalUnit}
          {user.targetWeightKg != null && <> · {id ? 'Target berat' : 'Target weight'} {new Intl.NumberFormat(id ? 'id-ID' : 'en-US').format(user.targetWeightKg)} kg</>}
        </p>
      )}
      {!editing && reached && <div className="coaching-heading">
        <p>{id ? 'Target berat tercapai.' : 'Target weight reached.'}</p>
        <button className="btn btn-secondary" type="button" onClick={() => open('maintain')}>{maintenanceLabel}</button>
      </div>}
      {editing && (
        <form className="meal-tools-form" style={{ marginTop: 10 }} onSubmit={save}>
          <div className="pref-group">
            <span className="pref-label">{txt.goalLabel}</span>
            <div className="choice-chip-grid" role="radiogroup" aria-label={txt.goalLabel}>
              {(['lose', 'maintain', 'gain'] as const).map((option, index) => (
                <button
                  key={option}
                  ref={index === 0 ? firstGoalBtn : undefined}
                  type="button"
                  role="radio"
                  aria-checked={goal === option}
                  className={`choice-chip${goal === option ? ' active' : ''}`}
                  disabled={saving}
                  onClick={() => {
                    setGoal(option);
                    setWeight(option === user.goal && user.targetWeightKg != null ? String(user.targetWeightKg) : '');
                    setError('');
                    setWeightError(false);
                  }}
                >
                  {txt.goal[option]}
                </button>
              ))}
            </div>
          </div>
          {goal !== 'maintain' && (
            <div className="pref-group">
              <span className="pref-label">{id ? 'Kecepatan progres' : 'Progress pace'}</span>
              <div className="choice-chip-grid" role="radiogroup" aria-label={id ? 'Kecepatan progres' : 'Progress pace'}>
                {paceOptions.map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={pace === value}
                    className={`choice-chip${pace === value ? ' active' : ''}`}
                    disabled={saving}
                    onClick={() => setPace(value)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}
          {goal !== 'maintain' && <label className="goal-target-field">
            {id ? 'Target berat (kg)' : 'Target weight (kg)'}
            <input ref={field} className="input" inputMode="decimal" maxLength={6} aria-invalid={weightError || undefined}
              aria-describedby={weightError ? errorId : undefined} value={weight} disabled={saving} onChange={(event) => {
                setWeight(event.target.value); setWeightError(false); setError('');
              }} />
          </label>}
          {error && <p id={errorId} role="alert" className="error-banner">{error}</p>}
          {weightError && <button className="btn btn-secondary" type="button" onClick={() => open('maintain')}>{maintenanceLabel}</button>}
          <div className="meal-tools-actions">
            <button className="btn btn-primary" disabled={saving} type="submit">{txt.save}</button>
            <button className="btn btn-secondary" disabled={saving} type="button" onClick={() => { setEditing(false); setError(''); }}>{txt.cancel}</button>
          </div>
        </form>
      )}
    </section>
  );
}
