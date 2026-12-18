import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  CalendarDays,
  Camera,
  MessageCircle,
  Scale,
  Utensils
} from 'lucide-react';
import { api, ApiError, getTelegramInitData, type DashboardPayload } from './api/client';
import { TodayTab } from './components/TodayTab';
import { botUrl } from './utils/botLink';
import type { SettingsPane } from './components/SettingsPage';
import type { ProgressSection } from './components/ProgressTab';
import { listLocalDrafts, rememberDraftProfile } from './utils/offlineDrafts';
import { appLanguage, saveAppLanguage } from './utils/appLanguage';
import { clearDemoHandoff, DEMO_HANDOFF_PARAM, demoHandoffRequested, demoHandoffWarning, readDemoHandoff, type DemoHandoff } from './utils/demoHandoff';
import { consumeSharedIntake, HANDOFF_QUERY_KEYS, handoffToSharedIntake, parseHandoffV1, type SharedIntake } from './utils/shareTarget';
import { listenNativeShares, readPendingNativeShare } from './utils/native';
import { initTelegramMiniApp, syncTelegramBackButton } from './utils/telegram';
import { getGrowthVisit } from './utils/growth';
import { showRenewalNotification } from './utils/install';
import { apiErrorMessage } from './i18n/apiFeedback';
import { dashboardText } from './i18n/dashboard';
import { shellText } from './i18n/shell';
import { uiText, type Language } from './i18n/translations';
import { applyThemeAttribute, persistTheme, readSavedTheme, type KalreTheme } from './utils/theme';
import { AdaptiveAppShell, BottomSheetModal, Button, DailyLoadingSkeleton, GroupedSection, ListRow, StatusBanner } from './components/ui';

type Tab = 'today' | 'plans' | 'progress' | 'consult' | 'settings';

const ProgressTab = lazy(async () => ({ default: (await import('./components/ProgressTab')).ProgressTab }));
const PlansTab = lazy(() => import('./components/PlansTab').then(({ PlansTab }) => ({ default: PlansTab })));
const ConsultTab = lazy(() => import('./components/ConsultTab').then(({ ConsultTab }) => ({ default: ConsultTab })));
const SettingsPage = lazy(() => import('./components/SettingsPage').then(({ SettingsPage }) => ({ default: SettingsPage })));
const MembershipPanel = lazy(() => import('./components/MembershipPanel').then(({ MembershipPanel }) => ({ default: MembershipPanel })));
const ReadOnlyHistory = lazy(() => import('./components/ReadOnlyHistory').then(({ ReadOnlyHistory }) => ({ default: ReadOnlyHistory })));

