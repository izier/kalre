import 'package:material_ui/material_ui.dart';

import 'kalre_app_shell_page.dart';

/// Backward-compatible wrapper delegating to [KalreAppShellPage].
class KalrePreviewShellPage extends StatelessWidget {
  const KalrePreviewShellPage({super.key});

  @override
  Widget build(BuildContext context) {
    return const KalreAppShellPage();
  }
}
