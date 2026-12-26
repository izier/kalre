import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AlertTriangle, Check, ChevronDown, Info, RefreshCw, X } from 'lucide-react';
import { api, ApiError, type DashboardPayload, type PlannedEntry } from '../api/client';
import { activityCategory, capitalize, countLabel, durationLabel, intensityLabel, mealLabel, nutrientLabel } from '../i18n/labels';
import { AdaptiveMeals, PlanPrepList } from './AdaptiveMeals';
import { formatRupiah } from './MealComparison';
import { uiText, type Language } from '../i18n/translations';
import { apiErrorMessage } from '../i18n/apiFeedback';
import { longWeekday, shiftDateKey, shortWeekday } from '../utils/dateFormat';
import { formatNumber } from '../utils/numberFormat';
import { ActivityPreferences, hasIncompleteActivityRestrictions } from './ActivityPreferences';
import { IconCircleButton, PageHeader, SegmentedControl } from './ui';

interface Props {
  data: DashboardPayload;
  lang: Language;
  selectedDate: string;
  onSelectDate: (date: string) => void;
  onRefresh: () => Promise<void>;
}

const regions = ['ID', 'MY', 'SG', 'TH', 'VN', 'PH', 'IN', 'AU', 'US', 'GB', '001'];
const weekdays = [0, 1, 2, 3, 4, 5, 6];
type PlanPeriod = 'daily' | 'weekly';

function entryMatches(saved: PlannedEntry | undefined, entry: PlannedEntry): boolean {
  return saved?.planId === entry.planId && saved.dayIndex === entry.dayIndex &&
    saved.revision === entry.revision && saved.itemIndex === entry.itemIndex;
}

function previousRestDays(data: DashboardPayload): number[] | null {
  const plan = data.latestActivityPlan;
  if (!plan?.startDateKey || !plan.restDayIndexes) return null;
  const offset = (Date.parse(data.todayKey) - Date.parse(plan.startDateKey)) / 86_400_000;
  return plan.restDayIndexes.map((index) => ((index - offset) % 7 + 7) % 7);
}

