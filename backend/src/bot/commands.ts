import { escapeHtml } from '../i18n/index.js';
import type { Language } from '../types/domain.js';

export const commands = [
  { command: 'start', en: 'Set up your profile and targets', id: 'Atur profil dan target' },
  { command: 'profile', en: 'Update your profile measurements', id: 'Perbarui data profil' },
  { command: 'goal', en: 'Edit your goal and optional target weight', id: 'Ubah tujuan dan target berat badan opsional', example: '/goal gain 80' },
  { command: 'today', en: 'View today’s food and nutrition totals', id: 'Lihat total makanan dan nutrisi hari ini' },
  { command: 'canieat', en: 'Check a dish against today’s targets', id: 'Cek porsi makanan sebelum makan', example: '/canieat nasi padang' },
  { command: 'repeat', en: 'Repeat a saved meal or yesterday’s meal', id: 'Ulangi makanan favorit atau makanan kemarin' },
  { command: 'summary', en: 'View the last seven days of logs', id: 'Lihat catatan tujuh hari terakhir' },
  { command: 'insight', en: 'Review your logged intake', id: 'Tinjau catatan makan' },
  { command: 'mealplan', en: 'Generate a one-day or seven-day meal plan', id: 'Buat rencana makan satu atau tujuh hari' },
  { command: 'activity', en: 'Log an activity and its duration', id: 'Catat aktivitas beserta durasinya', example: '/activity walk 30 min' },
  { command: 'activityplan', en: 'Generate a seven-day activity plan', id: 'Buat rencana aktivitas tujuh hari' },
  { command: 'ask', en: 'Ask a general nutrition question', id: 'Ajukan pertanyaan nutrisi umum' },
  { command: 'consult', en: 'Toggle nutrition chat mode', id: 'Aktifkan atau nonaktifkan mode konsultasi' },
  { command: 'weight', en: 'Log your weight in kilograms', id: 'Catat berat badan dalam kilogram', example: '/weight 68.5' },
  { command: 'weekly', en: 'Review weekly logs and weight trends', id: 'Tinjau catatan mingguan dan tren berat badan' },
  { command: 'reminders', en: 'View or toggle reminders', id: 'Lihat atau atur status pengingat' },
  { command: 'settime', en: 'Change a reminder time', id: 'Ubah waktu pengingat', example: '/settime breakfast 07:30' },
  { command: 'dashboard', en: 'Open the Mini App dashboard', id: 'Buka dasbor Mini App' },
  { command: 'upgrade', en: 'Buy time-limited Pro access with Telegram Stars', id: 'Beli akses Pro berjangka dengan Telegram Stars' },
  { command: 'paysupport', en: 'Get help with Kalre purchases', id: 'Minta bantuan pembayaran Kalre' },
  { command: 'terms', en: 'Read Kalre terms', id: 'Baca ketentuan Kalre' },
  { command: 'myid', en: 'Show your Telegram ID', id: 'Lihat ID Telegram kamu' },
  { command: 'admin', en: 'Manage access (administrators only)', id: 'Kelola akses (khusus admin)' },
  { command: 'lang', en: 'Switch between English and Indonesian', id: 'Ganti bahasa Inggris atau Indonesia' },
  { command: 'help', en: 'Show the command list', id: 'Tampilkan daftar perintah' }
] as const;

export function telegramCommands(lang: Language) {
  return commands.map((entry) => ({ command: entry.command, description: entry[lang] }));
}

export function commandHelp(lang: Language): string {
  const heading = lang === 'id' ? 'Perintah Kalre' : 'Kalre commands';
  const tip = lang === 'id'
    ? 'Kirim foto makanan atau gambar ringkasan latihan untuk mencatatnya.'
    : 'Send a meal photo or an image of a workout summary to log it.';
  return `<b>${heading}</b>\n${tip}\n\n` + commands.map((entry) =>
    `/${entry.command} — ${escapeHtml(entry[lang])}${'example' in entry ? ` (<code>${entry.example}</code>)` : ''}`
  ).join('\n');
}
