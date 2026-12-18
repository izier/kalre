export const shareExamples = ['comparison', 'quiz', 'recipe', 'milestone', 'recap'] as const;
export type ShareExample = typeof shareExamples[number];
export type GrowthSource = ShareExample | 'direct';
export type GrowthVariant = 'photo-first' | 'demo-first';

export function growthVariant(id: string): GrowthVariant {
  return parseInt(id.slice(-1), 16) % 2 ? 'demo-first' : 'photo-first';
}

export const trainerRoles = ['trainer', 'community', 'participant'] as const;
export const pilotBudgets = ['under-100k', '100k-249k', '250k-plus', 'unsure'] as const;
export interface TrainerInterest {
  role: typeof trainerRoles[number];
  budget: typeof pilotBudgets[number];
}

export interface GrowthVisit {
  id: string;
  ref: GrowthSource;
  variant: GrowthVariant;
  createdAt: string;
  claimed?: boolean;
  activated?: boolean;
  paid?: boolean;
}

export interface GrowthCounts { visits: number; claimed: number; activated: number; paid: number }
export interface GrowthReport {
  start: string;
  capped: boolean;
  variants: Record<GrowthVariant, GrowthCounts>;
  sources: Record<GrowthSource, GrowthCounts>;
  trainerInterest: Record<TrainerInterest['budget'], number>;
}
