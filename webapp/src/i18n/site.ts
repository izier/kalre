import type { Language } from './translations';

export interface SiteDictionary {
  navLabel: string;
  navCapabilities: string;
  navTryIt: string;
  navBetaAccess: string;
  chooseLanguage: string;
  toggleTheme: string;
  signIn: string;
  startFree: string;
  footerInfoLabel: string;
  footerTagline: string;
  terms: string;
  privacy: string;
  telegramLink: string;
  heroTitle: string;
  heroSubtitle: string;
  heroPrimaryCta: string;
  heroSecondaryCta: string;
  heroTrust: string;
  pageTitleLanding: string;
  pageTitlePrivacy: string;
  pageTitleTerms: string;
  pageTitleNotFound: string;
  notFoundHeading: string;
  notFoundBody: string;
  notFoundHome: string;
  notFoundOpenApp: string;
  ledgerKicker: string;
  ledgerTitle: string;
  ledgerSubtitle: string;
  comparatorKicker: string;
  comparatorTitle: string;
  comparatorSubtitle: string;
  methodsKicker: string;
  methodsTitle: string;
  pricingKicker: string;
  pricingTitle: string;
  pricingSubtitle: string;
  betaTitle: string;
  betaPrice: string;
  betaTag: string;
  includedTitle: string;
  pricingCta: string;
  pricingNote: string;
  faqKicker: string;
  faqTitle: string;
}

