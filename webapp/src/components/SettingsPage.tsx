import { useEffect, useState } from 'react';
import {
  ChevronLeft,
  CreditCard,
  Flame,
  Globe,
  Link2,
  LogOut,
  Moon,
  Settings2,
  Shield,
  Smartphone,
  Sun,
  Trash2,
  User,
  Zap
} from 'lucide-react';
import { deleteUser as deleteFirebaseUser, onAuthStateChanged, sendEmailVerification } from 'firebase/auth';
import { api, type DashboardPayload } from '../api/client';
import { friendlyAuthError, webAuth } from '../api/browserAuth';
import type { Language } from '../i18n/translations';
import { formatNumber } from '../utils/numberFormat';
import { AdminTab } from './AdminTab';
import { CoachingSettings } from './CoachingSettings';
import { GoalEditor } from './GoalEditor';
import { InstallControls } from './InstallControls';
import { AccountLinkingCard, MembershipPanel } from './MembershipPanel';
import { accountSettingsHref } from '../i18n/billing';
import { shellText } from '../i18n/shell';
import { Button, GroupedSection, IconCircleButton, ListRow, PageHeader } from './ui';

export type SettingsPane = 'profile' | 'account' | 'membership' | 'preferences' | 'device' | 'admin';

interface Props {
  data: DashboardPayload | null;
  lang: Language;
  theme: 'kalre' | 'kalre-dark';
  pane: SettingsPane;
  mobileDetailOpen?: boolean;
  onMobileDetailChange?: (open: boolean) => void;
  onSelectPane: (pane: SettingsPane) => void;
  onToggleTheme: (next: 'kalre' | 'kalre-dark') => void;
  onToggleLang: () => void;
  onRefresh: () => Promise<void>;
  onSignOut?: () => void;
  onBack?: () => void;
  showInstallControls?: boolean;
  onOpenGuestUpgrade?: () => void;
}

