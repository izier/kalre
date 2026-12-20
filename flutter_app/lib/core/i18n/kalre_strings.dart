import 'package:material_ui/material_ui.dart';

class KalreStrings {
  KalreStrings(this.isId);

  final bool isId;

  static KalreStrings of(BuildContext context) {
    return KalreStrings(Localizations.localeOf(context).languageCode == 'id');
  }

  String get tagline => isId ? 'Foto. Catat.' : 'Snap it. Track it.';
  String get heroHeadline => isId
      ? 'Catat makan, cek menu, dan pantau gizi harian.'
      : 'Log meals, check menus, and track daily nutrition.';
  String get heroSubtitle => isId
      ? 'Coba simulasi langsung di bawah: foto piring, bandingkan makan siang, chat 1 baris, dan hitung target.'
      : 'Try the live demo below: break down a plate, compare lunch choices, log in one line, and tune your target.';
  String get startFree => isId ? 'Mulai gratis' : 'Start free';
  String get startTrial => isId ? 'Uji coba 7 hari' : 'Start 7-day trial';
  String get signIn => isId ? 'Masuk' : 'Sign in';
  String get signUp => isId ? 'Daftar' : 'Create account';
  String get resetPassword => isId ? 'Reset sandi' : 'Reset password';
  String get tryDemo => isId ? 'Lihat aplikasi' : 'Preview app';
  String get platforms => 'iOS · Android · Web · Telegram';
  String get trustNoCard =>
      isId ? 'Gratis selama beta · Tanpa kartu' : 'Free during beta · No card';

  String get modeLog => isId ? 'Catat' : 'Log';
  String get modeCheck => isId ? 'Cek' : 'Check';
  String get modeChat => isId ? 'Chat' : 'Chat';
  String get modePlan => isId ? 'Target' : 'Plan';

  String get kcalUnit => isId ? 'kkal' : 'kcal';
  String get remainingToday => isId ? 'Sisa hari ini' : 'Left today';
  String get protein => 'Protein';
  String get carbs => isId ? 'Karbo' : 'Carbs';
  String get fat => isId ? 'Lemak' : 'Fat';
  String get fiber => isId ? 'Serat' : 'Fiber';

  String get cardBetaTitle => isId ? 'Uji coba beta 7 hari' : '7-day beta trial';
  String get cardBetaSub => isId
      ? '15 cek otomatis + catat ulang tanpa batas'
      : '15 smart checks + unlimited quick repeats';
  String get cardBasisTitle => isId ? 'Referensi jelas' : 'Published references';
  String get cardBasisSub =>
      isId ? 'TKPI, USDA, BPOM Atwater, & EER-2023' : 'TKPI, USDA, BPOM Atwater & EER-2023';
  String get cardFaqTitle => isId ? 'Pertanyaan umum' : 'Questions & FAQ';
  String get cardFaqSub =>
      isId ? 'Sinkron Web/Telegram, privasi, & biaya' : 'Web/Telegram sync, privacy & pricing';

  String get privacy => isId ? 'Privasi' : 'Privacy';
  String get terms => isId ? 'Ketentuan' : 'Terms';
  String get close => isId ? 'Tutup' : 'Close';
  String get backHome => isId ? 'Beranda' : 'Home';
  String get email => 'Email';
  String get password => isId ? 'Kata sandi' : 'Password';
  String get forgotPassword => isId ? 'Lupa kata sandi?' : 'Forgot password?';
  String get continueGoogle =>
      isId ? 'Lanjutkan dengan Google' : 'Continue with Google';
  String get continueApple =>
      isId ? 'Lanjutkan dengan Apple' : 'Continue with Apple';
  String get continueTelegram =>
      isId ? 'Masuk dengan Telegram QR' : 'Sign in with Telegram QR';
  String get orContinueWith =>
      isId ? 'atau lanjutkan dengan' : 'or continue with';
  String get authSubtitleSignIn =>
      isId ? 'Masuk ke buku harian Kalre kamu.' : 'Sign in to your Kalre diary.';
  String get authSubtitleSignUp => isId
      ? 'Gratis 7 hari selama beta tertutup.'
      : 'Free 7-day trial during closed beta.';
  String get authSubtitleReset => isId
      ? 'Kami akan kirim tautan reset ke emailmu.'
      : 'We will send a reset link to your email.';
  String get sendReset => isId ? 'Kirim tautan reset' : 'Send reset link';
  String get resetSentMsg => isId
      ? 'Tautan reset dikirim bila email terdaftar.'
      : 'Reset link sent if this email is registered.';
  String get previewAuthNotice => isId
      ? 'Masuk ke pratinjau cangkang Liquid Native v3.0.'
      : 'Entered Liquid Native v3.0 shell preview.';

