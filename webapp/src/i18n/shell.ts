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
  guestBannerLabel: (remaining: number) => string;
  guestBannerCta: string;
  guestModalTitleBanner: string;
  guestModalTitleLimit: string;
  guestModalTitleDisabled: string;
  guestModalTitleSignin: string;
  guestModalTitleConflict: string;
  guestModalBodyBanner: string;
  guestModalBodyLimit: string;
  guestModalBodyDisabled: string;
  guestModalBodySignin: string;
  guestModalBodyConflict: string;
  guestTabCreate: string;
  guestTabSignin: string;
  guestContinueGoogle: string;
  guestOrEmail: string;
  guestEmailLabel: string;
  guestEmailPlaceholder: string;
  guestPasswordLabel: string;
  guestPasswordPlaceholder: string;
  guestSubmitCreate: string;
  guestSubmitSignin: string;
  guestConflictMerge: string;
  guestConflictSwitch: string;
  guestConflictCancel: string;
  guestInvalidEmail: string;
  guestWeakPassword: string;
  guestSettingsTitle: string;
  guestSettingsBody: string;
  guestSettingsCta: string;
  guestSignOutConfirm: string;
  guestBackToApp: string;
  guestMergeOnSignIn: string;
}

export const shellText: Record<Language, ShellDictionary> = {
  id: {
    tabConsult: 'Konsultasi',
    settings: 'Pengaturan',
    signOut: 'Keluar',
    languageGroup: 'Pilihan bahasa',
    quickCaptureTitle: 'Catat cepat',
    quickCaptureAction: 'Catat cepat',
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
    close: 'Tutup',
    guestBannerLabel: (remaining: number) =>
      remaining > 0 ? `Sesi Tamu · ${remaining} pratinjau AI` : 'Sesi Tamu · AI terpakai',
    guestBannerCta: 'Simpan / Daftar',
    guestModalTitleBanner: 'Simpan progresmu',
    guestModalTitleLimit: 'Pratinjau AI tamu sudah dipakai',
    guestModalTitleDisabled: 'Buat akun gratis untuk lanjut',
    guestModalTitleSignin: 'Masuk ke akunmu',
    guestModalTitleConflict: 'Akun sudah terdaftar',
    guestModalBodyBanner: 'Daftar gratis dengan Google atau Email untuk menyimpan catatanmu secara permanen tanpa kehilangan data.',
    guestModalBodyLimit: 'Kamu sudah memakai 1 pratinjau AI gratis untuk tamu. Daftar gratis agar seluruh catatan dan targetmu tetap tersimpan.',
    guestModalBodyDisabled: 'Pratinjau AI tamu sedang tidak tersedia. Buat akun gratis untuk melanjutkan.',
    guestModalBodySignin: 'Masuk ke akun Kalre yang sudah ada. Kamu bisa menggabungkan data sesi tamu ke akun tersebut.',
    guestModalBodyConflict: 'Akun ini sudah ada di Kalre. Pilih apakah kamu ingin menggabungkan data sesi tamu ke akun tersebut, masuk tanpa menggabungkan, atau memakai email lain.',
    guestTabCreate: 'Buat akun',
    guestTabSignin: 'Masuk',
    guestContinueGoogle: 'Lanjutkan dengan Google',
    guestOrEmail: 'atau gunakan email',
    guestEmailLabel: 'Email',
    guestEmailPlaceholder: 'nama@email.com',
    guestPasswordLabel: 'Kata sandi',
    guestPasswordPlaceholder: 'Minimal 8 karakter',
    guestSubmitCreate: 'Buat akun & simpan data',
    guestSubmitSignin: 'Masuk & gabungkan data tamu',
    guestConflictMerge: 'Masuk & gabungkan data tamu',
    guestConflictSwitch: 'Masuk tanpa menggabungkan',
    guestConflictCancel: 'Gunakan email lain / Batal',
    guestInvalidEmail: 'Masukkan alamat email yang valid.',
    guestWeakPassword: 'Gunakan kata sandi minimal 8 karakter.',
    guestSettingsTitle: 'Sesi Tamu Aktif',
    guestSettingsBody: 'Simpan seluruh catatan makanan, berat badan, dan targetmu dengan menautkan akun Google atau Email/Kata sandi.',
    guestSettingsCta: 'Tautkan atau masuk akun',
    guestSignOutConfirm: 'Keluar dari sesi tamu akan menghapus akses ke data yang belum ditautkan di perangkat ini. Lanjutkan?',
    guestBackToApp: 'Kembali ke aplikasi',
    guestMergeOnSignIn: 'Gabungkan data sesi tamu ke akun ini'
  },
  en: {
    tabConsult: 'Consult',
    settings: 'Settings',
    signOut: 'Sign out',
    languageGroup: 'Language switcher',
    quickCaptureTitle: 'Quick capture',
    quickCaptureAction: 'Quick capture',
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
    close: 'Close',
    guestBannerLabel: (remaining: number) =>
      remaining > 0 ? `Guest Session · ${remaining} AI preview left` : 'Guest Session · AI preview used',
    guestBannerCta: 'Save / Sign Up',
    guestModalTitleBanner: 'Save your progress',
    guestModalTitleLimit: 'Guest AI preview used',
    guestModalTitleDisabled: 'Create a free account to continue',
    guestModalTitleSignin: 'Sign in to your account',
    guestModalTitleConflict: 'Account already exists',
    guestModalBodyBanner: 'Sign up free with Google or Email to keep all your logs permanently with zero data loss.',
    guestModalBodyLimit: 'You have used your 1 free guest AI preview. Sign up for free to keep all your saved meals and targets.',
    guestModalBodyDisabled: 'Guest AI preview is temporarily unavailable. Create a free account to continue.',
    guestModalBodySignin: 'Sign in to your existing Kalre account. You can merge your guest session data into it.',
    guestModalBodyConflict: 'This account already exists in Kalre. Choose whether to merge your guest session data into it, sign in without merging, or use a different email.',
    guestTabCreate: 'Create account',
    guestTabSignin: 'Sign in',
    guestContinueGoogle: 'Continue with Google',
    guestOrEmail: 'or use email',
    guestEmailLabel: 'Email',
    guestEmailPlaceholder: 'you@example.com',
    guestPasswordLabel: 'Password',
    guestPasswordPlaceholder: 'At least 8 characters',
    guestSubmitCreate: 'Sign up & keep my data',
    guestSubmitSignin: 'Sign in & merge guest data',
    guestConflictMerge: 'Sign in & merge guest data',
    guestConflictSwitch: 'Sign in without merging',
    guestConflictCancel: 'Use a different email / Cancel',
    guestInvalidEmail: 'Enter a valid email address.',
    guestWeakPassword: 'Choose a password of at least 8 characters.',
    guestSettingsTitle: 'Guest Session Active',
    guestSettingsBody: 'Keep all your saved meals, weigh-ins, and targets permanently by linking Google or Email & Password.',
    guestSettingsCta: 'Link or sign in to an account',
    guestSignOutConfirm: 'Signing out of an unlinked guest session will lose access to your unsaved data on this device. Continue?',
    guestBackToApp: 'Back to app',
    guestMergeOnSignIn: 'Merge my guest session data into this account'
  }
};
