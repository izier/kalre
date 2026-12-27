import { ArrowLeft, ArrowRight, Eye, EyeOff, Globe, LogOut, ScanLine, Send } from 'lucide-react';
import { lazy, useCallback, useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  type User
} from 'firebase/auth';
import { api, ApiError, GUEST_AI_LIMIT_EVENT, setAppCheckTokenReader, setBrowserToken, type AccountStatus, type WebProfileInput } from '../api/client';
import {
  completeRedirectSignIn,
  ensureGuestSession,
  friendlyAuthError,
  googleProvider,
  linkEmailAccount,
  linkGoogleAccount,
  readAppCheckToken,
  signInWithExistingEmail,
  signInWithExistingGoogleCredential,
  signInWithProvider,
  webAuth
} from '../api/browserAuth';
import type { Language } from '../i18n/translations';
import { Footer, SiteHeader, useSiteLanguage } from './SiteShell';
import { botUrl } from '../utils/botLink';
import { clearTelegramLoginChallenge, getSavedTelegramLogin, TelegramLogin } from './TelegramLogin';
import { forgetDraftProfile, lastDraftProfile } from '../utils/offlineDrafts';
import { clearDemoHandoff, DEMO_HANDOFF_PARAM, demoHandoffRequested, demoHandoffWarning, readDemoHandoff } from '../utils/demoHandoff';
import { saveAppLanguage } from '../utils/appLanguage';
import { shellText } from '../i18n/shell';
import { parseTargetWeightKg } from '../../../backend/src/services/goalTarget';
import { QuickSetup } from './QuickSetup';
import { BrandBackdropSlot, BrandMark, Button, LinkButton, SegmentedControl, StatusBanner, SurfaceCard } from './ui';
import { onSpaLinkClick, SPA_NAV_EVENT } from '../utils/spaNav';

type GuestConflictState =
  | { kind: 'email'; email: string; password: string }
  | { kind: 'google'; error: unknown };

const App = lazy(() => import('../App').then(({ App }) => ({ default: App })));
const MembershipPanel = lazy(() => import('./MembershipPanel').then(({ MembershipPanel }) => ({ default: MembershipPanel })));

const DISPOSABLE_EMAIL_DOMAINS = new Set([
  'mailinator.com', 'guerrillamail.com', 'guerrillamail.net', 'guerrillamail.org',
  '10minutemail.com', 'temp-mail.org', 'tempmail.com', 'tempmail.net',
  'yopmail.com', 'yopmail.fr', 'throwawaymail.com', 'trashmail.com',
  'sharklasers.com', 'getnada.com', 'dispostable.com', 'maildrop.cc',
  'mohmal.com', 'fakeinbox.com', 'burnermail.io', 'emailondeck.com',
  'mintemail.com', 'mailnesia.com', 'mytemp.email', 'tempail.com'
]);

function isDisposableEmailClient(email: string): boolean {
  const domain = email.trim().toLowerCase().split('@')[1] ?? '';
  return DISPOSABLE_EMAIL_DOMAINS.has(domain);
}

function authError(error: unknown, lang: Language) {
  const id = lang === 'id';
  const code = (error as { code?: string })?.code;
  switch (code) {
    case 'auth/email-already-in-use':
      return id ? 'Email ini sudah terdaftar. Silakan masuk.' : 'This email already has an account. Sign in instead.';
    case 'auth/weak-password':
      return id ? 'Gunakan kata sandi minimal 8 karakter.' : 'Choose a password of at least 8 characters.';
    case 'auth/invalid-credential':
      return id ? 'Email atau kata sandi salah.' : 'Email or password is incorrect.';
    case 'auth/too-many-requests':
      return id ? 'Terlalu banyak percobaan. Coba lagi nanti.' : 'Too many attempts. Try again later.';
    default:
      return friendlyAuthError(error, lang);
  }
}