  String get tabToday => isId ? 'Hari Ini' : 'Today';
  String get tabPlans => isId ? 'Rencana' : 'Plans';
  String get tabProgress => isId ? 'Progres' : 'Progress';
  String get tabConsult => isId ? 'Tanya' : 'Consult';
  String get quickCapture => isId ? 'Catat Cepat' : 'Quick Log';

  String get emailRequired =>
      isId ? 'Masukkan alamat email.' : 'Enter your email address.';
  String get emailInvalid =>
      isId ? 'Format email tidak valid.' : 'Enter a valid email address.';
  String get passwordRequired =>
      isId ? 'Masukkan kata sandi.' : 'Enter your password.';
  String get passwordMin => isId
      ? 'Kata sandi minimal 6 karakter.'
      : 'Password must be at least 6 characters.';
  String get oauthNativeLater => isId
      ? 'Masuk native Google/Telegram hadir di build berikutnya. Gunakan email atau mode pratinjau.'
      : 'Native Google/Telegram sign-in arrives next. Use email or preview mode.';
  String get previewBanner => isId
      ? 'Mode pratinjau · Data contoh lokal'
      : 'Preview mode · Sample local data';
  String get verifyEmailTitle =>
      isId ? 'Verifikasi email kamu' : 'Verify your email';
  String get verifyEmailBody => isId
      ? 'Diperlukan untuk fitur AI & sinkronisasi penuh.'
      : 'Required for AI checks & full account features.';
  String get resend => isId ? 'Kirim ulang' : 'Resend';
  String get refresh => isId ? 'Perbarui' : 'Refresh';
  String get retry => isId ? 'Coba lagi' : 'Try again';
  String get loadFailed =>
      isId ? 'Gagal memuat dasbor Kalre.' : 'Could not load your Kalre dashboard.';
  String get verificationSent =>
      isId ? 'Email verifikasi dikirim.' : 'Verification email sent.';
  String get signOut => isId ? 'Keluar' : 'Sign out';
  String get settings => isId ? 'Pengaturan' : 'Settings';
  String get loggedMeals => isId ? 'Makan hari ini' : 'Logged meals';
  String get noMealsYet => isId
      ? 'Belum ada catatan makan hari ini.'
      : 'No meals logged for this day yet.';
  String get quickLogHint => isId
      ? 'Mis. nasi ayam bakar + es teh tawar'
      : 'E.g. grilled chicken rice + iced tea';
  String get quickLogLabel =>
      isId ? 'Catat makan 1 baris' : '1-line meal log';
  String get saveLog => isId ? 'Simpan catatan' : 'Save log';
  String get logSaved =>
      isId ? 'Catatan makan tersimpan.' : 'Meal logged successfully.';
  String get logFailed =>
      isId ? 'Gagal menyimpan catatan makan.' : 'Could not save meal log.';
  String get streakDaysLabel => isId ? 'hari beruntun' : 'day streak';
  String get burnedLabel => isId ? 'terbakar' : 'burned';
  String get aiChecksLeft => isId ? 'cek AI tersisa' : 'AI checks left';
  String get activePlansTitle => isId ? 'Ringkasan rencana' : 'Active plans';
  String get unloggedMeals =>
      isId ? 'menu belum dicatat' : 'unlogged meals';
  String get unloggedActivities =>
      isId ? 'aktivitas belum dicatat' : 'unlogged activities';
  String get plansComingNext => isId
      ? 'Generator rencana & adaptasi meal prep lengkap hadir di gelombang berikutnya.'
      : 'Full meal-plan generation and adaptation land in the next wave.';
  String get consultComingNext => isId
      ? 'Obrolan konsultasi gizi AI lengkap hadir di gelombang berikutnya.'
      : 'Full AI nutrition consult thread lands in the next wave.';
  String get appearance => isId ? 'Tampilan' : 'Appearance';
  String get language => isId ? 'Bahasa' : 'Language';
  String get lightMode => isId ? 'Terang' : 'Light';
  String get darkMode => isId ? 'Gelap' : 'Dark';
  String get accountLabel => isId ? 'Akun' : 'Account';

