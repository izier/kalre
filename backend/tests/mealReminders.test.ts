import { describe, expect, it, vi } from 'vitest';
import { readMealReminders, updateMealReminders } from '../../webapp/src/utils/mealReminders.js';

function device() {
  let permission: 'granted' | 'denied' = 'granted';
  const pending = new Set<number>([900]);
  const checkPermissions = async () => ({ display: permission });
  const access = {
    checkPermissions,
    requestPermissions: vi.fn(checkPermissions),
    getPending: async () => ({ notifications: [...pending].map((id) => ({ id })) }),
    schedule: vi.fn(async ({ notifications }: { notifications: { id: number }[] }) =>
      notifications.forEach(({ id }) => pending.add(id))),
    cancel: vi.fn(async ({ notifications }: { notifications: { id: number }[] }) =>
      notifications.forEach(({ id }) => pending.delete(id)))
  };
  return { access, pending, revoke: () => { permission = 'denied'; } };
}

describe('native meal reminder reconciliation', () => {
  it('reads the existing schedule after restart and confirms cancellation even after permission is revoked', async () => {
    const { access, pending, revoke } = device();
    expect(await updateMealReminders(access, true, 'en')).toMatchObject({ state: { pending: 3, permission: 'granted' } });
    expect(await readMealReminders(access)).toMatchObject({ pending: 3, total: 3 });
    revoke();
    expect(await readMealReminders(access)).toMatchObject({ pending: 3, permission: 'denied' });
    expect(await updateMealReminders(access, false, 'en')).toMatchObject({ state: { pending: 0, permission: 'denied' } });
    expect(access.requestPermissions).not.toHaveBeenCalled();
    expect([...pending]).toEqual([900]);
  });

  it('reports permission denial and preserves the confirmed state if cancellation fails', async () => {
    const denied = device();
    denied.revoke();
    expect(await updateMealReminders(denied.access, true, 'id')).toMatchObject({ state: { pending: 0 }, issue: 'permission' });
    expect(denied.access.schedule).not.toHaveBeenCalled();
    const active = device();
    await updateMealReminders(active.access, true, 'id');
    active.access.cancel.mockResolvedValueOnce(undefined);
    expect(await updateMealReminders(active.access, false, 'id')).toMatchObject({ state: { pending: 3 }, issue: 'unconfirmed' });
  });
});
