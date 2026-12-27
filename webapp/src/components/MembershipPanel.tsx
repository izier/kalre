import { QRCodeSVG } from 'qrcode.react';
import { useEffect, useRef, useState } from 'react';

import {
  EmailAuthProvider,
  linkWithCredential,
  linkWithPopup,
  onAuthStateChanged,
  sendEmailVerification,
  signInWithPopup,
  unlink
} from 'firebase/auth';
import { api, ApiError, type AccountLinkChallenge, type AccountLinksPayload, type BillingSummary } from '../api/client';
import { friendlyAuthError, googleProvider, webAuth } from '../api/browserAuth';
import type { Language } from '../i18n/translations';
import { botUrl } from '../utils/botLink';
import { webPlans, type SandboxOrder, type WebPlan } from '../../../backend/src/types/webCheckout';
import type { AccountLinkPreview } from '../../../backend/src/services/accountLink';
import { formatRupiah } from './MealComparison';
import { accessSourceLabel, accountSettingsHref, storeReceiptStatus } from '../i18n/billing';
import { countLabel } from '../i18n/labels';

function SandboxCheckout({ lang }: { lang: Language }) {
  const id = lang === 'id';
  const [orders, setOrders] = useState<Omit<SandboxOrder, 'owner'>[]>([]);
  const [expiry, setExpiry] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const retry = useRef<{ plan: WebPlan; requestId: string } | undefined>(undefined);
  const labels = id ? { monthly: 'Bulanan', quarterly: 'Tiga bulanan', annual: 'Tahunan' } : { monthly: 'Monthly', quarterly: 'Quarterly', annual: 'Annual' };
  const load = async () => {
    const result = await api.getSandboxOrders();
    setOrders(result.orders.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    setExpiry(result.simulatedAccessUntil);
  };
  useEffect(() => { void load().catch(() => setError(true)); }, []);
  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(false);
    try { await action(); await load(); }
    catch { setError(true); }
    finally { setBusy(false); }
  };
  return <section className="card coach-card">
    <h2>{id ? 'Checkout sandbox Midtrans' : 'Midtrans sandbox checkout'}</h2>
    <p>{id ? 'Transaksi ini hanya untuk pengujian. Akses yang ditampilkan adalah simulasi.' : 'These transactions are for testing. The displayed access is simulated.'}</p>
    <div className="coaching-controls">
      {(Object.keys(webPlans) as WebPlan[]).map((plan) => <button className="btn" type="button" key={plan} disabled={busy} onClick={() => void run(async () => {
        if (retry.current?.plan !== plan) retry.current = { plan, requestId: crypto.randomUUID() };
        await api.startSandboxOrder(plan, retry.current.requestId);
        retry.current = undefined;
      })}>{labels[plan]} · {formatRupiah(webPlans[plan].amountIdr, lang)}</button>)}
    </div>
    {error && <p role="alert">{id ? 'Transaksi uji belum termuat.' : 'Could not load the test transaction.'}</p>}
    {expiry && <p>{id ? 'Simulasi akses hingga' : 'Simulated access until'} {new Date(expiry).toLocaleDateString(id ? 'id-ID' : 'en-GB')}</p>}
    {orders.map((order) => <div className="local-draft" key={order.id}>
      <p>{labels[order.plan]} · {formatRupiah(order.amountIdr, lang)} · {order.state}</p>
      <div className="coaching-controls">
        {order.checkoutUrl && <a className="btn btn-secondary" href={order.checkoutUrl} target="_blank" rel="noreferrer">
          {id ? 'Buka pembayaran uji' : 'Open test checkout'}</a>}
        <button type="button" className="btn" disabled={busy} onClick={() => void run(() => api.refreshSandboxOrder(order.id))}>
          {id ? 'Periksa status' : 'Check status'}</button>
      </div>
    </div>)}
  </section>;
}