  String get todayLabel => isId ? 'Hari ini' : 'Today';
  String get mealBreakfast => isId ? 'Sarapan' : 'Breakfast';
  String get mealLunch => isId ? 'Makan siang' : 'Lunch';
  String get mealDinner => isId ? 'Makan malam' : 'Dinner';
  String get mealSnack => isId ? 'Camilan' : 'Snack';
  String mealSlotLabel(String slot) => switch (slot) {
    'breakfast' => mealBreakfast,
    'lunch' => mealLunch,
    'dinner' => mealDinner,
    _ => mealSnack,
  };

  String get captureMeal => isId ? 'Makan' : 'Meal';
  String get captureActivity => isId ? 'Aktivitas' : 'Activity';
  String get captureWeight => isId ? 'Berat' : 'Weight';
  String get captureBarcode => 'Barcode';
  String get activityLogLabel =>
      isId ? 'Aktivitas fisik' : 'Physical activity';
  String get activityLogHint =>
      isId ? 'Mis. jalan cepat 30 menit' : 'E.g. 30 min brisk walk';
  String get activitySaved =>
      isId ? 'Aktivitas tersimpan.' : 'Activity logged.';
  String get activityFailed =>
      isId ? 'Gagal menyimpan aktivitas.' : 'Could not save activity.';
  String get activitiesTitle => isId ? 'Aktivitas' : 'Activities';
  String get delete => isId ? 'Hapus' : 'Delete';
  String get deleted => isId ? 'Catatan dihapus.' : 'Entry deleted.';
  String get deleteFailed =>
      isId ? 'Gagal menghapus catatan.' : 'Could not delete entry.';
  String get editMealTitle => isId ? 'Ubah catatan makan' : 'Edit meal log';
  String get portionSize => isId ? 'Ukuran porsi' : 'Portion size';
  String get mealSlot => isId ? 'Waktu makan' : 'Meal slot';
  String get saveChanges => isId ? 'Simpan' : 'Save';
  String get updated => isId ? 'Catatan diperbarui.' : 'Entry updated.';
  String get updateFailed =>
      isId ? 'Gagal memperbarui catatan.' : 'Could not update entry.';

  String get weightLabel => isId ? 'Berat badan (kg)' : 'Weight (kg)';
  String get weightHint => isId ? 'Mis. 72.4' : 'E.g. 72.4';
  String get weightNoteLabel => isId ? 'Catatan (opsional)' : 'Note (optional)';
  String get weightInvalid => isId
      ? 'Masukkan berat antara 30–300 kg.'
      : 'Enter a weight between 30–300 kg.';
  String get weightSaved =>
      isId ? 'Berat badan tersimpan.' : 'Weight logged.';
  String get weightFailed =>
      isId ? 'Gagal menyimpan berat badan.' : 'Could not save weight.';

  String get barcodeLabel =>
      isId ? 'Kode barcode (8/12/13 digit)' : 'Barcode (8/12/13 digits)';
  String get barcodeHint => '8992761131015';
  String get barcodeLookup => isId ? 'Cari produk' : 'Look up';
  String get barcodeInvalid => isId
      ? 'Masukkan barcode 8, 12, atau 13 digit.'
      : 'Enter a valid 8, 12, or 13 digit barcode.';
  String get barcodeNotFound => isId
      ? 'Produk belum ditemukan di katalog.'
      : 'Product not found in catalog yet.';
  String get barcodeServings => isId ? 'Jumlah porsi' : 'Servings';
  String get logProduct => isId ? 'Catat produk' : 'Log product';

  String get checkMealCta => isId ? 'Cek / Bandingkan' : 'Check / Compare';
  String get checkModeSingle => isId ? 'Cek 1 menu' : 'Single check';
  String get checkModeCompare => isId ? 'Bandingkan' : 'Compare';
  String get checkMealLabel =>
      isId ? 'Menu yang ingin dicek' : 'Meal to check';
  String get checkMealHint =>
      isId ? 'Mis. nasi padang rendang' : 'E.g. chicken teriyaki bowl';
  String get runCheck => isId ? 'Cek sekarang' : 'Check now';
  String get checkFailed =>
      isId ? 'Gagal mengecek menu.' : 'Could not check meal.';
  String get logFull => isId ? 'Catat 1 porsi' : 'Log full';
  String get logHalf => isId ? 'Catat ½ porsi' : 'Log half';
  String get fitWithin => isId ? 'Sesuai target' : 'Within target';
  String get fitClose => isId ? 'Mendekati batas' : 'Close to limit';
  String get fitOver => isId ? 'Melewati target' : 'Over target';
  String get compareOptionA => isId ? 'Pilihan A' : 'Option A';
  String get compareOptionB => isId ? 'Pilihan B' : 'Option B';
  String get compareOptionC =>
      isId ? 'Pilihan C (opsional)' : 'Option C (optional)';
  String get runCompare => isId ? 'Bandingkan opsi' : 'Compare options';
  String get compareMinTwo => isId
      ? 'Isi minimal 2 pilihan.'
      : 'Enter at least 2 options.';
  String get bestPick => isId ? 'Terbaik' : 'Top pick';
  String get afterMealLabel => isId ? 'Setelah makan' : 'After meal';

