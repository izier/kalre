export interface SharedIntake {
  file?: File;
  text?: string;
  source?: 'share';
}

export async function consumeSharedIntake(): Promise<SharedIntake | null> {
  if (typeof caches === 'undefined') return null;
  try {
    const cache = await caches.open('kalre-share-v1');
    const response = await cache.match('/__kalre_shared_payload__');
    if (!response) return null;
    await cache.delete('/__kalre_shared_payload__');
    const contentType = response.headers.get('content-type') ?? '';
    if (contentType.startsWith('image/')) {
      const blob = await response.blob();
      const rawName = response.headers.get('x-share-filename');
      const fileName = rawName ? decodeURIComponent(rawName) : 'shared-meal.jpg';
      const rawText = response.headers.get('x-share-text');
      const text = rawText ? decodeURIComponent(rawText) : undefined;
      return { file: new File([blob], fileName, { type: contentType }), text, source: 'share' };
    }
    const data = (await response.json()) as { text?: string };
    return data.text ? { text: data.text, source: 'share' } : null;
  } catch {
    return null;
  }
}
