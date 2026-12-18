const mealReminderIds = [101, 102, 103] as const;

type Permission = 'prompt' | 'prompt-with-rationale' | 'denied' | 'granted';
type Notification = { id: number; title: string; body: string; schedule: {
  on: { hour: number; minute: number }; allowWhileIdle: boolean;
} };

interface ReminderAccess {
  checkPermissions(): Promise<{ display: Permission }>;
  requestPermissions(): Promise<{ display: Permission }>;
  getPending(): Promise<{ notifications: { id: number }[] }>;
  cancel(options: { notifications: { id: number }[] }): Promise<unknown>;
  schedule(options: { notifications: Notification[] }): Promise<unknown>;
}

export type MealReminderState = { pending: number; total: number; permission: Permission };

export async function readMealReminders(access: ReminderAccess): Promise<MealReminderState> {
  const [permissions, pending] = await Promise.all([access.checkPermissions(), access.getPending()]);
  const ids = new Set(pending.notifications.map(({ id }) => id));
  return { permission: permissions.display, pending: mealReminderIds.filter((id) => ids.has(id)).length, total: mealReminderIds.length };
}

export async function updateMealReminders(access: ReminderAccess, enabled: boolean, lang: 'en' | 'id') {
  try {
    if (enabled) {
      const permission = await access.checkPermissions();
      if (permission.display !== 'granted' && (await access.requestPermissions()).display !== 'granted') {
        return { state: await readMealReminders(access), issue: 'permission' as const };
      }
      const reminders = lang === 'id'
        ? [['Sarapan', 'Cek atau catat sarapanmu di Kalre.'], ['Makan siang', 'Cek porsi makan siang sebelum pesan.'], ['Tinjau harian', 'Tutup catatan makan hari ini.']]
        : [['Breakfast', 'Check or log breakfast in Kalre.'], ['Lunch', 'Check lunch portions before ordering.'], ['Daily wrap-up', 'Wrap up today’s diary in Kalre.']];
      const times = [{ hour: 8, minute: 0 }, { hour: 12, minute: 30 }, { hour: 20, minute: 30 }];
      await access.schedule({ notifications: mealReminderIds.map((id, index) => ({
        id, title: reminders[index][0], body: reminders[index][1], schedule: { on: times[index], allowWhileIdle: true }
      })) });
    } else {
      await access.cancel({ notifications: mealReminderIds.map((id) => ({ id })) });
    }
    const state = await readMealReminders(access);
    return { state, issue: (enabled ? state.pending !== state.total || state.permission !== 'granted' : state.pending > 0)
      ? 'unconfirmed' as const : undefined };
  } catch {
    return { state: await readMealReminders(access).catch(() => undefined), issue: 'unconfirmed' as const };
  }
}
