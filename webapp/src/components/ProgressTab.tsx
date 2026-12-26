import { useEffect, useState, type FormEvent } from 'react';
import { Check, ChevronRight, Scale } from 'lucide-react';
import { projectGoalTimeline } from '../../../backend/src/services/nutrition';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipProps
} from 'recharts';
import { api, type DashboardPayload, type HistoryPayload } from '../api/client';
import { coachingText, signedWeight } from '../i18n/coaching';
import { dashboardText } from '../i18n/dashboard';
import { uiText, type Language } from '../i18n/translations';
import { countLabel } from '../i18n/labels';
import { formatDateRange, formatDisplayDate, formatShortDate } from '../utils/dateFormat';
import { formatNumber } from '../utils/numberFormat';
import { ReviewsTab } from './ReviewsTab';
import { PageHeader, SegmentedControl } from './ui';

export type ProgressSection = 'trends' | 'reviews';

interface Props {
  data: DashboardPayload;
  lang: Language;
  days: 7 | 30;
  section?: ProgressSection;
  onSectionChange?: (section: ProgressSection) => void;
  onChangeDays: (days: 7 | 30) => void;
  onJumpToDate: (dateKey: string) => void;
  onRefresh: () => Promise<void>;
  onSettings?: () => void;
  onToday?: () => void;
}

const axisStyle = { fontSize: 11, fill: 'var(--muted)' };

function EnergyTooltip({ active, label, payload, lang, target }: TooltipProps<number, string> & {
  lang: Language;
  target: number;
}) {
  if (!active || !payload?.length || typeof label !== 'string') return null;
  const labels = dashboardText[lang];
  const display = (value?: number) => value == null ? labels.noEntry : `${formatNumber(value, lang)} ${lang === 'id' ? 'kkal' : 'kcal'}`;
  return (
    <div className="chart-tooltip" role="status">
      <strong>{formatDisplayDate(label, lang)}</strong>
      <dl>
        {payload.map(({ name, value, dataKey, color }) => (
          <div key={String(dataKey)}>
            <dt><i className="chart-marker" style={{ background: color }} />{name}</dt>
            <dd>{display(value)}</dd>
          </div>
        ))}
        <div>
          <dt><i className="chart-marker chart-marker-target" />{labels.calorieGoal}</dt>
          <dd>{display(target)}</dd>
        </div>
      </dl>
    </div>
  );
}

