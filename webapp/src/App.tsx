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
import { consumeSharedIntake, type SharedIntake } from './utils/shareTarget';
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

function parseAppRouteFromLocation(): {
  tab: Tab;
  progressSection: ProgressSection;
  settingsPane: SettingsPane;
  settingsDetailOnMobile: boolean;
} {
  const path = window.location.pathname.replace(/\/+$/, '') || '/app';
  const legacyTab = new URLSearchParams(window.location.search).get('tab');

  if (path === '/app/plans' || (path === '/app' && legacyTab === 'plans')) {
    return { tab: 'plans', progressSection: 'trends', settingsPane: 'profile', settingsDetailOnMobile: false };
  }
  if (path === '/app/reviews' || path === '/app/progress/reviews' || (path === '/app' && legacyTab === 'reviews')) {
    return { tab: 'progress', progressSection: 'reviews', settingsPane: 'profile', settingsDetailOnMobile: false };
  }
  if (path === '/app/progress' || path === '/app/progress/trends' || (path === '/app' && legacyTab === 'progress')) {
    return { tab: 'progress', progressSection: 'trends', settingsPane: 'profile', settingsDetailOnMobile: false };
  }
  if (path === '/app/consult' || (path === '/app' && legacyTab === 'consult')) {
    return { tab: 'consult', progressSection: 'trends', settingsPane: 'profile', settingsDetailOnMobile: false };
  }
  if (path.startsWith('/app/settings')) {
    const sub = path.slice('/app/settings'.length).replace(/^\//, '');
    const validPanes: SettingsPane[] = ['profile', 'account', 'membership', 'preferences', 'device', 'admin'];
    const pane = validPanes.includes(sub as SettingsPane) ? (sub as SettingsPane) : 'profile';
    return { tab: 'settings', progressSection: 'trends', settingsPane: pane, settingsDetailOnMobile: Boolean(sub) };
  }
  if (path === '/app' && (legacyTab === 'settings' || legacyTab === 'account' || legacyTab === 'membership' || legacyTab === 'admin')) {
    const pane: SettingsPane = legacyTab === 'settings' ? 'preferences' : (legacyTab as SettingsPane);
    return { tab: 'settings', progressSection: 'trends', settingsPane: pane, settingsDetailOnMobile: true };
  }
  return { tab: 'today', progressSection: 'trends', settingsPane: 'profile', settingsDetailOnMobile: false };
}

function pathForAppRoute(tab: Tab, progressSection: ProgressSection, settingsPane: SettingsPane, includeSettingsPane = true): string {
  switch (tab) {
    case 'today':
      return '/app/daily';
    case 'plans':
      return '/app/plans';
    case 'progress':
      return progressSection === 'reviews' ? '/app/progress/reviews' : '/app/progress';
    case 'consult':
      return '/app/consult';
    case 'settings':
      return includeSettingsPane ? `/app/settings/${settingsPane}` : '/app/settings';
  }
}

export function App({ onSignOut, onAccessChange, initialLanguage, onLanguageChange, onOpenGuestUpgrade }: {
  onSignOut?: () => void;
  onAccessChange?: () => Promise<void>;
  initialLanguage?: Language;
  onLanguageChange?: (next: Language) => void;
  onOpenGuestUpgrade?: () => void;
} = {}) {
  const [initialRoute] = useState(parseAppRouteFromLocation);
  const [tab, setTab] = useState<Tab>(initialRoute.tab);
  const [progressSection, setProgressSection] = useState<ProgressSection>(initialRoute.progressSection);
  const [settingsPane, setSettingsPane] = useState<SettingsPane>(initialRoute.settingsPane);
  const [settingsDetailOnMobile, setSettingsDetailOnMobile] = useState<boolean>(initialRoute.settingsDetailOnMobile);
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
          if (fbUser && !fbUser.isAnonymous && !fbUser.emailVerified && !isOAuth) {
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
      params.get('shared') === '1';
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
    onLanguageChange?.(next);
    await api.setLanguage(next).catch(() => {});
    await load();
  };

  useEffect(() => {
    const onPopState = () => {
      const next = parseAppRouteFromLocation();
      setTab(next.tab);
      setProgressSection(next.progressSection);
      setSettingsPane(next.settingsPane);
      setSettingsDetailOnMobile(next.settingsDetailOnMobile);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const syncBrowserPath = useCallback((nextPath: string, replace = false) => {
    if (window.location.pathname === nextPath) return;
    if (replace) {
      window.history.replaceState(window.history.state, '', nextPath);
    } else {
      window.history.pushState(window.history.state, '', nextPath);
    }
  }, []);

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
    syncBrowserPath(pathForAppRoute(next, progressSection, settingsPane, next === 'settings' ? settingsDetailOnMobile : false));
    if (next !== tab) window.scrollTo(0, 0);
  };
  const openSettings = (pane: SettingsPane = 'profile', openDetailMobile = false) => {
    setSettingsPane(pane);
    setSettingsDetailOnMobile(openDetailMobile);
    setTab('settings');
    setMealCheckMode(undefined);
    syncBrowserPath(pathForAppRoute('settings', progressSection, pane, true));
    window.scrollTo(0, 0);
  };
  const selectSettingsPane = (pane: SettingsPane) => {
    setSettingsPane(pane);
    syncBrowserPath(pathForAppRoute('settings', progressSection, pane, true));
  };
  const selectProgressSection = (section: ProgressSection) => {
    setProgressSection(section);
    syncBrowserPath(pathForAppRoute('progress', section, settingsPane));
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
            <div className="ds-inline-actions">
              <Button variant="primary" size="sm" disabled={verifyBusy} onClick={() => void resendVerificationEmail()}>
                {shell.verifyEmailResend}
              </Button>
              <Button variant="secondary" size="sm" disabled={verifyBusy} onClick={() => void checkVerificationStatus()}>
                {shell.verifyEmailCheck}
              </Button>
            </div>
          }
        >
          <p className="ds-banner-copy">
            {shell.verifyEmailPrompt}{unverifiedEmail ? ` (${unverifiedEmail})` : ''}
          </p>
          {verifyNotice && <p className="muted ds-banner-note">{verifyNotice}</p>}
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

      <main id="kalre-main-content" tabIndex={-1} className="dashboard-main">
        <Suspense fallback={<DailyLoadingSkeleton label={txt.loading} withHeader />}>
          {!data && !error && <DailyLoadingSkeleton label={txt.loading} withHeader />}
          {(accessExpired && !expiredAccount || tab === 'settings' && (!accessExpired || expiredAccount) || data && !accessExpired) && (
            <div key={`${tab}:${tab === 'settings' ? settingsPane : progressSection}`} className="ds-tab-panel ds-page-transition">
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
                  onSelectPane={selectSettingsPane}
                  onToggleTheme={selectTheme}
                  onToggleLang={() => void toggleLanguage()}
                  onRefresh={load}
                  onSignOut={onSignOut}
                  onBack={() => navigate('today')}
                  showInstallControls={!!onSignOut}
                  onOpenGuestUpgrade={onOpenGuestUpgrade}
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
                      onSectionChange={selectProgressSection}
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
            </div>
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
            title={shell.quickCaptureCheckTitle}
            subtitle={shell.quickCapturePhotoHint}
            showChevron
            onClick={() => {
              setQuickCaptureOpen(false);
              openTodayMealCheck('single', true);
            }}
          />
          <ListRow
            icon={<Scale size={17} aria-hidden="true" />}
            title={shell.quickCaptureCompareTitle}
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
