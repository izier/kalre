import { lazy, Suspense, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Calendar,
  Camera,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Flame,
  Footprints,
  Info,
  Pencil,
  Plus,
  RotateCcw,
  Scale,
  Trash2,
  Utensils,
  X
} from 'lucide-react';
import { BottomSheetModal, GroupedSection, ListRow } from './ui';
import {
  api,
  ApiError,
  type ActivityLog,
  type DailyInsight,
  type DashboardPayload,
  type FoodLog,
  type MealSuggestionResult,
  type QuickSaveReceipt
} from '../api/client';
import { coachingText } from '../i18n/coaching';
import { apiErrorMessage } from '../i18n/apiFeedback';
import { dashboardText } from '../i18n/dashboard';
import { activityDurationLabel, capitalize, countLabel, intensityLabel, mealLabel, nutrientLabel } from '../i18n/labels';
import { uiText, type Language } from '../i18n/translations';
import { foodPortionLabel } from '../../../backend/src/services/foodComponents';
import { foodEvidenceLabel } from '../../../backend/src/services/foodEvidence';
import { OfflineDraftQueue, type LocalPhoto } from './OfflineDrafts';
import { makeDraft, removeLocalDraft, saveLocalDraft, submitQuickDraft, type QuickDraft } from '../utils/offlineDrafts';
import { DiaryStatus, RepeatMeals } from './DiaryMeals';
import {
  formatDisplayDate,
  formatMonthYear,
  getWeekMondayToSunday,
  shiftDateKey,
  shortWeekday
} from '../utils/dateFormat';
import { formatNumber, formatRupiah } from '../utils/numberFormat';

const PhotoLog = lazy(() => import('./PhotoLog').then((m) => ({ default: m.PhotoLog })));
const CatalogLog = lazy(() => import('./CatalogLog').then((m) => ({ default: m.CatalogLog })));
const MealCheck = lazy(() => import('./MealCheck').then((m) => ({ default: m.MealCheck })));
const AdaptiveMeals = lazy(() => import('./AdaptiveMeals').then((m) => ({ default: m.AdaptiveMeals })));
const FoodEntryEditor = lazy(() => import('./DiaryEntryEditor').then((m) => ({ default: m.FoodEntryEditor })));
const ActivityEntryEditor = lazy(() => import('./DiaryEntryEditor').then((m) => ({ default: m.ActivityEntryEditor })));
import { triggerHaptic } from '../utils/native';
import type { SharedIntake } from '../utils/shareTarget';
import type { DemoHandoff } from '../utils/demoHandoff';
import { DailyLoadingSkeleton, MacroProgressBar, PageHeader, SegmentedControl, UniversalCaptureBar } from './ui';

interface Props {
  data: DashboardPayload;
  lang: Language;
  selectedDate: string;
  dateSwitchError?: string;
  onRetryDateSwitch?: () => void;
  onSelectDate: (dateKey: string) => void;
  onRefresh: () => Promise<void>;
  mealCheckMode?: 'single' | 'comparison';
  onOpenTodayMealCheck: (mode?: 'single' | 'comparison', refreshDate?: boolean) => void;
  onCloseMealCheck: () => void;
  onOpenPlans: () => void;
  initialShare?: SharedIntake | null;
  onClearShare?: () => void;
  initialDemoHandoff?: DemoHandoff | null;
  onClearDemoHandoff?: () => void;
}

type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack';
type ActionMode = 'write' | 'photo' | 'catalog';
type QuickFeedback = { kind: 'error'; message: string; quota?: boolean } | { kind: 'notice'; message: string } |
  { kind: 'pending'; message: string; draft: QuickDraft; action: 'check' | 'retry' | 'remove' };

const MEAL_SECTIONS: readonly MealType[] = ['breakfast', 'lunch', 'dinner', 'snack'];
const HIDDEN_CAL_TWEAKS = [
  { key: 'santan', query: 'kuah gulai', grams: 60, idLabel: '+ Kuah santan', enLabel: '+ Coconut gravy' },
  { key: 'fried', query: 'minyak goreng', grams: 10, idLabel: '+ Digoreng / berminyak', enLabel: '+ Fried / oily' },
  { key: 'sweet', query: 'es teh manis', grams: 250, idLabel: '+ Minuman manis', enLabel: '+ Sweet drink' }
] as const;