export function AccountLinkingCard({ lang, onLinked }: { lang: Language; onLinked: () => void }) {
  const id = lang === 'id';
  const [links, setLinks] = useState<AccountLinksPayload>();
  const [challenge, setChallenge] = useState<AccountLinkChallenge | null>(null);
  const [preview, setPreview] = useState<AccountLinkPreview | null>(null);
  const [pendingToken, setPendingToken] = useState<string | null>(null);
  const [keepFrom, setKeepFrom] = useState<'primary' | 'secondary'>('primary');
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [fbUser, setFbUser] = useState(() => webAuth.currentUser);
  const [fbProviders, setFbProviders] = useState<string[]>(() =>
    webAuth.currentUser?.providerData.map((p) => p.providerId) ?? []
  );
  const [showEmailLinkForm, setShowEmailLinkForm] = useState(false);
  const [linkEmail, setLinkEmail] = useState('');
  const [linkPassword, setLinkPassword] = useState('');

  useEffect(() => onAuthStateChanged(webAuth, (user) => {
    setFbUser(user);
    setFbProviders(user?.providerData.map((p) => p.providerId) ?? []);
  }), []);

  const syncFbProviders = () => {
    setFbProviders(webAuth.currentUser?.providerData.map((p) => p.providerId) ?? []);
  };
  const loadLinks = () => api.getAccountLinks().then((res) => {
    setLinks(res);
    syncFbProviders();
  }).catch(() => {});
  useEffect(() => { void loadLinks(); }, []);

  useEffect(() => {
    if (!challenge || preview) return;
    let timer: number | undefined;
    let active = true;
    const poll = async () => {
      try {
        const res = await api.previewTelegramLink(challenge.challenge, challenge.proof);
        if (!active) return;
        if (res.status === 'ready') {
          setPreview(res.preview);
          setKeepFrom(res.preview.recommendedKeep ?? 'primary');
          return;
        }
        if (res.status === 'already_linked' || res.status === 'conflict_other_account' || res.status === 'revoked') {
          setErrorMsg(res.message);
          setChallenge(null);
          return;
        }
        if (res.status === 'denied' || res.status === 'expired') {
          setErrorMsg(id ? 'Permintaan tautan ditolak atau kedaluwarsa.' : 'Link request was denied or expired.');
          setChallenge(null);
          return;
        }
      } catch {
        // retry on next tick
      }
      if (active) timer = window.setTimeout(() => void poll(), 2000);
    };
    void poll();
    return () => { active = false; window.clearTimeout(timer); };
  }, [challenge, preview, id]);

  if (!links) return null;
  const tgLinked = Boolean(links.linkedProviders?.telegramId) || links.currentProvider === 'telegram';
  const fbLinked = Boolean(links.linkedProviders?.firebaseUid) || links.currentProvider === 'firebase';
  const signedInFbUser = links.currentProvider === 'firebase' ? (fbUser ?? webAuth.currentUser) : null;
  const isOAuthUser = Boolean(
    signedInFbUser?.providerData.some((p) => p.providerId === 'google.com' || p.providerId === 'apple.com')
  );
  const isEmailUnverified = Boolean(signedInFbUser && !signedInFbUser.isAnonymous && !signedInFbUser.emailVerified && !isOAuthUser);
  const unverifiedGuardMsg = id
    ? 'Verifikasi emailmu terlebih dahulu sebelum menautkan atau mengubah akun.'
    : 'Verify your email first before linking or changing accounts.';

  const hasGoogle = fbProviders.includes('google.com') || links.currentSignInProvider === 'google.com' || links.linkedProviders?.firebaseProvider === 'google.com';
  const hasPassword = fbProviders.includes('password') || links.currentSignInProvider === 'password' || links.linkedProviders?.firebaseProvider === 'password';
  const fbSubProviderCount = [hasGoogle, hasPassword].filter(Boolean).length;

  const resendVerification = async () => {
    if (!signedInFbUser) return;
    setBusy(true); setErrorMsg(''); setStatusMsg('');
    try {
      await sendEmailVerification(signedInFbUser, { url: `${location.origin}/app` });
      setStatusMsg(id ? 'Tautan verifikasi dikirim ke emailmu.' : 'Verification link sent to your email.');
    } catch (err) {
      setErrorMsg(friendlyAuthError(err, lang));
    } finally { setBusy(false); }
  };

  const refreshVerification = async () => {
    if (!signedInFbUser) return;
    setBusy(true); setErrorMsg(''); setStatusMsg('');
    try {
      await signedInFbUser.reload();
      await signedInFbUser.getIdToken(true);
      setFbUser(webAuth.currentUser);
      if (webAuth.currentUser?.emailVerified) {
        setStatusMsg(id ? 'Email sudah terverifikasi.' : 'Email verified.');
        await loadLinks();
        onLinked();
      } else {
        setStatusMsg(id ? 'Email belum terverifikasi. Periksa kotak masuk atau folder spam.' : 'Email is not verified yet. Check your inbox or spam folder.');
      }
    } catch (err) {
      setErrorMsg(friendlyAuthError(err, lang));
    } finally { setBusy(false); }
  };

  const startTelegramLink = async () => {
    if (isEmailUnverified) { setErrorMsg(unverifiedGuardMsg); return; }
    setBusy(true); setErrorMsg(''); setStatusMsg(''); setPreview(null);
    try { setChallenge(await api.createTelegramLinkChallenge()); }
    catch (err) {
      setErrorMsg(err instanceof ApiError && err.code === 'EMAIL_VERIFICATION_REQUIRED'
        ? unverifiedGuardMsg
        : (id ? 'Gagal membuat kode tautan Telegram.' : 'Could not start Telegram linking.'));
    }
    finally { setBusy(false); }
  };

  const startGoogleLink = async () => {
    if (isEmailUnverified) { setErrorMsg(unverifiedGuardMsg); return; }
    setBusy(true); setErrorMsg(''); setStatusMsg(''); setPreview(null);
    try {
      if (signedInFbUser) {
        const wasAnonymous = signedInFbUser.isAnonymous;
        await linkWithPopup(signedInFbUser, googleProvider);
        await signedInFbUser.reload();
        if (wasAnonymous) {
          await api.upgradeGuestAccount().catch(() => {});
        }
        syncFbProviders();
        setStatusMsg(id ? 'Akun Google berhasil dihubungkan.' : 'Google account linked.');
        onLinked();
      } else {
        const cred = await signInWithPopup(webAuth, googleProvider);
        const token = await cred.user.getIdToken();
        const res = await api.previewFirebaseLink(token);
        setPendingToken(token);
        setPreview(res.preview);
        setKeepFrom(res.preview.recommendedKeep ?? 'primary');
      }
    } catch (err) {
      setErrorMsg(friendlyAuthError(err, lang));
    } finally { setBusy(false); }
  };

  const handleLinkEmailPassword = async () => {
    if (isEmailUnverified) { setErrorMsg(unverifiedGuardMsg); return; }
    if (!signedInFbUser) return;
    const targetEmail = (linkEmail || signedInFbUser.email || '').trim();
    if (!targetEmail || !targetEmail.includes('@')) {
      setErrorMsg(id ? 'Masukkan alamat email yang valid.' : 'Enter a valid email address.');
      return;
    }
    if (linkPassword.length < 6) {
      setErrorMsg(id ? 'Kata sandi minimal 6 karakter.' : 'Password must be at least 6 characters.');
      return;
    }
    setBusy(true); setErrorMsg(''); setStatusMsg('');
    try {
      const wasAnonymous = signedInFbUser.isAnonymous;
      const credential = EmailAuthProvider.credential(targetEmail, linkPassword);
      await linkWithCredential(signedInFbUser, credential);
      await signedInFbUser.reload();
      if (wasAnonymous) {
        await api.upgradeGuestAccount().catch(() => {});
      }
      syncFbProviders();
      setLinkPassword('');
      setShowEmailLinkForm(false);
      setStatusMsg(id ? 'Email & kata sandi berhasil dihubungkan.' : 'Email & password linked.');
      onLinked();
    } catch (err) {
      setErrorMsg(friendlyAuthError(err, lang));
    } finally { setBusy(false); }
  };

  const handleUnlinkBackendProvider = async (provider: 'telegram' | 'firebase') => {
    if (isEmailUnverified) { setErrorMsg(unverifiedGuardMsg); return; }
    const label = provider === 'telegram' ? 'Telegram' : 'Web (Google/Email)';
    if (!window.confirm(id
      ? `Putuskan tautan ${label} dari akun Kalre ini? Data jurnalmu tetap aman di akun utama.`
      : `Disconnect ${label} from this Kalre account? Your diary stays safely on your main account.`)) return;
    setBusy(true); setErrorMsg(''); setStatusMsg('');
    try {
      await api.unlinkProvider(provider);
      setStatusMsg(id ? `Tautan ${label} berhasil diputus.` : `${label} disconnected.`);
      await loadLinks();
      onLinked();
    } catch (err) {
      setErrorMsg(err instanceof ApiError && err.code === 'EMAIL_VERIFICATION_REQUIRED'
        ? unverifiedGuardMsg
        : err instanceof Error ? err.message : (id ? 'Gagal memutuskan tautan.' : 'Could not disconnect provider.'));
    } finally { setBusy(false); }
  };

  const handleUnlinkFirebaseSub = async (providerId: 'google.com' | 'password') => {
    if (isEmailUnverified) { setErrorMsg(unverifiedGuardMsg); return; }
    if (!signedInFbUser) return;
    const label = providerId === 'google.com' ? 'Google' : (id ? 'Email & Kata Sandi' : 'Email & Password');
    if (!window.confirm(id ? `Putuskan tautan ${label} dari akun ini?` : `Disconnect ${label} from this account?`)) return;
    setBusy(true); setErrorMsg(''); setStatusMsg('');
    try {
      await unlink(signedInFbUser, providerId);
      await signedInFbUser.reload();
      syncFbProviders();
      setStatusMsg(id ? `Tautan ${label} berhasil diputus.` : `${label} disconnected.`);
      onLinked();
    } catch (err) {
      setErrorMsg(friendlyAuthError(err, lang));
    } finally { setBusy(false); }
  };

  const confirmMerge = async () => {
    if (isEmailUnverified) { setErrorMsg(unverifiedGuardMsg); return; }
    setBusy(true); setErrorMsg('');
    try {
      if (challenge) {
        await api.confirmTelegramLink(challenge.challenge, challenge.proof, keepFrom);
        setChallenge(null);
      } else if (pendingToken) {
        await api.confirmFirebaseLink(pendingToken, keepFrom);
        setPendingToken(null);
      }
      setPreview(null);
      setStatusMsg(id ? 'Akun berhasil digabungkan. Jurnal dan akses kini sama di semua metode masuk.' : 'Accounts linked. Your diary and access now stay in sync.');
      await loadLinks();
      onLinked();
    } catch (err) {
      setErrorMsg(err instanceof ApiError && err.code === 'EMAIL_VERIFICATION_REQUIRED'
        ? unverifiedGuardMsg
        : err instanceof Error ? err.message : (id ? 'Penggabungan akun gagal.' : 'Could not merge accounts.'));
    } finally { setBusy(false); }
  };

  const emailDisplay = signedInFbUser?.email ?? links.currentEmail ?? links.linkedProviders?.email;

  return <section className="card coach-card">
    <h2>{id ? 'Metode masuk & akun terhubung' : 'Sign-in methods & linked accounts'}</h2>
    {isEmailUnverified && (
      <div className="local-draft" role="status" style={{ marginBottom: 12 }}>
        <p>{unverifiedGuardMsg}</p>
        <div className="coaching-controls">
          <button className="btn btn-primary" type="button" disabled={busy} onClick={() => void resendVerification()}>
            {id ? 'Kirim ulang verifikasi' : 'Resend verification'}
          </button>
          <button className="btn btn-secondary" type="button" disabled={busy} onClick={() => void refreshVerification()}>
            {id ? 'Sudah verifikasi' : "I've verified"}
          </button>
        </div>
      </div>
    )}

    <div className="provider-list">
      <div className="provider-row">
        <div className="provider-meta">
          <strong>Telegram</strong>
          <small className="muted">
            {links.linkedProviders?.telegramId
              ? `@${links.linkedProviders.telegramUsername ?? links.linkedProviders.telegramId}`
              : links.currentProvider === 'telegram' ? (id ? 'Aktif saat ini' : 'Active sign-in') : (id ? 'Belum terhubung' : 'Not connected')}
          </small>
        </div>
        <div className="provider-actions">
          {!tgLinked ? (
            <button className="btn btn-secondary" type="button" disabled={busy || isEmailUnverified || Boolean(challenge)} onClick={() => void startTelegramLink()}>
              {id ? 'Hubungkan' : 'Connect'}
            </button>
          ) : links.canUnlinkTelegram ? (
            <button className="btn btn-danger-outline" type="button" disabled={busy || isEmailUnverified} onClick={() => void handleUnlinkBackendProvider('telegram')}>
              {id ? 'Putuskan' : 'Disconnect'}
            </button>
          ) : (
            <span className="meal-badge">{id ? 'Terhubung' : 'Connected'}</span>
          )}
        </div>
      </div>

      <div className="provider-row">
        <div className="provider-meta">
          <strong>Google</strong>
          <small className="muted">
            {hasGoogle
              ? (emailDisplay ?? (id ? 'Terhubung' : 'Connected'))
              : (id ? 'Belum terhubung' : 'Not connected')}
          </small>
        </div>
        <div className="provider-actions">
          {!hasGoogle && (!fbLinked || signedInFbUser) ? (
            <button className="btn btn-secondary" type="button" disabled={busy || isEmailUnverified} onClick={() => void startGoogleLink()}>
              {id ? 'Hubungkan' : 'Connect'}
            </button>
          ) : hasGoogle && signedInFbUser && fbSubProviderCount > 1 ? (
            <button className="btn btn-danger-outline" type="button" disabled={busy || isEmailUnverified} onClick={() => void handleUnlinkFirebaseSub('google.com')}>
              {id ? 'Putuskan' : 'Disconnect'}
            </button>
          ) : hasGoogle && links.canUnlinkFirebase ? (
            <button className="btn btn-danger-outline" type="button" disabled={busy || isEmailUnverified} onClick={() => void handleUnlinkBackendProvider('firebase')}>
              {id ? 'Putuskan' : 'Disconnect'}
            </button>
          ) : hasGoogle ? (
            <span className="meal-badge">{id ? 'Terhubung' : 'Connected'}</span>
          ) : (
            <span className="section-meta">{id ? 'Masuk lewat Web untuk tambah' : 'Sign in on Web to add'}</span>
          )}
        </div>
      </div>

      <div className="provider-row">
        <div className="provider-meta">
          <strong>{id ? 'Email & Kata Sandi' : 'Email & Password'}</strong>
          <small className="muted">
            {hasPassword
              ? (emailDisplay ?? (id ? 'Terhubung' : 'Connected'))
              : (id ? 'Belum terhubung' : 'Not connected')}
          </small>
        </div>
        <div className="provider-actions">
          {!hasPassword && signedInFbUser ? (
            <button
              className="btn btn-secondary"
              type="button"
              disabled={busy || isEmailUnverified}
              onClick={() => {
                setLinkEmail(signedInFbUser.email ?? '');
                setShowEmailLinkForm((prev) => !prev);
                setErrorMsg('');
              }}
            >
              {showEmailLinkForm ? (id ? 'Batal' : 'Cancel') : (id ? 'Hubungkan' : 'Connect')}
            </button>
          ) : hasPassword && signedInFbUser && fbSubProviderCount > 1 ? (
            <button className="btn btn-danger-outline" type="button" disabled={busy || isEmailUnverified} onClick={() => void handleUnlinkFirebaseSub('password')}>
              {id ? 'Putuskan' : 'Disconnect'}
            </button>
          ) : hasPassword && links.canUnlinkFirebase ? (
            <button className="btn btn-danger-outline" type="button" disabled={busy || isEmailUnverified} onClick={() => void handleUnlinkBackendProvider('firebase')}>
              {id ? 'Putuskan' : 'Disconnect'}
            </button>
          ) : hasPassword ? (
            <span className="meal-badge">{id ? 'Terhubung' : 'Connected'}</span>
          ) : (
            <span className="section-meta">{id ? 'Masuk lewat Web untuk tambah' : 'Sign in on Web to add'}</span>
          )}
        </div>
      </div>
    </div>

    {showEmailLinkForm && !hasPassword && signedInFbUser && (
      <div className="local-draft" style={{ marginTop: 12 }}>
        <label style={{ display: 'block', marginBottom: 8 }}>
          Email
          <input
            type="email"
            value={linkEmail}
            onChange={(e) => setLinkEmail(e.target.value)}
            placeholder="you@example.com"
            style={{ width: '100%', fontSize: 16 }}
          />
        </label>
        <label style={{ display: 'block', marginBottom: 10 }}>
          {id ? 'Kata sandi baru (min. 6 karakter)' : 'New password (min. 6 chars)'}
          <input
            type="password"
            value={linkPassword}
            onChange={(e) => setLinkPassword(e.target.value)}
            style={{ width: '100%', fontSize: 16 }}
          />
        </label>
        <button className="btn btn-primary" type="button" disabled={busy} onClick={() => void handleLinkEmailPassword()}>
          {id ? 'Simpan email & sandi' : 'Link email & password'}
        </button>
      </div>
    )}

    {challenge && !preview && (
      <div className="local-draft">
        <p>{id ? `Buka bot Telegram lalu setujui kode pencocokan ${challenge.code}.` : `Open the Telegram bot and approve matching code ${challenge.code}.`}</p>
        <div className="telegram-qr"><QRCodeSVG value={challenge.telegramUrl} size={148} marginSize={2} /></div>
        <div className="coaching-controls">
          <a className="btn btn-primary" href={challenge.telegramUrl} target="_blank" rel="noreferrer">{id ? 'Buka bot Kalre' : 'Open Kalre bot'}</a>
          <button className="btn btn-secondary" type="button" onClick={() => setChallenge(null)}>{id ? 'Batal' : 'Cancel'}</button>
        </div>
      </div>
    )}

    {preview?.status === 'ready' && preview.primary && preview.secondary && (
      <div className="local-draft">
        <h3>{id ? 'Pratinjau penggabungan akun' : 'Account merge preview'}</h3>
        <p>{id
          ? `Akun saat ini: ${preview.primary.foodLogsCount} catatan makan (${preview.primary.accessSource ?? 'tanpa paket'}). Akun tujuan: ${preview.secondary.foodLogsCount} catatan makan (${preview.secondary.accessSource ?? 'tanpa paket'}).`
          : `Current account: ${preview.primary.foodLogsCount} food logs (${preview.primary.accessSource ?? 'no plan'}). Linked account: ${preview.secondary.foodLogsCount} food logs (${preview.secondary.accessSource ?? 'no plan'}).`}
        </p>
        <p>{id ? 'Catatan makan, berat badan, dan pembayaran akan digabungkan tanpa menghapus paket berbayar.' : 'Meal logs, weigh-ins, and paid access are merged without dropping paid days.'}</p>
        {preview.conflicts?.bothHaveProfiles && (
          <div className="coaching-controls">
            <label className="kalre-check-row">
              <input type="radio" name="keepProfile" checked={keepFrom === 'primary'} onChange={() => setKeepFrom('primary')} />
              <span>{id ? `Pakai target & profil saat ini (${preview.primary.firstName ?? 'Utama'})` : `Keep current profile (${preview.primary.firstName ?? 'Primary'})`}</span>
            </label>
            <label className="kalre-check-row">
              <input type="radio" name="keepProfile" checked={keepFrom === 'secondary'} onChange={() => setKeepFrom('secondary')} />
              <span>{id ? `Pakai target & profil tujuan (${preview.secondary.firstName ?? 'Tujuan'})` : `Keep linked profile (${preview.secondary.firstName ?? 'Linked'})`}</span>
            </label>
          </div>
        )}
        <div className="coaching-controls">
          <button className="btn btn-primary" type="button" disabled={busy || isEmailUnverified} onClick={() => void confirmMerge()}>
            {id ? 'Konfirmasi gabungkan' : 'Confirm merge'}
          </button>
          <button className="btn btn-secondary" type="button" disabled={busy} onClick={() => { setPreview(null); setChallenge(null); setPendingToken(null); }}>
            {id ? 'Batal' : 'Cancel'}
          </button>
        </div>
      </div>
    )}

    {statusMsg && <p role="status" className="coach-status" style={{ marginTop: 10 }}>{statusMsg}</p>}
    {errorMsg && <p role="alert" className="error-banner" style={{ marginTop: 10 }}>{errorMsg}</p>}
  </section>;
}