export const siteText: Record<Language, SiteDictionary> = {
  id: {
    navLabel: 'Navigasi utama',
    navCapabilities: 'Fitur',
    navTryIt: 'Coba',
    navBetaAccess: 'Akses Beta',
    chooseLanguage: 'Pilih bahasa',
    toggleTheme: 'Ubah tema terang atau gelap',
    signIn: 'Masuk',
    startFree: 'Coba Gratis',
    footerInfoLabel: 'Informasi Kalre',
    footerTagline: 'Foto. Catat. Bandingkan menu di Web & Telegram.',
    terms: 'Ketentuan',
    privacy: 'Privasi',
    telegramLink: 'Kalre di Telegram',
    heroTitle: 'Catat makan, cek menu sebelum pesan, dan pantau gizi harian.',
    heroSubtitle:
      'Kirim foto piring, pindai barcode atau label BPOM, atau tulis satu baris chat untuk mencatat kalori dan 4 makro berdasarkan referensi TKPI & USDA. Bandingkan pilihan makan siang sebelum membeli, rencanakan menu dan olahraga, lalu terima evaluasi mingguan di satu akun Web dan Telegram.',
    heroPrimaryCta: 'Mulai gratis 7 hari',
    heroSecondaryCta: 'Buka di Telegram',
    heroTrust: 'Gratis selama beta · Uji coba 7 hari tanpa kartu kredit · Sinkron Web & Telegram',
    pageTitleLanding: 'kalre · Catat gizi harian & cek menu di Web dan Telegram',
    pageTitlePrivacy: 'Privasi Kalre',
    pageTitleTerms: 'Ketentuan Kalre',
    pageTitleNotFound: '404 · Halaman tidak ditemukan · kalre',
    notFoundHeading: '404 · Halaman tidak ditemukan',
    notFoundBody: 'Halaman yang kamu cari tidak tersedia atau alamatnya sudah berubah.',
    notFoundHome: 'Kembali ke Beranda',
    notFoundOpenApp: 'Buka Aplikasi',
    ledgerKicker: 'Cara Kalre bekerja',
    ledgerTitle: 'Empat alur nyata dari sebelum pesan sampai evaluasi Minggu.',
    ledgerSubtitle:
      'Dirancang untuk makanan Indonesia sehari-hari—mulai dari warteg, nasi Padang, kemasan BPOM, hingga masakan rumah.',
    comparatorKicker: 'Simulasi interaktif',
    comparatorTitle: 'Uji pembanding menu sebelum memesan.',
    comparatorSubtitle:
      'Atur batas Rupiah dan syarat gizi, ubah harga atau jumlah porsi contoh, lalu bawa batas yang sama saat mendaftar.',
    methodsKicker: 'Basis perhitungan & ekosistem',
    methodsTitle: 'Angka rujukan yang jelas, bukan tebakan acak.',
    pricingKicker: 'Akses Beta Tertutup',
    pricingTitle: 'Uji coba 7 hari tanpa kartu kredit.',
    pricingSubtitle:
      'Pembayaran web dijeda selama masa beta tertutup. Tidak ada tagihan otomatis setelah masa uji coba berakhir.',
    betaTitle: 'Uji Coba Beta Kalre',
    betaPrice: 'Rp0 selama 7 hari',
    betaTag: 'Tanpa kartu',
    includedTitle: 'Yang didapat selama uji coba:',
    pricingCta: 'Mulai gratis 7 hari',
    pricingNote:
      'Perpanjangan opsional tersedia satu kali lewat Telegram Stars tanpa langganan otomatis. Catatanmu tetap dapat dilihat di Riwayat.',
    faqKicker: 'Pertanyaan umum',
    faqTitle: 'Hal yang sering ditanyakan.'
  },
  en: {
    navLabel: 'Main navigation',
    navCapabilities: 'Capabilities',
    navTryIt: 'Try it',
    navBetaAccess: 'Beta Access',
    chooseLanguage: 'Choose language',
    toggleTheme: 'Toggle light or dark appearance',
    signIn: 'Sign in',
    startFree: 'Start Free',
    footerInfoLabel: 'Kalre information',
    footerTagline: 'Snap it. Track it. Across Web and Telegram.',
    terms: 'Terms',
    privacy: 'Privacy',
    telegramLink: 'Kalre on Telegram',
    heroTitle: 'Log everyday meals, check menus before ordering, and track daily nutrition.',
    heroSubtitle:
      'Snap a plate, scan a barcode or BPOM nutrition label, or type one line of chat to log calories and four core macros grounded in TKPI and USDA data. Compare choices before you buy, build meal and workout plans, and review weekly trends across one synced Web and Telegram account.',
    heroPrimaryCta: 'Start 7-day free trial',
    heroSecondaryCta: 'Open in Telegram',
    heroTrust: 'Free during beta · 7-day no-card trial · Synced across Web & Telegram',
    pageTitleLanding: 'kalre · Daily nutrition & pre-meal checks on Web and Telegram',
    pageTitlePrivacy: 'Kalre privacy',
    pageTitleTerms: 'Kalre terms',
    pageTitleNotFound: '404 · Page not found · kalre',
    notFoundHeading: '404 · Page not found',
    notFoundBody: 'The page you are looking for does not exist or may have moved.',
    notFoundHome: 'Back to Home',
    notFoundOpenApp: 'Open App',
    ledgerKicker: 'How Kalre works',
    ledgerTitle: 'Four practical workflows from ordering lunch to Sunday review.',
    ledgerSubtitle:
      'Built around real Indonesian and everyday home meals—warteg plates, Padang, packaged labels, and takeout.',
    comparatorKicker: 'Interactive simulator',
    comparatorTitle: 'Test the pre-meal comparator with live limits.',
    comparatorSubtitle:
      'Set a Rupiah ceiling and nutrition guard, edit sample prices or servings, and carry your exact limits into sign-up.',
    methodsKicker: 'Calculation basis & ecosystem',
    methodsTitle: 'Published references, open to inspection.',
    pricingKicker: 'Closed Beta Access',
    pricingTitle: '7-day free trial with no credit card.',
    pricingSubtitle:
      'Web checkout is paused during closed beta. Nothing auto-renews when your trial ends.',
    betaTitle: 'Kalre Beta Trial',
    betaPrice: 'Rp0 for 7 days',
    betaTag: 'No card needed',
    includedTitle: 'Included in the trial:',
    pricingCta: 'Start 7-day free trial',
    pricingNote:
      'Optional one-time extensions are available via Telegram Stars with no recurring billing. Confirmed logs stay readable in Your history.',
    faqKicker: 'Questions',
    faqTitle: 'Frequently asked questions.'
  }
};
