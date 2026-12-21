/**
 * The Workshop: credits buy looks, never help. Rules:
 * - an item is bought once and kept forever; "standard" looks are free;
 * - a floor theme or rail style is used everywhere once chosen;
 * - a decoration, once bought, can stand on any number of map spots (one per
 *   spot), next to finished factories.
 * Buying never takes credits below zero; nothing else ever spends credits.
 */

import type { Save } from '../platform/save';

export type ItemKind = 'floor' | 'rail' | 'decor';

export interface Item {
  id: string;
  kind: ItemKind;
  price: number;
}

export const ITEMS: readonly Item[] = [
  { id: 'standard-floor', kind: 'floor', price: 0 },
  { id: 'floor-blueprint', kind: 'floor', price: 2500 },
  { id: 'floor-rust', kind: 'floor', price: 4000 },
  { id: 'floor-chrome', kind: 'floor', price: 8000 },
  { id: 'floor-market', kind: 'floor', price: 15000 },
  { id: 'standard-rail', kind: 'rail', price: 0 },
  { id: 'rail-neon', kind: 'rail', price: 3000 },
  { id: 'rail-cable', kind: 'rail', price: 6000 },
  { id: 'rail-belt', kind: 'rail', price: 10000 },
  { id: 'decor-lamp', kind: 'decor', price: 1200 },
  { id: 'decor-antenna', kind: 'decor', price: 2000 },
  { id: 'decor-sign', kind: 'decor', price: 3000 },
  { id: 'decor-billboard', kind: 'decor', price: 6000 },
  { id: 'decor-koi', kind: 'decor', price: 25000 },
];

/** The id stored in save.workshop.floor / .rail for an item. */
export function lookId(item: Item): string {
  return item.price === 0 ? 'standard' : item.id;
}

export function itemById(id: string): Item | undefined {
  return ITEMS.find((i) => i.id === id);
}

export function owns(save: Save, id: string): boolean {
  const item = itemById(id);
  return item !== undefined && (item.price === 0 || save.workshop.owned.includes(id));
}

export type BuyResult = 'bought' | 'owned' | 'short' | 'unknown';

export function buy(save: Save, id: string): BuyResult {
  const item = itemById(id);
  if (!item) return 'unknown';
  if (owns(save, id)) return 'owned';
  if (save.credits < item.price) return 'short';
  save.credits -= item.price;
  save.workshop.owned.push(id);
  return 'bought';
}

/** Uses a floor theme or rail style. Returns false if it is not owned. */
export function equip(save: Save, id: string): boolean {
  const item = itemById(id);
  if (!item || item.kind === 'decor' || !owns(save, id)) return false;
  save.workshop[item.kind] = lookId(item);
  return true;
}

export function inUse(save: Save, item: Item): boolean {
  return item.kind !== 'decor' && save.workshop[item.kind] === lookId(item);
}

/** Puts a decoration on a map spot, or clears the spot (id null). */
export function placeDecor(save: Save, district: string, spot: number, id: string | null): boolean {
  const key = `${district}:${spot}`;
  if (id === null) {
    delete save.workshop.decor[key];
    return true;
  }
  const item = itemById(id);
  if (!item || item.kind !== 'decor' || !owns(save, id)) return false;
  save.workshop.decor[key] = id;
  return true;
}

/** Decorations on one district's spots: spot index -> item id. */
export function decorOf(save: Save, district: string): Map<number, string> {
  const out = new Map<number, string>();
  for (const [key, id] of Object.entries(save.workshop.decor)) {
    const [d, n] = key.split(':');
    if (d === district && n !== undefined && itemById(id)?.kind === 'decor') out.set(Number(n), id);
  }
  return out;
}
