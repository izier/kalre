import 'package:material_ui/material_ui.dart';

import '../kalre_theme.dart';
import '../tokens/kalre_colors.dart';
import '../tokens/kalre_radius.dart';
import '../tokens/kalre_typography.dart';

class KalreTextField extends StatelessWidget {
  const KalreTextField({
    super.key,
    required this.controller,
    required this.label,
    this.hint,
    this.prefixIcon,
    this.suffix,
    this.obscureText = false,
    this.keyboardType,
    this.errorText,
    this.onChanged,
  });

  final TextEditingController controller;
  final String label;
  final String? hint;
  final IconData? prefixIcon;
  final Widget? suffix;
  final bool obscureText;
  final TextInputType? keyboardType;
  final String? errorText;
  final ValueChanged<String>? onChanged;

  @override
  Widget build(BuildContext context) {
    final ext = KalreThemeExtension.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        Padding(
          padding: const EdgeInsets.only(left: 2, bottom: 6),
          child: Text(
            label,
            style: KalreTypography.footnote.copyWith(
              fontWeight: FontWeight.w600,
              color: ext.textSecondary,
            ),
          ),
        ),
        TextField(
          controller: controller,
          obscureText: obscureText,
          keyboardType: keyboardType,
          onChanged: onChanged,
          style: KalreTypography.body.copyWith(
            fontSize: 15.5,
            color: ext.textPrimary,
          ),
          decoration: InputDecoration(
            hintText: hint,
            hintStyle: KalreTypography.subhead.copyWith(color: ext.textTertiary),
            filled: true,
            fillColor: ext.surfaceMuted,
            contentPadding: const EdgeInsets.symmetric(
              horizontal: 14,
              vertical: 14,
            ),
            prefixIcon: prefixIcon == null
                ? null
                : Icon(prefixIcon, size: 18, color: ext.textTertiary),
            suffixIcon: suffix,
            enabledBorder: OutlineInputBorder(
              borderRadius: KalreRadius.controlRadius,
              borderSide: BorderSide(color: ext.border),
            ),
            focusedBorder: const OutlineInputBorder(
              borderRadius: KalreRadius.controlRadius,
              borderSide: BorderSide(color: KalreColors.brand, width: 1.5),
            ),
            errorBorder: OutlineInputBorder(
              borderRadius: KalreRadius.controlRadius,
              borderSide: BorderSide(color: ext.danger, width: 1.4),
            ),
            focusedErrorBorder: OutlineInputBorder(
              borderRadius: KalreRadius.controlRadius,
              borderSide: BorderSide(color: ext.danger, width: 1.5),
            ),
            errorText: errorText,
          ),
        ),
      ],
    );
  }
}
