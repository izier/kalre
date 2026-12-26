import { useState, type FormEvent } from 'react';
import { Globe, ShieldCheck, X } from 'lucide-react';
import { sendEmailVerification } from 'firebase/auth';
import { api } from '../api/client';
import {
  friendlyAuthError,
  linkEmailAccount,
  linkGoogleAccount,
  signInWithExistingEmail,
  signInWithExistingGoogleCredential,
  webAuth
} from '../api/browserAuth';
import type { Language } from '../i18n/translations';
import { Button, StatusBanner } from './ui';

interface GuestUpgradeModalProps {
  lang: Language;
  reason?: 'banner' | 'limit' | 'disabled';
  onClose: () => void;
  onUpgraded: () => Promise<void>;
}

type ConflictState =
  | { kind: 'email'; email: string; password: string }
  | { kind: 'google'; error: unknown };

export function GuestUpgradeModal({ lang, reason = 'banner', onClose, onUpgraded }: GuestUpgradeModalProps) {
  const id = lang === 'id';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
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

  const handleLinkGoogle = async () => {
    setPending(true);
    setError('');
    try {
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

  const handleLinkEmail = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = email.trim();
    if (!trimmed || !trimmed.includes('@')) {
      setError(id ? 'Masukkan alamat email yang valid.' : 'Enter a valid email address.');
      return;
    }
    if (password.length < 8) {
      setError(id ? 'Gunakan kata sandi minimal 8 karakter.' : 'Choose a password of at least 8 characters.');
      return;
    }
    setPending(true);
    setError('');
    try {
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

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="guest-upgrade-title"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1200,
        background: 'rgba(15, 23, 42, 0.56)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 420,
          background: 'var(--surface, #fff)',
          color: 'var(--text, #111827)',
          borderRadius: 20,
          padding: 22,
          boxShadow: '0 24px 64px rgba(0,0,0,0.28)',
          position: 'relative'
        }}
      >
        <button
          type="button"
          onClick={onClose}
          disabled={pending}
          aria-label={id ? 'Tutup' : 'Close'}
          style={{
            position: 'absolute',
            top: 14,
            right: 14,
            width: 34,
            height: 34,
            borderRadius: 999,
            border: '1px solid var(--border, rgba(0,0,0,0.1))',
            background: 'transparent',
            color: 'inherit',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer'
          }}
        >
          <X size={16} aria-hidden="true" />
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
          <ShieldCheck size={20} aria-hidden="true" />
          <h2 id="guest-upgrade-title" style={{ margin: 0, fontSize: 19, fontWeight: 700 }}>
            {conflict
              ? (id ? 'Akun sudah terdaftar' : 'Account already exists')
              : reason === 'limit'
                ? (id ? 'Pratinjau AI tamu sudah dipakai' : 'Guest AI preview used')
                : reason === 'disabled'
                  ? (id ? 'Buat akun gratis untuk lanjut' : 'Create a free account to continue')
                  : (id ? 'Simpan progresmu' : 'Save your progress')}
          </h2>
        </div>

        {conflict ? (
          <div style={{ display: 'grid', gap: 10 }}>
            <p style={{ margin: '0 0 4px', fontSize: 14, color: 'var(--muted, #4b5563)', lineHeight: 1.5 }}>
              {id
                ? 'Akun ini sudah ada di Kalre. Pilih apakah kamu ingin menggabungkan data sesi tamu ke akun tersebut, masuk tanpa menggabungkan, atau memakai email lain.'
                : 'This account already exists in Kalre. Choose whether to merge your guest session data into it, sign in without merging, or use a different email.'}
            </p>
            <Button variant="primary" fullWidth disabled={pending} onClick={() => void resolveConflict(true)}>
              {id ? 'Masuk & gabungkan data tamu' : 'Sign in & merge guest data'}
            </Button>
            <Button variant="secondary" fullWidth disabled={pending} onClick={() => void resolveConflict(false)}>
              {id ? 'Masuk tanpa menggabungkan' : 'Sign in without merging'}
            </Button>
            <Button variant="secondary" fullWidth disabled={pending} onClick={() => { setConflict(null); setError(''); }}>
              {id ? 'Gunakan email lain / Batal' : 'Use a different email / Cancel'}
            </Button>
          </div>
        ) : (
          <div style={{ display: 'grid', gap: 12 }}>
            <p style={{ margin: 0, fontSize: 14, color: 'var(--muted, #4b5563)', lineHeight: 1.5 }}>
              {reason === 'limit'
                ? (id
                    ? 'Kamu sudah menggunakan 1 pratinjau AI gratis untuk tamu. Daftar gratis agar seluruh catatan makanan dan targetmu tetap tersimpan tanpa kehilangan data.'
                    : 'You have used your 1 free guest AI preview. Sign up for free to keep all your saved meals and targets with zero data loss.')
                : (id
                    ? 'Daftar gratis dengan Google atau Email untuk menyimpan catatanmu secara permanen dan membuka kuota AI penuh.'
                    : 'Sign up for free with Google or Email to keep your data permanently and unlock full AI quota.')}
            </p>

            <Button variant="secondary" fullWidth disabled={pending} onClick={() => void handleLinkGoogle()}>
              <Globe size={17} aria-hidden="true" />
              {id ? 'Lanjutkan dengan Google' : 'Continue with Google'}
            </Button>

            <form onSubmit={(e) => void handleLinkEmail(e)} style={{ display: 'grid', gap: 10 }}>
              <label style={{ display: 'grid', gap: 4, fontSize: 13, fontWeight: 600 }}>
                Email
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  required
                  style={{ fontSize: 16, padding: '10px 12px', borderRadius: 10, border: '1px solid var(--border, rgba(0,0,0,0.16))' }}
                />
              </label>
              <label style={{ display: 'grid', gap: 4, fontSize: 13, fontWeight: 600 }}>
                {id ? 'Kata sandi (min. 8 karakter)' : 'Password (min. 8 chars)'}
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  minLength={8}
                  required
                  style={{ fontSize: 16, padding: '10px 12px', borderRadius: 10, border: '1px solid var(--border, rgba(0,0,0,0.16))' }}
                />
              </label>
              <Button variant="primary" fullWidth type="submit" disabled={pending}>
                {id ? 'Buat akun & simpan data' : 'Sign up & keep my data'}
              </Button>
            </form>
          </div>
        )}

        {error && <div style={{ marginTop: 12 }}><StatusBanner tone="error">{error}</StatusBanner></div>}
      </div>
    </div>
  );
}