export function SettingsPage({
  data,
  lang,
  theme,
  pane,
  mobileDetailOpen = false,
  onMobileDetailChange,
  onSelectPane,
  onToggleTheme,
  onToggleLang,
  onRefresh,
  onSignOut,
  onBack,
  showInstallControls,
  onOpenGuestUpgrade
}: Props) {
  const id = lang === 'id';
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [confirmWord, setConfirmWord] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [fbUser, setFbUser] = useState(() => webAuth.currentUser);
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyNotice, setVerifyNotice] = useState('');

  useEffect(() => onAuthStateChanged(webAuth, (user) => {
    setFbUser(user);
  }), []);

  const isOAuthUser = Boolean(
    fbUser?.providerData.some((p) => p.providerId === 'google.com' || p.providerId === 'apple.com')
  );
  const isGuestUser = Boolean(fbUser?.isAnonymous);
  const isEmailUnverified = Boolean(
    (fbUser && !fbUser.isAnonymous && !fbUser.emailVerified && !isOAuthUser) || (!isGuestUser && data?.user.unverifiedEmail)
  );

  const expectedConfirm = id ? 'HAPUS' : 'DELETE';
  const rawName = data?.user.firstName?.trim() ?? '';
  const userName = /[\p{L}\p{N}]/u.test(rawName) ? rawName : (id ? 'Pengguna Kalre' : 'Kalre user');
  const initial = (userName.match(/[\p{L}\p{N}]/u)?.[0] ?? 'K').toUpperCase();
  const goalLabels: Record<string, string> = id
    ? { lose: 'Turunkan berat', maintain: 'Jaga berat', gain: 'Naikkan berat' }
    : { lose: 'Lose weight', maintain: 'Maintain weight', gain: 'Gain weight' };

  const quotaSubtitle = data?.aiQuota
    ? (data.aiQuota.limit != null
      ? (id
        ? `${data.aiQuota.isTrial ? 'Uji coba · ' : ''}${data.aiQuota.remaining}/${data.aiQuota.limit} cek tersisa`
        : `${data.aiQuota.isTrial ? 'Trial · ' : ''}${data.aiQuota.remaining}/${data.aiQuota.limit} checks left`)
      : (data.aiQuota.isTrial
        ? (id ? `Uji coba · ${data.aiQuota.remaining} cek tersisa` : `Trial · ${data.aiQuota.remaining} left`)
        : (id ? 'Akses aktif' : 'Active access')))
    : (id ? 'Status akses' : 'Access status');

  const navItems: Array<{
    key: SettingsPane;
    group: 'account' | 'app';
    title: string;
    subtitle: string;
    Icon: typeof User;
    visible: boolean;
  }> = [
    {
      key: 'profile',
      group: 'account',
      title: id ? 'Profil & Target' : 'Profile & Targets',
      subtitle: data?.user.targets
        ? `${formatNumber(data.user.targets.calories, lang)} ${id ? 'kkal' : 'kcal'} · ${goalLabels[data.user.goal ?? 'maintain'] ?? ''}`
        : (id ? 'Target kalori & berat badan' : 'Calorie & weight targets'),
      Icon: User,
      visible: !!data
    },
    {
      key: 'account',
      group: 'account',
      title: id ? 'Akun & Metode Masuk' : 'Account & Sign-in',
      subtitle: id ? 'Telegram, Google, Email & hapus akun' : 'Telegram, Google, Email & delete account',
      Icon: Link2,
      visible: true
    },
    {
      key: 'membership',
      group: 'account',
      title: id ? 'Akses & Kuota' : 'Access & Quota',
      subtitle: quotaSubtitle,
      Icon: CreditCard,
      visible: true
    },
    {
      key: 'preferences',
      group: 'app',
      title: id ? 'Preferensi & Pengingat' : 'Preferences & Reminders',
      subtitle: id ? 'Catatan pribadi & pengingat mingguan' : 'Private notes & weekly reminders',
      Icon: Settings2,
      visible: !!data
    },
    {
      key: 'device',
      group: 'app',
      title: id ? 'Tampilan & Perangkat' : 'Appearance & Device',
      subtitle: id ? 'Tema, bahasa & pengingat lokal' : 'Theme, language & local reminders',
      Icon: Smartphone,
      visible: true
    },
    {
      key: 'admin',
      group: 'app',
      title: 'Admin',
      subtitle: id ? 'Akses pengguna & metrik' : 'User access & telemetry',
      Icon: Shield,
      visible: !!data?.isAdmin
    }
  ];

  const visibleItems = navItems.filter((item) => item.visible);
  const activePane = visibleItems.some((item) => item.key === pane) ? pane : (visibleItems[0]?.key ?? 'account');
  const activeMeta = visibleItems.find((item) => item.key === activePane);

  const selectPane = (next: SettingsPane) => {
    onSelectPane(next);
    onMobileDetailChange?.(true);
    window.scrollTo(0, 0);
  };

  const resendVerification = async () => {
    if (!fbUser) return;
    setVerifyBusy(true);
    setVerifyNotice('');
    try {
      await sendEmailVerification(fbUser, { url: `${location.origin}/app` });
      setVerifyNotice(id ? 'Tautan verifikasi dikirim ke emailmu.' : 'Verification link sent to your email.');
    } catch (err) {
      setVerifyNotice(friendlyAuthError(err, lang));
    } finally {
      setVerifyBusy(false);
    }
  };

  const refreshVerification = async () => {
    if (!fbUser) return;
    setVerifyBusy(true);
    setVerifyNotice('');
    try {
      await fbUser.reload();
      await fbUser.getIdToken(true);
      setFbUser(webAuth.currentUser);
      if (webAuth.currentUser?.emailVerified) {
        setVerifyNotice(id ? 'Email sudah terverifikasi.' : 'Email verified.');
        await onRefresh();
      } else {
        setVerifyNotice(id ? 'Email belum terverifikasi. Cek kotak masuk atau spam.' : 'Not verified yet. Check inbox or spam.');
      }
    } catch (err) {
      setVerifyNotice(friendlyAuthError(err, lang));
    } finally {
      setVerifyBusy(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (isEmailUnverified) {
      setDeleteError(id ? 'Verifikasi emailmu terlebih dahulu sebelum menghapus akun.' : 'Verify your email first before deleting your account.');
      return;
    }
    if (confirmWord.trim().toUpperCase() !== expectedConfirm) return;
    setDeleting(true);
    setDeleteError('');
    try {
      await api.deleteAccount();
      if (webAuth.currentUser) {
        await deleteFirebaseUser(webAuth.currentUser).catch(() => {});
      }
      if (onSignOut) onSignOut();
      else window.location.href = '/landing';
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : (id ? 'Gagal menghapus akun. Coba lagi.' : 'Could not delete account. Try again.'));
    } finally {
      setDeleting(false);
    }
  };

  const renderGroup = (group: 'account' | 'app') => {
    const groupItems = visibleItems.filter((item) => item.group === group);
    if (!groupItems.length) return null;
    return (
      <GroupedSection>
        {groupItems.map(({ key, title, subtitle, Icon }) => (
          <ListRow
            key={key}
            icon={<Icon size={17} aria-hidden="true" />}
            iconTone={key === activePane ? 'brand' : 'neutral'}
            title={title}
            subtitle={subtitle}
            showChevron
            onClick={() => selectPane(key)}
          />
        ))}
      </GroupedSection>
    );
  };

  return (
    <div className="dashboard-page settings-page">
      <PageHeader
        leading={
          mobileDetailOpen ? (
            <IconCircleButton
              className="settings-mobile-back"
              onClick={() => onMobileDetailChange?.(false)}
              aria-label={id ? 'Kembali ke Pengaturan' : 'Back to Settings'}
            >
              <ChevronLeft size={18} aria-hidden="true" />
            </IconCircleButton>
          ) : onBack ? (
            <IconCircleButton
              className="settings-mobile-back"
              onClick={onBack}
              aria-label={id ? 'Kembali' : 'Back'}
            >
              <ChevronLeft size={18} aria-hidden="true" />
            </IconCircleButton>
          ) : undefined
        }
        title={mobileDetailOpen ? (activeMeta?.title ?? (id ? 'Pengaturan' : 'Settings')) : (id ? 'Pengaturan' : 'Settings')}
      />

      <div className={`settings-workbench${mobileDetailOpen ? ' mobile-detail-open' : ''}`}>
        <aside className="settings-sidebar" aria-label={id ? 'Bagian pengaturan' : 'Settings sections'}>
          <div className="settings-profile-card">
            <span className="profile-avatar-circle" aria-hidden="true">{initial}</span>
            <div className="settings-profile-meta">
              <strong>{userName}</strong>
              <small className="muted">
                {data?.user.goal ? goalLabels[data.user.goal] : 'kalre'}
                {data?.user.weightKg ? ` · ${formatNumber(data.user.weightKg, lang)} kg` : ''}
              </small>
            </div>
          </div>

          <div className="settings-kpi-pair">
            <button
              type="button"
              className={`settings-kpi-tile${activePane === 'membership' ? ' active' : ''}`}
              onClick={() => selectPane('membership')}
            >
              <span className="settings-kpi-label"><Zap size={13} aria-hidden="true" /> {id ? 'Sisa cek' : 'Checks left'}</span>
              <strong className="tabular-nums">{data?.aiQuota ? (data.aiQuota.limit ? `${data.aiQuota.remaining}/${data.aiQuota.limit}` : (id ? 'Aktif' : 'Active')) : '—'}</strong>
            </button>
            <button
              type="button"
              className={`settings-kpi-tile${activePane === 'profile' ? ' active' : ''}`}
              onClick={() => selectPane('profile')}
            >
              <span className="settings-kpi-label"><Flame size={13} aria-hidden="true" /> {id ? 'Target' : 'Target'}</span>
              <strong className="tabular-nums">{data?.user.targets ? `${formatNumber(data.user.targets.calories, lang)}` : '—'}</strong>
            </button>
          </div>

          {renderGroup('account')}
          {renderGroup('app')}

          {onSignOut && (
            <div className="settings-grouped-card">
              <button type="button" className="settings-nav-item settings-logout-tile" onClick={onSignOut}>
                <span className="settings-nav-icon"><LogOut size={17} aria-hidden="true" /></span>
                <span className="settings-nav-copy">
                  <strong>{id ? 'Keluar' : 'Sign out'}</strong>
                  <small>{id ? 'Akhiri sesi di perangkat ini' : 'End session on this device'}</small>
                </span>
              </button>
            </div>
          )}
        </aside>

        <div className="settings-detail">
          {activePane === 'profile' && data && (
            <div className="coach-settings">
              <section className="card">
                <div className="settings-profile-hero">
                  <span className="profile-avatar-circle profile-avatar-lg" aria-hidden="true">{initial}</span>
                  <div>
                    <h2>{userName}</h2>
                    <p className="muted">
                      {goalLabels[data.user.goal ?? 'maintain']}
                      {data.user.weightKg ? ` · ${formatNumber(data.user.weightKg, lang)} kg` : ''}
                      {data.user.targetWeightKg ? ` → ${formatNumber(data.user.targetWeightKg, lang)} kg` : ''}
                    </p>
                  </div>
                </div>
                {data.user.targets && (
                  <div className="settings-kpi-strip">
                    <div>
                      <span>{id ? 'Kalori' : 'Calories'}</span>
                      <strong>{formatNumber(data.user.targets.calories, lang)}</strong>
                    </div>
                    <div>
                      <span>Protein</span>
                      <strong>{formatNumber(data.user.targets.proteinG, lang)}g</strong>
                    </div>
                    <div>
                      <span>{id ? 'Karbo' : 'Carbs'}</span>
                      <strong>{formatNumber(data.user.targets.carbsG, lang)}g</strong>
                    </div>
                    <div>
                      <span>{id ? 'Lemak' : 'Fat'}</span>
                      <strong>{formatNumber(data.user.targets.fatG, lang)}g</strong>
                    </div>
                  </div>
                )}
                <div style={{ marginTop: 14 }}>
                  <GoalEditor user={data.user} lang={lang} onRefresh={onRefresh} />
                </div>
              </section>
            </div>
          )}

          {activePane === 'account' && (
            <div className="coach-settings">
              {new URLSearchParams(location.search).get('from') === 'membership' && <a className="btn btn-secondary"
                href={accountSettingsHref('membership')}>{id ? 'Kembali ke akses' : 'Back to access'}</a>}
              {isGuestUser ? (
                <section className="card coach-card">
                  <h2>{shellText[lang].guestSettingsTitle}</h2>
                  <p className="muted">{shellText[lang].guestSettingsBody}</p>
                  {onOpenGuestUpgrade && (
                    <div className="coaching-controls" style={{ marginTop: 12 }}>
                      <Button variant="primary" onClick={onOpenGuestUpgrade}>
                        {shellText[lang].guestSettingsCta}
                      </Button>
                    </div>
                  )}
                </section>
              ) : (
                <AccountLinkingCard lang={lang} onLinked={() => void onRefresh()} />
              )}

              {!isGuestUser && (
              <section className="card danger-zone-card">
                <h2>{id ? 'Hapus akun permanen' : 'Delete account permanently'}</h2>
                <p className="muted">
                  {id
                    ? 'Seluruh catatan makan, aktivitas, berat badan, dan riwayat akan terhapus permanen.'
                    : 'Erases all meal logs, workouts, weigh-ins, and history permanently.'}
                </p>
                {isEmailUnverified ? (
                  <div className="local-draft" role="status" style={{ marginTop: 8 }}>
                    <p>{id ? 'Verifikasi emailmu terlebih dahulu sebelum menghapus akun.' : 'Verify your email first before deleting your account.'}</p>
                    {fbUser && (
                      <div className="coaching-controls">
                        <button className="btn btn-primary" type="button" disabled={verifyBusy} onClick={() => void resendVerification()}>
                          {id ? 'Kirim ulang verifikasi' : 'Resend verification'}
                        </button>
                        <button className="btn btn-secondary" type="button" disabled={verifyBusy} onClick={() => void refreshVerification()}>
                          {id ? 'Sudah verifikasi' : "I've verified"}
                        </button>
                      </div>
                    )}
                    {verifyNotice && <p className="muted" style={{ marginTop: 8, marginBottom: 0 }}>{verifyNotice}</p>}
                  </div>
                ) : !deleteOpen ? (
                  <div className="coaching-controls">
                    <button type="button" className="btn btn-danger-outline" onClick={() => { setDeleteOpen(true); setConfirmWord(''); setDeleteError(''); }}>
                      <Trash2 size={15} aria-hidden="true" /> {id ? 'Hapus akun saya' : 'Delete my account'}
                    </button>
                  </div>
                ) : (
                  <div className="danger-confirm-box">
                    <label>
                      {id ? `Ketik ${expectedConfirm} untuk mengonfirmasi:` : `Type ${expectedConfirm} to confirm:`}
                      <input
                        className="input"
                        value={confirmWord}
                        disabled={deleting}
                        placeholder={expectedConfirm}
                        onChange={(e) => setConfirmWord(e.target.value)}
                      />
                    </label>
                    {deleteError && <p className="error-banner" role="alert">{deleteError}</p>}
                    <div className="coaching-controls">
                      <button
                        type="button"
                        className="btn btn-danger"
                        disabled={deleting || confirmWord.trim().toUpperCase() !== expectedConfirm}
                        onClick={() => void handleDeleteAccount()}
                      >
                        {deleting ? '…' : (id ? 'Hapus permanen' : 'Delete permanently')}
                      </button>
                      <button type="button" className="btn btn-secondary" disabled={deleting} onClick={() => setDeleteOpen(false)}>
                        {id ? 'Batal' : 'Cancel'}
                      </button>
                    </div>
                  </div>
                )}
              </section>
              )}
            </div>
          )}

          {activePane === 'membership' && (
            <div className="membership-section">
              <MembershipPanel lang={lang} />
            </div>
          )}

          {activePane === 'preferences' && data && (
            <CoachingSettings lang={lang} onChange={onRefresh} />
          )}

          {activePane === 'device' && (
            <div className="coach-settings">
              <section className="card">
                <h2>{id ? 'Tampilan & Bahasa' : 'Appearance & Language'}</h2>
                <div className="settings-inline-row">
                  <span>
                    <strong>{id ? 'Tema warna' : 'Color theme'}</strong>
                    <small className="muted">{theme === 'kalre-dark' ? (id ? 'Gelap' : 'Dark') : (id ? 'Terang' : 'Light')}</small>
                  </span>
                  <div className="segmented" role="group" aria-label={id ? 'Tema warna' : 'Color theme'}>
                    <button type="button" className={theme === 'kalre' ? 'active' : ''} aria-pressed={theme === 'kalre'} onClick={() => onToggleTheme('kalre')}>
                      <Sun size={14} aria-hidden="true" /> {id ? 'Terang' : 'Light'}
                    </button>
                    <button type="button" className={theme === 'kalre-dark' ? 'active' : ''} aria-pressed={theme === 'kalre-dark'} onClick={() => onToggleTheme('kalre-dark')}>
                      <Moon size={14} aria-hidden="true" /> {id ? 'Gelap' : 'Dark'}
                    </button>
                  </div>
                </div>
                <div className="settings-inline-row">
                  <span>
                    <strong><Globe size={14} aria-hidden="true" style={{ verticalAlign: -2, marginRight: 5 }} />{id ? 'Bahasa aplikasi' : 'App language'}</strong>
                    <small className="muted">{id ? 'Bahasa Indonesia' : 'English'}</small>
                  </span>
                  <div className="segmented" role="group" aria-label={id ? 'Bahasa' : 'Language'}>
                    <button type="button" className={lang === 'id' ? 'active' : ''} aria-pressed={lang === 'id'} onClick={() => { if (lang !== 'id') onToggleLang(); }}>ID</button>
                    <button type="button" className={lang === 'en' ? 'active' : ''} aria-pressed={lang === 'en'} onClick={() => { if (lang !== 'en') onToggleLang(); }}>EN</button>
                  </div>
                </div>
              </section>
              {showInstallControls && <InstallControls lang={lang} />}
            </div>
          )}

          {activePane === 'admin' && data?.isAdmin && <AdminTab lang={lang} />}
        </div>
      </div>
    </div>
  );
}
