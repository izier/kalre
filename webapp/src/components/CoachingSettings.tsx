import { useEffect, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { api, type CoachingSettingsChange } from '../api/client';
import type { Language } from '../i18n/translations';
import { memoryTopics, type CoachingSettingsView, type MemoryTopic } from '../../../backend/src/types/personalCoaching';
import { FoodBudgetPanel } from './FoodBudgetPanel';

const topicLabels: Record<Language, Record<MemoryTopic, string>> = {
  id: {
    dislikes: 'Makanan kurang disukai',
    lunches: 'Makan siang langganan',
    equipment: 'Alat masak',
    schedule: 'Jadwal makan',
    budget: 'Preferensi harga',
    habits: 'Kebiasaan baik',
    logging: 'Kendala catat'
  },
  en: {
    dislikes: 'Disliked foods',
    lunches: 'Usual lunches',
    equipment: 'Cooking equipment',
    schedule: 'Meal schedule',
    budget: 'Budget preferences',
    habits: 'Helpful habits',
    logging: 'Logging difficulties'
  }
};

type Reminder = CoachingSettingsView['reminder'];

export function CoachingSettings({ lang, onChange, privacyOnly = false }: {
  lang: Language; onChange?: () => Promise<void>; privacyOnly?: boolean;
}) {
  const id = lang === 'id';
  const [settings, setSettings] = useState<CoachingSettingsView>();
  const [reminder, setReminder] = useState<Reminder>();
  const [topic, setTopic] = useState<MemoryTopic>('dislikes');
  const [note, setNote] = useState('');
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setError(false);
    api.getCoachingSettings(controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      setSettings(result);
      setReminder(result.reminder);
      setNote(result.coaching.memories.dislikes ?? '');
    }).catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [attempt]);

  const change = async (update: CoachingSettingsChange) => {
    setBusy(true);
    setError(false);
    setSaved(false);
    try {
      const result = await api.updateCoachingSettings(update);
      setSettings(result);
      if (update.kind === 'reminder') setReminder(result.reminder);
      if (update.kind === 'memory' || update.kind === 'memory-consent') setNote(result.coaching.memories[topic] ?? '');
      setSaved(true);
      if (update.kind === 'goal' || update.kind === 'challenge') await onChange?.();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  if (!settings || !reminder) {
    return (
      <section className="card" role="status">
        {error ? (
          <button type="button" className="btn" onClick={() => setAttempt((value) => value + 1)}>
            {id ? 'Gagal memuat. Coba lagi' : 'Could not load. Try again'}
          </button>
        ) : (
          id ? 'Memuat pengaturan…' : 'Loading settings…'
        )}
      </section>
    );
  }

  const { coaching } = settings;
  const weekdays = Array.from({ length: 7 }, (_, day) =>
    new Intl.DateTimeFormat(id ? 'id-ID' : 'en', { weekday: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(2026, 0, 4 + day)))
  );

  return (
    <div className="coach-settings">
      {error && <p className="error-banner" role="alert">{id ? 'Perubahan belum tersimpan. Coba lagi.' : 'Could not save the change. Try again.'}</p>}
      {saved && <p role="status" className="coach-status">{id ? 'Pengaturan tersimpan.' : 'Settings saved.'}</p>}

      {!privacyOnly && <FoodBudgetPanel lang={lang} />}

      {!privacyOnly && (
        <section className="card">
          <h2>{id ? 'Kebiasaan mencatat' : 'Logging habits'}</h2>
          <div className="coach-fields">
            <div>
              <span className="field-label">{id ? 'Target hari mencatat per minggu' : 'Weekly logging days'}</span>
              <div className="choice-chip-grid" role="group" aria-label={id ? 'Target hari mencatat per minggu' : 'Weekly logging days'}>
                <button
                  type="button"
                  className={`choice-chip${coaching.weeklyGoal === null ? ' active' : ''}`}
                  aria-pressed={coaching.weeklyGoal === null}
                  disabled={busy}
                  onClick={() => void change({ kind: 'goal', days: null })}
                >
                  {id ? 'Tanpa target' : 'None'}
                </button>
                {[1, 2, 3, 4, 5, 6, 7].map((days) => (
                  <button
                    key={days}
                    type="button"
                    className={`choice-chip${coaching.weeklyGoal === days ? ' active' : ''}`}
                    aria-pressed={coaching.weeklyGoal === days}
                    disabled={busy}
                    onClick={() => void change({ kind: 'goal', days })}
                  >
                    {days}
                  </button>
                ))}
              </div>
            </div>

            <label className="kalre-toggle-row">
              <span>
                <strong>{id ? 'Tantangan tinjauan mingguan' : 'Weekly check-in challenge'}</strong>
                <small className="muted">{id ? 'Periksa kelengkapan 1 hari catatan tiap minggu.' : 'Review one diary day each week.'}</small>
              </span>
              <input
                type="checkbox"
                className="kalre-switch"
                checked={!!coaching.challengeStarted}
                disabled={busy}
                onChange={(event) => void change({ kind: 'challenge', enabled: event.target.checked })}
              />
            </label>
          </div>
        </section>
      )}

      <section className="card">
        <h2>{id ? 'Pengingat mingguan' : 'Weekly review reminder'}</h2>
        {!reminder.telegramReady && (
          <p className="muted">
            {id
              ? 'Aktifkan bot Kalre di Telegram untuk menerima pengingat otomatis.'
              : 'Start the Kalre bot on Telegram to receive scheduled reminders.'}
          </p>
        )}
        {(reminder.telegramReady || settings.reminder.enabled) && (
          <form
            className="coach-fields"
            onSubmit={(event) => {
              event.preventDefault();
              void change({ kind: 'reminder', enabled: reminder.enabled, day: reminder.day, time: reminder.time });
            }}
          >
            <label className="kalre-toggle-row">
              <span>
                <strong>{id ? 'Ingatkan tiap minggu' : 'Remind me each week'}</strong>
                <small className="muted">{reminder.timezone}</small>
              </span>
              <input
                type="checkbox"
                className="kalre-switch"
                checked={reminder.enabled}
                disabled={busy || ((!reminder.telegramReady || privacyOnly) && !settings.reminder.enabled)}
                onChange={(event) => setReminder({ ...reminder, enabled: event.target.checked })}
              />
            </label>

            {reminder.enabled && !privacyOnly && (
              <div className="coach-fields">
                <div>
                  <span className="field-label">{id ? 'Hari' : 'Day'}</span>
                  <div className="choice-chip-grid" role="group" aria-label={id ? 'Hari pengingat' : 'Reminder day'}>
                    {weekdays.map((day, index) => (
                      <button
                        key={day}
                        type="button"
                        className={`choice-chip${reminder.day === index ? ' active' : ''}`}
                        aria-pressed={reminder.day === index}
                        disabled={busy}
                        onClick={() => setReminder({ ...reminder, day: index })}
                      >
                        {day}
                      </button>
                    ))}
                  </div>
                </div>
                <label>
                  <span className="field-label">{id ? 'Waktu' : 'Time'}</span>
                  <input
                    type="time"
                    className="input"
                    required
                    value={reminder.time}
                    disabled={busy}
                    onChange={(event) => setReminder({ ...reminder, time: event.target.value })}
                  />
                </label>
              </div>
            )}

            {(!privacyOnly || settings.reminder.enabled) && (
              <button
                type="submit"
                className="btn btn-primary"
                disabled={busy || (settings.reminder.enabled === reminder.enabled && settings.reminder.time === reminder.time && settings.reminder.day === reminder.day)}
              >
                {id ? 'Simpan pengingat' : 'Save reminder'}
              </button>
            )}
          </form>
        )}
      </section>

      <section className="card">
        <button
          type="button"
          className="btn btn-secondary"
          style={{ width: '100%', justifyContent: 'space-between' }}
          aria-expanded={advancedOpen}
          onClick={() => setAdvancedOpen((prev) => !prev)}
        >
          <span>{id ? 'Lanjutan · Catatan pribadi konsultasi' : 'Advanced · Private consultation notes'}</span>
          <ChevronDown size={16} style={{ transform: advancedOpen ? 'rotate(180deg)' : undefined }} aria-hidden="true" />
        </button>

        {advancedOpen && (
          <div className="coach-fields" style={{ marginTop: 14 }}>
            <p className="muted">
              {id
                ? 'Catatan aktif dipakai untuk menyesuaikan jawaban di Konsultasi. Bisa dihapus kapan saja.'
                : 'Active notes tailor answers in Consult and can be deleted anytime.'}
            </p>
            {!coaching.memoryEnabled ? (
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy}
                onClick={() => void change({ kind: 'memory-consent', enabled: true })}
              >
                {id ? 'Aktifkan catatan pribadi' : 'Enable private notes'}
              </button>
            ) : (
              <fieldset disabled={busy} className="coach-fields">
                <div>
                  <span className="field-label">{id ? 'Topik catatan' : 'Note topic'}</span>
                  <div className="choice-chip-grid" role="group" aria-label={id ? 'Topik catatan' : 'Note topic'}>
                    {memoryTopics.map((key) => (
                      <button
                        key={key}
                        type="button"
                        className={`choice-chip${topic === key ? ' active' : ''}`}
                        aria-pressed={topic === key}
                        onClick={() => {
                          setTopic(key);
                          setNote(coaching.memories[key] ?? '');
                        }}
                      >
                        {topicLabels[lang][key]}{coaching.memories[key] ? ' ·' : ''}
                      </button>
                    ))}
                  </div>
                </div>
                <label>
                  <span className="field-label">{topicLabels[lang][topic]}</span>
                  <textarea
                    className="input"
                    rows={3}
                    maxLength={200}
                    placeholder={id ? 'Tulis catatan singkat…' : 'Write a short note…'}
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                  />
                </label>
                <div className="coaching-controls">
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={!note.trim() || note.trim() === coaching.memories[topic]}
                    onClick={() => void change({ kind: 'memory', topic, note: note.trim() })}
                  >
                    {id ? 'Simpan catatan' : 'Save note'}
                  </button>
                  {coaching.memories[topic] && (
                    <button
                      type="button"
                      className="btn"
                      onClick={() => void change({ kind: 'memory', topic, note: null })}
                    >
                      {id ? 'Hapus catatan ini' : 'Delete note'}
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => void change({ kind: 'memory-consent', enabled: false })}
                >
                  {id ? 'Nonaktifkan dan hapus semua catatan' : 'Turn off and delete all notes'}
                </button>
              </fieldset>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
