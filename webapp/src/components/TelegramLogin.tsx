import { ArrowLeft, ArrowUpRight, RefreshCw, ScanLine, Send } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useEffect, useState } from 'react';
import { api, type TelegramLoginChallenge } from '../api/client';
import type { Language } from '../i18n/translations';
import { Button, LinkButton, SurfaceCard } from './ui';

const savedChallengeKey = 'kalre_telegram_login';

export function getSavedTelegramLogin(): TelegramLoginChallenge | null {
  try {
    const stored = sessionStorage.getItem(savedChallengeKey);
    const challenge = stored ? JSON.parse(stored) as TelegramLoginChallenge : null;
    return challenge && challenge.expiresAt > Date.now() ? challenge : null;
  } catch { return null; }
}

export function clearTelegramLoginChallenge() {
  try { sessionStorage.removeItem(savedChallengeKey); } catch { /* Storage can be disabled. */ }
}

export function TelegramLogin({ lang, onDone, onBack }: { lang: Language; onDone: () => void; onBack: () => void }) {
  const id = lang === 'id';
  const [challenge, setChallenge] = useState(getSavedTelegramLogin);
  const [issue, setIssue] = useState<'expired' | 'denied' | 'offline' | null>(null);

  useEffect(() => {
    if (challenge || issue) return;
    const controller = new AbortController();
    void api.createTelegramLogin(controller.signal).then((next) => {
      if (controller.signal.aborted) return;
      try { sessionStorage.setItem(savedChallengeKey, JSON.stringify(next)); } catch { /* Storage can be disabled. */ }
      setChallenge(next);
    }).catch(() => { if (!controller.signal.aborted) setIssue('offline'); });
    return () => controller.abort();
  }, [challenge, issue]);

  useEffect(() => {
    if (!challenge || issue) return;
    let timer: number | undefined;
    let checking = false;
    const controller = new AbortController();
    const check = async () => {
      if (controller.signal.aborted || checking || document.visibilityState === 'hidden') return;
      window.clearTimeout(timer);
      checking = true;
      try {
        const { status } = await api.exchangeTelegramLogin(challenge, controller.signal);
        if (controller.signal.aborted) return;
        if (status === 'signed_in') { clearTelegramLoginChallenge(); onDone(); return; }
        if (status === 'expired' || status === 'denied') {
          clearTelegramLoginChallenge();
          setIssue(status);
          return;
        }
      } catch {
        if (controller.signal.aborted) return;
        if (Date.now() >= challenge.expiresAt) { clearTelegramLoginChallenge(); setIssue('expired'); return; }
      } finally { checking = false; }
      timer = window.setTimeout(() => void check(), 2000);
    };
    const onVisible = () => { if (document.visibilityState === 'visible') void check(); };
    void check();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [challenge, issue, onDone]);

  const newCode = () => {
    clearTelegramLoginChallenge();
    setChallenge(null);
    setIssue(null);
  };
  const messages = {
    expired: id ? 'Kode QR kedaluwarsa. Buat kode baru untuk masuk.' : 'The QR code expired. Get a new code to sign in.',
    denied: id ? 'Permintaan masuk ditolak di Telegram.' : 'The sign-in request was denied in Telegram.',
    offline: id ? 'Kode QR belum tersedia. Coba lagi.' : 'The QR code is unavailable. Try again.'
  };

  return (
    <SurfaceCard variant="stage" className="ds-auth-card telegram-login-card" aria-labelledby="telegram-login-title">
      <div className="ds-auth-header">
        <button type="button" className="ds-back-pill" onClick={onBack}>
          <ArrowLeft size={15} aria-hidden="true" />{id ? 'Pilihan masuk' : 'Sign-in options'}
        </button>
        <h1 id="telegram-login-title">{id ? 'Masuk dengan Telegram' : 'Sign in with Telegram'}</h1>
        <p>{id ? 'Pindai dengan kamera ponsel, cocokkan kode, lalu setujui di bot Kalre.' : 'Scan with your phone camera, match the code, then approve in the Kalre bot.'}</p>
      </div>
      {issue ? (
        <div className="telegram-login-state">
          <p role="status">{messages[issue]}</p>
          <Button variant="primary" fullWidth onClick={newCode}>
            <RefreshCw size={16} aria-hidden="true" />{id ? 'Buat kode baru' : 'Get a new code'}
          </Button>
        </div>
      ) : challenge ? (
        <>
          <div className="telegram-qr">
            <QRCodeSVG
              value={challenge.telegramUrl}
              size={192}
              marginSize={4}
              level="M"
              fgColor="currentColor"
              role="img"
              title={id ? 'Kode QR untuk masuk ke Kalre melalui Telegram' : 'QR code to sign in to Kalre with Telegram'}
            />
          </div>
          <p className="telegram-match-code">{id ? 'Kode pencocokan' : 'Matching code'} <strong>{challenge.code}</strong></p>
          <LinkButton variant="primary" fullWidth href={challenge.telegramUrl} target="_blank" rel="noreferrer">
            <Send size={17} aria-hidden="true" />{id ? 'Buka Telegram di perangkat ini' : 'Open Telegram on this device'} <ArrowUpRight size={16} aria-hidden="true" />
          </LinkButton>
          <div className="telegram-login-state">
            <p role="status"><span className="telegram-wait-dot" />{id ? 'Menunggu persetujuan di Telegram…' : 'Waiting for approval in Telegram…'}</p>
            <Button variant="ghost" size="sm" onClick={newCode}>{id ? 'Ganti kode' : 'Refresh code'}</Button>
          </div>
        </>
      ) : (
        <div className="telegram-qr telegram-qr-loading" role="status">
          <ScanLine size={30} aria-hidden="true" />{id ? 'Membuat kode QR…' : 'Generating QR code…'}
        </div>
      )}
    </SurfaceCard>
  );
}