export function TodayTab({ data, lang, selectedDate, dateSwitchError, onRetryDateSwitch, onSelectDate, onRefresh, mealCheckMode, onOpenTodayMealCheck,
  onCloseMealCheck, initialShare, onClearShare, initialDemoHandoff, onClearDemoHandoff }: Props) {
  const id = lang === 'id';
  const txt = uiText[lang];
  const coach = coachingText[lang];
  const labels = dashboardText[lang];
  const ringId = useId();
  const number = (value: number) => formatNumber(value, lang);
  const kcalUnit = id ? 'kkal' : 'kcal';

  const [actionMode, setActionMode] = useState<ActionMode>('write');
  const [quickMode, setQuickMode] = useState<'food' | 'activity'>('food');
  const [mealInput, setMealInput] = useState('');
  const [selectedMealType, setSelectedMealType] = useState<'auto' | MealType>('auto');
  const [activityInput, setActivityInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [macrosOpen, setMacrosOpen] = useState(true);
  const [infoOpen, setInfoOpen] = useState(false);

  const [insight, setInsight] = useState<DailyInsight | null>(data.selectedDateInsight);
  const [loadingInsight, setLoadingInsight] = useState(false);
  const [insightError, setInsightError] = useState('');
  const [suggestionError, setSuggestionError] = useState('');
  const [quickFeedback, setQuickFeedback] = useState<QuickFeedback>();
  const [mutationToast, setMutationToast] = useState('');
  const [mutationError, setMutationError] = useState('');
  const [mutatingLogId, setMutatingLogId] = useState<string | null>(null);
  const [mealPickerOpenId, setMealPickerOpenId] = useState<string | null>(null);
  const [expandedBreakdowns, setExpandedBreakdowns] = useState<Record<string, boolean>>({});

  const quickAlert = useRef<HTMLDivElement>(null);
  const insightAlert = useRef<HTMLParagraphElement>(null);
  const suggestionAlert = useRef<HTMLParagraphElement>(null);
  const quickInput = useRef<HTMLInputElement>(null);
  const activeDayRef = useRef<HTMLButtonElement>(null);
  const quickSaveInFlight = useRef(false);

  const [mealIdea, setMealIdea] = useState<{ key: string; result: MealSuggestionResult } | null>(null);
  const [loadingMealIdea, setLoadingMealIdea] = useState(false);
  const [pinVersion, setPinVersion] = useState(0);
  const [offlineVersion, setOfflineVersion] = useState(0);
  const [recentLog, setRecentLog] = useState<FoodLog | null>(null);
  const [batchReceipt, setBatchReceipt] = useState<{ requestId: string; logs: FoodLog[] }>();
  const [undoingBatch, setUndoingBatch] = useState(false);
  const [batchError, setBatchError] = useState('');
  const [resumePhoto, setResumePhoto] = useState<LocalPhoto>();
  const refreshDrafts = () => setOfflineVersion((value) => value + 1);

  const [editingFood, setEditingFood] = useState<FoodLog | null>(null);
  const [editingActivity, setEditingActivity] = useState<ActivityLog | null>(null);
  const [initialDelete, setInitialDelete] = useState(false);
  const editLauncher = useRef<HTMLElement | null>(null);

  useEffect(() => {
    setInsight(data.selectedDateKey === selectedDate ? (data.selectedDateInsight ?? null) : null);
    setInsightError('');
  }, [data.selectedDateInsight, data.selectedDateKey, selectedDate]);

  useEffect(() => {
    setEditingFood(null);
    setEditingActivity(null);
    setInitialDelete(false);
    setBatchReceipt(undefined);
    setBatchError('');
    setUndoingBatch(false);
    setRecentLog(null);
    setQuickFeedback(undefined);
    setMutationToast('');
    setMutationError('');
    setMealPickerOpenId(null);
    setExpandedBreakdowns({});
    setInfoOpen(false);
    setInsightError('');
    setSuggestionError('');
  }, [selectedDate]);

  useEffect(() => {
    if (resumePhoto) setActionMode('photo');
  }, [resumePhoto]);

  useEffect(() => {
    activeDayRef.current?.scrollIntoView({ inline: 'end', block: 'nearest' });
  }, [selectedDate]);

  useEffect(() => {
    if (quickFeedback && quickFeedback.kind !== 'notice') {
      quickAlert.current?.focus({ preventScroll: true });
      quickAlert.current?.scrollIntoView({ block: 'center' });
    }
  }, [quickFeedback]);
  useEffect(() => { if (insightError) insightAlert.current?.focus(); }, [insightError]);
  useEffect(() => { if (suggestionError) suggestionAlert.current?.focus(); }, [suggestionError]);

  const weekDays = useMemo(() => getWeekMondayToSunday(selectedDate), [selectedDate]);

  const target = data.user.targets ?? {
    calories: 2000,
    proteinG: 100,
    carbsG: 225,
    fatG: 67,
    fiberG: 28
  };

  const totals = data.selectedDateTotals;
  const actTotals = data.selectedDateActivityTotals;
  const burned = actTotals.caloriesBurned;
  const progress = data.selectedDateProgress;
  const calPct = Math.round((progress.caloriesEaten / Math.max(1, progress.caloriesTarget)) * 100);
  const remaining = progress.caloriesRemaining;
  const mealIdeaKey = `${data.todayKey}:${data.todaySignature}:${target.calories}:${target.proteinG}:${lang}`;
  const mealResult = mealIdea?.key === mealIdeaKey ? mealIdea.result : null;
  const radius = 48;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - Math.min(100, calPct) / 100);

  const dayInsight = insight && (!insight.dateKey || insight.dateKey === selectedDate) ? insight : null;
  const isInsightStale = dayInsight !== null && (dayInsight.signature !== data.selectedDateSignature || (dayInsight.language !== undefined && dayInsight.language !== lang));

  const displaySelectedDate = formatDisplayDate(selectedDate, lang, data.todayKey);
  const entryDate = formatDisplayDate(selectedDate, lang);
  const viewingToday = selectedDate === data.todayKey;
  const showMealCheck = viewingToday && (mealCheckMode || initialShare || initialDemoHandoff);
  const batchLogs = batchReceipt?.logs.map((saved) => data.selectedDateLogs.find((log) => log.id === saved.id) ?? saved);
  const pendingQuickSave = quickFeedback?.kind === 'pending' ? quickFeedback : undefined;
  const pendingForForm = pendingQuickSave?.draft.dateKey === selectedDate &&
    pendingQuickSave.draft.kind === (quickMode === 'food' ? 'text' : 'activity');
  const clearQuickError = () => setQuickFeedback((current) => current?.kind === 'error' ? undefined : current);

  const isDateLoading = selectedDate !== data.selectedDateKey;

  const switchDate = (nextDate: string) => {
    if (!nextDate || nextDate === selectedDate) return;
    onSelectDate(nextDate);
  };

  const focusWriter = (mealSlot?: MealType, mode: 'food' | 'activity' = 'food') => {
    setActionMode('write');
    setQuickMode(mode);
    if (mealSlot) setSelectedMealType(mealSlot);
    window.requestAnimationFrame(() => {
      quickInput.current?.focus();
      quickInput.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
  };

  const handleSuggestMeal = async () => {
    setLoadingMealIdea(true);
    setMealIdea(null);
    setSuggestionError('');
    try {
      setMealIdea({ key: mealIdeaKey, result: await api.suggestMeal() });
    } catch (error) {
      setSuggestionError(apiErrorMessage(error, lang, 'MEAL_SUGGESTION_FAILED'));
    } finally {
      setLoadingMealIdea(false);
    }
  };

  async function showQuickReceipt(receipt: QuickSaveReceipt, requestId: string) {
    const forThisSave = (current: QuickFeedback | undefined) => current?.kind !== 'pending' || current.draft.id === requestId;
    setBatchError('');
    if (receipt.kind === 'food') {
      setQuickFeedback((current) => forThisSave(current) ? undefined : current);
      if (receipt.logs.length > 1) {
        setRecentLog(null);
        setBatchReceipt({ requestId, logs: receipt.logs });
      } else {
        setBatchReceipt(undefined);
        setRecentLog(receipt.logs[0] ?? null);
      }
    } else {
      const { log } = receipt;
      setQuickFeedback((current) => forThisSave(current) ? { kind: 'notice',
        message: `${id ? 'Aktivitas tercatat' : 'Activity logged'} · ${activityDurationLabel(log, lang)} · ${number(log.caloriesBurned)} ${kcalUnit}` } : current);
    }
    void triggerHaptic('success');
    await onRefresh().catch(() => {});
  }

  async function runQuickSave(draft: QuickDraft, action: 'new' | 'check' | 'retry' | 'remove') {
    if (quickSaveInFlight.current) return;
    const pending = (next: 'check' | 'retry' | 'remove', message: string) => {
      setQuickFeedback({ kind: 'pending', message, draft, action: next });
      refreshDrafts();
    };
    const clearSavedInput = () => {
      if (draft.kind === 'text' && draft.reference) setActionMode('write');
      else (draft.kind === 'text' ? setMealInput : setActivityInput)((current) => current.trim() === draft.text ? '' : current);
    };
    const finish = async (receipt: QuickSaveReceipt) => {
      await removeLocalDraft(draft.id).catch(() => {});
      refreshDrafts();
      clearSavedInput();
      await showQuickReceipt(receipt, draft.id);
    };
    quickSaveInFlight.current = true;
    setSubmitting(true);
    let hasDraft = action !== 'new';
    try {
      if (action === 'remove') {
        await removeLocalDraft(draft.id);
        refreshDrafts();
        setQuickFeedback({ kind: 'notice', message: id ? 'Draf dihapus.' : 'Draft removed.' });
        return;
      }
      if (action === 'new') {
        setQuickFeedback({ kind: 'notice', message: id ? 'Menyimpan…' : 'Saving…' });
        await saveLocalDraft(draft);
        hasDraft = true;
        if (!draft.attempted) {
          refreshDrafts();
          clearSavedInput();
          setQuickFeedback({ kind: 'notice', message: `${id ? 'Draf tersimpan di perangkat' : 'Draft saved offline'} · ${entryDate}` });
          return;
        }
      } else {
        const status = await api.quickSaveStatus(draft.kind === 'text' ? 'food' : 'activity', draft.id);
        if (status.state === 'saved') { await finish(status.receipt); return; }
        if (status.state === 'removed') {
          pending('remove', id ? 'Catatan sudah dihapus. Hapus draf lama ini.' : 'This entry was removed. Clear the old draft.');
          return;
        }
        if (status.state === 'processing') {
          pending('check', id ? 'Masih diproses. Cek lagi sebentar lagi.' : 'Still processing. Check again shortly.');
          return;
        }
        if (action === 'check') {
          pending('retry', id ? 'Catatan belum tersimpan. Coba lagi.' : 'Not saved yet. Retry save.');
          return;
        }
      }
      await finish(await submitQuickDraft(draft));
    } catch (error) {
      if (!hasDraft) {
        setQuickFeedback({ kind: 'error', message: id ? 'Draf belum tersimpan di perangkat.' : 'Could not save draft locally.' });
      } else if (error instanceof ApiError && (error.status === 410 || ['QUICK_LOG_CONFLICT', 'QUICK_LOG_LEGACY'].includes(error.code ?? ''))) {
        pending('remove', error.message);
      } else if (error instanceof ApiError && [400, 401, 403, 422, 429].includes(error.status ?? 0) && action !== 'check') {
        await removeLocalDraft(draft.id).catch(() => {});
        refreshDrafts();
        setQuickFeedback({ kind: 'error', message: error.code === 'AI_QUOTA_EXCEEDED' && error.reason === 'trial_limit'
          ? (id ? 'Kuota cek otomatis uji coba sudah habis. Katalog & catat ulang tetap gratis.' : 'Trial auto-check quota reached. Catalog & quick repeat remain free.')
          : apiErrorMessage(error, lang, draft.kind === 'activity' ? 'ACTIVITY_LOG_FAILED' : 'FOOD_LOG_FAILED'),
          quota: error.code === 'AI_QUOTA_EXCEEDED' });
      } else if (action === 'remove') {
        pending('remove', id ? 'Draf belum bisa dihapus. Coba lagi.' : 'Could not remove draft. Try again.');
      } else {
        pending('check', id ? 'Penyimpanan belum terkonfirmasi. Periksa status sebelum mencoba lagi.' : 'Save unconfirmed. Check status before retrying.');
      }
    } finally {
      quickSaveInFlight.current = false;
      setSubmitting(false);
    }
  }

  function startQuickSave(reference?: { query: string; grams: number }) {
    const food = Boolean(reference) || quickMode === 'food';
    const text = reference ? `${reference.grams} g ${reference.query}` : (food ? mealInput : activityInput).trim();
    if (!text || pendingForForm || quickSaveInFlight.current) return;
    if (selectedDate > data.todayKey) {
      setQuickFeedback({ kind: 'error', message: id ? 'Pilih tanggal hari ini atau sebelumnya.' : 'Choose today or an earlier date.' });
      return;
    }
    const content = food ? { kind: 'text' as const, text, reference, mealType: selectedMealType === 'auto' ? undefined : selectedMealType }
      : { kind: 'activity' as const, text };
    const draft = makeDraft(data.user.telegramId, selectedDate, { ...content, ...(navigator.onLine && { attempted: true as const }) });
    void runQuickSave(draft, 'new');
  }

  async function undoBatch() {
    if (!batchReceipt || undoingBatch) return;
    setUndoingBatch(true);
    setBatchError('');
    try {
      await api.undoMealBatch(batchReceipt.requestId, batchReceipt.logs.map(({ id, revision }) => ({ id, revision: revision ?? 0 })));
      setBatchReceipt(undefined);
      setQuickFeedback((current) => current?.kind === 'pending' ? current : { kind: 'notice',
        message: id ? 'Catatan diurungkan.' : 'Batch undone.' });
      await onRefresh();
    } catch (err) {
      setBatchError(err instanceof ApiError && err.status === 409
        ? (id ? 'Sebagian catatan sudah berubah. Hapus manual di daftar makan.' : 'An entry changed. Edit or remove entries individually.')
        : id ? 'Catatan belum bisa diurungkan.' : 'Could not undo these meals.');
    } finally { setUndoingBatch(false); }
  }

  async function scaleRecentLog(log: FoodLog, multiplier: number) {
    if (mutatingLogId) return;
    setMutatingLogId(log.id);
    setMutationError('');
    setMutationToast('');
    try {
      const updated = await api.updateFoodLog(log.id, {
        scaleMultiplier: multiplier,
        revision: log.revision ?? 0,
        editRequestId: crypto.randomUUID(),
        ...(log.nutritionOverride ? { replaceManualTotals: true } : {})
      });
      setRecentLog(updated);
      setMutationToast(id
        ? `Porsi diubah ke ${multiplier === 0.5 ? '½x' : `${multiplier}x`} · ${number(updated.totals.calories)} ${kcalUnit}`
        : `Portion updated to ${multiplier === 0.5 ? '½x' : `${multiplier}x`} · ${number(updated.totals.calories)} kcal`);
      await onRefresh();
    } catch (err) {
      setMutationError(apiErrorMessage(err, lang, 'FOOD_LOG_FAILED'));
    } finally {
      setMutatingLogId(null);
    }
  }

  async function appendHiddenCalTweak(log: FoodLog, query: string, grams: number, label: string) {
    if (mutatingLogId || log.items.length >= 30) return;
    setMutatingLogId(log.id);
    setMutationError('');
    setMutationToast('');
    try {
      const updated = await api.editMealComponents(log.id, {
        revision: log.revision ?? 0,
        editRequestId: crypto.randomUUID(),
        ...(log.nutritionOverride ? { replaceManualTotals: true } : {}),
        edits: [
          ...log.items.map((_, index) => ({ kind: 'existing' as const, index, factor: 1 })),
          { kind: 'reference' as const, query, grams, factor: 1 }
        ]
      });
      setRecentLog(updated);
      setMutationToast(id
        ? `Ditambahkan (${label.replace(/^\+\s*/, '')}) · ${number(updated.totals.calories)} ${kcalUnit}`
        : `Added (${label.replace(/^\+\s*/, '')}) · ${number(updated.totals.calories)} kcal`);
      await onRefresh();
    } catch (err) {
      setMutationError(apiErrorMessage(err, lang, 'FOOD_LOG_FAILED'));
    } finally {
      setMutatingLogId(null);
    }
  }

  async function moveMealType(log: FoodLog, nextMealType: MealType) {
    if (mutatingLogId || log.mealType === nextMealType) {
      setMealPickerOpenId(null);
      return;
    }
    setMutatingLogId(log.id);
    setMutationError('');
    setMutationToast('');
    try {
      const updated = await api.updateFoodLog(log.id, {
        mealType: nextMealType,
        revision: log.revision ?? 0,
        editRequestId: crypto.randomUUID()
      });
      setMealPickerOpenId(null);
      setMutationToast(id ? `Dipindah ke ${mealLabel(nextMealType, lang)}.` : `Moved to ${mealLabel(nextMealType, lang)}.`);
      if (recentLog?.id === updated.id) setRecentLog(updated);
      await onRefresh();
    } catch (err) {
      setMutationError(apiErrorMessage(err, lang, 'FOOD_LOG_FAILED'));
    } finally {
      setMutatingLogId(null);
    }
  }

  const handleLoadInsight = async () => {
    setLoadingInsight(true);
    setInsightError('');
    try {
      const res = await api.getInsight(selectedDate, dayInsight !== null);
      setInsight(res);
    } catch (err) {
      setInsightError(apiErrorMessage(err, lang, 'DAILY_INSIGHT_FAILED'));
    } finally {
      setLoadingInsight(false);
    }
  };

  const openFoodModal = (log: FoodLog, trigger: HTMLElement, deleting = false) => {
    editLauncher.current = trigger;
    setInitialDelete(deleting);
    setEditingFood(log);
  };

  const openActivityModal = (act: ActivityLog, trigger: HTMLElement, deleting = false) => {
    editLauncher.current = trigger;
    setInitialDelete(deleting);
    setEditingActivity(act);
  };

  const nextWeekAnchor = shiftDateKey(selectedDate, 7);
  const canGoNextWeek = weekDays[6] < data.todayKey;

  const groupedLogs = useMemo(() => {
    const groups: Record<MealType, FoodLog[]> = { breakfast: [], lunch: [], dinner: [], snack: [] };
    for (const log of data.selectedDateLogs) {
      groups[log.mealType].push(log);
    }
    return groups;
  }, [data.selectedDateLogs]);

  const mealTypeOptions: Array<{ value: 'auto' | MealType; label: string }> = [
    { value: 'auto', label: txt.autoMealType },
    { value: 'breakfast', label: txt.mealBreakfast },
    { value: 'lunch', label: txt.mealLunch },
    { value: 'dinner', label: txt.mealDinner },
    { value: 'snack', label: txt.mealSnack }
  ];

  const dailyOverview = (
    <section className="daily-overview" aria-labelledby="daily-calories-title">
      <div className="energy-hero">
        <div className="energy-top">
          <div>
            <h2 id="daily-calories-title">{labels.dailyCalories}</h2>
            <div className="energy-value">{number(Math.abs(remaining))} <small>{kcalUnit}</small></div>
            <p>{remaining >= 0 ? labels.remaining : labels.over}</p>
            <div className="hero-compact-row">
              <span className="hero-stat-pill">
                Protein {number(progress.proteinEatenG)}/{number(progress.proteinTargetG)} g
              </span>
              <span className="hero-stat-pill">
                <Flame size={13} aria-hidden="true" />
                {id ? `${number(data.streakDays)} hari beruntun` : `${number(data.streakDays)}-day streak`}
              </span>
            </div>
          </div>
          <svg className="energy-ring" viewBox="0 0 118 118" role="img" aria-labelledby={`${ringId}-value ${ringId}-label`}>
            <title id={`${ringId}-label`}>{labels.calorieGoal}</title>
            <circle cx="59" cy="59" r={radius} className="energy-ring-track" />
            {calPct > 0 && <circle
              cx="59" cy="59" r={radius} className="energy-ring-fill"
              strokeDasharray={circumference} strokeDashoffset={dashOffset}
              transform="rotate(-90 59 59)"
            />}
            <text id={`${ringId}-value`} x="59" y="59" textAnchor="middle" dominantBaseline="central"
              textLength={calPct >= 1000 ? 70 : undefined} lengthAdjust="spacingAndGlyphs">{number(calPct)}%</text>
          </svg>
        </div>
        <dl className="energy-stats">
          <div><dt>{labels.intake}</dt><dd>{number(progress.caloriesEaten)} <small>{kcalUnit}</small></dd></div>
          <div><dt>{labels.calorieGoal}</dt><dd>{number(progress.caloriesTarget)} <small>{kcalUnit}</small></dd></div>
          <div><dt>{labels.activityBurn}</dt><dd>{number(burned)} <small>{kcalUnit}</small></dd></div>
        </dl>
      </div>

      <div className="daily-nutrients">
        <button
          type="button"
          className="disclosure-btn"
          aria-expanded={macrosOpen}
          onClick={() => setMacrosOpen((v) => !v)}
        >
          <span>{labels.macros}</span>
          <ChevronDown size={16} className={macrosOpen ? 'is-open' : ''} aria-hidden="true" />
        </button>
        {macrosOpen && (
          <div className="macro-grid">
            {[
              { label: txt.protein, val: totals.proteinG, max: target.proteinG, color: 'var(--macro-protein)' },
              { label: txt.carbs, val: totals.carbsG, max: target.carbsG, color: 'var(--macro-carbs)' },
              { label: txt.fat, val: totals.fatG, max: target.fatG, color: 'var(--macro-fat)' },
              { label: id ? 'Serat' : 'Fiber', val: totals.fiberG, max: target.fiberG || 25, color: 'var(--macro-fiber)' }
            ].map(({ label, val, max, color }) => (
              <MacroProgressBar
                key={label}
                label={label}
                valueLabel={`${number(val)} / ${number(max)} g`}
                ratio={val / Math.max(1, max)}
                color={color}
              />
            ))}
          </div>
        )}
        {!data.mealPlanningRestricted && selectedDate === data.todayKey && data.user.onboardingStep === 'done' && remaining >= 1 && (
          <div className="meal-suggestion">
            <button type="button" className="btn btn-secondary" disabled={loadingMealIdea} onClick={handleSuggestMeal}>
              {loadingMealIdea ? coach.findingMeal : coach.suggestMeal}
            </button>
            {suggestionError && <p tabIndex={-1} ref={suggestionAlert} className="error-banner" role="alert">{suggestionError}</p>}
            {mealResult && <div role="status" className="meal-suggestion-result">
              {mealResult.status === 'suggested' ? <>
                <strong>{mealResult.meal.title}</strong>
                <p>{mealResult.meal.description}</p>
                <p className="muted">{number(mealResult.meal.calories)} {kcalUnit} · {number(mealResult.meal.proteinG)} g {txt.protein.toLowerCase()}</p>
              </> : <p className="muted">{mealResult.status === 'target_met' ? coach.targetMet : coach.noMeal}</p>}
            </div>}
          </div>
        )}
      </div>
    </section>
  );

  return (
    <div className="dashboard-page">
      <PageHeader
        title={txt.tabToday}
        subtitle={displaySelectedDate}
        actions={
          <div className="date-actions">
            {selectedDate !== data.todayKey && (
              <button type="button" className="pill-btn" onClick={() => switchDate(data.todayKey)}>
                <RotateCcw size={13} aria-hidden="true" /> {txt.backToToday}
              </button>
            )}
            <label className="date-picker-btn">
              <Calendar size={17} aria-hidden="true" />
              <input
                aria-label={labels.pickDate}
                type="date"
                value={selectedDate}
                max={data.todayKey}
                onChange={(e) => {
                  if (e.target.value) switchDate(e.target.value);
                }}
              />
            </label>
          </div>
        }
      />

      <div className="date-strip-wrap">
        <button
          className="date-nav-btn"
          aria-label={labels.previousWeek}
          onClick={() => switchDate(shiftDateKey(selectedDate, -7))}
        >
          <ChevronLeft size={16} />
        </button>

        <div className="date-strip">
          {weekDays.map((dk) => {
            const isFuture = dk > data.todayKey;
            return (
              <button
                key={dk}
                ref={dk === selectedDate ? activeDayRef : undefined}
                disabled={isFuture}
                className={`date-chip ${dk === selectedDate ? 'active' : ''} ${dk === data.todayKey ? 'today-ring' : ''}`}
                aria-current={dk === data.todayKey ? 'date' : undefined}
                aria-pressed={dk === selectedDate}
                onClick={() => switchDate(dk)}
              >
                <span>{shortWeekday(dk, lang)}</span>
                <strong>{dk.slice(8)}</strong>
                <span className="sr-only">{` ${formatMonthYear(dk, lang)}`}</span>
              </button>
            );
          })}
        </div>

        <button
          className="date-nav-btn"
          aria-label={labels.nextWeek}
          disabled={!canGoNextWeek}
          onClick={() =>
            switchDate(nextWeekAnchor > data.todayKey ? data.todayKey : nextWeekAnchor)
          }
        >
          <ChevronRight size={16} />
        </button>
      </div>

      {isDateLoading && dateSwitchError ? (
        <div className="card date-switch-error" role="alert">
          <p className="error-banner" style={{ marginBottom: 10 }}>
            {id
              ? `Gagal memuat catatan untuk ${entryDate}. ${dateSwitchError}`
              : `Could not load logs for ${entryDate}. ${dateSwitchError}`}
          </p>
          <div className="meal-tools-actions">
            {onRetryDateSwitch && (
              <button type="button" className="btn btn-primary" onClick={onRetryDateSwitch}>
                {id ? 'Coba lagi' : 'Try again'}
              </button>
            )}
            <button type="button" className="btn btn-secondary" onClick={() => onSelectDate(data.selectedDateKey)}>
              {id ? 'Kembali ke tanggal sebelumnya' : 'Back to previous date'}
            </button>
          </div>
        </div>
      ) : isDateLoading ? (
        <DailyLoadingSkeleton label={txt.loading} />
      ) : (
        <>
          {dailyOverview}

          {selectedDate === data.todayKey && !data.mealPlanningRestricted &&
            data.todayLogs.some((entry) => entry.mealType === 'lunch' && !entry.planned) &&
            <Suspense fallback={null}><AdaptiveMeals data={data} lang={lang} onRefresh={onRefresh} /></Suspense>}

          {data.aiQuota?.isTrial && data.aiQuota.limit !== null && (
            <p className="section-meta" role="status" style={{ margin: '0 0 8px' }}>
              {id
                ? `Uji coba 7 hari · Sisa ${data.aiQuota.remaining ?? 0}/${data.aiQuota.limit} cek otomatis`
                : `7-day trial · ${data.aiQuota.remaining ?? 0}/${data.aiQuota.limit} auto checks left`}
            </p>
          )}

          {/* 4-Mode Action Bar + Quick Log */}
          <section className="card quick-log" aria-labelledby="quick-log-title">
            <h2 className="dashboard-section-title" id="quick-log-title" tabIndex={-1} style={{ marginBottom: 10 }}>
              <Plus size={17} aria-hidden="true" /> {labels.addLog}
            </h2>

            <div className="action-mode-bar" role="group" aria-label={id ? 'Cara catat' : 'Log mode'}>
              <button
                type="button"
                className={`action-mode-btn${actionMode === 'write' ? ' active' : ''}`}
                aria-pressed={actionMode === 'write'}
                onClick={() => focusWriter()}
              >
                <Pencil size={15} aria-hidden="true" />
                <span>{id ? 'Tulis' : 'Write'}</span>
              </button>
              <button
                type="button"
                className={`action-mode-btn${actionMode === 'photo' ? ' active' : ''}`}
                aria-pressed={actionMode === 'photo'}
                onClick={() => setActionMode('photo')}
              >
                <Camera size={15} aria-hidden="true" />
                <span>{id ? 'Foto/Scan' : 'Photo/Scan'}</span>
              </button>
              <button
                type="button"
                className={`action-mode-btn${actionMode === 'catalog' ? ' active' : ''}`}
                aria-pressed={actionMode === 'catalog'}
                onClick={() => { setQuickMode('food'); setActionMode('catalog'); }}
              >
                <BookOpen size={15} aria-hidden="true" />
                <span>{id ? 'Katalog' : 'Catalog'}</span>
              </button>
              <button
                type="button"
                className="action-mode-btn"
                onClick={() => onOpenTodayMealCheck()}
                aria-describedby={viewingToday ? undefined : 'meal-check-date-hint'}
              >
                <Scale size={15} aria-hidden="true" />
                <span>{id ? 'Cek Menu' : 'Check Menu'}</span>
              </button>
            </div>

            {!viewingToday && <p id="meal-check-date-hint" className="section-meta" style={{ marginTop: 6 }}>
              {id ? 'Cek menu memakai catatan hari ini.' : 'Menu check uses today’s diary.'}
            </p>}

            {showMealCheck && (
              <Suspense fallback={<p className="section-meta" role="status">{txt.loading}</p>}>
                <MealCheck
                  key={`meal-check:${data.user.telegramId}:${selectedDate}`}
                  lang={lang}
                  dateKey={selectedDate}
                  targets={target}
                  goal={data.user.goal}
                  initialMode={mealCheckMode}
                  initialShare={initialShare}
                  initialDemoHandoff={initialDemoHandoff}
                  onClose={() => { onCloseMealCheck(); onClearShare?.(); onClearDemoHandoff?.(); }}
                  onRestartToday={(mode) => onOpenTodayMealCheck(mode, true)}
                  onBudgetSaved={onRefresh}
                  onLogged={async (logged) => {
                    setRecentLog(logged);
                    onClearShare?.();
                    onClearDemoHandoff?.();
                    await onRefresh();
                  }}
                />
              </Suspense>
            )}

            {actionMode === 'write' && (
              <div style={{ marginTop: 12, display: 'grid', gap: 10 }}>
                <SegmentedControl
                  size="sm"
                  ariaLabel={id ? 'Jenis catatan' : 'Entry type'}
                  value={quickMode}
                  onChange={(next) => {
                    clearQuickError();
                    setQuickMode(next);
                  }}
                  options={[
                    { value: 'food', label: <><Utensils size={14} aria-hidden="true" /> {txt.quickFoodLabel}</> },
                    { value: 'activity', label: <><Footprints size={14} aria-hidden="true" /> {txt.quickActivityLabel}</> }
                  ]}
                />

                {quickMode === 'food' && (
                  <div className="choice-chip-grid" role="group" aria-label={labels.mealType}>
                    {mealTypeOptions.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        className={`choice-chip${selectedMealType === opt.value ? ' active' : ''}`}
                        aria-pressed={selectedMealType === opt.value}
                        disabled={submitting}
                        onClick={() => setSelectedMealType(opt.value)}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}

                <UniversalCaptureBar
                  inputRef={quickInput}
                  value={quickMode === 'food' ? mealInput : activityInput}
                  onChange={(next) => {
                    clearQuickError();
                    if (quickMode === 'food') setMealInput(next);
                    else setActivityInput(next);
                  }}
                  onSubmit={(event) => {
                    event.preventDefault();
                    startQuickSave();
                  }}
                  placeholder={quickMode === 'food' ? txt.quickLogPlaceholder : txt.activityLogPlaceholder}
                  submitLabel={quickMode === 'food' ? txt.addMeal : txt.addActivity}
                  cameraLabel={id ? 'Foto / Scan' : 'Photo / Scan'}
                  onCameraClick={quickMode === 'food' ? () => setActionMode('photo') : undefined}
                  busy={submitting || pendingForForm}
                />
              </div>
            )}

            {actionMode === 'catalog' && (
              <Suspense fallback={<p className="section-meta" role="status">{txt.loading}</p>}>
                <CatalogLog
                  lang={lang}
                  busy={submitting || pendingForForm}
                  onSave={(reference) => startQuickSave(reference)}
                  onClose={() => setActionMode('write')}
                />
              </Suspense>
            )}

            {(actionMode === 'photo' || Boolean(resumePhoto)) && (
              <Suspense fallback={<p className="section-meta" role="status">{txt.loading}</p>}>
                <PhotoLog
                  key={`photo-${data.user.telegramId}`}
                  lang={lang}
                  owner={data.user.telegramId}
                  dateKey={selectedDate}
                  targets={target}
                  goal={data.user.goal}
                  onRefresh={onRefresh}
                  onDraftChange={refreshDrafts}
                  resume={resumePhoto}
                  onResume={() => setResumePhoto(undefined)}
                />
              </Suspense>
            )}

            {quickFeedback && (quickFeedback.kind === 'notice' ? <p role="status" className="quick-log-status">{quickFeedback.message}</p> :
              <div ref={quickAlert} id="quick-log-feedback" tabIndex={-1} role={submitting ? 'status' : 'alert'} className="error-banner quick-log-status">
                <p>{submitting ? (id ? 'Memeriksa penyimpanan…' : 'Checking save…') : quickFeedback.message}</p>
                {pendingQuickSave && <button className="btn btn-secondary" type="button" disabled={submitting}
                  onClick={() => void runQuickSave(pendingQuickSave.draft, pendingQuickSave.action)}>
                  {pendingQuickSave.action === 'remove' ? (id ? 'Hapus draf' : 'Remove draft') :
                    pendingQuickSave.action === 'retry' ? (id ? 'Coba simpan lagi' : 'Retry save') :
                      (id ? 'Periksa status' : 'Check status')}
                </button>}
              </div>)}

            <OfflineDraftQueue key={`offline-${data.user.telegramId}`} owner={data.user.telegramId} lang={lang} revision={offlineVersion}
              excludeId={pendingQuickSave?.draft.id} onPhoto={setResumePhoto} onSaved={showQuickReceipt} />

            {selectedDate <= data.todayKey && <RepeatMeals key={`repeat-meals:${data.user.telegramId}:${selectedDate}`} lang={lang}
              dateKey={selectedDate} todayKey={data.todayKey}
              refreshKey={`${pinVersion}:${data.selectedDateSignature}:${data.todaySignature}`} onRefresh={onRefresh} />}

            {batchLogs && <div className="quick-logged-card">
              <div role="status">
                <strong>{countLabel(batchLogs.length, 'meal', lang)} {id ? 'tersimpan' : 'saved'} · {
                  number(batchLogs.reduce((sum, log) => sum + log.totals.calories, 0))
                } {kcalUnit}</strong>
              </div>
              <ul>{batchLogs.map((log) => {
                const name = capitalize(log.items.map((item) => item.name).join(', '), lang);
                return <li key={log.id} className="component-row">
                  <span><strong>{mealLabel(log.mealType, lang)}</strong> · {name} · {number(log.totals.calories)} {kcalUnit}</span>
                  <button type="button" className="btn btn-secondary" onClick={(event) => openFoodModal(log, event.currentTarget)}
                    aria-label={`${txt.editMealEntry} ${name}`}><Pencil size={12} aria-hidden="true" /> {txt.editEntry}</button>
                </li>;
              })}</ul>
              {batchError && <p role="alert" className="error-banner">{batchError}</p>}
              <div className="quick-logged-actions">
                <button type="button" className="btn btn-secondary" disabled={undoingBatch} onClick={() => void undoBatch()}>
                  {id ? 'Urungkan semua' : 'Undo all'}
                </button>
                <button type="button" className="btn btn-ghost" disabled={undoingBatch} onClick={() => setBatchReceipt(undefined)}>
                  {id ? 'Tutup' : 'Dismiss'}
                </button>
              </div>
            </div>}

            {recentLog && (
              <div className="quick-logged-card" role="status">
                <div className="quick-logged-top">
                  <strong>
                    {id ? 'Tersimpan · ' : 'Logged · '}
                    {capitalize(recentLog.items.map((i) => i.name).join(', '), lang)}
                  </strong>
                  <button type="button" className="btn btn-ghost" aria-label={id ? 'Tutup' : 'Dismiss'} onClick={() => setRecentLog(null)}>
                    <X size={16} aria-hidden="true" />
                  </button>
                </div>
                <div className="quick-logged-macros">
                  {number(recentLog.totals.calories)} {kcalUnit} · {txt.protein} {number(recentLog.totals.proteinG)}g · {txt.carbs} {number(recentLog.totals.carbsG)}g · {txt.fat} {number(recentLog.totals.fatG)}g
                </div>
                <div className="receipt-tweak-chips" role="group" aria-label={id ? 'Ubah porsi cepat' : 'Quick portion'}>
                  {[0.5, 1, 1.5].map((mult) => (
                    <button
                      key={mult}
                      type="button"
                      className={`choice-chip${recentLog.multiplier === mult ? ' active' : ''}`}
                      disabled={mutatingLogId === recentLog.id}
                      aria-pressed={recentLog.multiplier === mult}
                      onClick={() => void scaleRecentLog(recentLog, mult)}
                    >
                      {mult === 0.5 ? '½x' : `${mult}x`}
                    </button>
                  ))}
                </div>
                <div className="receipt-tweak-chips" role="group" aria-label={id ? 'Tambahan kalori tersembunyi' : 'Hidden calorie tweaks'}>
                  {HIDDEN_CAL_TWEAKS.map((tweak) => {
                    const label = id ? tweak.idLabel : tweak.enLabel;
                    return (
                      <button
                        key={tweak.key}
                        type="button"
                        className="choice-chip"
                        disabled={mutatingLogId === recentLog.id || recentLog.items.length >= 30}
                        onClick={() => void appendHiddenCalTweak(recentLog, tweak.query, tweak.grams, label)}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
                <div className="quick-logged-actions">
                  <button type="button" className="btn btn-secondary" disabled={mutatingLogId === recentLog.id}
                    onClick={(event) => openFoodModal(recentLog, event.currentTarget)}>
                    <Pencil size={12} aria-hidden="true" /> {id ? 'Ubah porsi' : 'Edit portion'}
                  </button>
                </div>
              </div>
            )}
          </section>

          {mutationToast && (
            <div className="kalre-toast" role="status">
              <span>{mutationToast}</span>
              <button type="button" className="btn btn-ghost" onClick={() => setMutationToast('')} aria-label={id ? 'Tutup' : 'Dismiss'}>
                <X size={15} aria-hidden="true" />
              </button>
            </div>
          )}
          {mutationError && <p className="error-banner" role="alert">{mutationError}</p>}

          {/* Daily Summary */}
          <section className="card daily-insight" aria-labelledby="daily-insight-title" aria-busy={loadingInsight}>
            <div className="dashboard-card-heading">
              <h2 className="dashboard-section-title" id="daily-insight-title">
                {id ? 'Ringkasan hari ini' : 'Daily summary'}
              </h2>
              <button type="button" className="btn btn-secondary" onClick={handleLoadInsight} disabled={loadingInsight}>
                {loadingInsight ? '…' : dayInsight ? txt.refreshInsight : labels.viewSummary}
              </button>
            </div>
            {insightError && <p tabIndex={-1} ref={insightAlert} role="alert" className="error-banner">{insightError}</p>}
            {isInsightStale ? (
              <p className="insight-status"><AlertTriangle size={15} aria-hidden="true" /> {labels.staleInsight}</p>
            ) : dayInsight ? (
              <div className="insight-copy" aria-live="polite">
                <strong>{dayInsight.headline}</strong>
                <p>{dayInsight.feedback}</p>
                {dayInsight.suggestions.length > 0 && (
                  <ul>{dayInsight.suggestions.map((suggestion, index) => <li key={index}>{suggestion}</li>)}</ul>
                )}
              </div>
            ) : null}
          </section>

          {/* Meal Sections: Sarapan · Makan Siang · Makan Malam · Camilan */}
          <section className="card" data-diary-list aria-labelledby="diary-meals-title">
            <div className="dashboard-card-heading">
              <h2 className="dashboard-section-title" id="diary-meals-title" tabIndex={-1}>{txt.todayMeals}</h2>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                {selectedDate <= data.todayKey && (
                  <DiaryStatus
                    key={`${selectedDate}:${data.selectedDateSignature}`}
                    compact
                    day={data.diaryDay?.dateKey === selectedDate ? data.diaryDay : { dateKey: selectedDate, status: 'unsure', skipped: [] }}
                    logged={data.selectedDateLogs}
                    targetCalories={target.calories}
                    lang={lang}
                    onRefresh={onRefresh}
                  />
                )}
                <span className="meal-badge">{number(totals.calories)} {kcalUnit}</span>
              </div>
            </div>

            {data.selectedDateLogs.length === 0 ? (
              <div className="empty-state-box">
                <p className="muted">{txt.noMeals}</p>
                <div className="meal-tools-actions">
                  <button type="button" className="btn btn-primary" onClick={() => focusWriter()}>
                    <Plus size={15} aria-hidden="true" /> {id ? 'Catat makanan' : 'Log a meal'}
                  </button>
                  <button type="button" className="btn btn-secondary" onClick={() => setActionMode('photo')}>
                    <Camera size={15} aria-hidden="true" /> {id ? 'Foto / Scan' : 'Photo / Scan'}
                  </button>
                  <button type="button" className="btn btn-secondary" onClick={() => { setQuickMode('food'); setActionMode('catalog'); }}>
                    <BookOpen size={15} aria-hidden="true" /> {id ? 'Buka Katalog' : 'Browse Catalog'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="meal-sections-stack">
                {MEAL_SECTIONS.map((slot) => {
                  const entries = groupedLogs[slot];
                  const slotCalories = entries.reduce((sum, item) => sum + item.totals.calories, 0);
                  const slotTitle = mealLabel(slot, lang);
                  return (
                    <div key={slot} className="meal-section-group">
                      <div className="meal-section-header">
                        <div className="meal-section-title-row">
                          <h3>{slotTitle}</h3>
                          <span className="section-meta">{number(slotCalories)} {kcalUnit}</span>
                        </div>
                        <button
                          type="button"
                          className="icon-circle-btn meal-section-add"
                          aria-label={id ? `Tambah ${slotTitle}` : `Add ${slotTitle}`}
                          onClick={() => focusWriter(slot, 'food')}
                        >
                          <Plus size={16} aria-hidden="true" />
                        </button>
                      </div>

                      {entries.map((log) => {
                        const name = capitalize(log.items.map((item) => item.name).join(', '), lang);
                        const pickerOpen = mealPickerOpenId === log.id;
                        const breakdownOpen = Boolean(expandedBreakdowns[log.id]);
                        return (
                          <div key={log.id} className="meal-item">
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <div className="meal-entry-name">{name}</div>
                              <div className="muted" style={{ fontSize: 12.5 }}>
                                {number(log.totals.calories)} {kcalUnit} · {txt.protein} {number(log.totals.proteinG)} g · {txt.carbs} {number(log.totals.carbsG)} g · {txt.fat} {number(log.totals.fatG)} g
                                {log.paidIdr != null && ` · ${formatRupiah(log.paidIdr, lang)}`}
                              </div>

                              <div className="meal-row-tools">
                                <button
                                  type="button"
                                  className="pill-btn meal-slot-btn"
                                  aria-expanded={pickerOpen}
                                  disabled={mutatingLogId === log.id}
                                  onClick={() => setMealPickerOpenId(pickerOpen ? null : log.id)}
                                >
                                  <span>{slotTitle}</span>
                                  <ChevronDown size={13} aria-hidden="true" />
                                </button>
                                {log.items.length > 0 && (
                                  <button
                                    type="button"
                                    className="pill-btn"
                                    aria-expanded={breakdownOpen}
                                    onClick={() => setExpandedBreakdowns((prev) => ({ ...prev, [log.id]: !breakdownOpen }))}
                                  >
                                    <span>{id ? `Bahan (${log.items.length})` : `Items (${log.items.length})`}</span>
                                    <ChevronDown size={13} className={breakdownOpen ? 'is-open' : ''} aria-hidden="true" />
                                  </button>
                                )}
                              </div>

                              {pickerOpen && (
                                <div className="choice-chip-grid" role="group" aria-label={`${labels.mealType} · ${name}`} style={{ marginTop: 6 }}>
                                  {MEAL_SECTIONS.map((nextSlot) => (
                                    <button
                                      key={nextSlot}
                                      type="button"
                                      className={`choice-chip${log.mealType === nextSlot ? ' active' : ''}`}
                                      aria-pressed={log.mealType === nextSlot}
                                      disabled={mutatingLogId === log.id}
                                      onClick={() => void moveMealType(log, nextSlot)}
                                    >
                                      {mealLabel(nextSlot, lang)}
                                    </button>
                                  ))}
                                </div>
                              )}

                              {breakdownOpen && log.items.length > 0 && (
                                <ul className="meal-breakdown-list">
                                  {log.items.map((item, idx) => (
                                    <li key={idx}>
                                      <span>
                                        {capitalize(item.name, lang)} ({foodPortionLabel(item, lang, log.multiplier)})
                                        {(item.evidence || item.referenceId !== undefined) && (
                                          <span className="meal-breakdown-tag">{foodEvidenceLabel(item, lang)}</span>
                                        )}
                                      </span>
                                      <b>{number(item.calories)} {kcalUnit} · {nutrientLabel('protein', item.proteinG, lang)}</b>
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </div>

                            <div className="meal-actions">
                              <button
                                type="button"
                                className="btn btn-secondary"
                                data-diary-edit
                                aria-label={`${txt.editMealEntry} ${name}`}
                                onClick={(event) => openFoodModal(log, event.currentTarget)}
                              >
                                <Pencil size={13} aria-hidden="true" /> {txt.editEntry}
                              </button>
                              <button
                                type="button"
                                className="btn btn-ghost"
                                aria-label={`${txt.deleteMealEntry} ${name}`}
                                onClick={(event) => openFoodModal(log, event.currentTarget, true)}
                              >
                                <Trash2 size={16} aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Activities List */}
          <section className="card" data-diary-list aria-labelledby="diary-activities-title">
            <div className="dashboard-card-heading">
              <h2 className="dashboard-section-title" id="diary-activities-title" tabIndex={-1}>{txt.todayActivities}</h2>
              <span className="meal-badge">{number(burned)} {kcalUnit} · {activityDurationLabel({
                durationMin: actTotals.durationMin, reportedDurationSeconds: actTotals.durationSeconds
              }, lang)}</span>
            </div>
            {data.selectedDateActivities.length === 0 ? (
              <div className="empty-state-box">
                <p className="muted">{txt.noActivities}</p>
                <button type="button" className="btn btn-secondary" onClick={() => focusWriter(undefined, 'activity')}>
                  <Footprints size={15} aria-hidden="true" /> {id ? 'Catat aktivitas' : 'Log workout'}
                </button>
              </div>
            ) : (
              data.selectedDateActivities.map((act) => (
                <div key={act.id} className="meal-item">
                  <div style={{ minWidth: 0, flex: 1 }}>
                    {act.intensity && <span className="meal-badge">{intensityLabel(act.intensity, lang)}</span>}
                    <div style={{ fontWeight: 600, fontSize: 14 }}>{capitalize(act.name, lang)}</div>
                    <div className="muted" style={{ fontSize: 12.5 }}>
                      {activityDurationLabel(act, lang)} · {number(act.caloriesBurned)} {kcalUnit}
                    </div>
                  </div>
                  <div className="meal-actions">
                    <button
                      type="button"
                      className="btn btn-secondary"
                      data-diary-edit
                      aria-label={`${txt.editWorkoutEntry} ${act.name}`}
                      onClick={(event) => openActivityModal(act, event.currentTarget)}
                    >
                      <Pencil size={13} aria-hidden="true" /> {txt.editEntry}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      aria-label={`${txt.deleteWorkoutEntry} ${act.name}`}
                      onClick={(event) => openActivityModal(act, event.currentTarget, true)}
                    >
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </section>

          {/* Single Quiet Info Link & Drawer */}
          <div className="info-drawer-footer">
            <button type="button" className="info-drawer-trigger" onClick={() => setInfoOpen(true)}>
              <Info size={14} aria-hidden="true" />
              <span>{id ? 'Tentang estimasi' : 'About estimates'}</span>
            </button>
          </div>

          <BottomSheetModal
            open={infoOpen}
            onClose={() => setInfoOpen(false)}
            title={id ? 'Tentang estimasi nutrisi' : 'About nutrition estimates'}
            closeLabel={txt.closeDialog}
          >
            <GroupedSection>
              <ListRow
                title={id ? 'Sumber data pangan' : 'Reference nutrition data'}
                subtitle={id
                  ? 'TKPI 2017, USDA FoodData Central, katalog Kalre, dan label nilai gizi BPOM/kemasan.'
                  : 'TKPI 2017, USDA FoodData Central, the Kalre catalog, and BPOM/package nutrition labels.'}
              />
              <ListRow
                title={id ? 'Target & aktivitas' : 'Targets & workout burn'}
                subtitle={id
                  ? 'Target harian memakai rumus EER-2023 (atau standar 2.000 kkal) dan olahraga mengacu pada Compendium of Physical Activities.'
                  : 'Daily targets use EER-2023 (or 2,000 kcal starter defaults) and workouts follow the Compendium of Physical Activities.'}
              />
              <ListRow
                title={id ? 'Catatan akurasi' : 'Accuracy note'}
                subtitle={id
                  ? 'Semua angka bersifat edukatif; resep dan ukuran porsi tiap penjual bisa berbeda.'
                  : 'All estimates are educational; vendor recipes and actual serving sizes vary.'}
              />
            </GroupedSection>
          </BottomSheetModal>
        </>
      )}

      <Suspense fallback={null}>
        {editingFood && <FoodEntryEditor key={editingFood.id} log={editingFood} lang={lang}
          trigger={editLauncher.current} initialDelete={initialDelete} onClose={() => setEditingFood(null)}
          onUpdated={(saved) => {
            setRecentLog((recent) => recent?.id === saved.id ? saved : recent);
            return onRefresh();
          }}
          onRemoved={() => {
            setMutationToast('');
            setRecentLog((recent) => recent?.id === editingFood.id ? null : recent);
            setBatchReceipt((receipt) => receipt?.logs.some((entry) => entry.id === editingFood.id) ? undefined : receipt);
            return onRefresh();
          }} onPinned={() => setPinVersion((version) => version + 1)} />}
        {editingActivity && <ActivityEntryEditor key={editingActivity.id} activity={editingActivity} lang={lang}
          trigger={editLauncher.current} initialDelete={initialDelete} onClose={() => setEditingActivity(null)}
          onUpdated={onRefresh} />}
      </Suspense>
    </div>
  );
}
