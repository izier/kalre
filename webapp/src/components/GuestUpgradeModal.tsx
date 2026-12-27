import { useState, type FormEvent } from 'react';
import { ArrowRight, Eye, EyeOff } from 'lucide-react';
import { sendEmailVerification } from 'firebase/auth';
import { api } from '../api/client';
import {
  friendlyAuthError,
  googleProvider,
  linkEmailAccount,
  linkGoogleAccount,
  signInWithExistingEmail,
  signInWithExistingGoogleCredential,
  signInWithProvider,
  webAuth
} from '../api/browserAuth';
import { shellText } from '../i18n/shell';
import type { Language } from '../i18n/translations';
import { BottomSheetModal, Button, SegmentedControl, StatusBanner } from './ui';

interface GuestUpgradeModalProps {
  lang: Language;
  reason?: 'banner' | 'limit' | 'disabled';
  onClose: () => void;
  onUpgraded: () => Promise<void>;
}

type ConflictState =
  | { kind: 'email'; email: string; password: string }
  | { kind: 'google'; error: unknown };

function GoogleMark() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.1A12 12 0 0 0 12 24z" />
      <path fill="#FBBC05" d="M5.28 14.29A7.18 7.18 0 0 1 4.9 12c0-.79.14-1.56.38-2.29V6.61H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.39l4-3.1z" />
      <path fill="#EA4335" d="M12 4.77c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.61l4 3.1C6.23 6.88 8.88 4.77 12 4.77z" />
    </svg>
  );
}

