import { afterEach, describe, expect, it, vi } from 'vitest';
import { consumeSharedIntake } from '../utils/shareTarget';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('consumeSharedIntake (Kalre Web Share Target)', () => {
  it('returns null when Cache API is unavailable or empty', async () => {
    vi.stubGlobal('caches', undefined);
    await expect(consumeSharedIntake()).resolves.toBeNull();
  });

  it('reads and deletes shared text payload from kalre-share-v1 cache', async () => {
    const deleteFn = vi.fn(async () => true);
    const response = new Response(JSON.stringify({ text: 'Nasi ayam bakar 1 porsi' }), {
      headers: { 'content-type': 'application/json' }
    });
    vi.stubGlobal('caches', {
      open: vi.fn(async () => ({
        match: vi.fn(async () => response),
        delete: deleteFn
      }))
    });

    const intake = await consumeSharedIntake();
    expect(intake).toEqual({ text: 'Nasi ayam bakar 1 porsi', source: 'share' });
    expect(deleteFn).toHaveBeenCalledWith('/__kalre_shared_payload__');
  });

  it('reconstructs shared image File and optional caption text', async () => {
    const deleteFn = vi.fn(async () => true);
    const response = new Response(new Uint8Array([0xff, 0xd8, 0xff]), {
      headers: {
        'content-type': 'image/jpeg',
        'x-share-filename': encodeURIComponent('lunch-plate.jpg'),
        'x-share-text': encodeURIComponent('Nasi uduk siang')
      }
    });
    vi.stubGlobal('caches', {
      open: vi.fn(async () => ({
        match: vi.fn(async () => response),
        delete: deleteFn
      }))
    });

    const intake = await consumeSharedIntake();
    expect(intake?.source).toBe('share');
    expect(intake?.text).toBe('Nasi uduk siang');
    expect(intake?.file).toBeInstanceOf(File);
    expect(intake?.file?.name).toBe('lunch-plate.jpg');
    expect(intake?.file?.type).toBe('image/jpeg');
  });
});