  String get planTypeMeal => isId ? 'Makan' : 'Meals';
  String get planTypeActivity => isId ? 'Aktivitas' : 'Activity';
  String get planPeriodDaily => isId ? 'Harian' : 'Daily';
  String get planPeriodWeekly => isId ? 'Mingguan' : 'Weekly';
  String get generatePlan => isId ? 'Buat rencana' : 'Generate plan';
  String get regeneratePlan => isId ? 'Buat ulang' : 'Regenerate';
  String get regenerateDay => isId ? 'Ubah hari' : 'Regenerate day';
  String get noMealPlanYet => isId
      ? 'Belum ada rencana makan. Buat rencana pertamamu sekarang.'
      : 'No meal plan yet. Generate your first plan now.';
  String get noActivityPlanYet => isId
      ? 'Belum ada rencana aktivitas. Buat rencana pertamamu sekarang.'
      : 'No activity plan yet. Generate your first plan now.';
  String get restDayLabel => isId ? 'Hari istirahat' : 'Rest day';
  String get planGenerated =>
      isId ? 'Rencana berhasil dibuat.' : 'Plan generated.';
  String get planFailed =>
      isId ? 'Gagal membuat rencana.' : 'Could not generate plan.';
  String get planDayUpdated =>
      isId ? 'Hari rencana diperbarui.' : 'Plan day updated.';
  String get planStaleNotice => isId
      ? 'Target atau preferensimu berubah. Pertimbangkan buat ulang rencana.'
      : 'Your targets or preferences changed. Consider regenerating.';

  String get range7d => isId ? '7 hari' : '7 days';
  String get range30d => isId ? '30 hari' : '30 days';
  String get calorieTrendTitle => isId ? 'Tren kalori' : 'Calorie trend';
  String get weightTrendTitle => isId ? 'Tren berat badan' : 'Weight trend';
  String get dailyHistoryTitle => isId ? 'Riwayat harian' : 'Daily history';
  String get noWeightData =>
      isId ? 'Belum ada catatan berat badan.' : 'No weigh-ins recorded yet.';
  String get weeklyReviewsTitle => isId ? 'Ulasan mingguan' : 'Weekly reviews';
  String get generateReview => isId ? 'Buat ulasan' : 'Generate review';
  String get noReviewsYet => isId
      ? 'Belum ada ulasan mingguan. Buat ulasan untuk melihat ringkasan progres.'
      : 'No weekly reviews yet. Generate one to summarize your progress.';
  String get reviewGenerated =>
      isId ? 'Ulasan mingguan dibuat.' : 'Weekly review generated.';
  String get reviewFailed =>
      isId ? 'Gagal membuat ulasan.' : 'Could not generate review.';
  String get highlightsLabel => isId ? 'Sorotan' : 'Highlights';
  String get improvementsLabel => isId ? 'Perlu ditingkatkan' : 'Improvements';
  String get nextFocusLabel => isId ? 'Fokus minggu depan' : 'Next week focus';
  String get consistencyLabel => isId ? 'Konsistensi' : 'Consistency';
  String get avgCaloriesLabel => isId ? 'Rata-rata kkal' : 'Avg kcal';