export function PlansTab({ data, lang, selectedDate, onSelectDate, onRefresh }: Props) {
  const txt = uiText[lang];
  const id = lang === 'id';
  const energyUnit = id ? 'kkal' : 'kcal';
  const [subTab, setSubTab] = useState<'meal' | 'activity'>('meal');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [mealFailure, setMealFailure] = useState<{ period: PlanPeriod; message: string; processing: boolean }>();
  const failureAlert = useRef<HTMLParagraphElement>(null);
  const activeMealRequest = useRef(false);
  const requests = useRef<Partial<Record<PlanPeriod, string>>>({});
  const [editingPreferences, setEditingPreferences] = useState(false);
  const [editingActivity, setEditingActivity] = useState(false);
  const [replacement, setReplacement] = useState<{ count: number; key: string; action: () => Promise<unknown> } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const infoDialog = useRef<HTMLDialogElement>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [preferences, setPreferences] = useState('');
  const [region, setRegion] = useState('auto');
  const [regionPickerOpen, setRegionPickerOpen] = useState(false);
  const [restDays, setRestDays] = useState<number[] | null>(() => previousRestDays(data));
  const [openMealDays, setOpenMealDays] = useState<Record<string, boolean>>({});
  const [openActDays, setOpenActDays] = useState<Record<string, boolean>>({});
  const mealPlan = data.latestMealPlan;
  const activityPlan = data.latestActivityPlan;
  const number = (value: number) => formatNumber(value, lang);
  const locationNames = new Intl.DisplayNames(lang, { type: 'region' });
  const regionName = (key: string) => key === 'auto' ? txt.autoMealRegion : key === '001' ? txt.globalMealRegion : (locationNames.of(key) ?? key);
  const labelFor = (index: number) => txt.planDay + ' ' + number(index + 1);
  const selectedRest = restDays !== null;
  const validRest = !restDays || (restDays.length > 0 && restDays.length < weekdays.length);

  useEffect(() => {
    if (replacement) dialog.current?.showModal();
    else dialog.current?.close();
  }, [replacement]);
  useEffect(() => {
    if (infoOpen) infoDialog.current?.showModal();
    else infoDialog.current?.close();
  }, [infoOpen]);
  useEffect(() => {
    if (mealFailure && subTab === 'meal') failureAlert.current?.focus();
  }, [mealFailure, subTab]);

  const remainingForDay = (kind: 'meal' | 'activity', selection: Omit<PlannedEntry, 'itemIndex'>, length: number, revisions?: (number | undefined)[]) => {
    const entries = data.loggedPlanEntries?.[kind] ?? [];
    return Array.from({ length }, (_, itemIndex) => ({ ...selection, itemIndex, revision: revisions?.[itemIndex] ?? selection.revision }))
      .filter((entry) => !entries.some((saved) => entryMatches(saved, entry))).length;
  };
  const remainingMeals = mealPlan?.days.reduce((sum, day, dayIndex) => sum + remainingForDay('meal', {
    planId: mealPlan.id, dayIndex, revision: day.revision ?? 0
  }, day.meals.length, day.meals.map((item) => item.revision)), 0) ?? 0;
  const remainingActivities = activityPlan?.days.reduce((sum, day, dayIndex) => sum + remainingForDay('activity', {
    planId: activityPlan.id, dayIndex, revision: day.revision ?? 0
  }, day.activities.length), 0) ?? 0;

  const run = async (key: string, action: () => Promise<unknown>, onSuccess?: () => void) => {
    setBusy(key);
    setError('');
    try {
      await action();
      await onRefresh();
      onSuccess?.();
    } catch (err) {
      setError(apiErrorMessage(err, lang, key === 'build-activity' ? 'ACTIVITY_PLAN_FAILED' :
        key.includes('-day-') ? 'PLAN_DAY_FAILED' : 'MEAL_OPERATION_FAILED'));
    } finally {
      setBusy(null);
    }
  };

  function requestKey(period: PlanPeriod) {
    return `kalre-meal-plan-request:${data.user.telegramId}:${period}`;
  }

  function pendingRequest(period: PlanPeriod) {
    if (requests.current[period]) return requests.current[period];
    try { return sessionStorage.getItem(requestKey(period)) ?? undefined; } catch { return undefined; }
  }

  async function requestMealPlan(period: PlanPeriod) {
    if (activeMealRequest.current) return;
    activeMealRequest.current = true;
    const requestId = pendingRequest(period) ?? crypto.randomUUID();
    requests.current[period] = requestId;
    try { sessionStorage.setItem(requestKey(period), requestId); } catch { /* Keep the ID in this tab. */ }
    setBusy(`build-${period}`);
    setMealFailure(undefined);
    setError('');
    try {
      await api.generateMealPlan(period, requestId);
      delete requests.current[period];
      try { sessionStorage.removeItem(requestKey(period)); } catch { /* Storage is optional. */ }
      await onRefresh();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'MEAL_PLAN_CONFLICT') {
        delete requests.current[period];
        try { sessionStorage.removeItem(requestKey(period)); } catch { /* Storage is optional. */ }
      }
      setMealFailure({
        period,
        message: err instanceof ApiError ? apiErrorMessage(err, lang, 'MEAL_PLAN_FAILED') :
          id ? 'Hasil rencana belum bisa dikonfirmasi. Periksa lagi.' : 'Could not confirm your plan. Check again.',
        processing: !(err instanceof ApiError) || err.code === 'MEAL_PLAN_PROCESSING'
      });
      await onRefresh();
    } finally {
      activeMealRequest.current = false;
      setBusy(null);
    }
  }

  function startMealPlan(period: PlanPeriod) {
    const count = pendingRequest(period) ? 0 : (data.unloggedPlanCounts?.meal ?? remainingMeals);
    if (count) setReplacement({ count, key: `build-${period}`, action: () => requestMealPlan(period) });
    else void requestMealPlan(period);
  }

  const generate = (count: number, key: string, action: () => Promise<unknown>) => {
    if (count) setReplacement({ count, key, action });
    else void run(key, action);
  };

  const savePreferences = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void run('preferences', () => api.setDietaryPreferences(preferences, region), () => {
      setEditingPreferences(false);
      setRegionPickerOpen(false);
    });
  };

  const toggleRest = (index: number) => {
    setRestDays((previous) => previous?.includes(index) ? previous.filter((day) => day !== index) : [...(previous ?? []), index]);
  };

  const isMealDayOpen = (key: string, defaultOpen: boolean) => openMealDays[key] ?? defaultOpen;
  const isActDayOpen = (key: string, defaultOpen: boolean) => openActDays[key] ?? defaultOpen;

  return (
    <div className="plans-page">
      {error && <div className="error-banner" role="alert">{error}</div>}
      <dialog className="plan-confirm" ref={dialog} aria-labelledby="plan-confirm-title" onCancel={() => setReplacement(null)}>
        <h2 id="plan-confirm-title">{replacement?.key.includes('-day-') ? (id ? 'Ganti rencana hari ini?' : 'Replace this day’s plan?') : (id ? 'Ganti rencana ini?' : 'Replace this plan?')}</h2>
        <p>{id ? `${number(replacement?.count ?? 0)} item belum dicatat. Catatan yang sudah disimpan tetap ada.`
          : `${countLabel(replacement?.count ?? 0, 'item', lang)} ${replacement?.count === 1 ? 'is' : 'are'} still unlogged. Your saved logs stay in your history.`}</p>
        <div>
          <button className="btn btn-secondary" type="button" autoFocus onClick={() => setReplacement(null)}>{txt.cancel}</button>
          <button className="btn btn-primary" type="button" onClick={() => {
            if (!replacement) return;
            setReplacement(null);
            if (replacement.key === 'build-daily' || replacement.key === 'build-weekly') void replacement.action();
            else void run(replacement.key, replacement.action);
          }}>{id ? 'Ganti rencana' : 'Replace plan'}</button>
        </div>
      </dialog>

      <dialog className="plan-confirm" ref={infoDialog} aria-labelledby="plan-info-title" onCancel={() => setInfoOpen(false)}>
        <div className="dashboard-card-heading">
          <h2 id="plan-info-title">{id ? 'Catatan perhitungan & bahan' : 'Methodology & allergen note'}</h2>
          <button type="button" className="btn btn-secondary" aria-label={txt.closeDialog} onClick={() => setInfoOpen(false)}>
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        <p>{txt.catalogMealNotice}</p>
        <p style={{ marginTop: 8 }}>
          {id
            ? 'Porsi rencana mengikuti target harianmu (EER-2023) dan referensi aktivitas Compendium. Periksa kemasan untuk sertifikasi halal atau alergen.'
            : 'Planned portions use your daily targets (EER-2023) and Compendium activity references. Verify product labels for allergens and halal certification.'}
        </p>
      </dialog>

      <PageHeader
        title={txt.tabPlans}
        actions={
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <IconCircleButton
              aria-label={id ? 'Info metode rencana' : 'Plan methodology info'}
              onClick={() => setInfoOpen(true)}
            >
              <Info size={16} aria-hidden="true" />
            </IconCircleButton>
            <SegmentedControl
              size="sm"
              ariaLabel={txt.tabPlans}
              value={subTab}
              onChange={(next) => {
                setSubTab(next);
                setError('');
              }}
              options={[
                { value: 'meal', label: txt.mealPlanTab },
                { value: 'activity', label: txt.activityPlanTab }
              ]}
            />
          </div>
        }
      />

      {subTab === 'meal' && (
        <section className="card plan-setup-card" aria-labelledby="food-preferences-title">
          <div className="dashboard-card-heading">
            <h2 className="dashboard-section-title" id="food-preferences-title">{txt.foodPreferences}</h2>
            {!editingPreferences && (
              <button
                type="button"
                className="btn btn-secondary"
                disabled={busy !== null}
                onClick={() => {
                  setPreferences(data.user.dietaryPreferences ?? '');
                  setRegion(data.user.mealRegion ?? 'auto');
                  setRegionPickerOpen(false);
                  setEditingPreferences(true);
                  setError('');
                }}
              >
                {txt.editFoodPreferences}
              </button>
            )}
          </div>
          {editingPreferences ? (
            <form onSubmit={savePreferences}>
              <textarea
                className="input meal-preferences-field"
                rows={3}
                maxLength={500}
                placeholder={txt.foodPreferencesExample}
                aria-labelledby="food-preferences-title"
                value={preferences}
                disabled={busy !== null}
                onChange={(e) => setPreferences(e.target.value)}
              />
              <div className="plan-region" style={{ marginTop: 10 }}>
                <span className="field-label">{txt.mealRegion}</span>
                <button
                  type="button"
                  className="btn btn-secondary"
                  aria-expanded={regionPickerOpen}
                  disabled={busy !== null}
                  onClick={() => setRegionPickerOpen((prev) => !prev)}
                >
                  <span>{regionName(region)}</span>
                  <ChevronDown size={15} style={{ transform: regionPickerOpen ? 'rotate(180deg)' : undefined }} aria-hidden="true" />
                </button>
                {regionPickerOpen && (
                  <div className="choice-chip-grid" role="group" aria-label={txt.mealRegion} style={{ marginTop: 8 }}>
                    {['auto', ...regions].map((code) => (
                      <button
                        key={code}
                        type="button"
                        className={`choice-chip${region === code ? ' active' : ''}`}
                        aria-pressed={region === code}
                        onClick={() => {
                          setRegion(code);
                          setRegionPickerOpen(false);
                        }}
                      >
                        {regionName(code)}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div className="quick-form" style={{ marginTop: 12 }}>
                <button type="submit" className="btn btn-primary" disabled={busy !== null}>{busy === 'preferences' ? txt.busy : txt.saveFoodPreferences}</button>
                <button type="button" className="btn btn-secondary" disabled={busy !== null} onClick={() => setEditingPreferences(false)}>{txt.cancel}</button>
              </div>
            </form>
          ) : (
            <>
              <p className="meal-preferences-value">
                {data.user.dietaryPreferences || <span className="muted">{txt.noFoodPreferences}</span>}
              </p>
              <p className="section-meta">{txt.mealRegion} · {regionName(data.mealRegion ?? '001')}</p>
              {!data.mealPlanningRestricted && (
                <div className="plan-generate plan-generate-inline">
                  <button type="button" className="btn btn-primary" disabled={busy !== null} onClick={() => startMealPlan('daily')}>
                    {busy === 'build-daily' ? txt.busy : txt.generateDaily}
                  </button>
                  <button type="button" className="btn btn-secondary" disabled={busy !== null} onClick={() => startMealPlan('weekly')}>
                    {busy === 'build-weekly' ? txt.busy : txt.generateWeekly}
                  </button>
                </div>
              )}
              {!data.mealPlanningRestricted && data.aiQuota?.remaining != null && data.aiQuota.limit != null && (
                <p className="section-meta">
                  {id
                    ? `Sisa ${number(data.aiQuota.remaining)} dari ${number(data.aiQuota.limit)} kuota cek`
                    : `${number(data.aiQuota.remaining)} of ${number(data.aiQuota.limit)} checks remaining`}
                  {data.aiQuota.pending ? (id ? ` · ${number(data.aiQuota.pending)} diproses` : ` · ${number(data.aiQuota.pending)} pending`) : ''}
                </p>
              )}
              {mealFailure && (
                <div>
                  <p ref={failureAlert} tabIndex={-1} className="error-banner" role="alert">{mealFailure.message}</p>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={busy !== null}
                    onClick={() => void requestMealPlan(mealFailure.period)}
                  >
                    {mealFailure.processing ? (id ? 'Periksa rencana' : 'Check plan') : (id ? 'Coba lagi' : 'Try again')}
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      )}

      {subTab === 'meal' && data.mealPlanningRestricted && (
        <section className="card" aria-labelledby="meal-planning-notice">
          <div className="dashboard-card-heading">
            <h2 className="dashboard-section-title" id="meal-planning-notice">
              <AlertTriangle size={17} aria-hidden="true" /> {txt.restrictedMealPlanTitle}
            </h2>
          </div>
          <p className="muted">{txt.restrictedMealPlanBody}</p>
        </section>
      )}

      {subTab === 'activity' && (
        <ActivityPreferences
          value={data.user.activityPreferences}
          lang={lang}
          disabled={busy !== null}
          editing={editingActivity}
          onEdit={setEditingActivity}
          onRefresh={onRefresh}
        />
      )}

      {subTab === 'activity' && (
        <section className="card plan-rest">
          <div className="dashboard-card-heading">
            <h2 className="dashboard-section-title">{txt.pickRestDays}</h2>
            <div className="segmented" role="group" aria-label={txt.pickRestDays}>
              <button
                type="button"
                className={!selectedRest ? 'active' : ''}
                aria-pressed={!selectedRest}
                onClick={() => setRestDays(null)}
                disabled={busy !== null}
              >
                {txt.autoRestDays}
              </button>
              <button
                type="button"
                className={selectedRest ? 'active' : ''}
                aria-pressed={selectedRest}
                onClick={() => setRestDays(restDays ?? [])}
                disabled={busy !== null}
              >
                {txt.chooseRestDays}
              </button>
            </div>
          </div>
          {selectedRest && (
            <>
              <p className="section-meta">{txt.restDaysHint}</p>
              <div className="rest-day-list">
                {weekdays.map((index) => {
                  const date = shiftDateKey(data.todayKey, index);
                  const selected = restDays.includes(index);
                  return (
                    <button
                      type="button"
                      key={index}
                      className={'btn ' + (selected ? 'btn-primary' : 'btn-secondary')}
                      aria-label={longWeekday(date, lang)}
                      aria-pressed={selected}
                      disabled={busy !== null}
                      onClick={() => toggleRest(index)}
                    >
                      {shortWeekday(date, lang)}
                    </button>
                  );
                })}
              </div>
            </>
          )}
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy !== null || !validRest || editingActivity}
            onClick={() => {
              if (hasIncompleteActivityRestrictions(data.user.activityPreferences)) {
                setEditingActivity(true);
                return;
              }
              generate(data.unloggedPlanCounts?.activity ?? remainingActivities, 'build-activity', () => api.generateActivityPlan(restDays ?? undefined));
            }}
          >
            {busy === 'build-activity'
              ? txt.busy
              : hasIncompleteActivityRestrictions(data.user.activityPreferences)
                ? (id ? 'Atur batas aktivitas dulu' : 'Set activity limits first')
                : txt.generateActivityPlan}
          </button>
        </section>
      )}

      {((subTab === 'meal' && mealPlan && !data.mealPlanningRestricted) || (subTab === 'activity' && activityPlan)) && (
        <div className="plan-date-toolbar">
          <h2 className="dashboard-section-title">{subTab === 'meal' ? txt.mealPlanTab : txt.activityPlanTab}</h2>
          <label className="plan-log-date">
            <span>{txt.planLogDate}</span>
            <input
              className="input"
              type="date"
              value={selectedDate}
              max={data.todayKey}
              disabled={busy !== null}
              onChange={(event) => { if (event.target.value) onSelectDate(event.target.value); }}
            />
          </label>
        </div>
      )}

      {subTab === 'meal' && !data.mealPlanningRestricted && (
        mealPlan ? (
          <>
            {(mealPlan.isStale || mealPlan.summaryNote) && (
              <div className="plan-meta-strip">
                {mealPlan.isStale && (
                  <span className="stale-badge">
                    <AlertTriangle size={12} aria-hidden="true" /> {txt.profileChangedBadge}
                  </span>
                )}
                {mealPlan.summaryNote && <p className="section-meta">{mealPlan.summaryNote}</p>}
              </div>
            )}
            {!mealPlan.isStale && <AdaptiveMeals data={data} lang={lang} onRefresh={onRefresh} />}
            {!mealPlan.isStale && (
              <PlanPrepList
                key={JSON.stringify([data.user.telegramId, mealPlan.id])}
                owner={data.user.telegramId}
                plan={mealPlan}
                lang={lang}
                activeIndex={data.activeMealPlanDay ?? -1}
                completed={new Set([
                  ...data.todayLogs.map((entry) => entry.mealType),
                  ...(data.diaryDay?.dateKey === data.todayKey ? data.diaryDay.skipped : [])
                ])}
              />
            )}
            {mealPlan.days.map((day, dayIndex) => {
              const selection = { planId: mealPlan.id, dayIndex, revision: day.revision ?? 0 };
              const remaining = remainingForDay('meal', selection, day.meals.length, day.meals.map((item) => item.revision));
              const isTodayDay = dayIndex === Math.max(0, data.activeMealPlanDay ?? 0);
              const dayKey = `${mealPlan.id}-${dayIndex}`;
              const expanded = isMealDayOpen(dayKey, isTodayDay);
              return (
                <section key={dayKey} className="card plan-day">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ width: '100%', justifyContent: 'space-between', textAlign: 'left', padding: '10px 12px' }}
                    aria-expanded={expanded}
                    onClick={() => setOpenMealDays((prev) => ({ ...prev, [dayKey]: !expanded }))}
                  >
                    <span>
                      <strong>{labelFor(dayIndex)}{isTodayDay && mealPlan.days.length > 1 ? ` · ${id ? 'Hari ini' : 'Today'}` : ''}</strong>{' '}
                      <span className="section-meta">
                        {number(day.totalCalories)} {energyUnit} · {number(day.meals.length - remaining)}/{number(day.meals.length)} {id ? 'dicatat' : 'logged'}
                      </span>
                    </span>
                    <ChevronDown size={19} style={{ transform: expanded ? 'rotate(180deg)' : undefined }} aria-hidden="true" />
                  </button>
                  {expanded && (
                    <>
                      <div className="plan-day-tools" style={{ marginTop: 10 }}>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          disabled={busy !== null || editingPreferences || mealPlan.isStale}
                          aria-label={txt.regenerateDay + ' ' + labelFor(dayIndex)}
                          onClick={() => generate(remaining, 'meal-day-' + dayIndex, () => api.regenerateMealDay(selection))}
                        >
                          <RefreshCw size={14} aria-hidden="true" /> {busy === 'meal-day-' + dayIndex ? txt.busy : txt.regenerateDay}
                        </button>
                        {mealPlan.isStale && (
                          <span className="section-meta">{id ? 'Buat ulang rencana setelah profil berubah.' : 'Regenerate plan after profile change.'}</span>
                        )}
                      </div>
                      {day.meals.map((meal, itemIndex) => {
                        const entry = { ...selection, itemIndex, revision: meal.revision ?? selection.revision };
                        const key = 'meal-' + dayIndex + '-' + itemIndex;
                        const logged = data.selectedDateLogs.some((item) => entryMatches(item.planned, entry));
                        const cleanDesc = meal.description
                          .replace(/\s*\(gunakan ayam bersertifikat halal\)/gi, '')
                          .replace(/\s*\(use halal-certified chicken\)/gi, '')
                          .replace(/\s*\(timbang sebelum dimasak, lalu masak polos\)/gi, '')
                          .replace(/\s*\(weigh before cooking, then cook plain\)/gi, '');
                        return (
                          <div key={itemIndex} className="plan-item">
                            <div>
                              <span className="meal-badge">{mealLabel(meal.mealType, lang)}</span>
                              <h3>{capitalize(meal.title, lang)}</h3>
                              <p className="muted">{capitalize(cleanDesc, lang)}</p>
                              <p className="section-meta" style={{ marginTop: 4 }}>
                                {nutrientLabel('protein', meal.proteinG, lang)} · {nutrientLabel('carbs', meal.carbsG, lang)} · {nutrientLabel('fat', meal.fatG, lang)}
                                {meal.prepMinutes !== undefined && ` · ~${meal.prepMinutes} ${id ? 'mnt' : 'min'}`}
                                {meal.quotedPriceIdr !== undefined && ` · ${formatRupiah(meal.quotedPriceIdr, lang)}`}
                              </p>
                            </div>
                            <div className="plan-item-action">
                              <span>{number(meal.calories)} {energyUnit}</span>
                              <button
                                type="button"
                                className="btn btn-secondary"
                                disabled={busy !== null || editingPreferences || mealPlan.isStale || logged}
                                aria-label={busy === key || logged ? undefined : txt.logPlannedMeal + ' ' + meal.title}
                                onClick={() => void run(key, () => api.logPlannedMeal(entry, selectedDate))}
                              >
                                {logged && <Check size={13} aria-hidden="true" />}
                                {busy === key ? txt.busy : logged ? txt.doneSaved : txt.logPlannedMeal}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </>
                  )}
                </section>
              );
            })}
          </>
        ) : (
          <div className="card">
            <p className="muted">{txt.noMealPlan}</p>
          </div>
        )
      )}

      {subTab === 'activity' && (
        activityPlan ? (
          <>
            {(activityPlan.isStale || activityPlan.summaryNote) && (
              <div className="plan-meta-strip">
                {activityPlan.isStale && (
                  <span className="stale-badge">
                    <AlertTriangle size={12} aria-hidden="true" /> {txt.profileChangedBadge}
                  </span>
                )}
                {activityPlan.summaryNote && <p className="section-meta">{activityPlan.summaryNote}</p>}
              </div>
            )}
            {activityPlan.days.map((day, dayIndex) => {
              const selection = { planId: activityPlan.id, dayIndex, revision: day.revision ?? 0 };
              const date = activityPlan.startDateKey && shiftDateKey(activityPlan.startDateKey, dayIndex);
              const title = date ? longWeekday(date, lang) : labelFor(dayIndex);
              const remaining = remainingForDay('activity', selection, day.activities.length);
              const isTodayAct = date ? date === data.todayKey : dayIndex === 0;
              const dayKey = `${activityPlan.id}-${dayIndex}`;
              const expanded = isActDayOpen(dayKey, isTodayAct);
              return (
                <section className="card plan-day" key={dayKey}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ width: '100%', justifyContent: 'space-between', textAlign: 'left', padding: '10px 12px' }}
                    aria-expanded={expanded}
                    onClick={() => setOpenActDays((prev) => ({ ...prev, [dayKey]: !expanded }))}
                  >
                    <span>
                      <strong>{title}</strong>{' '}
                      <span className="section-meta">
                        {day.isRestDay ? txt.restDay : `${durationLabel(day.totalDurationMin, lang)} · ${number(day.totalCalories)} ${energyUnit} · ${number(day.activities.length - remaining)}/${number(day.activities.length)} ${id ? 'dicatat' : 'logged'}`}
                      </span>
                    </span>
                    <ChevronDown size={19} style={{ transform: expanded ? 'rotate(180deg)' : undefined }} aria-hidden="true" />
                  </button>
                  {expanded && (
                    <>
                      {!day.isRestDay && (
                        <div className="plan-day-tools" style={{ marginTop: 10 }}>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            disabled={busy !== null || activityPlan.isStale || editingActivity}
                            aria-label={txt.regenerateDay + ' ' + title}
                            onClick={() => generate(remaining, 'activity-day-' + dayIndex, () => api.regenerateActivityDay(selection))}
                          >
                            <RefreshCw size={14} aria-hidden="true" /> {busy === 'activity-day-' + dayIndex ? txt.busy : txt.regenerateDay}
                          </button>
                          {activityPlan.isStale && (
                            <span className="section-meta">{id ? 'Buat ulang rencana setelah profil berubah.' : 'Regenerate plan after profile change.'}</span>
                          )}
                        </div>
                      )}
                      {day.activities.map((item, itemIndex) => {
                        const entry = { ...selection, itemIndex };
                        const key = 'activity-' + dayIndex + '-' + itemIndex;
                        const logged = data.selectedDateActivities.some((log) => entryMatches(log.planned, entry));
                        return (
                          <div key={itemIndex} className="plan-item">
                            <div>
                              <span className="meal-badge">{activityCategory(item.category, lang)} · {intensityLabel(item.intensity, lang)}</span>
                              <h3>{capitalize(item.title, lang)}</h3>
                              {item.description && <p className="muted">{capitalize(item.description, lang)}</p>}
                            </div>
                            <div className="plan-item-action">
                              <span>{durationLabel(item.durationMin, lang)} · {number(item.estimatedCalories)} {energyUnit}</span>
                              <button
                                type="button"
                                className="btn btn-secondary"
                                disabled={busy !== null || activityPlan.isStale || logged}
                                onClick={() => void run(key, () => api.logPlannedActivity(entry, selectedDate))}
                              >
                                {logged && <Check size={13} aria-hidden="true" />}
                                {busy === key ? txt.busy : logged ? txt.doneSaved : txt.markDone}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </>
                  )}
                </section>
              );
            })}
          </>
        ) : (
          <div className="card">
            <p className="muted">{txt.noActivityPlan}</p>
          </div>
        )
      )}
    </div>
  );
}
