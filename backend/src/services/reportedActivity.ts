const energy = String.raw`(\d+(?:[.,]\d+)?)\s*(kcal|kkal|calories?|kalori|kal|cals?|kj)`;
const duration = String.raw`(?:\d{1,3}(?:(?:[:.]\d{2}){1,2})|(?=\d)(?:\d+\s*(?:hours?|hrs?|jam|h|j)\s*)?(?:\d+\s*(?:minutes?|mins?|menit|mnt|m)\s*)?(?:\d+\s*(?:seconds?|secs?|detik|dtk|s))?)`;

function parseDurationSeconds(raw: string): number | null {
  const time = raw.trim();
  const clock = /^(\d{1,3})[:.](\d{2})(?::(\d{2}))?$/.exec(time);
  let seconds: number;
  if (clock) {
    const [, first, second, third] = clock;
    if (Number(second) >= 60 || (third !== undefined && Number(third) >= 60)) return null;
    seconds = third === undefined
      ? Number(first) * 60 + Number(second)
      : Number(first) * 3600 + Number(second) * 60 + Number(third);
  } else {
    const parts = /^(?=\d)(?:(\d+)\s*(?:hours?|hrs?|jam|h|j)\s*)?(?:(\d+)\s*(?:minutes?|mins?|menit|mnt|m)\s*)?(?:(\d+)\s*(?:seconds?|secs?|detik|dtk|s))?$/i.exec(time);
    if (!parts) return null;
    seconds = Number(parts[1] ?? 0) * 3600 + Number(parts[2] ?? 0) * 60 + Number(parts[3] ?? 0);
  }
  return seconds >= 1 && seconds <= 600 * 60 ? seconds : null;
}

export function extractActivityEnergyOverride(text: string): number | null {
  const re = new RegExp(energy + '(?=$|[\\s),;.!/?])', 'i');
  const m = re.exec(text.trim());
  if (!m) return null;
  const val = Number(m[1].replace(',', '.'));
  const calories = m[2].toLowerCase() === 'kj' ? val / 4.184 : val;
  if (!Number.isFinite(calories) || calories < 0 || calories > 20000) return null;
  return Math.round(calories);
}

export function parseReportedWorkout(name: string, durationText: string, energyText: string) {
  name = name.trim().replace(/^[\s,;:\-/()]+|[\s,;:\-/()]+$/g, '');
  if (!name || name.length > 100 || !/\p{L}/u.test(name)) return null;

  const reportedDurationSeconds = parseDurationSeconds(durationText);
  if (reportedDurationSeconds === null) return null;

  const calories = extractActivityEnergyOverride(energyText);
  if (calories === null || calories < 1) return null;

  return {
    name, durationMin: Math.max(1, Math.round(reportedDurationSeconds / 60)), reportedDurationSeconds,
    caloriesBurned: calories, intensity: null, activityReference: null
  };
}

function cleanActivityLabel(raw: string): string {
  return raw
    .replace(/\b(?:bakar|membakar|burned|burning|selama|for|sekitar|around)\b/gi, ' ')
    .replace(/[()]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,;:\-/·]+|[\s,;:\-/·]+$/g, '')
    .trim();
}

const workoutCueRe = /\b(lari|jog|jogging|gym|renang|sepeda|bersepeda|olahraga|workout|walk|jalan(?:\s+kaki|\s+cepat)?|run|running|cycling|swim|swimming|pushup|pullup|plank|yoga|badminton|bulu\s+tangkis|futsal|padel|basket|basketball|voli|tenis|tennis|skipping|treadmill|elliptical|angkat\s+beban|cardio|hiit|pilates|senam|zumba|aerobik|aerobics|boxing|muay\s+thai|hiking|naik\s+tangga|bakar|burned)\b/i;
const foodMeasureRe = /\b\d+(?:[.,]\d+)?\s*(?:g|gr|gram|grams|kg|ml|cc)\b|\b(?:makan|sarapan|nasi|ayam|roti|minum|kopi|teh|telur|mie|bakso|soto|rendang|porsi|potong|butir|buah|gelas|mangkok|mangkuk|centong|lembar|tusuk)\b/i;

export function isLikelyWorkoutText(text: string): boolean {
  return workoutCueRe.test(text) && !foodMeasureRe.test(text);
}

export function reportedWorkoutFromText(text: string) {
  const trimmed = text.trim();
  const sep = String.raw`(?:[\s,;·:\-/()]|\s+selama\s+|\s+for\s+)+`;

  // 1. <name> <duration> <energy>
  const dFirst = new RegExp('^(.+?)' + sep + '(' + duration + ')' + sep + '\\(?(' + energy + ')\\)?[\\s.)]*$', 'i').exec(trimmed);
  if (dFirst) {
    const parsed = parseReportedWorkout(cleanActivityLabel(dFirst[1]), dFirst[2], dFirst[3]);
    if (parsed) return parsed;
  }

  // 2. <name> <energy> <duration>
  const eFirst = new RegExp('^(.+?)' + sep + '\\(?(' + energy + ')\\)?' + sep + '(' + duration + ')[\\s.)]*$', 'i').exec(trimmed);
  if (eFirst) {
    const parsed = parseReportedWorkout(cleanActivityLabel(eFirst[1]), eFirst[5], eFirst[2]);
    if (parsed) return parsed;
  }

  // 3. <duration> <name> <energy>
  const durLead = new RegExp('^(' + duration + ')' + sep + '(.+?)' + sep + '\\(?(' + energy + ')\\)?[\\s.)]*$', 'i').exec(trimmed);
  if (durLead) {
    const parsed = parseReportedWorkout(cleanActivityLabel(durLead[2]), durLead[1], durLead[3]);
    if (parsed) return parsed;
  }

  // 4. <name> <energy> (when user gives smartwatch calories without specifying duration)
  const energyOnly = new RegExp('^(.+?)' + sep + '\\(?(' + energy + ')\\)?[\\s.)]*$', 'i').exec(trimmed);
  if (
    energyOnly &&
    !/\d{1,3}\s*(?:minutes?|mins?|menit|mnt|hours?|hrs?|jam)\b/i.test(energyOnly[1]) &&
    !foodMeasureRe.test(energyOnly[1])
  ) {
    const name = cleanActivityLabel(energyOnly[1]);
    const calories = extractActivityEnergyOverride(energyOnly[2]);
    if (name && name.length <= 100 && /\p{L}/u.test(name) && calories !== null && calories >= 1) {
      return {
        name,
        durationMin: 30,
        reportedDurationSeconds: undefined,
        caloriesBurned: calories,
        intensity: null,
        activityReference: null
      };
    }
  }

  return null;
}

export function hasReportedWorkoutEnergy(text: string): boolean {
  return new RegExp(energy + '(?=$|[\\s),;.!/?])', 'i').test(text);
}
