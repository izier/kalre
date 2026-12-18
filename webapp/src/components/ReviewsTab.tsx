import { useState } from 'react';
import { AlertTriangle, ArrowRight, Check } from 'lucide-react';
import { api, type DashboardPayload } from '../api/client';
import { coachingText, signedWeight } from '../i18n/coaching';
import { uiText, type Language } from '../i18n/translations';
import { apiErrorMessage } from '../i18n/apiFeedback';
import { formatDateRange } from '../utils/dateFormat';
import { formatNumber } from '../utils/numberFormat';
import { CoachingReview } from './CoachingReview';

interface Props {
  data: DashboardPayload;
  lang: Language;
  onRefresh: () => Promise<void>;
  onSettings: () => void;
  onToday: () => void;
}

function stripLeadingEmojis(text: string): string {
  return text.replace(/^[\s✅🎯🚀💡🔥📊🏃✨]+/u, '').trim();
}

export function ReviewsTab({ data, lang, onRefresh, onSettings, onToday }: Props) {
  const txt = uiText[lang];
  const coach = coachingText[lang];
  const id = lang === 'id';
  const energyUnit = id ? 'kkal' : 'kcal';
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');
  const [applying, setApplying] = useState(false);
  const [dismissed, setDismissed] = useState('');
  const [notice, setNotice] = useState('');
  const proposal = data.targetSuggestion;
  const proposalKey = proposal ? `${proposal.currentCalories}:${proposal.proposedCalories}:${proposal.weeklyChangeKg}` : '';

  const reviewTarget = async (action: 'apply' | 'keep') => {
    if (!proposal) return;
    setApplying(true);
    setError('');
    setNotice('');
    try {
      await api.reviewTargetSuggestion(proposal, action);
      setDismissed(proposalKey);
      setNotice(action === 'apply' ? coach.targetApplied : coach.targetKept);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : coach.tryAgain);
      await onRefresh();
    } finally {
      setApplying(false);
    }
  };

  const handleGenerate = async () => {
    setGenerating(true);
    setError('');
    try {
      await api.generateWeeklyReview(true);
      await onRefresh();
    } catch (err) {
      setError(apiErrorMessage(err, lang, 'WEEKLY_REVIEW_FAILED'));
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div>
      <CoachingReview data={data} lang={lang} onSettings={onSettings} onToday={onToday} />
      {error && <div role="alert" className="error-banner">{error}</div>}
      {notice && <p role="status" className="card">{notice}</p>}
      {proposal && dismissed !== proposalKey && (
        <section className="card" aria-label={coach.reviewTarget}>
          <h2 className="card-title">{coach.reviewTarget}</h2>
          <p>
            <strong>{formatNumber(proposal.currentCalories, lang)} → {formatNumber(proposal.proposedCalories, lang)} {energyUnit}</strong>
            {' · '}
            {signedWeight(proposal.weeklyChangeKg, lang)} kg
          </p>
          <p className="muted">{coach.targetReason}</p>
          <div className="coaching-controls">
            <button type="button" className="btn btn-primary" disabled={applying} onClick={() => void reviewTarget('apply')}>{coach.apply}</button>
            <button type="button" className="btn btn-secondary" disabled={applying} onClick={() => void reviewTarget('keep')}>{coach.keep}</button>
          </div>
        </section>
      )}

      <div className="review-toolbar">
        <h2 className="dashboard-section-title">{id ? 'Ulasan mingguan' : 'Weekly reviews'}</h2>
        <button
          type="button"
          className="btn btn-primary"
          disabled={generating}
          onClick={() => void handleGenerate()}
        >
          {generating ? '…' : txt.generateReview}
        </button>
      </div>

      {data.reviews.length === 0 ? (
        <div className="card">
          <p className="muted">{txt.noReviews}</p>
        </div>
      ) : (
        data.reviews.map((rev) => {
          const highlights = rev.highlights.map(stripLeadingEmojis).filter(Boolean);
          const improvements = rev.improvements.map(stripLeadingEmojis).filter(Boolean);
          const focus = stripLeadingEmojis(rev.nextWeekFocus);
          return (
            <article key={rev.id} className="card review-card">
              <div className="card-title">
                <span>{formatDateRange(rev.weekStart, rev.weekEnd, lang)}</span>
              </div>

              {rev.isStale && (
                <div style={{ marginBottom: 8 }}>
                  <span className="stale-badge">
                    <AlertTriangle size={12} aria-hidden="true" /> {txt.expiredBadge}
                  </span>
                </div>
              )}

              <p className="muted review-meta">
                {id
                  ? `Dicatat ${formatNumber(rev.stats.daysLogged, lang)}/7 hari · ${formatNumber(rev.coverage?.complete ?? 0, lang)}/7 hari lengkap`
                  : `Logged ${formatNumber(rev.stats.daysLogged, lang)}/7 days · ${formatNumber(rev.coverage?.complete ?? 0, lang)}/7 days complete`}
              </p>
              <div className="muted review-meta">
                {rev.stats.daysLogged > 0 ? (
                  <span>
                    {formatNumber(rev.stats.avgCalories, lang)} {energyUnit} · {id ? 'Rata-rata harian' : 'Daily average'}
                  </span>
                ) : (
                  <span>{id ? 'Belum ada catatan makan minggu ini' : 'No meals recorded this week'}</span>
                )}
                {(rev.stats.workoutSessions ?? 0) > 0 && (
                  <span>
                    {' · '}
                    {id ? `${formatNumber(rev.stats.workoutSessions ?? 0, lang)} sesi olahraga (-${formatNumber(rev.stats.totalCaloriesBurned ?? 0, lang)} kkal)` : `${formatNumber(rev.stats.workoutSessions ?? 0, lang)} workouts (-${formatNumber(rev.stats.totalCaloriesBurned ?? 0, lang)} kcal)`}
                  </span>
                )}
                {rev.stats.weightTrend?.weeklyChangeKg != null && (
                  <span> · {coach.weeklyChange} {signedWeight(rev.stats.weightTrend.weeklyChangeKg, lang)} kg</span>
                )}
              </div>

              <p className="review-summary">{rev.summary}</p>

              {(highlights.length > 0 || improvements.length > 0) && (
                <ul className="review-points">
                  {highlights.map((h, i) => (
                    <li key={`h-${i}`}><Check size={14} aria-hidden="true" /> <span>{h}</span></li>
                  ))}
                  {improvements.map((imp, i) => (
                    <li key={`imp-${i}`}><ArrowRight size={14} aria-hidden="true" /> <span>{imp}</span></li>
                  ))}
                </ul>
              )}

              {focus && (
                <div className="review-focus">
                  <strong>{id ? 'Fokus minggu depan:' : 'Next week:'}</strong> <span>{focus}</span>
                </div>
              )}
            </article>
          );
        })
      )}
    </div>
  );
}
