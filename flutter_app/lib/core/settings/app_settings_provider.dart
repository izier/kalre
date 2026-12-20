import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

@immutable
class KalreSettingsState {
  const KalreSettingsState({
    this.themeMode = ThemeMode.light,
    this.locale = const Locale('id'),
  });

  final ThemeMode themeMode;
  final Locale locale;

  KalreSettingsState copyWith({ThemeMode? themeMode, Locale? locale}) {
    return KalreSettingsState(
      themeMode: themeMode ?? this.themeMode,
      locale: locale ?? this.locale,
    );
  }
}

class KalreSettingsNotifier extends Notifier<KalreSettingsState> {
  @override
  KalreSettingsState build() => const KalreSettingsState();

  void toggleTheme() {
    state = state.copyWith(
      themeMode:
          state.themeMode == ThemeMode.light ? ThemeMode.dark : ThemeMode.light,
    );
  }

  void setThemeMode(ThemeMode mode) {
    state = state.copyWith(themeMode: mode);
  }

  void setLocaleCode(String code) {
    state = state.copyWith(locale: Locale(code == 'en' ? 'en' : 'id'));
  }
}

final kalreSettingsProvider =
    NotifierProvider<KalreSettingsNotifier, KalreSettingsState>(
      KalreSettingsNotifier.new,
    );