export function ProgressTab({
  data,
  lang,
  days,
  section,
  onSectionChange,
  onChangeDays,
  onJumpToDate,
  onRefresh,
  onSettings,
  onToday
}: Props) {
  const kcalUnit = lang === 'id' ? 'kkal' : 'kcal';
  const txt = uiText[lang];
  const coach = coachingText[lang];
  const labels = dashboardText[lang];
  const number = (value: number) => formatNumber(value, lang);
  const [localSection, setLocalSection] = useState<ProgressSection>(section ?? 'trends');
  const activeSection = section ?? localSection;
  const selectSection = (next: ProgressSection) => {
    setLocalSection(next);
    onSectionChange?.(next);
  };
  const [weightInput, setWeightInput] = useState('');
  const [savingWeight, setSavingWeight] = useState(false);
  const [weightError, setWeightError] = useState(false);
  const [history, setHistory] = useState<HistoryPayload | null>(null);
  const [historyError, setHistoryError] = useState(false);
  const tooltipTrigger = window.matchMedia('(pointer: coarse)').matches ? 'click' : 'hover';

  useEffect(() => {
    let current = true;
    api
      .getHistory()
      .then((result) => {
        if (current) {
          setHistory(result);
          setHistoryError(false);
        }
      })
      .catch(() => { if (current) setHistoryError(true); });
    return () => { current = false; };
  }, [data.todaySignature, data.selectedDateSignature]);

  const loggedMealDays = data.series.filter((day) => day.mealsCount > 0);
  const avgCalories = loggedMealDays.length > 0
    ? Math.round(loggedMealDays.reduce((sum, day) => sum + day.calories, 0) / loggedMealDays.length)
    : null;
  const targetCalories = data.user.targets?.calories ?? 2000;
  const energyData = data.series.map((day) => ({
    dateKey: day.dateKey,
    intake: day.mealsCount > 0 ? day.calories : null,
    activity: day.activeMinutes > 0 || day.caloriesBurned > 0 ? day.caloriesBurned : null
  }));
  const hasEnergy = energyData.some((day) => day.intake !== null || day.activity !== null);
  const energyPeak = Math.max(targetCalories, ...energyData.map((day) => Math.max(day.intake ?? 0, day.activity ?? 0)));
  const energyStep = Math.max(500, Math.ceil(energyPeak / 2500) * 500);
  const energyTicks = Array.from({ length: Math.ceil(energyPeak / energyStep) + 1 }, (_, index) => index * energyStep);
  const dateInterval = days === 7 ? 2 : 7;
  const energyDates = energyData.filter((_, index) => (energyData.length - 1 - index) % dateInterval === 0);
  const macroData = [
    { name: txt.protein, value: data.todayTotals.proteinG * 4, color: 'protein' },
    { name: txt.carbs, value: data.todayTotals.carbsG * 4, color: 'carbs' },
    { name: txt.fat, value: data.todayTotals.fatG * 9, color: 'fat' }
  ];
  const macroEnergy = macroData.reduce((sum, macro) => sum + macro.value, 0);
  const weights = data.weights.map((weight) => ({ ...weight, date: Date.parse(`${weight.dateKey}T00:00:00Z`) }));
  const hasWeightAverage = weights.some(({ averageKg }) => averageKg !== null);
  const goalProjection = projectGoalTimeline({
    currentKg: data.weightTrend.averageKg ?? data.user.weightKg,
    targetWeightKg: data.user.targetWeightKg,
    targets: data.user.targets,
    goal: data.user.goal,
    todayKey: data.todayKey,
    lang
  });
  const formatWeightDate = (value: number) => formatShortDate(new Date(value).toISOString().slice(0, 10), lang);

  const handleSaveWeight = async (e: FormEvent) => {
    e.preventDefault();
    const w = Number(weightInput.replace(',', '.'));
    if (!Number.isFinite(w) || w < 30 || w > 300) return;
    setWeightError(false);
    setSavingWeight(true);
    try {
      await api.logWeight(w);
      setWeightInput('');
      await onRefresh();
    } catch {
      setWeightError(true);
    } finally {
      setSavingWeight(false);
    }
  };

  const historyDays = (() => {
    if (!history) return [];
    const map = new Map<
      string,
      { dateKey: string; meals: number; intake: number; workouts: number; burned: number }
    >();
    for (const f of history.foodLogs) {
      const cur = map.get(f.dateKey) ?? {
        dateKey: f.dateKey,
        meals: 0,
        intake: 0,
        workouts: 0,
        burned: 0
      };
      cur.meals += 1;
      cur.intake += f.totals.calories;
      map.set(f.dateKey, cur);
    }
    for (const a of history.activityLogs) {
      const cur = map.get(a.dateKey) ?? {
        dateKey: a.dateKey,
        meals: 0,
        intake: 0,
        workouts: 0,
        burned: 0
      };
      cur.workouts += 1;
      cur.burned += a.caloriesBurned;
      map.set(a.dateKey, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.dateKey.localeCompare(a.dateKey));
  })();

  return (
    <div className="dashboard-page">
      <PageHeader
        title={txt.tabProgress}
        subtitle={activeSection === 'reviews' ? txt.tabReviews : undefined}
        actions={
          <SegmentedControl
            size="sm"
            ariaLabel={txt.tabProgress}
            value={activeSection}
            onChange={selectSection}
            options={[
              { value: 'trends', label: lang === 'id' ? 'Tren' : 'Trends' },
              { value: 'reviews', label: txt.tabReviews }
            ]}
          />
        }
      />

      {activeSection === 'reviews' ? (
        <ReviewsTab
          data={data}
          lang={lang}
          onRefresh={onRefresh}
          onSettings={onSettings ?? (() => {})}
          onToday={onToday ?? (() => onJumpToDate(data.todayKey))}
        />
      ) : (
        <>

      <section className="card calorie-chart" aria-labelledby="calorie-chart-title">
        <div className="dashboard-card-heading">
          <div>
            <h2 className="dashboard-section-title" id="calorie-chart-title">{labels.calories}</h2>
            {energyData.length > 0 && <p className="section-meta">
              {formatDateRange(energyData[0].dateKey, energyData[energyData.length - 1].dateKey, lang)}
            </p>}
          </div>
          <div className="segmented chart-range">
            {([7, 30] as const).map((range) => (
              <button type="button" key={range} className={days === range ? 'active' : ''}
                aria-pressed={days === range} onClick={() => onChangeDays(range)}>
                {countLabel(range, 'day', lang)}
              </button>
            ))}
          </div>
        </div>

        <div className="chart-metrics">
          <div>
            <span>{lang === 'id' ? 'Rata-rata per hari dengan catatan makan' : 'Average per day with food logged'}</span>
            <strong>{avgCalories === null ? '—' : <>{number(avgCalories)} <small>{kcalUnit}</small></>}</strong>
          </div>
          <div>
            <span>{lang === 'id' ? 'Hari dengan catatan makan' : 'Days with food logged'}</span>
            <strong>{number(loggedMealDays.length)} / {countLabel(data.series.length, 'day', lang)}</strong>
          </div>
        </div>

        {hasEnergy ? (
          <>
            <ul className="chart-key">
              <li><i className="chart-marker chart-marker-intake" />{labels.intake}</li>
              <li><i className="chart-marker chart-marker-activity" />{labels.activityBurn}</li>
              <li><i className="chart-marker chart-marker-target" />{labels.calorieGoal}</li>
            </ul>
            <div className="chart-unit">{kcalUnit}</div>
            <div className="chart-plot">
              <ResponsiveContainer>
                <BarChart data={energyData} accessibilityLayer
                  margin={{ top: 7, right: 5, bottom: 0, left: 0 }} barGap={2} maxBarSize={21}>
                  <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
                  <XAxis dataKey="dateKey" tickFormatter={(date: string) => formatShortDate(date, lang)}
                    ticks={energyDates.map(({ dateKey }) => dateKey)} axisLine={false} tickLine={false}
                    tick={axisStyle} minTickGap={10} tickMargin={9} />
                  <YAxis domain={[0, energyTicks[energyTicks.length - 1]]} ticks={energyTicks}
                    width={46} axisLine={false} tickLine={false} tick={axisStyle} tickMargin={8}
                    tickFormatter={number} />
                  <Tooltip trigger={tooltipTrigger} filterNull={false} isAnimationActive={false} cursor={{ fill: 'var(--primary-soft)' }}
                    content={<EnergyTooltip lang={lang} target={targetCalories} />} />
                  <ReferenceLine y={targetCalories} stroke="var(--chart-target)" strokeDasharray="4 4" strokeWidth={1.5} />
                  <Bar dataKey="intake" name={labels.intake} fill="var(--chart-intake)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                  <Bar dataKey="activity" name={labels.activityBurn} fill="var(--chart-activity)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </>
        ) : (
          <p className="chart-empty">{labels.noEnergy}</p>
        )}
      </section>

      {goalProjection && (
        <section className="card goal-projection-card" aria-labelledby="goal-projection-title">
          <div className="proj-head">
            <div>
              <h2 className="dashboard-section-title" id="goal-projection-title">
                {lang === 'id' ? 'Proyeksi target' : 'Goal projection'}
              </h2>
              <p className="proj-stat">
                {number(goalProjection.currentKg)} → {number(goalProjection.targetKg)} kg
              </p>
            </div>
            <span className="meal-badge">
              {lang === 'id'
                ? `±${goalProjection.rangeWeeks[0]}–${goalProjection.rangeWeeks[1]} minggu · ${formatDisplayDate(goalProjection.estimatedDateKey, lang)}`
                : `~${goalProjection.rangeWeeks[0]}–${goalProjection.rangeWeeks[1]} weeks · ${formatDisplayDate(goalProjection.estimatedDateKey, lang)}`}
            </span>
          </div>
          <ul className="proj-milestones">
            {goalProjection.milestones.map((line) => (
              <li key={line}><Check size={14} aria-hidden="true" /> <span>{line}</span></li>
            ))}
          </ul>
          <p className="section-meta">
            {lang === 'id'
              ? 'Estimasi edukatif berdasarkan selisih target kalori harianmu (EER-2023); hasil aktual dapat bervariasi.'
              : 'Educational estimate based on your daily calorie target (EER-2023); individual results vary.'}
          </p>
        </section>
      )}

      <div className="progress-columns">
        <section className="card weight-card" aria-labelledby="weight-chart-title">
          <div className="dashboard-card-heading">
            <h2 className="dashboard-section-title" id="weight-chart-title"><Scale size={17} aria-hidden="true" /> {txt.weightTrend}</h2>
          </div>
          <div className="weight-trend-summary">
            {data.weightTrend.averageKg === null ? <p className="muted">{coach.needWeights}</p> : (
              <p><span className="muted">{coach.average}</span> <strong>{number(data.weightTrend.averageKg)} kg</strong></p>
            )}
            {data.weightTrend.weeklyChangeKg !== null && (
              <p><span className="muted">{coach.weeklyChange}</span> <strong>{signedWeight(data.weightTrend.weeklyChangeKg, lang)} kg</strong></p>
            )}
          </div>
          {weights.length === 0 ? (
            <p className="chart-empty">{txt.noWeightData}</p>
          ) : (
            <>
              <ul className="chart-key">
                <li><i className="chart-marker chart-marker-intake" />{coach.weighIns}</li>
                {hasWeightAverage && <li><i className="chart-marker chart-marker-activity" />{coach.average}</li>}
              </ul>
              <div className="chart-unit">kg</div>
              <div className="chart-plot chart-plot-weight">
                <ResponsiveContainer>
                  <LineChart data={weights} accessibilityLayer margin={{ top: 8, right: 14, left: 0, bottom: 0 }}>
                    <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
                    <XAxis dataKey="date" type="number" domain={['dataMin', 'dataMax']}
                      axisLine={false} tickLine={false} tick={axisStyle} tickMargin={8} tickCount={4}
                      tickFormatter={formatWeightDate} />
                    <YAxis domain={['auto', 'auto']} width={42} tickCount={4} axisLine={false} tickLine={false}
                      tick={axisStyle} tickMargin={8} tickFormatter={number} />
                    <Tooltip
                      trigger={tooltipTrigger}
                      labelFormatter={(value: number) => formatWeightDate(value)}
                      formatter={(value: number) => number(value) + ' kg'}
                      contentStyle={{ background: 'var(--surface)', borderColor: 'var(--chart-grid)', borderRadius: 12, color: 'var(--text)', fontSize: 12 }}
                      itemStyle={{ color: 'var(--text)' }}
                    />
                    <Line type="linear" dataKey="weightKg" name={coach.weighIns} stroke="var(--chart-intake)"
                      strokeWidth={2} dot={{ r: 3, fill: 'var(--surface)', strokeWidth: 2 }} isAnimationActive={false} />
                    {hasWeightAverage && <Line type="linear" dataKey="averageKg" name={coach.average}
                      stroke="var(--chart-activity)" strokeWidth={2} dot={{ r: 2 }} isAnimationActive={false} />}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </>
          )}
          <form className="quick-form weight-form" onSubmit={handleSaveWeight}>
            <input className="input" type="number" min="30" max="300" step="0.1" required
              aria-label={labels.weightEntry} value={weightInput} onChange={(e) => setWeightInput(e.target.value)}
              placeholder={txt.logWeightPlaceholder} />
            <button className="btn btn-primary" type="submit" disabled={savingWeight}>
              {savingWeight ? '…' : txt.saveWeight}
            </button>
          </form>
          {weightError && <p className="error-banner" role="alert">{coach.tryAgain}</p>}
        </section>

        <section className="card macro-share" aria-labelledby="macro-share-title">
          <h2 className="dashboard-section-title" id="macro-share-title">{labels.macroShare}</h2>
          {macroEnergy > 0 ? (
            <>
              <p className="section-meta">{labels.shareOfEnergy}</p>
              <div className="macro-composition" aria-hidden="true">
                {macroData.map((macro) => (
                  <div key={macro.color} className={'macro-' + macro.color} style={{ flexBasis: (100 * macro.value / macroEnergy) + '%' }} />
                ))}
              </div>
              <dl className="macro-key">
                {macroData.map((macro) => (
                  <div key={macro.color} className={'macro-' + macro.color}>
                    <dt><i className="chart-marker" />{macro.name}</dt>
                    <dd>{number(100 * macro.value / macroEnergy)}%</dd>
                  </div>
                ))}
              </dl>
            </>
          ) : <p className="chart-empty">{txt.noMeals}</p>}
        </section>
      </div>

      <section className="card history-card" aria-labelledby="history-title">
        <h2 className="dashboard-section-title" id="history-title">{txt.historyTitle}</h2>
        {historyError && <p className="section-meta" role="status">{labels.historyUnavailable}</p>}
        {historyDays.length === 0 ? (
          !historyError && <p className="section-meta">{history ? labels.noHistory : txt.loading}</p>
        ) : (
          <ul className="history-list">
            {historyDays.slice(0, 15).map((day) => (
              <li key={day.dateKey}>
                <button type="button" className="history-row" onClick={() => onJumpToDate(day.dateKey)}>
                  <span>
                    <strong>{formatDisplayDate(day.dateKey, lang, data.todayKey)}</strong>
                    <small>{day.meals} {lang === 'en' && day.meals === 1 ? 'meal' : labels.mealCount} · {day.workouts} {lang === 'en' && day.workouts === 1 ? 'activity' : labels.activityCount}</small>
                  </span>
                  <span className="history-intake">
                    {day.meals > 0 && <span>{number(day.intake)} {kcalUnit}</span>}
                    {day.workouts > 0 && <small>{labels.activityBurn} · {number(day.burned)} {kcalUnit}</small>}
                  </span>
                  <ChevronRight size={17} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
        </>
      )}
    </div>
  );
}