export function GuestUpgradeModal({ lang, reason = 'banner', onClose, onUpgraded }: GuestUpgradeModalProps) {
  const txt = shellText[lang];
  const [authTab, setAuthTab] = useState<'create' | 'signin'>('create');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState<ConflictState | null>(null);

  const finishUpgrade = async (sendVerifyEmail = false) => {
    const user = webAuth.currentUser;
    if (user && sendVerifyEmail) {
      void sendEmailVerification(user).catch(() => {});
    }
    await api.upgradeGuestAccount();
    await onUpgraded();
    onClose();
  };

  const handleGoogle = async () => {
    setPending(true);
    setError('');
    try {
      if (authTab === 'signin') {
        const guestUser = webAuth.currentUser;
        const guestIdToken = guestUser?.isAnonymous ? await guestUser.getIdToken() : '';
        await signInWithProvider(googleProvider);
        if (guestIdToken) {
          await api.mergeGuestAccount(guestIdToken).catch(() => {});
        }
        await onUpgraded();
        onClose();
        return;
      }
      await linkGoogleAccount();
      await finishUpgrade(false);
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      if (code === 'auth/credential-already-in-use' || code === 'auth/email-already-in-use') {
        setConflict({ kind: 'google', error: err });
      } else {
        setError(friendlyAuthError(err, lang));
      }
    } finally {
      setPending(false);
    }
  };

  const handleEmailSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = email.trim();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setError(txt.guestInvalidEmail);
      return;
    }
    if (authTab === 'create' && password.length < 8) {
      setError(txt.guestWeakPassword);
      return;
    }
    if (!password) {
      setError(txt.guestWeakPassword);
      return;
    }
    setPending(true);
    setError('');
    try {
      if (authTab === 'signin') {
        const guestUser = webAuth.currentUser;
        const guestIdToken = guestUser?.isAnonymous ? await guestUser.getIdToken() : '';
        await signInWithExistingEmail(trimmed, password);
        if (guestIdToken) {
          await api.mergeGuestAccount(guestIdToken).catch(() => {});
        }
        await onUpgraded();
        onClose();
        return;
      }
      await linkEmailAccount(trimmed, password);
      await finishUpgrade(true);
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      if (code === 'auth/credential-already-in-use' || code === 'auth/email-already-in-use') {
        setConflict({ kind: 'email', email: trimmed, password });
      } else {
        setError(friendlyAuthError(err, lang));
      }
    } finally {
      setPending(false);
    }
  };

  const resolveConflict = async (shouldMerge: boolean) => {
    if (!conflict) return;
    setPending(true);
    setError('');
    try {
      const guestUser = webAuth.currentUser;
      const guestIdToken = shouldMerge && guestUser?.isAnonymous
        ? await guestUser.getIdToken()
        : '';

      if (conflict.kind === 'email') {
        await signInWithExistingEmail(conflict.email, conflict.password);
      } else {
        await signInWithExistingGoogleCredential(conflict.error);
      }

      if (shouldMerge && guestIdToken) {
        await api.mergeGuestAccount(guestIdToken);
      }
      await onUpgraded();
      onClose();
    } catch (err) {
      setError(friendlyAuthError(err, lang));
    } finally {
      setPending(false);
    }
  };

  const title = conflict
    ? txt.guestModalTitleConflict
    : authTab === 'signin'
      ? txt.guestModalTitleSignin
      : reason === 'limit'
        ? txt.guestModalTitleLimit
        : reason === 'disabled'
          ? txt.guestModalTitleDisabled
          : txt.guestModalTitleBanner;

  const description = conflict
    ? txt.guestModalBodyConflict
    : authTab === 'signin'
      ? txt.guestModalBodySignin
      : reason === 'limit'
        ? txt.guestModalBodyLimit
        : reason === 'disabled'
          ? txt.guestModalBodyDisabled
          : txt.guestModalBodyBanner;

  return (
    <BottomSheetModal open onClose={pending ? () => {} : onClose} title={title} closeLabel={txt.close}>
      <div className="ds-guest-modal-body">
        <p className="muted" style={{ margin: 0, lineHeight: 1.5 }}>{description}</p>

        {conflict ? (
          <div className="account-form">
            <Button variant="primary" size="lg" fullWidth disabled={pending} onClick={() => void resolveConflict(true)}>
              {txt.guestConflictMerge}
            </Button>
            <Button variant="secondary" size="lg" fullWidth disabled={pending} onClick={() => void resolveConflict(false)}>
              {txt.guestConflictSwitch}
            </Button>
            <Button variant="ghost" fullWidth disabled={pending} onClick={() => { setConflict(null); setError(''); }}>
              {txt.guestConflictCancel}
            </Button>
          </div>
        ) : (
          <>
            <SegmentedControl
              fullWidth
              ariaLabel={title}
              value={authTab}
              onChange={(next) => { setAuthTab(next); setError(''); }}
              options={[
                { value: 'create', label: txt.guestTabCreate },
                { value: 'signin', label: txt.guestTabSignin }
              ]}
            />

            <Button variant="secondary" size="lg" fullWidth disabled={pending} onClick={() => void handleGoogle()}>
              <GoogleMark />
              {txt.guestContinueGoogle}
            </Button>

            <div className="ds-divider-label"><span>{txt.guestOrEmail}</span></div>

            <form className="account-form" noValidate onSubmit={(e) => void handleEmailSubmit(e)}>
              <label>
                {txt.guestEmailLabel}
                <input
                  id="guest-upgrade-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={txt.guestEmailPlaceholder}
                  required
                />
              </label>
              <label>
                {txt.guestPasswordLabel}
                <span className="ds-password-wrap">
                  <input
                    id="guest-upgrade-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={authTab === 'create' ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={txt.guestPasswordPlaceholder}
                    minLength={authTab === 'create' ? 8 : undefined}
                    required
                  />
                  <button
                    type="button"
                    className="ds-password-toggle"
                    aria-label={showPassword ? txt.close : txt.guestPasswordLabel}
                    onClick={() => setShowPassword((v) => !v)}
                  >
                    {showPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
                  </button>
                </span>
              </label>
              <Button variant="primary" size="lg" fullWidth type="submit" disabled={pending}>
                {authTab === 'create' ? txt.guestSubmitCreate : txt.guestSubmitSignin}
                <ArrowRight size={17} aria-hidden="true" />
              </Button>
            </form>
          </>
        )}

        {error && <StatusBanner tone="error">{error}</StatusBanner>}
      </div>
    </BottomSheetModal>
  );
}
