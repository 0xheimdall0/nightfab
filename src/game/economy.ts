/**
 * Credits and shifts.
 *
 * - Every finished factory is a tower that earns credits on each shift.
 * - A shift passes only when the player finishes a factory for the first time,
 *   or reaches a goal (speed, cost, space) they had never reached there before.
 *   Running the same solution again earns nothing. Nothing happens in real time.
 * - A tower earns a base amount that grows along the district, plus a bonus for
 *   each goal reached there, so playing well pays.
 * - Credits only buy pleasant things; they never block a level or the story.
 */

import type { ScoreRecord, Save } from '../platform/save';
import type { Targets } from '../sim/types';

export const GOALS = ['speed', 'cost', 'space'] as const;
export type Goal = (typeof GOALS)[number];

export const BASE_INCOME = 40;
export const INCOME_STEP = 10;
export const GOAL_BONUS = 20;

export function goalsMet(best: ScoreRecord | null, targets: Targets): Goal[] {
  if (!best) return [];
  return GOALS.filter((g) => best[g] <= targets[g]);
}

/** Credits a finished tower earns each shift. */
export function towerIncome(levelIndex: number, best: ScoreRecord | null, targets: Targets): number {
  if (!best) return 0;
  return BASE_INCOME + INCOME_STEP * levelIndex + GOAL_BONUS * goalsMet(best, targets).length;
}

export interface LevelInfo {
  id: string;
  targets: Targets;
}

/** Credits all towers together earn on one shift. */
export function shiftIncome(save: Save, levels: readonly LevelInfo[]): number {
  let total = 0;
  levels.forEach((l, i) => {
    const p = save.levels[l.id];
    if (p?.completed) total += towerIncome(i, p.best, l.targets);
  });
  return total;
}

export interface ShiftResult {
  /** True when this run started a shift. */
  shift: boolean;
  /** Credits earned by that shift. */
  earned: number;
  /** Goals reached here for the first time. */
  newGoals: Goal[];
}

/**
 * Call after recordResult(): decides whether this run starts a shift, and pays
 * it. `before` is the level's best before the run (null if never finished).
 */
export function runShift(
  save: Save,
  levels: readonly LevelInfo[],
  levelId: string,
  before: ScoreRecord | null,
  firstClear: boolean,
  /** A level that is not a tower (a contract): its goals count, it earns nothing itself. */
  extra?: LevelInfo,
): ShiftResult {
  const level = levels.find((l) => l.id === levelId) ?? (extra?.id === levelId ? extra : undefined);
  if (!level) return { shift: false, earned: 0, newGoals: [] };
  const was = new Set(goalsMet(before, level.targets));
  const newGoals = goalsMet(save.levels[levelId]?.best ?? null, level.targets).filter((g) => !was.has(g));
  if (!firstClear && newGoals.length === 0) return { shift: false, earned: 0, newGoals };
  const earned = shiftIncome(save, levels);
  save.credits += earned;
  save.shifts += 1;
  return { shift: true, earned, newGoals };
}
