interface InstallEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let promptEvent: InstallEvent | undefined;
export const getInstallPrompt = () => promptEvent;
export const isInstalled = () =>
  typeof window !== 'undefined' &&
  typeof navigator !== 'undefined' &&
  (window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true);

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    promptEvent = event as InstallEvent;
    window.dispatchEvent(new Event('kalre-install-available'));
  });
  window.addEventListener('appinstalled', () => {
    promptEvent = undefined;
    window.dispatchEvent(new Event('kalre-install-available'));
  });
}

export async function promptInstall() {
  const prompt = promptEvent;
  if (!prompt) return false;
  promptEvent = undefined;
  await prompt.prompt();
  const { outcome } = await prompt.userChoice;
  window.dispatchEvent(new Event('kalre-install-available'));
  return outcome === 'accepted';
}

const optInKey = 'kalre-renewal-device-notices';
export function deviceNotificationsEnabled() {
  try { return localStorage.getItem(optInKey) === '1' && Notification.permission === 'granted'; }
  catch { return false; }
}

export async function setDeviceNotifications(enabled: boolean) {
  if (!enabled) { localStorage.removeItem(optInKey); return false; }
  if (await Notification.requestPermission() !== 'granted') return false;
  localStorage.setItem(optInKey, '1');
  return true;
}

export async function showRenewalNotification(owner: string, expiresAt: string, lang: 'id' | 'en') {
  if (!deviceNotificationsEnabled() || !('serviceWorker' in navigator)) return;
  const timeLeft = Date.parse(expiresAt) - Date.now();
  if (timeLeft <= 0 || timeLeft > 3 * 86_400_000) return;
  const tag = 'kalre-renewal';
  const receipt = `kalre-renewal-sent:${owner}`;
  try {
    if (localStorage.getItem(receipt) === expiresAt) return;
    const worker = await navigator.serviceWorker.getRegistration();
    if (!worker) return;
    await worker.showNotification(lang === 'id' ? 'Akses Kalre segera berakhir' : 'Your Kalre access is ending soon', {
      tag, icon: '/app-icon-192.png',
      body: lang === 'id' ? 'Buka Kalre untuk melihat status langganan.' : 'Open Kalre to see your membership status.'
    });
    localStorage.setItem(receipt, expiresAt);
  } catch {}
}
