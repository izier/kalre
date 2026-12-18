import { useEffect, useState } from 'react';
import { api, ApiError, type DashboardPayload } from '../api/client';
import type { Language } from '../i18n/translations';
import { countLabel } from '../i18n/labels';
import { formatDateRange, formatShortDate, shiftDateKey } from '../utils/dateFormat';
import type { CoachingOverview } from '../../../backend/src/types/personalCoaching';

export function CoachingReview({ data, lang, onSettings, onToday }: {
  data: DashboardPayload; lang: Language; onSettings: () => void; onToday: () => void
}) {
  const id = lang === 'id';
  const [overview, setOverview] = useState<CoachingOverview>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const coaching = data.user.personalCoaching;

  useEffect(() => {
    const controller = new AbortController();
    api.getCoaching(controller.signal).then((result) => {
      if (!controller.signal.aborted) setOverview(result);
    }).catch(() => {
      if (!controller.signal.aborted) setError(id ? 'Tinjauan belum bisa dimuat.' : 'Could not load coaching.');
    });
    return () => controller.abort();
  }, [data, attempt, id]);

  const update = async (run: () => Promise<CoachingOverview>) => {
    setBusy(true);
    setError('');
    try {
      setOverview(await run());
    } catch (err) {
      setError(err instanceof ApiError && err.status === 409
        ? (id ? 'Pilihan berubah. Muat ulang tinjauan.' : 'The available action changed. Reload the review.')
        : (id ? 'Perubahan belum tersimpan.' : 'Could not save the change.'));
    } finally {
      setBusy(false);
    }
  };

  const week = overview?.currentWeek;
  const decision = week?.decision;
  const action = decision?.action ?? week?.action;
  const actionKey = action?.kind === 'save-lunch' ? action.logId : action?.kind;
  const followUp = overview?.followUp;
  const month = overview?.lastMonth;
  return <>
    <section className="card coach-card">
      <div className="dashboard-card-heading">
        <h2>{id ? 'Satu langkah minggu ini' : 'One step this week'}</h2>
        <button className="btn btn-secondary" type="button" onClick={onSettings}>{id ? 'Pengaturan' : 'Settings'}</button>
      </div>
      {error && <p role="alert" className="error-banner">{error} <button type="button" className="btn"
        onClick={() => { setError(''); setAttempt((value) => value + 1); }}>{id ? 'Muat ulang' : 'Reload'}</button></p>}
      {!week && !error && <p role="status">{id ? 'Memuat tinjauan…' : 'Loading coaching…'}</p>}
      {overview?.returning && <p>{id ? 'Selamat datang kembali. Mulai dari satu catatan saat kamu siap.' : 'Welcome back. Start with one entry whenever you’re ready.'}</p>}
      {week && <p className="muted">{id ? 'Minggu kalender' : 'Calendar week'} · {formatDateRange(week.start, week.end, lang)} · {
        id ? `${week.loggedDays}/7 hari dengan catatan makan hingga ${formatShortDate(week.through, lang)}`
          : `Food logged on ${week.loggedDays}/7 days through ${formatShortDate(week.through, lang)}`
      }</p>}
      {week && overview && <p className="muted">{id ? '7 hari terakhir' : 'Rolling 7-day review'} · {
        formatDateRange(shiftDateKey(week.through, -6), week.through, lang)
      } · {id ? `${overview.reviewCoverage.complete}/7 hari ditandai lengkap`
        : `${overview.reviewCoverage.complete}/7 days marked complete`}</p>}
      {week && week.loggedDays < 2 && <p className="muted">{id
        ? 'Catat beberapa kali makan minggu ini supaya pola makanmu mulai terbaca.'
        : 'Log a couple of meals this week so your eating patterns start showing clearly.'}</p>}
      {followUp && <p className="muted">{followUp.kind === 'save-lunch'
        ? (followUp.recorded
          ? (id ? 'Makan siang kemarin sudah tersimpan di favoritmu.' : 'Your go-to lunch is already saved in favorites.')
          : (id ? 'Makan siang ini belum masuk favorit. Kamu bisa menyimpannya di bawah.' : 'That lunch is not in favorites yet. You can save it below.'))
        : (followUp.recorded
          ? (id ? 'Sudah ada catatan makan baru sejak langkah terakhirmu.' : 'You logged a new meal since picking that step.')
          : (id ? 'Belum ada catatan makan baru sejak langkah terakhir.' : 'No new meal logged since your last step.'))}</p>}
      {week && action && actionKey && (decision?.state === 'skipped'
        ? <p role="status">{id ? 'Langkah minggu ini dilewati. Kamu bisa mencoba lagi minggu depan.' : 'Skipped this week. You can try again next week.'}</p>
        : <>
          {!decision && week.repeatLunch && <p>{id
            ? `${week.repeatLunch.label} tercatat untuk makan siang pada ${countLabel(week.repeatLunch.days, 'day', lang)}.`
            : `${week.repeatLunch.label} was recorded for lunch on ${countLabel(week.repeatLunch.days, 'day', lang)}.`}</p>}
          <p>{action.kind === 'save-lunch'
            ? (id ? `Simpan ${action.label} agar mudah dicatat lagi.` : `Save ${action.label} to make it easier to log again.`)
            : (id ? 'Coba catat satu kali makan lagi saat sempat.' : 'Log one more meal when it suits you.')}</p>
          <div className="coaching-controls">
            {!decision ? <button type="button" className="btn btn-primary" disabled={busy} onClick={() =>
              void update(() => api.decideCoachingAction('accepted', actionKey))}>{id ? 'Coba langkah ini' : 'Try this'}</button>
              : action.kind === 'save-lunch'
                ? decision.recorded
                  ? <span role="status">{id ? 'Tersimpan di favorit' : 'Saved to favorites'}</span>
                  : <button type="button" className="btn btn-primary" disabled={busy} onClick={() =>
                    void update(api.saveCoachingLunch)}>{id ? 'Simpan makan siang' : 'Save lunch'}</button>
                : <button type="button" className="btn btn-primary" onClick={onToday}>{id ? 'Buka catatan hari ini' : 'Open today’s diary'}</button>}
            <button type="button" className="btn" disabled={busy}
              onClick={() => void update(() => api.decideCoachingAction('skipped', actionKey))}>{id ? 'Lewati minggu ini' : 'Skip this week'}</button>
          </div>
        </>)}
    </section>
    {overview && month && <section className="card coach-card">
      <h2>{id ? 'Kebiasaan mencatat' : 'Logging habits'}</h2>
      {coaching?.weeklyGoal && <div className="coach-goal">
        <span className="field-label" id="weekly-goal-meter-label">{id ? 'Target mencatat minggu ini' : 'This week’s logging goal'}</span>
        <div
          className="kalre-meter"
          role="progressbar"
          aria-labelledby="weekly-goal-meter-label"
          aria-valuenow={Math.min(overview.currentWeek.loggedDays, coaching.weeklyGoal)}
          aria-valuemin={0}
          aria-valuemax={coaching.weeklyGoal}
        >
          <div
            className="kalre-meter-fill"
            style={{ width: `${Math.min(100, Math.round((overview.currentWeek.loggedDays / coaching.weeklyGoal) * 100))}%` }}
          />
        </div>
        <p>{overview.currentWeek.loggedDays} / {countLabel(coaching.weeklyGoal, 'day', lang)}
          {overview.currentWeek.loggedDays >= coaching.weeklyGoal && (id ? ' · Target tercapai' : ' · Goal reached')}</p>
      </div>}
      {coaching?.challengeStarted && <p>{overview.currentWeek.reviewedDay
        ? (id ? 'Tantangan selesai. Kamu sudah memeriksa satu hari catatan minggu ini.' : 'Challenge complete. You reviewed a diary day this week.')
        : (id ? 'Tantangan opsional. Coba periksa status satu hari catatan.' : 'Optional challenge. Review the status of one diary day.')}</p>}
      {overview.currentMonth.milestone !== null && <p>{id
        ? `Pencapaian bulan ini · Minimal ${countLabel(overview.currentMonth.milestone, 'distinctDate', lang)} dengan catatan makan.`
        : `This month’s milestone · At least ${countLabel(overview.currentMonth.milestone, 'distinctDate', lang)} with food logged.`}
        {' '}{formatDateRange(overview.currentMonth.start, overview.currentMonth.through, lang)}</p>}
      <h3>{id ? 'Rekap bulan lalu' : 'Last month’s recap'}</h3>
      <p className="muted">{formatDateRange(month.start, month.end, lang)}</p>
      <p>{countLabel(month.loggedDays, 'day', lang)} {id ? 'dengan catatan makan' : 'with food logged'} · {countLabel(month.reviewedDays, 'diaryDay', lang)} {id ? 'diperiksa' : 'reviewed'}</p>
    </section>}
  </>;
}