export function App({ onSignOut, onAccessChange, initialLanguage }: {
  onSignOut?: () => void; onAccessChange?: () => Promise<void>; initialLanguage?: Language;
} = {}) {
  const [tab, setTab] = useState<Tab>(() => {
    const initial = new URLSearchParams(window.location.search).get('tab');
    if (initial === 'plans') return 'plans';
    if (initial === 'progress' || initial === 'reviews') return 'progress';
    if (initial === 'consult') return 'consult';
    if (initial === 'settings' || initial === 'account' || initial === 'membership' || initial === 'admin') return 'settings';
    return 'today';
  });
  const [progressSection, setProgressSection] = useState<ProgressSection>(() =>
    new URLSearchParams(window.location.search).get('tab') === 'reviews' ? 'reviews' : 'trends'
  );
  const [settingsPane, setSettingsPane] = useState<SettingsPane>(() => {
    const initial = new URLSearchParams(window.location.search).get('tab');
    if (initial === 'membership') return 'membership';
    if (initial === 'account') return 'account';
    if (initial === 'admin') return 'admin';
    if (initial === 'settings') return 'preferences';
    return 'profile';
  });
  const [settingsDetailOnMobile, setSettingsDetailOnMobile] = useState<boolean>(() => {
    const initial = new URLSearchParams(window.location.search).get('tab');
    return initial === 'account' || initial === 'membership' || initial === 'admin' || initial === 'settings';
  });
  const [days, setDays] = useState<7 | 30>(7);
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [mealCheckMode, setMealCheckMode] = useState<'single' | 'comparison'>();
  const [quickCaptureOpen, setQuickCaptureOpen] = useState(false);
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [lang, setLang] = useState<Language>(() => initialLanguage ?? appLanguage());
  const [theme, setTheme] = useState<KalreTheme>(readSavedTheme);
  const [rawError, setRawError] = useState<unknown>(undefined);
  const [errorCode, setErrorCode] = useState<string>();
  const [accessExpired, setAccessExpired] = useState(false);
  const [sharedIntake, setSharedIntake] = useState<SharedIntake | null>(null);
  const [demoHandoff, setDemoHandoff] = useState<DemoHandoff | null>(null);
  const [demoHandoffIncomplete, setDemoHandoffIncomplete] = useState(false);
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyNotice, setVerifyNotice] = useState('');
  const request = useRef(0);
  const dashboardQuery = useRef({ days, selectedDate });
  const handledShortcut = useRef(false);
  const handledShare = useRef(false);
  const handledHandoff = useRef(false);

  useEffect(() => {
    applyThemeAttribute(theme);
  }, [theme]);

  const selectTheme = useCallback((next: KalreTheme) => {
    setTheme(next);
    persistTheme(next);
  }, []);

  const load = useCallback(
    async () => {
      const version = ++request.current;
      const query = dashboardQuery.current;
      try {
        setRawError(undefined);
        setErrorCode(undefined);
        setAccessExpired(false);
        const payload = await api.getDashboard(query.days, query.selectedDate || undefined);
        if (version !== request.current) return;
        setData(payload);
        setLang(payload.user.language);
        saveAppLanguage(payload.user.language);
      } catch (err) {
        const unavailable = err instanceof ApiError && err.code === 'ACCESS_REQUIRED';
        if (version === request.current && unavailable && !onAccessChange) {
          const account = await api.getAccount().catch(() => undefined);
          if (version === request.current && account?.language) {
            setLang(account.language);
            saveAppLanguage(account.language);
          }
        }
        if (version === request.current) {
          setRawError(err);
          setErrorCode(err instanceof ApiError ? err.code : undefined);
          setAccessExpired(err instanceof ApiError && err.code === 'ACCESS_REQUIRED' && err.reason === 'expired');
          if (err instanceof ApiError && (err.code === 'ACCESS_REQUIRED' || err.code === 'TELEGRAM_SESSION_EXPIRED')) {
            setData(null);
            if (onAccessChange) void onAccessChange();
          }
        }
      }
    },
    [onAccessChange]
  );

  useEffect(() => {
    if (getTelegramInitData()) return;
    let active = true;
    let unsubscribe: () => void = () => {};
    void (async () => {
      try {
        const [{ onAuthStateChanged }, { webAuth }] = await Promise.all([
          import('firebase/auth'),
          import('./api/browserAuth')
        ]);
        if (!active) return;
        unsubscribe = onAuthStateChanged(webAuth, (fbUser) => {
          const isOAuth = Boolean(
            fbUser?.providerData.some((p) => p.providerId === 'google.com' || p.providerId === 'apple.com')
          );
          if (fbUser && !fbUser.emailVerified && !isOAuth) {
            setUnverifiedEmail(fbUser.email ?? '');
          } else {
            setUnverifiedEmail(null);
            setVerifyNotice('');
          }
        });
      } catch {
        // ignore in environments without Firebase auth
      }
    })();
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    return initTelegramMiniApp({
      onThemeFallback: (next) => setTheme(next)
    });
  }, []);

  useEffect(() => {
    return syncTelegramBackButton(tab !== 'today', () => {
      setTab('today');
      setMealCheckMode(undefined);
      window.scrollTo(0, 0);
    });
  }, [tab]);

  useEffect(() => {
    dashboardQuery.current = { days, selectedDate };
    void load();
  }, [days, selectedDate, load]);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = lang === 'id' ? 'Kalre · Dasbor nutrisi' : 'Kalre · Nutrition dashboard';
  }, [lang]);
  const owner = data?.user.telegramId;
  const timezone = data?.user.timezone;
  const expiry = data?.accessExpiresAt;
  useEffect(() => {
    if (!owner) return;
    rememberDraftProfile(owner, timezone);
    const visit = getGrowthVisit();
    if (visit) void api.claimGrowthVisit(visit.id).catch(() => {});
  }, [owner, timezone]);
  useEffect(() => {
    if (owner && expiry) void showRenewalNotification(owner, expiry, lang);
  }, [owner, expiry, lang]);
  useEffect(() => {
    if (!owner || handledShortcut.current || new URLSearchParams(location.search).get('capture') !== 'photo') return;
    handledShortcut.current = true;
    clearDemoHandoff();
    document.getElementById('quick-log-title')?.scrollIntoView({ block: 'center' });
  }, [owner]);
  useEffect(() => {
    if (!owner || handledHandoff.current || !demoHandoffRequested(window.location.search)) return;
    handledHandoff.current = true;
    const saved = readDemoHandoff();
    const params = new URLSearchParams(window.location.search);
    const hasExplicitRoute =
      Boolean(params.get('tab')) ||
      params.get('capture') === 'photo' ||
      params.get('shared') === '1' ||
      params.get('handoff') === 'v1';
    const consumeIntent = () => {
      // Preserve URL changes made by the share and route handlers.
      const url = new URL(window.location.href);
      url.searchParams.delete(DEMO_HANDOFF_PARAM);
      window.history.replaceState(window.history.state, '', url);
    };
    if (hasExplicitRoute || accessExpired || sharedIntake) {
      clearDemoHandoff();
      consumeIntent();
      return;
    }
    if (!saved) {
      consumeIntent();
      setDemoHandoffIncomplete(true);
      return;
    }
    void listLocalDrafts(owner)
      .then((drafts) => {
        consumeIntent();
        if (drafts.length > 0) {
          clearDemoHandoff();
          return;
        }
        setTab('today');
        setDemoHandoff(saved);
      })
      .catch(() => {
        consumeIntent();
        setTab('today');
        setDemoHandoff(saved);
      });
  }, [owner, accessExpired, sharedIntake]);
  useEffect(() => {
    if (!owner || handledShare.current) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('handoff') === 'v1') {
      handledShare.current = true;
      const handoff = parseHandoffV1(window.location.search);
      for (const key of HANDOFF_QUERY_KEYS) params.delete(key);
      const nextSearch = params.toString();
      window.history.replaceState(
        null,
        '',
        `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`
      );
      if (handoff) {
        setTab('today');
        setSharedIntake(handoffToSharedIntake(handoff));
      }
      return;
    }
    if (params.get('shared') === '1') {
      handledShare.current = true;
      params.delete('shared');
      const nextSearch = params.toString();
      window.history.replaceState(null, '', `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}`);
      void consumeSharedIntake().then((intake) => {
        if (!intake) return;
        setTab('today');
        setSharedIntake(intake);
      });
      return;
    }
    void readPendingNativeShare().then((intake) => {
      if (!intake) return;
      handledShare.current = true;
      setTab('today');
      setSharedIntake(intake);
    });
  }, [owner]);
  useEffect(() => {
    if (!owner) return;
    let unsub = () => {};
    void listenNativeShares((intake) => {
      setTab('today');
      setSharedIntake(intake);
    }).then((cleanup) => { unsub = cleanup; });
    return () => unsub();
  }, [owner]);

  const toggleLanguage = async () => {
    const next: Language = lang === 'id' ? 'en' : 'id';
    setLang(next);
    saveAppLanguage(next);
    await api.setLanguage(next).catch(() => {});
    await load();
  };

  const error = rawError !== undefined ? apiErrorMessage(rawError, lang, 'DASHBOARD_LOAD_FAILED') : '';
  const txt = uiText[lang];
  const shell = shellText[lang];
  const labels = dashboardText[lang];
  const activeDate = data?.selectedDateKey ?? '';
  const requestedDate = selectedDate || data?.todayKey || '';
  const dateSwitchError = data && requestedDate && requestedDate !== data.selectedDateKey ? error : '';
  const expiredAccount = accessExpired && tab === 'settings' && settingsPane === 'account';

  const openTodayMealCheck = (mode: 'single' | 'comparison' = 'single', refreshDate = false) => {
    setTab('today');
    setMealCheckMode(mode);
    if (activeDate !== data?.todayKey || refreshDate) {
      if (selectedDate) setSelectedDate('');
      else void load();
    }
  };

  const navigate = (next: Tab) => {
    setTab(next);
    if (next !== 'today') setMealCheckMode(undefined);
    if (next !== tab) window.scrollTo(0, 0);
  };
  const openSettings = (pane: SettingsPane = 'profile', openDetailMobile = false) => {
    setSettingsPane(pane);
    setSettingsDetailOnMobile(openDetailMobile);
    navigate('settings');
  };

  const navItems = [
    { key: 'today', label: txt.tabToday, Icon: Utensils },
    { key: 'plans', label: txt.tabPlans, Icon: CalendarDays },
    { key: 'progress', label: txt.tabProgress, Icon: BarChart3 },
    { key: 'consult', label: shell.tabConsult, Icon: MessageCircle }
  ] as const;

  const resendVerificationEmail = async () => {
    setVerifyBusy(true);
    setVerifyNotice('');
    try {
      const [{ sendEmailVerification }, { webAuth }] = await Promise.all([
        import('firebase/auth'),
        import('./api/browserAuth')
      ]);
      const current = webAuth.currentUser;
      if (!current) return;
      await sendEmailVerification(current, { url: `${location.origin}/app` });
      setVerifyNotice(shell.verifySent);
    } catch {
      setVerifyNotice(shell.verifyResendError);
    } finally {
      setVerifyBusy(false);
    }
  };

  const checkVerificationStatus = async () => {
    setVerifyBusy(true);
    setVerifyNotice('');
    try {
      const { webAuth } = await import('./api/browserAuth');
      const current = webAuth.currentUser;
      if (!current) return;
      await current.reload();
      await current.getIdToken(true);
      if (webAuth.currentUser?.emailVerified) {
        setUnverifiedEmail(null);
      } else {
        setVerifyNotice(shell.verifyNotYet);
      }
    } catch {
      setVerifyNotice(shell.verifyCheckError);
    } finally {
      setVerifyBusy(false);
    }
  };

  const setLanguage = async (next: Language) => {
    if (next === lang) return;
    await toggleLanguage();
  };

  return (
    <AdaptiveAppShell
      shellClassName={onSignOut ? 'browser-dashboard' : 'telegram-dashboard'}
      navItems={navItems}
      activeKey={tab}
      onSelectNav={(key) => navigate(key as Tab)}
      showPrimaryNav={!accessExpired}
      isSettingsActive={tab === 'settings' && settingsPane !== 'admin'}
      isAdminActive={tab === 'settings' && settingsPane === 'admin'}
      showAdmin={Boolean(data?.isAdmin)}
      onOpenSettings={() => openSettings(data ? 'profile' : 'account')}
      onOpenAdmin={() => openSettings('admin', true)}
      onSignOut={onSignOut}
      onQuickAction={() => setQuickCaptureOpen(true)}
      quickActionLabel={shell.quickCaptureAction}
      theme={theme}
      onToggleTheme={() => selectTheme(theme === 'kalre' ? 'kalre-dark' : 'kalre')}
      lang={lang}
      onChangeLang={(next) => void setLanguage(next)}
      labels={{
        navigation: labels.navigation,
        settings: shell.settings,
        admin: txt.tabAdmin,
        signOut: shell.signOut,
        themeToggle: txt.themeLabel,
        languageGroup: shell.languageGroup
      }}
    >
      {unverifiedEmail !== null && (
        <StatusBanner
          tone="info"
          action={
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <Button variant="primary" size="sm" disabled={verifyBusy} onClick={() => void resendVerificationEmail()}>
                {shell.verifyEmailResend}
              </Button>
              <Button variant="secondary" size="sm" disabled={verifyBusy} onClick={() => void checkVerificationStatus()}>
                {shell.verifyEmailCheck}
              </Button>
            </div>
          }
        >
          <p style={{ margin: 0 }}>
            {shell.verifyEmailPrompt}{unverifiedEmail ? ` (${unverifiedEmail})` : ''}
          </p>
          {verifyNotice && <p className="muted" style={{ marginTop: 6, marginBottom: 0 }}>{verifyNotice}</p>}
        </StatusBanner>
      )}
      {error && !accessExpired && !(tab === 'today' && dateSwitchError) && (
        <StatusBanner tone="error" role="alert">
          {errorCode === 'ACCESS_REQUIRED' && !onSignOut ? (
            <a href={botUrl}>{shell.openBotTrial}</a>
          ) : (
            error
          )}
        </StatusBanner>
      )}
      {demoHandoffIncomplete && (
        <StatusBanner tone="error" role="status">
          {demoHandoffWarning(lang)}
        </StatusBanner>
      )}

      <main className="dashboard-main">
        <Suspense fallback={<DailyLoadingSkeleton label={txt.loading} withHeader />}>
          {!data && !error && <DailyLoadingSkeleton label={txt.loading} withHeader />}
          {accessExpired && !expiredAccount && (
            <>
              <div className="membership-section"><MembershipPanel lang={lang} historyLink /></div>
              <ReadOnlyHistory lang={lang} />
            </>
          )}
          {tab === 'settings' && (!accessExpired || expiredAccount) && (
            <SettingsPage
              data={data}
              lang={lang}
              theme={theme}
              pane={settingsPane}
              mobileDetailOpen={settingsDetailOnMobile}
              onMobileDetailChange={setSettingsDetailOnMobile}
              onSelectPane={setSettingsPane}
              onToggleTheme={selectTheme}
              onToggleLang={() => void toggleLanguage()}
              onRefresh={load}
              onSignOut={onSignOut}
              onBack={() => navigate('today')}
              showInstallControls={!!onSignOut}
            />
          )}
          {data && !accessExpired && (
            <>
              {tab === 'today' && (
                <TodayTab
                  key={data.user.telegramId}
                  data={data}
                  lang={lang}
                  selectedDate={requestedDate}
                  dateSwitchError={dateSwitchError}
                  onRetryDateSwitch={() => void load()}
                  onSelectDate={(d) => { setMealCheckMode(undefined); setSelectedDate(d === data.todayKey ? '' : d); }}
                  onRefresh={load}
                  mealCheckMode={mealCheckMode}
                  onOpenTodayMealCheck={openTodayMealCheck}
                  onCloseMealCheck={() => setMealCheckMode(undefined)}
                  onOpenPlans={() => navigate('plans')}
                  initialShare={sharedIntake}
                  onClearShare={() => setSharedIntake(null)}
                  initialDemoHandoff={demoHandoff}
                  onClearDemoHandoff={() => { clearDemoHandoff(); setDemoHandoff(null); }}
                />
              )}
              {tab === 'progress' && (
                <ProgressTab
                  data={data}
                  lang={lang}
                  days={data.series.length === 30 ? 30 : 7}
                  section={progressSection}
                  onSectionChange={setProgressSection}
                  onChangeDays={(d) => setDays(d)}
                  onJumpToDate={(d) => {
                    setMealCheckMode(undefined);
                    setSelectedDate(d === data.todayKey ? '' : d);
                    navigate('today');
                  }}
                  onRefresh={load}
                  onSettings={() => openSettings('preferences', true)}
                  onToday={() => {
                    setMealCheckMode(undefined);
                    setSelectedDate('');
                    navigate('today');
                  }}
                />
              )}
              {tab === 'plans' && (
                <PlansTab
                  data={data}
                  lang={lang}
                  selectedDate={activeDate}
                  onSelectDate={setSelectedDate}
                  onRefresh={load}
                />
              )}
              {tab === 'consult' && <ConsultTab lang={lang} />}
            </>
          )}
        </Suspense>
      </main>

      <BottomSheetModal
        open={quickCaptureOpen}
        onClose={() => setQuickCaptureOpen(false)}
        title={shell.quickCaptureTitle}
        closeLabel={shell.close}
      >
        <GroupedSection>
          <ListRow
            icon={<Utensils size={17} aria-hidden="true" />}
            title={txt.addMeal}
            subtitle={shell.quickCaptureFoodHint}
            showChevron
            onClick={() => {
              setQuickCaptureOpen(false);
              navigate('today');
              window.setTimeout(() => {
                document.querySelector<HTMLInputElement>('.ds-capture-input')?.focus();
              }, 80);
            }}
          />
          <ListRow
            icon={<Camera size={17} aria-hidden="true" />}
            title={shell.quickCaptureAction}
            subtitle={shell.quickCapturePhotoHint}
            showChevron
            onClick={() => {
              setQuickCaptureOpen(false);
              openTodayMealCheck('single', true);
            }}
          />
          <ListRow
            icon={<Scale size={17} aria-hidden="true" />}
            title={txt.tabPlans}
            subtitle={shell.quickCaptureCompareHint}
            showChevron
            onClick={() => {
              setQuickCaptureOpen(false);
              openTodayMealCheck('comparison', true);
            }}
          />
        </GroupedSection>
      </BottomSheetModal>
    </AdaptiveAppShell>
  );
}
