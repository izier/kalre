import type { Language } from './translations';

export interface ShellDictionary {
  tabConsult: string;
  settings: string;
  signOut: string;
  languageGroup: string;
  quickCaptureTitle: string;
  quickCaptureAction: string;
  quickCaptureCheckTitle: string;
  quickCaptureCompareTitle: string;
  quickCaptureFoodHint: string;
  quickCapturePhotoHint: string;
  quickCaptureCompareHint: string;
  verifyEmailPrompt: string;
  verifyEmailResend: string;
  verifyEmailCheck: string;
  verifySent: string;
  verifyResendError: string;
  verifyNotYet: string;
  verifyCheckError: string;
  openBotTrial: string;
  dashboardLoadFallback: string;
  close: string;
}

export const shellText: Record<Language, ShellDictionary> = {
  id: {
    tabConsult: 'Konsultasi',
    settings: 'Pengaturan',
    signOut: 'Keluar',
    languageGroup: 'Pilihan bahasa',
    quickCaptureTitle: 'Catat cepat',
    quickCaptureAction: 'Foto. Catat.',
    quickCaptureCheckTitle: 'Cek menu',
    quickCaptureCompareTitle: 'Bandingkan menu',
    quickCaptureFoodHint: 'Tulis makanan atau aktivitas dalam 1 baris',
    quickCapturePhotoHint: 'Foto piring, menu, atau label kemasan',
    quickCaptureCompareHint: 'Bandingkan 2–6 pilihan menu sebelum beli',
    verifyEmailPrompt: 'Verifikasi emailmu untuk menautkan Telegram atau menghapus akun.',
    verifyEmailResend: 'Kirim ulang',
    verifyEmailCheck: 'Sudah verifikasi',
    verifySent: 'Tautan verifikasi dikirim.',
    verifyResendError: 'Belum bisa mengirim ulang. Coba sebentar lagi.',
    verifyNotYet: 'Email belum terverifikasi. Periksa kotak masuk atau spam.',
    verifyCheckError: 'Gagal memeriksa status verifikasi.',
    openBotTrial: 'Buka bot Kalre untuk uji coba atau ketik /upgrade.',
    dashboardLoadFallback: 'Dasbor belum termuat.',
    close: 'Tutup'
  },
  en: {
    tabConsult: 'Consult',
    settings: 'Settings',
    signOut: 'Sign out',
    languageGroup: 'Language switcher',
    quickCaptureTitle: 'Quick capture',
    quickCaptureAction: 'Snap it. Track it.',
    quickCaptureCheckTitle: 'Check a meal',
    quickCaptureCompareTitle: 'Compare meals',
    quickCaptureFoodHint: 'Type a meal or workout in one line',
    quickCapturePhotoHint: 'Snap a plate, menu, or nutrition label',
    quickCaptureCompareHint: 'Compare 2–6 meal options before ordering',
    verifyEmailPrompt: 'Verify your email to link Telegram or delete your account.',
    verifyEmailResend: 'Resend',
    verifyEmailCheck: 'Check status',
    verifySent: 'Verification link sent.',
    verifyResendError: 'Could not resend yet. Try again shortly.',
    verifyNotYet: 'Not verified yet. Check inbox or spam.',
    verifyCheckError: 'Could not check verification status.',
    openBotTrial: 'Open the Kalre bot to start your trial or type /upgrade.',
    dashboardLoadFallback: 'Could not load dashboard.',
    close: 'Close'
  }
};