export function MembershipPanel({ lang, historyLink = false }: { lang: Language; historyLink?: boolean }) {
  const id = lang === 'id';
  const [billing, setBilling] = useState<BillingSummary>();
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setError(false);
    api.getBilling(controller.signal).then((result) => {
      if (!controller.signal.aborted) setBilling(result);
    }).catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [attempt]);

  const viewHistory = historyLink && <a className="btn btn-primary" href="#history-title">{id ? 'Lihat riwayat' : 'View history'}</a>;
  if (!billing) return <section className="card coach-card">{viewHistory}<p role="status">{error
    ? <button className="btn" type="button" onClick={() => setAttempt((value) => value + 1)}>
      {id ? 'Langganan belum termuat. Coba lagi' : 'Could not load membership. Try again'}</button>
    : (id ? 'Memuat langganan…' : 'Loading membership…')}</p></section>;
  const { account, displayName, username, linkedProviders, status, receipts } = billing;
  const expiry = status.expiresAt && new Date(status.expiresAt);
  const now = Date.now();
  const expiring = expiry && status.allowed && expiry.getTime() > now && expiry.getTime() <= now + 3 * 86_400_000;
  const isLinked = Boolean(linkedProviders?.telegramId && linkedProviders?.firebaseUid);
  const profile = isLinked
    ? (id ? 'Akun terhubung (Web + Telegram)' : 'Unified account (Web + Telegram)')
    : account === 'email' ? (id ? 'Profil web' : 'Web profile') : (id ? 'Profil Telegram' : 'Telegram profile');
  const cleanDisplayName = displayName && displayName.trim() !== '.' ? displayName.trim() : undefined;
  const canBuyStars = account === 'telegram' || Boolean(linkedProviders?.telegramId);
  return <>
    <section className="card coach-card">
      <h2>{historyLink ? (id ? 'Akses Kalre berakhir' : 'Your Kalre access ended')
        : (id ? 'Langganan Kalre' : 'Kalre membership')}</h2>
      <div className="coaching-controls">
        {viewHistory}
        {canBuyStars ? <a className={`btn ${historyLink ? 'btn-secondary' : 'btn-primary'}`} href={botUrl}>
          {id ? 'Buka Telegram untuk beli Stars' : 'Open Telegram for Stars checkout'}</a>
          : <a className={`btn ${historyLink ? 'btn-secondary' : 'btn-primary'}`} href={accountSettingsHref('account', true)}>
            {id ? 'Hubungkan Telegram' : 'Link Telegram'}</a>}
      </div>
      <p><strong>{profile}{cleanDisplayName ? ` · ${cleanDisplayName}` : ''}</strong>{username && ` (@${username.replace(/^@/, '')})`}</p>
      {status.source != null && <p>{accessSourceLabel(status.source, lang)}</p>}
      {expiry && <p>{status.allowed ? (id ? 'Akses hingga' : 'Access until') : (id ? 'Akses berakhir' : 'Access ended')}
        {' '}{expiry.toLocaleString(id ? 'id-ID' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' })}.</p>}
      {expiring && <p role="status">{id ? 'Akses segera berakhir.' : 'Your access ends soon.'}</p>}
    </section>
    <section className="card coach-card">
      <h2>{id ? 'Akses Beta Kalre' : 'Kalre Beta Access'}</h2>
      <ul className="billing-receipts">
        <li>
          <strong>{id ? 'Gratis selama beta tertutup' : 'Free during closed beta'}</strong>
          <p>{id ? 'Fitur catat, scan, dan cek menu tersedia tanpa kartu kredit.' : 'Logging, scanning, and meal checks are open with no card needed.'}</p>
        </li>
        {canBuyStars && (
          <li>
            <strong>Telegram Stars</strong> ·{' '}
            {billing.starsPass
              ? `${billing.starsPass.amount} Stars · ${countLabel(billing.starsPass.days, 'day', lang)}`
              : (id ? 'Opsional di bot Telegram' : 'Optional in Telegram bot')}
            <p>{id ? 'Bayar sekali tanpa perpanjangan otomatis.' : 'One-time pass with no auto-renewal.'}</p>
          </li>
        )}
        {billing.sandboxAvailable && (
          <li>
            <strong>{id ? 'Checkout web' : 'Web checkout'}</strong> · {id ? 'Khusus uji coba sandbox' : 'Sandbox testing only'}
          </li>
        )}
      </ul>
    </section>
    <section className="card coach-card">
      <h2>{id ? 'Riwayat pembayaran akun ini' : 'Payment history for this account'}</h2>
      {(receipts.length || billing.iapReceipts?.length) ? <ul className="billing-receipts">
        {billing.iapReceipts?.map((r) => <li key={r.id}>
          <p><strong>{r.productId}</strong> · {r.store === 'google_play' ? 'Google Play' : 'App Store'} · {storeReceiptStatus(r.status, lang)}</p>
          <time dateTime={r.verifiedAt}>{new Date(r.verifiedAt).toLocaleDateString(id ? 'id-ID' : 'en-GB')}</time>
        </li>)}
        {receipts.map((receipt) => <li key={receipt.id}>
          <p><strong>{receipt.amount} Stars</strong> · {countLabel(receipt.daysGranted, 'day', lang)}</p>
          <time dateTime={receipt.createdAt}>{new Date(receipt.createdAt).toLocaleDateString(id ? 'id-ID' : 'en-GB')}</time>
        </li>)}
      </ul> : <p className="muted">{id ? 'Belum ada kuitansi untuk akun ini.' : 'There are no receipts for this account.'}</p>}
    </section>
    {billing.sandboxAvailable && <SandboxCheckout lang={lang} />}
  </>;
}