function ProfileForm({
  lang,
  onSaved,
  onBackToQuick
}: {
  lang: Language;
  onSaved: () => Promise<void>;
  onBackToQuick?: () => void;
}) {
  const id = lang === 'id';
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [goal, setGoal] = useState<WebProfileInput['goal'] | ''>('');
  const changingWeight = goal === 'lose' || goal === 'gain';
  const activities = [
    ['sedentary', id ? 'Banyak duduk, jarang bergerak' : 'Mostly seated, little exercise'],
    ['light', id ? 'Aktivitas ringan' : 'Lightly active'],
    ['active', id ? 'Aktif hampir setiap hari' : 'Active most days'],
    ['very_active', id ? 'Sangat aktif atau latihan berat' : 'Very active or intense training']
  ];
  const goals: Array<[WebProfileInput['goal'], string]> = [
    ['lose', id ? 'Turunkan berat' : 'Lose weight'],
    ['maintain', id ? 'Jaga berat' : 'Maintain weight'],
    ['gain', id ? 'Naikkan berat' : 'Gain weight']
  ];
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const target = String(fields.get('targetWeightKg') ?? '').trim();
    const targetWeightKg = parseTargetWeightKg(target);
    if (target && targetWeightKg === null) {
      setError(id ? 'Masukkan berat target 30–300 kg, misalnya 65,5.' : 'Enter a target between 30 and 300 kg, for example 65.5.');
      return;
    }
    const selectedGoal = fields.get('goal') as WebProfileInput['goal'] | null;
    if (!selectedGoal) {
      setError(id ? 'Pilih tujuanmu terlebih dahulu.' : 'Select your goal first.');
      return;
    }
    const profile: WebProfileInput = {
      firstName: String(fields.get('firstName')),
      language: lang,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Jakarta',
      gender: fields.get('gender') as WebProfileInput['gender'],
      age: Number(fields.get('age')),
      heightCm: Number(fields.get('heightCm')),
      weightKg: Number(fields.get('weightKg')),
      targetWeightKg,
      activityLevel: fields.get('activityLevel') as WebProfileInput['activityLevel'],
      goal: selectedGoal,
      ...(changingWeight && { goalPace: fields.get('goalPace') as WebProfileInput['goalPace'] }),
      dietaryPreferences: String(fields.get('dietaryPreferences') ?? '')
    };
    setPending(true);
    setError('');
    try {
      await api.onboard(profile);
      await onSaved();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'DISPOSABLE_EMAIL_NOT_ALLOWED') {
        setError(id
          ? 'Email sementara tidak bisa dipakai. Gunakan email pribadi atau kerja yang aktif.'
          : 'Disposable email addresses are not supported. Use a personal or work email.');
      } else if (err instanceof ApiError && err.code === 'GOAL_TARGET_CONFLICT') {
        setError(err.message);
      } else {
        setError(id ? 'Profil belum tersimpan. Periksa kembali isianmu.' : 'Could not save your profile. Try again.');
      }
    } finally {
      setPending(false);
    }
  };
  return (
    <SurfaceCard variant="stage" className="ds-auth-card ds-auth-card-wide" aria-labelledby="onboarding-title">
      <div className="ds-auth-header">
        {onBackToQuick && (
          <button type="button" className="ds-back-pill" onClick={onBackToQuick}>
            <ArrowLeft size={15} aria-hidden="true" />
            {id ? 'Kembali ke pengaturan cepat' : 'Back to quick setup'}
          </button>
        )}
        <h1 id="onboarding-title">{id ? 'Atur targetmu.' : 'Set your targets.'}</h1>
        <p>
          {id
            ? 'Kalre memakai data ini untuk menghitung target kalori dan makro. Uji coba 7 hari dimulai saat profil tersimpan.'
            : 'Kalre uses these details to calculate your calorie and macro targets. Your 7-day trial starts when you save.'}
        </p>
      </div>
      <form className="account-form profile-form" onSubmit={submit}>
        <label>
          {id ? 'Nama panggilan' : 'First name'}
          <input autoComplete="given-name" name="firstName" required maxLength={60} style={{ fontSize: 16 }} />
        </label>
        <label>
          {id ? 'Usia (19–100)' : 'Age (19–100)'}
          <input name="age" type="number" min={19} max={100} required style={{ fontSize: 16 }} />
        </label>
        <fieldset className="profile-choices field-wide">
          <legend>{id ? 'Jenis kelamin untuk perhitungan' : 'Sex used for calculation'}</legend>
          <label><input type="radio" name="gender" value="female" required />{id ? 'Perempuan' : 'Female'}</label>
          <label><input type="radio" name="gender" value="male" required />{id ? 'Laki-laki' : 'Male'}</label>
        </fieldset>
        <label>
          {id ? 'Tinggi (cm)' : 'Height (cm)'}
          <input name="heightCm" type="number" min={100} max={240} step="0.1" required style={{ fontSize: 16 }} />
        </label>
        <label>
          {id ? 'Berat (kg)' : 'Weight (kg)'}
          <input name="weightKg" type="number" min={30} max={300} step="0.1" required style={{ fontSize: 16 }} />
        </label>
        <fieldset className="profile-choices field-wide">
          <legend>{id ? 'Tujuan' : 'Goal'}</legend>
          {goals.map(([value, label]) => (
            <label key={value}>
              <input
                type="radio"
                name="goal"
                value={value}
                checked={goal === value}
                onChange={() => setGoal(value)}
                required
              />
              {label}
            </label>
          ))}
        </fieldset>
        {changingWeight && (
          <>
            <label>
              {id ? 'Target berat (kg), opsional' : 'Target weight (kg), optional'}
              <input name="targetWeightKg" inputMode="decimal" maxLength={6} style={{ fontSize: 16 }} />
            </label>
            <fieldset className="profile-choices field-wide">
              <legend>{id ? 'Kecepatan progres' : 'Progress pace'}</legend>
              <label><input type="radio" name="goalPace" value="gentle" />{goal === 'gain'
                ? (id ? 'Santai (+3% surplus)' : 'Gentle (+3% surplus)')
                : (id ? 'Santai (−0,25 kg/mgg)' : 'Gentle (−0.25 kg/wk)')}</label>
              <label><input type="radio" name="goalPace" value="moderate" defaultChecked />{goal === 'gain'
                ? (id ? 'Sedang (+5% surplus)' : 'Steady (+5% surplus)')
                : (id ? 'Sedang (−0,5 kg/mgg)' : 'Steady (−0.5 kg/wk)')}</label>
              <label><input type="radio" name="goalPace" value="faster" />{goal === 'gain'
                ? (id ? 'Cepat (+8% surplus)' : 'Faster (+8% surplus)')
                : (id ? 'Cepat (−0,75 kg/mgg)' : 'Faster (−0.75 kg/wk)')}</label>
            </fieldset>
          </>
        )}
        <fieldset className="profile-choices field-wide">
          <legend>{id ? 'Aktivitas harian' : 'Daily activity'}</legend>
          {activities.map(([value, label]) => (
            <label key={value}>
              <input type="radio" name="activityLevel" value={value} required />
              {label}
            </label>
          ))}
        </fieldset>
        <label className="field-wide">
          {id ? 'Preferensi dan alergi makanan, opsional' : 'Food preferences and allergies, optional'}
          <input
            name="dietaryPreferences"
            maxLength={600}
            placeholder={id ? 'Misalnya halal, alergi kacang' : 'For example halal, peanut allergy'}
            style={{ fontSize: 16 }}
          />
        </label>
        {error && <div className="field-wide"><StatusBanner tone="error">{error}</StatusBanner></div>}
        <Button variant="primary" size="lg" fullWidth type="submit" disabled={pending} className="field-wide">
          {id ? 'Simpan & mulai uji coba' : 'Save & start free trial'} <ArrowRight size={18} aria-hidden="true" />
        </Button>
      </form>
    </SurfaceCard>
  );
}

