import { useEffect, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import type { Language } from '../i18n/translations';
import { deviceNotificationsEnabled, getInstallPrompt, isInstalled, promptInstall, setDeviceNotifications } from '../utils/install';
import {
  getMealReminderState,
  isNativeApp,
  listenForDeviceResume,
  scheduleMealReminders
} from '../utils/native';
import type { MealReminderState } from '../utils/mealReminders';

export function InstallControls({ lang }: { lang: Language }) {
  const id = lang === 'id';
  const native = isNativeApp();
  const [available, setAvailable] = useState(!!getInstallPrompt());
  const [installed, setInstalled] = useState(isInstalled);
  const [enabled, setEnabled] = useState(deviceNotificationsEnabled);
  const [reminders, setReminders] = useState<MealReminderState>();
  const [reminderReadFailed, setReminderReadFailed] = useState(false);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const stateVersion = useRef(0);

  useEffect(() => {
    const update = () => { setAvailable(!!getInstallPrompt()); setInstalled(isInstalled()); };
    let active = true;
    let removeResume: (() => void) | undefined;
    const refresh = () => {
      if (busyRef.current) return;
      const version = ++stateVersion.current;
      const current = () => active && version === stateVersion.current;
      if (!native) { setEnabled(deviceNotificationsEnabled()); return; }
      void getMealReminderState().then((state) => {
        if (current()) { setReminders(state); setReminderReadFailed(false); }
      }).catch(() => { if (current()) setReminderReadFailed(true); });
    };
    const onVisible = () => { if (document.visibilityState === 'visible') refresh(); };
    window.addEventListener('kalre-install-available', update);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', onVisible);
    if (native) void listenForDeviceResume(refresh).then((listener) => {
      if (!active) void listener.remove();
      else removeResume = () => { void listener.remove(); };
    }).catch(() => {});
    refresh();
    return () => {
      active = false;
      removeResume?.();
      window.removeEventListener('kalre-install-available', update);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [native]);

  const toggleNotifications = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    stateVersion.current++;
    setBusy(true);
    setNotice('');
    try {
      if (native && reminders) {
        const turnOn = reminders.pending === 0;
        const result = await scheduleMealReminders(turnOn, lang);
        if (result.state) setReminders(result.state);
        setReminderReadFailed(!result.state);
        if (result.issue === 'permission') setNotice(id ? 'Izin notifikasi belum diberikan.' : 'Notification permission was not granted.');
        else if (result.issue) setNotice(turnOn
          ? (id ? 'Jadwal pengingat belum dapat dikonfirmasi.' : 'Could not confirm that reminders were scheduled.')
          : (id ? 'Penghapusan pengingat belum dapat dikonfirmasi.' : 'Could not confirm that reminders were canceled.'));
      } else if (!native) {
        const next = await setDeviceNotifications(!enabled);
        setEnabled(next);
        if (!next && !enabled) setNotice(id ? 'Izin notifikasi belum diberikan.' : 'Notification permission was not granted.');
      }
    } catch { setNotice(id ? 'Notifikasi tidak tersedia di perangkat ini.' : 'Notifications are unavailable on this device.'); }
    finally { busyRef.current = false; setBusy(false); }
  };

  return <section className="card coach-card">
    <h2>{id ? 'Kalre di perangkat ini' : 'Kalre on this device'}</h2>

    {!native && !installed && (available
      ? <div className="coaching-controls" style={{ marginBottom: 14 }}>
          <button className="btn btn-secondary" type="button" onClick={() => void promptInstall().catch(() => setAvailable(false))}>
            <Download size={16} />{id ? 'Pasang Kalre' : 'Install Kalre'}
          </button>
        </div>
      : <p className="muted" style={{ marginBottom: 12 }}>{id ? 'Gunakan menu browser lalu pilih Tambahkan ke Layar Utama untuk akses cepat.'
        : 'Use your browser menu and choose Add to Home Screen for quick access.'}</p>)}

    {(native || ('Notification' in window && 'serviceWorker' in navigator)) && <div className="coach-fields">
      <label className="kalre-toggle-row">
        <span>
          <strong>{native
            ? (id ? 'Pengingat waktu makan' : 'Meal time reminders')
            : (id ? 'Notifikasi browser' : 'Browser notifications')}</strong>
          <small className="muted">{native
            ? (id ? 'Pengingat lokal di perangkat saat jam makan.' : 'Local reminders on this device at meal times.')
            : (id ? 'Pengingat akses saat Kalre terbuka.' : 'Access reminders while Kalre is open.')}</small>
        </span>
        <input type="checkbox" className="kalre-switch" checked={native ? (reminders?.pending ?? 0) > 0 : enabled}
          disabled={busy || (native && !reminders)} onChange={() => void toggleNotifications()} />
      </label>
      {native && (reminderReadFailed
        ? <p role="status">{id ? 'Jadwal perangkat belum bisa diperiksa.' : 'Could not read device reminder schedule.'}</p>
        : reminders ? <p className="section-meta">{id ? `${reminders.pending} dari ${reminders.total} pengingat aktif` : `${reminders.pending} of ${reminders.total} reminders active`}
          {reminders.permission === 'denied' && (id ? ' · Izin notifikasi ditolak' : ' · Notification permission denied')}</p>
          : <p role="status">{id ? 'Memeriksa jadwal…' : 'Checking schedule…'}</p>)}
    </div>}

    {notice && <p role="status">{notice}</p>}
  </section>;
}
