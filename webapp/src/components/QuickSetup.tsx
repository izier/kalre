import { ArrowRight } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { api, ApiError, type Goal, type WebProfileInput } from '../api/client';
import type { Language } from '../i18n/translations';

type QuickSetupPayload =
  | {
      goal: Goal;
      weightKg: number;
      heightCm: number;
      language: Language;
      timezone: string;
    }
  | {
      skipped: true;
      language: Language;
      timezone: string;
    };

function parseDecimalInput(raw: string): number | null {
  const normalized = raw.trim().replace(',', '.');
  if (!normalized) return null;
  const num = Number(normalized);
  return Number.isFinite(num) ? num : null;
}

export function QuickSetup({
  lang,
  onSaved,
  onFullSetup
}: {
  lang: Language;
  onSaved: () => Promise<void>;
  onFullSetup?: () => void;
}) {
  const id = lang === 'id';
  const [goal, setGoal] = useState<Goal>('lose');
  const [weightInput, setWeightInput] = useState('');
  const [heightInput, setHeightInput] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Jakarta';

  const goals: Array<{ value: Goal; label: string }> = [
    { value: 'lose', label: id ? 'Turunkan berat' : 'Lose weight' },
    { value: 'maintain', label: id ? 'Jaga berat' : 'Maintain weight' },
    { value: 'gain', label: id ? 'Naikkan berat' : 'Gain weight' }
  ];

  const handleApiError = (err: unknown) => {
    if (err instanceof ApiError && err.code === 'DISPOSABLE_EMAIL_NOT_ALLOWED') {
      setError(
        id
          ? 'Email sementara tidak bisa dipakai. Gunakan email pribadi atau kerja yang aktif.'
          : 'Disposable email addresses are not supported. Use a personal or work email.'
      );
      return;
    }
    if (err instanceof ApiError && err.code === 'GOAL_TARGET_CONFLICT') {
      setError(err.message);
      return;
    }
    setError(id ? 'Profil belum tersimpan. Periksa kembali isianmu.' : 'Could not save setup. Check your details and try again.');
  };

  const submitQuick = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const weightKg = parseDecimalInput(weightInput);
    const heightCm = parseDecimalInput(heightInput);
    if (weightKg === null || weightKg < 30 || weightKg > 300) {
      setError(id ? 'Masukkan berat badan 30–300 kg.' : 'Enter a weight between 30 and 300 kg.');
      return;
    }
    if (heightCm === null || heightCm < 100 || heightCm > 240) {
      setError(id ? 'Masukkan tinggi badan 100–240 cm.' : 'Enter a height between 100 and 240 cm.');
      return;
    }
    const payload: QuickSetupPayload = {
      goal,
      weightKg,
      heightCm,
      language: lang,
      timezone
    };
    setPending(true);
    setError('');
    try {
      await api.onboard(payload as unknown as WebProfileInput);
      await onSaved();
    } catch (err) {
      handleApiError(err);
    } finally {
      setPending(false);
    }
  };

  const handleSkip = async () => {
    const payload: QuickSetupPayload = {
      skipped: true,
      language: lang,
      timezone
    };
    setPending(true);
    setError('');
    try {
      await api.onboard(payload as unknown as WebProfileInput);
      await onSaved();
    } catch (err) {
      handleApiError(err);
    } finally {
      setPending(false);
    }
  };

  return (
    <section className="account-card account-card-wide" aria-labelledby="quick-setup-title">
      <h1 id="quick-setup-title">{id ? 'Mulai dalam 3 langkah.' : 'Quick setup in 3 taps.'}</h1>
      <p>
        {id
          ? 'Isi tujuan, berat, dan tinggi untuk target awalmu, atau langsung masuk dengan standar 2.000 kkal.'
          : 'Pick your goal, weight, and height for your starting target, or jump straight in with 2,000 kcal.'}
      </p>

      <form className="account-form" onSubmit={submitQuick} noValidate>
        <fieldset className="profile-choices">
          <legend>{id ? '1. Tujuan' : '1. Goal'}</legend>
          <div role="group" aria-label={id ? 'Tujuan' : 'Goal'} style={{ display: 'grid', gap: 8 }}>
            {goals.map((item) => (
              <button
                key={item.value}
                type="button"
                className={`site-button ${goal === item.value ? 'site-button-dark' : 'site-button-outline'}`}
                aria-pressed={goal === item.value}
                disabled={pending}
                onClick={() => setGoal(item.value)}
                style={{ justifyContent: 'space-between', minHeight: 46 }}
              >
                <span>{item.label}</span>
                {goal === item.value && <span aria-hidden="true">✓</span>}
              </button>
            ))}
          </div>
        </fieldset>

        <div className="profile-form" style={{ display: 'grid', gap: 14 }}>
          <label>
            {id ? '2. Berat (kg)' : '2. Weight (kg)'}
            <input
              name="weightKg"
              type="text"
              inputMode="decimal"
              placeholder={id ? 'Mis: 65' : 'e.g. 65'}
              value={weightInput}
              onChange={(e) => setWeightInput(e.target.value)}
              disabled={pending}
              style={{ fontSize: 16 }}
              required
            />
          </label>
          <label>
            {id ? '3. Tinggi (cm)' : '3. Height (cm)'}
            <input
              name="heightCm"
              type="text"
              inputMode="decimal"
              placeholder={id ? 'Mis: 165' : 'e.g. 165'}
              value={heightInput}
              onChange={(e) => setHeightInput(e.target.value)}
              disabled={pending}
              style={{ fontSize: 16 }}
              required
            />
          </label>
        </div>

        {error && (
          <p className="account-error" role="alert">
            {error}
          </p>
        )}

        <button className="site-button site-button-dark" type="submit" disabled={pending} style={{ minHeight: 48 }}>
          {pending ? (id ? 'Menyimpan...' : 'Saving...') : (id ? 'Mulai catat' : 'Start logging')}
          <ArrowRight size={18} aria-hidden="true" />
        </button>

        <button
          className="site-button site-button-outline"
          type="button"
          disabled={pending}
          onClick={() => void handleSkip()}
          style={{ minHeight: 48 }}
        >
          {id ? 'Lewati dulu · pakai 2.000 kkal / 100 g protein' : 'Skip for now · use 2,000 kcal / 100 g protein'}
        </button>
      </form>

      {onFullSetup && (
        <div className="account-links">
          <button type="button" disabled={pending} onClick={onFullSetup}>
            {id ? 'Atur detail lengkap (usia & aktivitas)' : 'Set full details (age & activity)'}
          </button>
        </div>
      )}
    </section>
  );
}
