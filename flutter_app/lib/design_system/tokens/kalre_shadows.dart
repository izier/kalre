import 'package:material_ui/material_ui.dart';

import 'kalre_colors.dart';

class KalreShadows {
  KalreShadows._();

  static const List<BoxShadow> none = [];

  static const List<BoxShadow> cardLight = [
    BoxShadow(
      color: KalreColors.shadowLight,
      blurRadius: 12,
      offset: Offset(0, 2),
      spreadRadius: -2,
    ),
  ];

  static const List<BoxShadow> cardDark = [
    BoxShadow(
      color: KalreColors.shadowDark,
      blurRadius: 20,
      offset: Offset(0, 6),
      spreadRadius: -4,
    ),
  ];

  static const List<BoxShadow> glassLight = [
    BoxShadow(
      color: KalreColors.shadowLgLight,
      blurRadius: 28,
      offset: Offset(0, 10),
      spreadRadius: -4,
    ),
  ];

  static const List<BoxShadow> glassDark = [
    BoxShadow(
      color: KalreColors.shadowLgDark,
      blurRadius: 34,
      offset: Offset(0, 12),
      spreadRadius: -4,
    ),
  ];

  static const List<BoxShadow> thumbLight = [
    BoxShadow(
      color: KalreColors.shadowLgLight,
      blurRadius: 6,
      offset: Offset(0, 1.5),
    ),
  ];

  static const List<BoxShadow> thumbDark = [
    BoxShadow(
      color: KalreColors.shadowDark,
      blurRadius: 6,
      offset: Offset(0, 1.5),
    ),
  ];
}
