import 'package:material_ui/material_ui.dart';

class KalreAnimations {
  KalreAnimations._();

  static const Duration fast = Duration(milliseconds: 160);
  static const Duration base = Duration(milliseconds: 240);
  static const Duration medium = Duration(milliseconds: 280);
  static const Duration toastDuration = Duration(seconds: 3);

  static const Curve springCurve = Cubic(0.22, 1.0, 0.36, 1.0);
  static const Curve enter = Curves.easeOut;
  static const Curve exit = Curves.easeIn;

  static const SpringDescription snappySpring = SpringDescription(
    mass: 1.0,
    stiffness: 420.0,
    damping: 32.0,
  );
  static const SpringDescription fluidSpring = SpringDescription(
    mass: 1.0,
    stiffness: 320.0,
    damping: 30.0,
  );
  static const SpringDescription gentleSpring = SpringDescription(
    mass: 1.0,
    stiffness: 240.0,
    damping: 28.0,
  );

  static bool isReducedMotion(BuildContext context) {
    return MediaQuery.maybeDisableAnimationsOf(context) ?? false;
  }

  static Duration resolve(BuildContext context, Duration duration) {
    return isReducedMotion(context) ? Duration.zero : duration;
  }
}
