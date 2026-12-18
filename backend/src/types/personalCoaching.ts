export const trackingModes = ['simple', 'calories', 'protein', 'macros', 'spending', 'planning'] as const;
export type TrackingMode = typeof trackingModes[number];

export const memoryTopics = ['dislikes', 'lunches', 'equipment', 'schedule', 'budget', 'habits', 'logging'] as const;
export type MemoryTopic = typeof memoryTopics[number];

export type CoachingAction = { kind: 'log-meal' } |
  { kind: 'save-lunch'; logId: string; label: string };

export interface CoachingDecision {
  weekStart: string;
  decidedAt: string;
  dateKey: string;
  state: 'accepted' | 'skipped';
  action: CoachingAction;
  lunchKey?: string;
}

export interface PersonalCoaching {
  mode: TrackingMode;
  memoryEnabled: boolean;
  memoryRevision: string | null;
  memories: Partial<Record<MemoryTopic, string>>;
  weeklyGoal: number | null;
  challengeStarted: string | null;
  decisions: CoachingDecision[];
}

export function defaultPersonalCoaching(): PersonalCoaching {
  return { mode: 'macros', memoryEnabled: false, memoryRevision: null, memories: {}, weeklyGoal: null, challengeStarted: null, decisions: [] };
}

export interface CoachingOverview {
  reviewCoverage: { complete: number; partial: number; unsure: number };
  currentWeek: {
    start: string;
    end: string;
    through: string;
    loggedDays: number;
    reviewedDay: boolean;
    action: CoachingAction;
    repeatLunch?: { label: string; days: number };
    decision?: Pick<CoachingDecision, 'state' | 'action'> & { recorded: boolean };
  };
  followUp?: { kind: CoachingAction['kind']; recorded: boolean };
  returning: boolean;
  currentMonth: { start: string; through: string; loggedDays: number; milestone: number | null };
  lastMonth: { start: string; end: string; loggedDays: number; reviewedDays: number };
}

export interface CoachingSettingsView {
  coaching: Omit<PersonalCoaching, 'decisions' | 'memoryRevision'>;
  reminder: { enabled: boolean; day: number; time: string; timezone: string; telegramReady: boolean };
}