export function WebAccount() {
  const [siteLang, toggleSiteLanguage] = useSiteLanguage();
  const [session, setSession] = useState<{ user: User; verified: boolean } | null | undefined>(undefined);
  const [telegramSignedIn, setTelegramSignedIn] = useState<boolean>();
  const [showTelegram, setShowTelegram] = useState(() => new URLSearchParams(location.search).get('mode') === 'telegram' || Boolean(getSavedTelegramLogin()));
  const [showFullSetup, setShowFullSetup] = useState(true);
  const [loadedAccount, setLoadedAccount] = useState<{ owner: string; status: AccountStatus } | null>(null);
  const [accountErrorFor, setAccountErrorFor] = useState<string>();
  const [languageChoice, setLanguageChoice] = useState<{ owner: string; language: Language }>();
  const [guestAuthView, setGuestAuthView] = useState<'banner' | 'limit' | 'disabled' | null>(null);
  const [guestConflict, setGuestConflict] = useState<GuestConflictState | null>(null);
  const [mergeGuestOnSignIn, setMergeGuestOnSignIn] = useState(true);
  const [guestModeRequested, setGuestModeRequested] = useState(() =>
    new URLSearchParams(location.search).get('mode') === 'guest'
  );
  const [guestSignInAttempted, setGuestSignInAttempted] = useState(false);
  const guestAutoOnboardedFor = useRef<string | null>(null);
  const accountRequest = useRef(0);
  const [mode, setMode] = useState<'signup' | 'signin' | 'reset'>(() => {
    const m = new URLSearchParams(location.search).get('mode');
    return m === 'signup' ? 'signup' : 'signin';
  });
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [email, setEmail] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const authenticated = Boolean(telegramSignedIn || session?.user);
  const accountOwner = authenticated ? (telegramSignedIn ? 'telegram' : session?.user.uid) : undefined;
  const account = accountOwner && loadedAccount?.owner === accountOwner ? loadedAccount.status : null;
  const accountError = Boolean(accountOwner && accountErrorFor === accountOwner);
  const isGuestSession = Boolean(!telegramSignedIn && (session?.user.isAnonymous || account?.isGuest));
  const isGuestAuthUpgrade = Boolean(isGuestSession && guestAuthView);
  const readyApp = Boolean(account?.profileReady && (account.allowed || account.reason === 'expired'));

  useEffect(() => {
    const syncFromUrl = () => {
      const params = new URLSearchParams(location.search);
      const m = params.get('mode');
      const wantsUpgrade = params.get('upgrade') === '1';
      setGuestModeRequested(m === 'guest');
      if (m === 'guest') {
        setGuestSignInAttempted(false);
      }
      if (m === 'signup') setMode('signup');
      else if (m === 'signin') setMode('signin');
      if (m === 'telegram') setShowTelegram(true);
      if (!wantsUpgrade) {
        setGuestAuthView(null);
        setGuestConflict(null);
      }
    };
    window.addEventListener('popstate', syncFromUrl);
    window.addEventListener(SPA_NAV_EVENT, syncFromUrl);
    return () => {
      window.removeEventListener('popstate', syncFromUrl);
      window.removeEventListener(SPA_NAV_EVENT, syncFromUrl);
    };
  }, []);

  useEffect(() => {
    if (telegramSignedIn !== false || session !== null || !guestModeRequested || guestSignInAttempted) return;
    setGuestSignInAttempted(true);
    void ensureGuestSession().catch(() => {
      setGuestModeRequested(false);
      setError(siteLang === 'id' ? 'Tidak dapat memulai sesi tamu saat ini.' : 'Could not start a guest session right now.');
    });
  }, [telegramSignedIn, session, guestModeRequested, guestSignInAttempted, siteLang]);

  const openGuestAuthPage = useCallback((reason: 'banner' | 'limit' | 'disabled') => {
    setGuestAuthView(reason);
    setGuestConflict(null);
    setMode('signup');
    setError('');
    setNotice('');
    const url = new URL(location.href);
    url.searchParams.set('mode', 'signup');
    url.searchParams.set('upgrade', '1');
    url.searchParams.set('reason', reason);
    window.history.pushState(window.history.state, '', `${url.pathname}${url.search}`);
  }, []);

  const closeGuestAuthPage = useCallback(() => {
    setGuestAuthView(null);
    setGuestConflict(null);
    setError('');
    setNotice('');
    const url = new URL(location.href);
    url.searchParams.delete('upgrade');
    url.searchParams.delete('reason');
    url.searchParams.delete('mode');
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}`);
  }, []);

  useEffect(() => {
    const onGuestLimit = (event: Event) => {
      const detail = (event as CustomEvent<{ code?: string }>).detail;
      openGuestAuthPage(detail?.code === 'GUEST_AI_DISABLED' ? 'disabled' : 'limit');
    };
    window.addEventListener(GUEST_AI_LIMIT_EVENT, onGuestLimit);
    return () => window.removeEventListener(GUEST_AI_LIMIT_EVENT, onGuestLimit);
  }, [openGuestAuthPage]);
  const chosenLanguage = languageChoice && languageChoice.owner === accountOwner ? languageChoice.language : undefined;
  const lang = chosenLanguage ?? account?.language ?? siteLang;
  const id = lang === 'id';
  const disposableEmailHint = mode === 'signup' && isDisposableEmailClient(email);
  const toggleLanguage = () => {
    if (account?.language && accountOwner) setLanguageChoice({ owner: accountOwner, language: id ? 'en' : 'id' });
    else toggleSiteLanguage();
  };

  useEffect(() => {
    setAppCheckTokenReader(readAppCheckToken);
    return () => setAppCheckTokenReader(undefined);
  }, []);

  useEffect(() => onAuthStateChanged(webAuth, (user) => {
    setSession(user ? { user, verified: user.emailVerified } : null);
  }), []);

  useEffect(() => {
    let active = true;
    void completeRedirectSignIn().catch((err) => {
      if (active) setError(authError(err, siteLang));
    });
    return () => { active = false; };
  }, [siteLang]);

  useEffect(() => {
    let current = true;
    void api.getTelegramBrowserSession().then(({ signedIn }) => {
      if (current) setTelegramSignedIn(signedIn);
      try {
        if (signedIn) localStorage.setItem('kalre_tg_hint', '1');
        else localStorage.removeItem('kalre_tg_hint');
      } catch { /* ignore */ }
    }).catch(() => { if (current) setTelegramSignedIn(false); });
    return () => { current = false; };
  }, []);

  const loadAccount = useCallback(async () => {
    if (!accountOwner) return;
    const version = ++accountRequest.current;
    setAccountErrorFor(undefined);
    try {
      const status = await api.getAccount();
      if (version === accountRequest.current) setLoadedAccount({ owner: accountOwner, status });
    } catch (err) {
      if (version !== accountRequest.current) return;
      if (err instanceof ApiError && err.code === 'TELEGRAM_SESSION_EXPIRED') {
        setLoadedAccount(null);
        setLanguageChoice(undefined);
        setTelegramSignedIn(false);
      } else {
        setAccountErrorFor(accountOwner);
      }
    }
  }, [accountOwner]);

  useEffect(() => {
    if (telegramSignedIn === undefined) return;
    setBrowserToken(!telegramSignedIn && session ? () => session.user.getIdToken() : undefined);
    if (accountOwner) void loadAccount();
    else {
      setLoadedAccount(null);
      setLanguageChoice(undefined);
    }
    return () => { accountRequest.current++; };
  }, [session, telegramSignedIn, accountOwner, loadAccount]);

  useEffect(() => {
    if (!isGuestSession || !account || account.profileReady || !accountOwner) return;
    if (guestAutoOnboardedFor.current === accountOwner) return;
    guestAutoOnboardedFor.current = accountOwner;
    void api.onboard({
      skipped: true,
      language: lang,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Jakarta'
    }).then(() => loadAccount()).catch(() => {});
  }, [isGuestSession, account, accountOwner, lang, loadAccount]);

  useEffect(() => {
    webAuth.languageCode = lang;
    if (!readyApp) {
      document.documentElement.lang = lang;
      document.title = mode === 'reset'
        ? (lang === 'id' ? 'Reset sandi · kalre' : 'Reset password · kalre')
        : mode === 'signup'
          ? (lang === 'id' ? 'Buat akun · kalre' : 'Create account · kalre')
          : (lang === 'id' ? 'Masuk · kalre' : 'Sign in · kalre');
    }
    if (account?.language) saveAppLanguage(lang);
  }, [lang, readyApp, account?.language, mode]);

  const wantsDemoHandoff = demoHandoffRequested(location.search);
  const demoHandoffData = wantsDemoHandoff ? readDemoHandoff() : null;
  const hasDemoHandoff = Boolean(demoHandoffData);
  const preservedParams = new URLSearchParams();
  if (wantsDemoHandoff) preservedParams.set(DEMO_HANDOFF_PARAM, '1');
  const preservedSearch = preservedParams.toString();
  const accountLink = { url: `${location.origin}/app${preservedSearch ? `?${preservedSearch}` : ''}` };
  const run = async (action: () => Promise<void>) => {
    setPending(true);
    setError('');
    setNotice('');
    try { await action(); }
    catch (err) { setError(authError(err, lang)); }
    finally { setPending(false); }
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const trimmedEmail = email.trim();
    const password = String(formData.get('password') ?? '');
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError(id ? 'Masukkan alamat email yang valid.' : 'Enter a valid email address.');
      return;
    }
    if (mode !== 'reset' && !password) {
      setError(id ? 'Masukkan kata sandimu.' : 'Enter your password.');
      return;
    }
    if (mode === 'signup' && password.length < 8) {
      setError(id ? 'Gunakan kata sandi minimal 8 karakter.' : 'Choose a password of at least 8 characters.');
      return;
    }
    if (mode === 'signup' && !formData.get('acceptTerms')) {
      setError(id ? 'Setujui ketentuan dan informasi privasi terlebih dahulu.' : 'Please agree to the terms and privacy information.');
      return;
    }
    if (mode === 'signup' && isDisposableEmailClient(trimmedEmail)) {
      setError(id
        ? 'Email sementara tidak bisa dipakai. Gunakan email pribadi atau kerja yang aktif.'
        : 'Disposable email addresses are not allowed. Use a personal or work email.');
      return;
    }
    void run(async () => {
      if (mode === 'reset') {
        await sendPasswordResetEmail(webAuth, trimmedEmail, accountLink);
        setNotice(id ? 'Jika email terdaftar, tautan reset sudah dikirim.' : 'If this email is registered, a reset link has been sent.');
      } else if (isGuestAuthUpgrade) {
        if (mode === 'signup') {
          try {
            await linkEmailAccount(trimmedEmail, password);
            const current = webAuth.currentUser;
            if (current) void sendEmailVerification(current, accountLink).catch(() => {});
            await api.upgradeGuestAccount();
            await loadAccount();
            closeGuestAuthPage();
          } catch (err) {
            const code = (err as { code?: string })?.code ?? '';
            if (code === 'auth/credential-already-in-use' || code === 'auth/email-already-in-use') {
              setGuestConflict({ kind: 'email', email: trimmedEmail, password });
              return;
            }
            throw err;
          }
        } else {
          const guestUser = webAuth.currentUser;
          const guestIdToken = mergeGuestOnSignIn && guestUser?.isAnonymous
            ? await guestUser.getIdToken()
            : '';
          await signInWithExistingEmail(trimmedEmail, password);
          if (guestIdToken) {
            await api.mergeGuestAccount(guestIdToken).catch(() => {});
          }
          await loadAccount();
          closeGuestAuthPage();
        }
      } else if (mode === 'signup') {
        const { user } = await createUserWithEmailAndPassword(webAuth, trimmedEmail, password);
        void sendEmailVerification(user, accountLink).catch(() => {});
      } else {
        await signInWithEmailAndPassword(webAuth, trimmedEmail, password);
      }
    });
  };
  const handleGoogleAuth = () => {
    void run(async () => {
      if (!isGuestAuthUpgrade) {
        await signInWithProvider(googleProvider);
        return;
      }
      if (mode === 'signin') {
        const guestUser = webAuth.currentUser;
        const guestIdToken = mergeGuestOnSignIn && guestUser?.isAnonymous
          ? await guestUser.getIdToken()
          : '';
        await signInWithProvider(googleProvider);
        if (guestIdToken) {
          await api.mergeGuestAccount(guestIdToken).catch(() => {});
        }
        await loadAccount();
        closeGuestAuthPage();
        return;
      }
      try {
        await linkGoogleAccount();
        await api.upgradeGuestAccount();
        await loadAccount();
        closeGuestAuthPage();
      } catch (err) {
        const code = (err as { code?: string })?.code ?? '';
        if (code === 'auth/credential-already-in-use' || code === 'auth/email-already-in-use') {
          setGuestConflict({ kind: 'google', error: err });
          return;
        }
        throw err;
      }
    });
  };
  const resolveGuestConflict = (shouldMerge: boolean) => {
    if (!guestConflict) return;
    void run(async () => {
      const guestUser = webAuth.currentUser;
      const guestIdToken = shouldMerge && guestUser?.isAnonymous
        ? await guestUser.getIdToken()
        : '';
      if (guestConflict.kind === 'email') {
        await signInWithExistingEmail(guestConflict.email, guestConflict.password);
      } else {
        await signInWithExistingGoogleCredential(guestConflict.error);
      }
      if (shouldMerge && guestIdToken) {
        await api.mergeGuestAccount(guestIdToken);
      }
      await loadAccount();
      closeGuestAuthPage();
    });
  };
  const switchMode = (next: typeof mode) => {
    setMode(next);
    setError('');
    setNotice('');
    const url = new URL(location.href);
    if (next === 'signin') {
      url.searchParams.delete('mode');
      url.searchParams.delete(DEMO_HANDOFF_PARAM);
    } else if (next === 'signup') {
      url.searchParams.set('mode', 'signup');
    }
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}`);
  };
  const finishTelegramLogin = useCallback(() => {
    try { localStorage.setItem('kalre_tg_hint', '1'); } catch { /* ignore */ }
    setBrowserToken(undefined);
    setLoadedAccount(null);
    setLanguageChoice(undefined);
    setShowTelegram(false);
    setTelegramSignedIn(true);
  }, []);
  const logout = () => {
    if (isGuestSession && !window.confirm(shellText[lang].guestSignOutConfirm)) return;
    void run(async () => {
      forgetDraftProfile();
      clearDemoHandoff();
      setShowFullSetup(true);
      setGuestModeRequested(false);
      setGuestAuthView(null);
      setGuestConflict(null);
    try { localStorage.removeItem('kalre_tg_hint'); } catch { /* ignore */ }
    if (telegramSignedIn) {
      await api.logoutTelegramBrowser();
      setLoadedAccount(null);
      setLanguageChoice(undefined);
      setShowTelegram(false);
      setTelegramSignedIn(false);
    } else {
      await signOut(webAuth);
    }
  }); };

  const shellDict = shellText[lang];
  if (readyApp && !isGuestAuthUpgrade) {
    const remainingAi = Math.max(0, (account?.aiQuota?.limit ?? 1) - (account?.aiQuota?.used ?? 0));
    return (
      <div
        className={isGuestSession ? 'ds-guest-shell' : undefined}
        style={isGuestSession ? ({ '--guest-banner-h': '44px' } as CSSProperties) : undefined}
      >
        {isGuestSession && (
          <div className="ds-guest-banner" role="status">
            <span className="ds-guest-banner-text">{shellDict.guestBannerLabel(remainingAi)}</span>
            <Button variant="primary" size="sm" onClick={() => openGuestAuthPage('banner')}>
              {shellDict.guestBannerCta}
            </Button>
          </div>
        )}
        <App
          key={accountOwner}
          initialLanguage={lang}
          onLanguageChange={(next) => {
            if (accountOwner) setLanguageChoice({ owner: accountOwner, language: next });
          }}
          onOpenGuestUpgrade={() => openGuestAuthPage('banner')}
          onSignOut={logout}
          onAccessChange={loadAccount}
        />
      </div>
    );
  }

  return <div className="public-site account-page">
    <SiteHeader lang={lang} toggleLanguage={toggleLanguage} compact />
    <BrandBackdropSlot className="ds-auth-stage">
      <main className="page-width account-main">
        {wantsDemoHandoff && !hasDemoHandoff && <StatusBanner tone="info">{demoHandoffWarning(lang)}</StatusBanner>}
        {hasDemoHandoff && demoHandoffData && (
          <div className="ds-auth-card" style={{ marginBottom: 10 }}>
            <StatusBanner tone="info">
              {(() => {
                const parts: string[] = [];
                if (demoHandoffData.budgetIdr != null) {
                  parts.push(`≤ Rp${Math.round(demoHandoffData.budgetIdr / 1000)}${id ? 'rb' : 'k'}`);
                }
                if (demoHandoffData.minProteinG != null) {
                  parts.push(`≥ ${demoHandoffData.minProteinG} g protein`);
                }
                const summary = parts.join(' · ');
                return id
                  ? `Batas dari demo siap dibawa${summary ? `: ${summary}` : ''}.`
                  : `Demo limits ready to carry over${summary ? `: ${summary}` : ''}.`;
              })()}
            </StatusBanner>
          </div>
        )}
        {telegramSignedIn === undefined || (!telegramSignedIn && session === undefined) || (authenticated && !account && !accountError) || (!authenticated && guestModeRequested) ? (
          <SurfaceCard className="ds-auth-card">
            <p role="status" style={{ margin: 0, textAlign: 'center', color: 'var(--muted)' }}>
              {id ? 'Memuat akun…' : 'Loading your account…'}
            </p>
          </SurfaceCard>
        ) : authenticated && accountError ? (
          <SurfaceCard className="ds-auth-card">
            <div className="ds-auth-header">
              <BrandMark size="sm" />
              <h1>{id ? 'Akun belum termuat.' : 'Could not load your account.'}</h1>
            </div>
            <div className="hero-actions" style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <Button variant="primary" onClick={loadAccount}>{id ? 'Coba lagi' : 'Try again'}</Button>
              {lastDraftProfile() && (
                <LinkButton variant="secondary" href="/app?offline=1">
                  {id ? 'Draf offline' : 'Offline drafts'}
                </LinkButton>
              )}
            </div>
          </SurfaceCard>
        ) : authenticated && account?.reason === 'revoked' ? (
          <SurfaceCard className="ds-auth-card">
            <div className="ds-auth-header">
              <BrandMark size="sm" />
              <h1>{id ? 'Akses ditangguhkan.' : 'Access suspended.'}</h1>
              <p>{id ? 'Catatanmu tetap tersimpan.' : 'Your logs are still saved.'}</p>
            </div>
          </SurfaceCard>
        ) : authenticated && !account?.profileReady && !isGuestAuthUpgrade ? (
          showFullSetup ? (
            <ProfileForm lang={lang} onSaved={loadAccount} onBackToQuick={() => setShowFullSetup(false)} />
          ) : (
            <QuickSetup lang={lang} onSaved={loadAccount} onFullSetup={() => setShowFullSetup(true)} />
          )
        ) : authenticated && account && !isGuestAuthUpgrade ? (
          <SurfaceCard className="ds-auth-card ds-auth-card-wide">
            <div className="ds-auth-header">
              <BrandMark size="sm" />
              <h1>{id ? 'Akses Kalre berakhir.' : 'Your Kalre access has ended.'}</h1>
              <p>{id ? 'Catatanmu tetap tersimpan.' : 'Your logs are still saved.'}</p>
            </div>
            {telegramSignedIn ? (
              <div className="account-form" style={{ marginBottom: 16 }}>
                <p>{id ? 'Ketik /upgrade di bot Kalre untuk melihat paket Telegram Stars.' : 'Type /upgrade in the Kalre bot to see Telegram Stars plans.'}</p>
                <LinkButton variant="primary" href={botUrl} target="_blank" rel="noreferrer">
                  <Send size={17} aria-hidden="true" />{id ? 'Buka bot Kalre' : 'Open the Kalre bot'}
                </LinkButton>
                <Button variant="secondary" onClick={loadAccount}>{id ? 'Periksa akses' : 'Check access'}</Button>
              </div>
            ) : null}
            <MembershipPanel lang={lang} />
          </SurfaceCard>
        ) : showTelegram ? (
          <TelegramLogin lang={lang} onDone={finishTelegramLogin} onBack={() => {
            clearTelegramLoginChallenge(); setShowTelegram(false);
          }} />
        ) : (
          <SurfaceCard variant="stage" className="ds-auth-card" aria-labelledby="account-title">
            <div className="ds-auth-header">
              {isGuestAuthUpgrade ? (
                <button type="button" className="ds-back-pill" onClick={closeGuestAuthPage}>
                  <ArrowLeft size={15} aria-hidden="true" />{shellDict.guestBackToApp}
                </button>
              ) : (
                <a className="ds-back-pill" href="/landing" onClick={onSpaLinkClick('/landing')}>
                  <ArrowLeft size={15} aria-hidden="true" />{id ? 'Beranda' : 'Home'}
                </a>
              )}
              <h1 id="account-title">
                {guestConflict
                  ? shellDict.guestModalTitleConflict
                  : isGuestAuthUpgrade && guestAuthView === 'limit'
                    ? shellDict.guestModalTitleLimit
                    : isGuestAuthUpgrade && guestAuthView === 'disabled'
                      ? shellDict.guestModalTitleDisabled
                      : mode === 'reset'
                        ? (id ? 'Reset kata sandi.' : 'Reset your password.')
                        : mode === 'signup'
                          ? (isGuestAuthUpgrade ? shellDict.guestModalTitleBanner : (id ? 'Mulai dengan Kalre.' : 'Get started with Kalre.'))
                          : (id ? 'Masuk ke Kalre.' : 'Sign in to Kalre.')}
              </h1>
              {guestConflict ? (
                <p>{shellDict.guestModalBodyConflict}</p>
              ) : isGuestAuthUpgrade && mode === 'signup' ? (
                <p>{shellDict.guestModalBodyBanner}</p>
              ) : mode === 'signup' ? (
                <p>{id ? 'Gratis selama beta tertutup. Tanpa kartu kredit.' : 'Free during closed beta. No card needed.'}</p>
              ) : null}
            </div>

            {isGuestAuthUpgrade && !guestConflict && (guestAuthView === 'limit' || guestAuthView === 'disabled') && (
              <div style={{ marginBottom: 14 }}>
                <StatusBanner tone="info">
                  {guestAuthView === 'limit' ? shellDict.guestModalBodyLimit : shellDict.guestModalBodyDisabled}
                </StatusBanner>
              </div>
            )}

            {guestConflict ? (
              <div className="account-form">
                <Button variant="primary" size="lg" fullWidth disabled={pending} onClick={() => resolveGuestConflict(true)}>
                  {shellDict.guestConflictMerge}
                </Button>
                <Button variant="secondary" size="lg" fullWidth disabled={pending} onClick={() => resolveGuestConflict(false)}>
                  {shellDict.guestConflictSwitch}
                </Button>
                <Button variant="ghost" fullWidth disabled={pending} onClick={() => { setGuestConflict(null); setError(''); }}>
                  {shellDict.guestConflictCancel}
                </Button>
              </div>
            ) : (
            <>
            {mode !== 'reset' && (
              <div style={{ marginBottom: 14 }}>
                <SegmentedControl
                  fullWidth
                  ariaLabel={id ? 'Pilih mode akun' : 'Choose account mode'}
                  value={mode}
                  onChange={switchMode}
                  options={[
                    { value: 'signin', label: id ? 'Masuk' : 'Sign in' },
                    { value: 'signup', label: id ? 'Buat akun' : 'Create account' }
                  ]}
                />
              </div>
            )}

            {mode !== 'reset' && (
              <div className="telegram-login-option">
                <div className="oauth-stack">
                  <Button variant="secondary" fullWidth disabled={pending} onClick={handleGoogleAuth}>
                    <Globe size={17} aria-hidden="true" />{id ? 'Lanjutkan dengan Google' : 'Continue with Google'}
                  </Button>
                  {!isGuestAuthUpgrade && (
                    <Button variant="secondary" fullWidth disabled={pending} onClick={() => { setShowTelegram(true); setError(''); setNotice(''); }}>
                      <ScanLine size={17} aria-hidden="true" />{id ? 'Masuk dengan Telegram' : 'Sign in with Telegram'}
                    </Button>
                  )}
                </div>
                <p>{id ? 'atau gunakan email' : 'or use email'}</p>
              </div>
            )}

            <form className="account-form" noValidate onSubmit={submit}>
              <label>
                Email
                <input
                  name="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  type="email"
                  autoComplete="email"
                  style={{ fontSize: 16 }}
                  required
                />
              </label>
              {disposableEmailHint && (
                <StatusBanner tone="error">
                  {id ? 'Email sementara tidak didukung. Pakai email aktif.' : 'Disposable emails are not allowed. Use an active email.'}
                </StatusBanner>
              )}
              {mode !== 'reset' && (
                <label>
                  {id ? 'Kata sandi' : 'Password'}
                  <span style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                    <input
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={mode === 'signup' ? 8 : undefined}
                      autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                      style={{ fontSize: 16, width: '100%', paddingRight: 44 }}
                    />
                    <button
                      type="button"
                      aria-label={showPassword ? (id ? 'Sembunyikan sandi' : 'Hide password') : (id ? 'Lihat sandi' : 'Show password')}
                      onClick={() => setShowPassword((v) => !v)}
                      style={{
                        position: 'absolute',
                        right: 6,
                        width: 34,
                        height: 34,
                        border: 0,
                        background: 'transparent',
                        color: 'var(--muted)',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center'
                      }}
                    >
                      {showPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
                    </button>
                  </span>
                </label>
              )}
              {isGuestAuthUpgrade && mode === 'signin' && (
                <label className="terms-check">
                  <input
                    type="checkbox"
                    checked={mergeGuestOnSignIn}
                    onChange={(e) => setMergeGuestOnSignIn(e.target.checked)}
                  />
                  <span>{shellDict.guestMergeOnSignIn}</span>
                </label>
              )}
              {mode === 'signup' && (
                <label className="terms-check">
                  <input type="checkbox" name="acceptTerms" required />
                  <span>
                    {id
                      ? <>Saya menyetujui <a href="/terms" onClick={onSpaLinkClick('/terms')}>ketentuan</a> dan telah membaca <a href="/privacy" onClick={onSpaLinkClick('/privacy')}>informasi privasi</a>.</>
                      : <>I agree to the <a href="/terms" onClick={onSpaLinkClick('/terms')}>terms</a> and have read the <a href="/privacy" onClick={onSpaLinkClick('/privacy')}>privacy information</a>.</>}
                  </span>
                </label>
              )}
              <Button variant="primary" size="lg" fullWidth type="submit" disabled={pending || disposableEmailHint}>
                {mode === 'reset'
                  ? (id ? 'Kirim tautan reset' : 'Send reset link')
                  : mode === 'signup'
                    ? (isGuestAuthUpgrade ? shellDict.guestSubmitCreate : (id ? 'Buat akun' : 'Create account'))
                    : (id ? 'Masuk' : 'Sign in')}{' '}
                <ArrowRight size={18} aria-hidden="true" />
              </Button>
            </form>

            <div className="account-links">
              {mode === 'signin' && (
                <button type="button" onClick={() => switchMode('reset')}>
                  {id ? 'Lupa kata sandi?' : 'Forgot password?'}
                </button>
              )}
              <button type="button" onClick={() => switchMode(mode === 'signin' ? 'signup' : 'signin')}>
                {mode === 'signin'
                  ? (id ? 'Buat akun' : 'Create an account')
                  : (id ? 'Kembali ke halaman masuk' : 'Back to sign in')}
              </button>
            </div>
            </>
            )}
          </SurfaceCard>
        )}
        {notice && <div className="ds-auth-card" style={{ marginTop: 12 }}><StatusBanner tone="success">{notice}</StatusBanner></div>}
        {error && <div className="ds-auth-card" style={{ marginTop: 12 }}><StatusBanner tone="error">{error}</StatusBanner></div>}
        {(session || telegramSignedIn) && (
          <div style={{ marginTop: 14 }}>
            <Button variant="secondary" disabled={pending} onClick={logout}>
              <LogOut size={16} aria-hidden="true" />{id ? 'Keluar' : 'Sign out'}
            </Button>
          </div>
        )}
      </main>
    </BrandBackdropSlot>
    <Footer lang={lang} />
  </div>;
}