  String get consultEmpty => isId
      ? 'Tanyakan apa saja soal porsi, menu makan, atau target protein harian.'
      : 'Ask anything about portions, menu choices, or daily protein targets.';
  String get consultInputHint => isId
      ? 'Tulis pertanyaan gizi...'
      : 'Ask a nutrition question...';
  String get consultSend => isId ? 'Kirim' : 'Send';
  String get consultFailed =>
      isId ? 'Gagal mengirim pertanyaan.' : 'Could not send question.';
  String get consultVerifyWarning => isId
      ? 'Verifikasi emailmu terlebih dahulu untuk mengirim pertanyaan AI.'
      : 'Verify your email first to send AI nutrition questions.';
  List<String> get consultStarters => isId
      ? const [
          'Rekomendasi makan malam tinggi protein?',
          'Cara atur porsi nasi saat defisit?',
          'Camilan sehat di bawah 200 kkal?',
        ]
      : const [
          'High-protein dinner ideas?',
          'How to balance rice portions?',
          'Healthy snacks under 200 kcal?',
        ];
  String get daySingular => isId ? 'hari' : 'day';
  String get mealCountUnit => isId ? 'makan' : 'meals';
  String get minUnit => isId ? 'mnt' : 'min';

  String get settingsTabGeneral => isId ? 'Umum' : 'General';
  String get settingsTabGoals => isId ? 'Target' : 'Goals';
  String get settingsTabBilling => isId ? 'Langganan' : 'Billing';
  String get settingsTabLinks => isId ? 'Tautan' : 'Links';
  String get goalLabel => isId ? 'Tujuan utama' : 'Primary goal';
  String get goalLose => isId ? 'Turun' : 'Lose';
  String get goalMaintain => isId ? 'Jaga' : 'Maintain';
  String get goalGain => isId ? 'Naik' : 'Gain';
  String get goalPaceLabel => isId ? 'Kecepatan' : 'Pace';
  String get paceGentle => isId ? 'Santai' : 'Gentle';
  String get paceModerate => isId ? 'Sedang' : 'Moderate';
  String get paceFaster => isId ? 'Cepat' : 'Faster';
  String get targetWeightLabel =>
      isId ? 'Target berat (kg, opsional)' : 'Target weight (kg, optional)';
  String get dietaryPrefsLabel =>
      isId ? 'Preferensi makan & alergi' : 'Dietary preferences & allergies';
  String get dietaryPrefsHint => isId
      ? 'Mis. halal, tanpa kacang, suka masakan lokal'
      : 'E.g. halal, no peanuts, high-protein local meals';
  String get saveGoals => isId ? 'Simpan target' : 'Save goals';
  String get goalsSaved =>
      isId ? 'Target & preferensi tersimpan.' : 'Goals & preferences saved.';
  String get goalsFailed =>
      isId ? 'Gagal menyimpan target.' : 'Could not save goals.';
  String get membershipStatus => isId ? 'Status akses' : 'Access status';
  String get statusActive => isId ? 'Aktif' : 'Active';
  String get statusTrial => isId ? 'Uji coba' : 'Trial';
  String get statusExpired => isId ? 'Berakhir' : 'Expired';
  String get iapPendingNotice => isId
      ? 'Pembayaran App Store / Google Play native hadir setelah konfigurasi toko selesai.'
      : 'Native App Store / Google Play checkout activates once store products are configured.';
  String get linkedAccountsTitle => isId ? 'Akun terhubung' : 'Linked accounts';
  String get emailPasswordTitle =>
      isId ? 'Email & Kata Sandi' : 'Email & Password';
  String get linked => isId ? 'Terhubung' : 'Linked';
  String get notLinked => isId ? 'Belum terhubung' : 'Not linked';
  String get linkGoogle => isId ? 'Tautkan Google' : 'Link Google';
  String get linkEmail => isId ? 'Tautkan Email' : 'Link Email';
  String get linkTelegram => isId ? 'Tautkan Telegram' : 'Link Telegram';
  String get telegramLinkReady => isId
      ? 'Kode tautan Telegram siap dibuka di bot.'
      : 'Telegram link challenge ready to open in the bot.';
  String get unlink => isId ? 'Putuskan' : 'Unlink';
  String get unlinked => isId ? 'Tautan diputuskan.' : 'Provider unlinked.';
  String get dangerZone => isId ? 'Zona bahaya' : 'Danger zone';
  String get deleteAccount => isId ? 'Hapus akun' : 'Delete account';
  String get deleteAccountHint => isId
      ? 'Ketik DELETE untuk menghapus akun & seluruh data secara permanen.'
      : 'Type DELETE to permanently delete your account and all data.';
  String get deleteAccountSuccess =>
      isId ? 'Akun berhasil dihapus.' : 'Account deleted.';
  String get deleteAccountFailed =>
      isId ? 'Gagal menghapus akun.' : 'Could not delete account.';
  String get confirmWordInvalid =>
      isId ? 'Ketik DELETE dengan huruf besar.' : 'Type DELETE in uppercase.';
}
