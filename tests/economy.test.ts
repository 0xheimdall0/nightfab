import { describe, expect, it } from 'vitest';
import { BASE_INCOME, GOAL_BONUS, INCOME_STEP, runShift, shiftIncome, towerIncome } from '../src/game/economy';
import { defaultSave, recordResult } from '../src/platform/save';

const targets = { speed: 20, cost: 30, space: 10 };
const levels = [
  { id: 'a', targets },
  { id: 'b', targets },
];

function play(save: ReturnType<typeof defaultSave>, id: string, score: { speed: number; cost: number; space: number }) {
  const before = save.levels[id]?.best ? { ...save.levels[id]!.best! } : null;
  const { firstClear } = recordResult(save, id, ['x'], score);
  return runShift(save, levels, id, before, firstClear);
}

describe('towers', () => {
  it('earn a base that grows along the district, plus a bonus per goal reached', () => {
    expect(towerIncome(0, null, targets)).toBe(0);
    expect(towerIncome(0, { speed: 99, cost: 99, space: 99 }, targets)).toBe(BASE_INCOME);
    expect(towerIncome(2, { speed: 20, cost: 99, space: 10 }, targets)).toBe(BASE_INCOME + 2 * INCOME_STEP + 2 * GOAL_BONUS);
  });
});

describe('shifts', () => {
  it('pass when a factory is finished for the first time, paying every tower', () => {
    const save = defaultSave();
    const r = play(save, 'a', { speed: 99, cost: 99, space: 99 });
    expect(r.shift).toBe(true);
    expect(r.earned).toBe(BASE_INCOME);
    expect(save.credits).toBe(BASE_INCOME);
    expect(save.shifts).toBe(1);
  });

  it('do not pass when the same solution runs again, or a best improves without reaching a goal', () => {
    const save = defaultSave();
    play(save, 'a', { speed: 99, cost: 99, space: 99 });
    expect(play(save, 'a', { speed: 99, cost: 99, space: 99 }).shift).toBe(false);
    expect(play(save, 'a', { speed: 50, cost: 99, space: 99 }).shift).toBe(false);
    expect(save.shifts).toBe(1);
  });

  it('pass again when a goal is reached for the first time, and only once per goal', () => {
    const save = defaultSave();
    play(save, 'a', { speed: 99, cost: 99, space: 99 });
    const r = play(save, 'a', { speed: 20, cost: 99, space: 99 });
    expect(r).toEqual({ shift: true, earned: BASE_INCOME + GOAL_BONUS, newGoals: ['speed'] });
    expect(play(save, 'a', { speed: 15, cost: 99, space: 99 }).shift).toBe(false);
  });

  it('pay all finished towers', () => {
    const save = defaultSave();
    play(save, 'a', { speed: 1, cost: 1, space: 1 });
    play(save, 'b', { speed: 99, cost: 99, space: 99 });
    expect(shiftIncome(save, levels)).toBe(BASE_INCOME + 3 * GOAL_BONUS + BASE_INCOME + INCOME_STEP);
  });
});
