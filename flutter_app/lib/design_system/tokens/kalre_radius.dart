import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:material_ui/material_ui.dart';

class KalreRadius {
  KalreRadius._();

  static const double control = 12;
  static const double card = 20;
  static const double stage = 28;
  static const double sheet = 28;
  static const double pill = 999;

  static const BorderRadius controlRadius = BorderRadius.all(
    Radius.circular(control),
  );
  static const BorderRadius cardRadius = BorderRadius.all(
    Radius.circular(card),
  );
  static const BorderRadius stageRadius = BorderRadius.all(
    Radius.circular(stage),
  );
  static const BorderRadius sheetRadius = BorderRadius.all(
    Radius.circular(sheet),
  );
  static const BorderRadius pillRadius = BorderRadius.all(
    Radius.circular(pill),
  );
}

/// Continuous Apple-style squircle borders on native, clean rounded rectangles
/// on web.
class KalreShapes {
  KalreShapes._();

  static OutlinedBorder card({
    double radius = KalreRadius.card,
    BorderSide side = BorderSide.none,
  }) {
    final br = BorderRadius.all(Radius.circular(radius));
    if (kIsWeb) return RoundedRectangleBorder(borderRadius: br, side: side);
    return RoundedSuperellipseBorder(borderRadius: br, side: side);
  }

  static OutlinedBorder pill({BorderSide side = BorderSide.none}) {
    return StadiumBorder(side: side);
  }
}
