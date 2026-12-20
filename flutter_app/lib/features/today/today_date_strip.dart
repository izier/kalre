import 'package:cupertino_ui/cupertino_ui.dart';
import 'package:intl/intl.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/i18n/kalre_strings.dart';
import '../../design_system/kalre_ds.dart';

String _formatDateKey(DateTime date) {
  final y = date.year.toString().padLeft(4, '0');
  final m = date.month.toString().padLeft(2, '0');
  final d = date.day.toString().padLeft(2, '0');
  return '$y-$m-$d';
}

DateTime _parseDateKey(String key) {
  final parts = key.split('-');
  if (parts.length == 3) {
    final y = int.tryParse(parts[0]);
    final m = int.tryParse(parts[1]);
    final d = int.tryParse(parts[2]);
    if (y != null && m != null && d != null) {
      return DateTime(y, m, d);
    }
  }
  final now = DateTime.now();
  return DateTime(now.year, now.month, now.day);
}

class TodayDateStrip extends StatelessWidget {
  const TodayDateStrip({
    super.key,
    required this.todayKey,
    required this.selectedDateKey,
    required this.onSelectDate,
    this.loggedDateKeys = const {},
  });

  final String todayKey;
  final String selectedDateKey;
  final ValueChanged<String> onSelectDate;
  final Set<String> loggedDateKeys;

  @override
  Widget build(BuildContext context) {
    final s = KalreStrings.of(context);
    final ext = KalreThemeExtension.of(context);
    final locale = s.isId ? 'id_ID' : 'en_US';
    final selectedDate = _parseDateKey(selectedDateKey);
    final todayDate = _parseDateKey(todayKey);

    // Center a 7-day strip ending on today when within this week, otherwise ending on selectedDate.
    final diffFromToday = todayDate.difference(selectedDate).inDays;
    final anchorEnd = diffFromToday >= 0 && diffFromToday < 7
        ? todayDate
        : selectedDate;
    final days = [
      for (var i = 6; i >= 0; i--) anchorEnd.subtract(Duration(days: i)),
    ];

    return Row(
      children: [
        KalreIconCircleButton(
          size: 40,
          tooltip: 'Previous week',
          icon: CupertinoIcons.chevron_left,
          onPressed: () => onSelectDate(
            _formatDateKey(selectedDate.subtract(const Duration(days: 7))),
          ),
        ),
        const SizedBox(width: 6),
        Expanded(
          child: SizedBox(
            height: 54,
            child: Row(
              children: [
                for (final day in days) ...[
                  Expanded(
                    child: _DateChip(
                      dateKey: _formatDateKey(day),
                      dayShort: DateFormat.E(locale).format(day).substring(0, 2),
                      dayNumber: '${day.day}',
                      isSelected: _formatDateKey(day) == selectedDateKey,
                      isToday: _formatDateKey(day) == todayKey,
                      hasMeals: loggedDateKeys.contains(_formatDateKey(day)),
                      ext: ext,
                      onTap: () => onSelectDate(_formatDateKey(day)),
                    ),
                  ),
                ],
              ],
            ),
          ),
        ),
        const SizedBox(width: 6),
        KalreIconCircleButton(
          size: 40,
          tooltip: 'Next week',
          icon: CupertinoIcons.chevron_right,
          onPressed: selectedDate.isBefore(todayDate)
              ? () {
                  final next = selectedDate.add(const Duration(days: 7));
                  onSelectDate(
                    _formatDateKey(next.isAfter(todayDate) ? todayDate : next),
                  );
                }
              : null,
        ),
      ],
    );
  }
}

class _DateChip extends StatelessWidget {
  const _DateChip({
    required this.dateKey,
    required this.dayShort,
    required this.dayNumber,
    required this.isSelected,
    required this.isToday,
    required this.hasMeals,
    required this.ext,
    required this.onTap,
  });

  final String dateKey;
  final String dayShort;
  final String dayNumber;
  final bool isSelected;
  final bool isToday;
  final bool hasMeals;
  final KalreThemeExtension ext;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final bg = isSelected ? KalreColors.brand : ext.surface;
    final fg = isSelected ? KalreColors.onBrand : ext.textPrimary;
    final sub = isSelected
        ? KalreColors.onBrand.withValues(alpha: 0.78)
        : ext.textTertiary;
    final border = isSelected
        ? KalreColors.brand
        : (isToday ? ext.primaryBorder : ext.border);

    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 2),
      child: Semantics(
        button: true,
        selected: isSelected,
        label: dateKey,
        child: Material(
          color: bg,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(12),
            side: BorderSide(color: border),
          ),
          child: InkWell(
            borderRadius: BorderRadius.circular(12),
            onTap: onTap,
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Text(
                  dayShort,
                  style: KalreTypography.overline.copyWith(
                    fontSize: 9.5,
                    color: sub,
                    letterSpacing: 0,
                  ),
                ),
                Text(
                  dayNumber,
                  style: KalreTypography.subheadStrong.copyWith(
                    color: fg,
                    fontSize: 13.5,
                    fontFeatures: KalreTypography.tabular,
                  ),
                ),
                if (hasMeals)
                  Container(
                    width: 4,
                    height: 4,
                    margin: const EdgeInsets.only(top: 1),
                    decoration: BoxDecoration(
                      color: isSelected ? KalreColors.onBrand : ext.primaryText,
                      shape: BoxShape.circle,
                    ),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
