import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { LocalNotifications } from '@capacitor/local-notifications';
import { App } from '@capacitor/app';
import type { SharedIntake } from './shareTarget';
import { readMealReminders, updateMealReminders } from './mealReminders';
import { triggerTelegramHaptic } from './telegram';

export interface NativeSharePayload {
  imageBase64?: string;
  mimeType?: string;
  text?: string;
  merchant?: string;
}

interface KalreNativePlugin {
  getPendingShare(): Promise<NativeSharePayload | null>;
  addListener(eventName: 'kalreShareReceived', listenerFunc: (payload: NativeSharePayload) => void): Promise<PluginListenerHandle>;
}

const KalreNative = registerPlugin<KalreNativePlugin>('KalreNative');

export function isNativeApp(): boolean {
  return Capacitor.isNativePlatform();
}

export function nativePlatform(): 'android' | 'ios' | 'web' {
  const platform = Capacitor.getPlatform();
  return platform === 'android' || platform === 'ios' ? platform : 'web';
}

export async function triggerHaptic(kind: 'light' | 'medium' | 'success' = 'light'): Promise<void> {
  if (!isNativeApp()) {
    triggerTelegramHaptic(kind);
    return;
  }
  try {
    if (kind === 'success') await Haptics.notification({ type: NotificationType.Success });
    else await Haptics.impact({ style: kind === 'medium' ? ImpactStyle.Medium : ImpactStyle.Light });
  } catch {
    // Ignore haptic failures on unsupported hardware
  }
}

export async function captureNativePhoto(): Promise<{ imageBase64: string } | null> {
  if (!isNativeApp()) return null;
  try {
    const photo = await Camera.getPhoto({
      source: CameraSource.Prompt,
      resultType: CameraResultType.Base64,
      quality: 82,
      width: 1280
    });
    if (!photo.base64String) return null;
    const format = photo.format || 'jpeg';
    return { imageBase64: `data:image/${format};base64,${photo.base64String}` };
  } catch {
    return null;
  }
}

export function toSharedIntake(payload: NativeSharePayload | null): SharedIntake | null {
  if (!payload) return null;
  if (payload.imageBase64) {
    try {
      const clean = payload.imageBase64.replace(/^data:[^;]+;base64,/, '');
      const bytes = Uint8Array.from(atob(clean), (ch) => ch.charCodeAt(0));
      const mimeType = payload.mimeType || 'image/jpeg';
      const file = new File([bytes], 'shared-meal.jpg', { type: mimeType });
      return { file, ...(payload.text ? { text: payload.text } : {}) };
    } catch {
      return payload.text ? { text: payload.text } : null;
    }
  }
  return payload.text ? { text: payload.text } : null;
}

export async function readPendingNativeShare(): Promise<SharedIntake | null> {
  if (!isNativeApp()) return null;
  try {
    return toSharedIntake(await KalreNative.getPendingShare());
  } catch {
    return null;
  }
}

export async function listenNativeShares(onShare: (intake: SharedIntake) => void): Promise<() => void> {
  if (!isNativeApp()) return () => {};
  try {
    const handle = await KalreNative.addListener('kalreShareReceived', (payload) => {
      const intake = toSharedIntake(payload);
      if (intake) onShare(intake);
    });
    return () => { void handle.remove(); };
  } catch {
    return () => {};
  }
}

export const getMealReminderState = () => readMealReminders(LocalNotifications);
export const scheduleMealReminders = (enabled: boolean, lang: 'id' | 'en') => updateMealReminders(LocalNotifications, enabled, lang);
export const listenForDeviceResume = (refresh: () => void) => App.addListener('resume', refresh);
