import { describe, expect, it } from 'vitest';
import { buy, decorOf, equip, inUse, itemById, owns, placeDecor } from '../src/game/workshop';
import { defaultSave } from '../src/platform/save';

describe('workshop', () => {
  it('standard looks are free and in use from the start', () => {
    const save = defaultSave();
    expect(owns(save, 'standard-floor')).toBe(true);
    expect(inUse(save, itemById('standard-rail')!)).toBe(true);
  });

  it('buying takes credits once, never below zero', () => {
    const save = defaultSave();
    save.credits = 3000;
    expect(buy(save, 'floor-rust')).toBe('short');
    expect(save.credits).toBe(3000);
    expect(buy(save, 'floor-blueprint')).toBe('bought');
    expect(save.credits).toBe(500);
    expect(buy(save, 'floor-blueprint')).toBe('owned');
    expect(save.credits).toBe(500);
    expect(buy(save, 'nope')).toBe('unknown');
  });

  it('only owned looks can be used', () => {
    const save = defaultSave();
    expect(equip(save, 'rail-neon')).toBe(false);
    save.credits = 5000;
    buy(save, 'rail-neon');
    expect(equip(save, 'rail-neon')).toBe(true);
    expect(save.workshop.rail).toBe('rail-neon');
    expect(equip(save, 'standard-rail')).toBe(true);
    expect(save.workshop.rail).toBe('standard');
  });

  it('decorations go on spots per district, and can be removed', () => {
    const save = defaultSave();
    expect(placeDecor(save, 'd9', 2, 'decor-sign')).toBe(false);
    save.credits = 3000;
    buy(save, 'decor-sign');
    expect(placeDecor(save, 'd9', 2, 'decor-sign')).toBe(true);
    expect(placeDecor(save, 'd9', 3, 'decor-sign')).toBe(true);
    expect(placeDecor(save, 'gr', 0, 'decor-sign')).toBe(true);
    expect([...decorOf(save, 'd9')]).toEqual([
      [2, 'decor-sign'],
      [3, 'decor-sign'],
    ]);
    placeDecor(save, 'd9', 2, null);
    expect([...decorOf(save, 'd9').keys()]).toEqual([3]);
  });
});
