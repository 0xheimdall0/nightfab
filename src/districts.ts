/**
 * The five districts, in story order (The Sprawl is the hard epilogue). Level ids start with the district's
 * prefix (d9-01, gr-01...). Unlocking runs through all levels in order, so the
 * first factory of a district opens when the last one of the previous district
 * is finished or skipped.
 */

import type { LoadedLevel } from './sim/level';

export interface CityStyle {
  /** Background building heights in px. */
  minHeight: number;
  maxHeight: number;
  /** 0..1, how many lattice plots get a building. */
  density: number;
  /** Width of buildings in lattice units. */
  width: number;
  edge: string;
  windows: string[];
  /** Dark water channels between blocks (The Spillway). */
  water: boolean;
  /** A huge dark structure in the middle of the district (The Crown). */
  monument: boolean;
  seed: number;
}

export interface District {
  id: string;
  name: string;
  /** One line under the name on the map. */
  tagline: string;
  style: CityStyle;
}

export const DISTRICTS: readonly District[] = [
  {
    id: 'd9',
    name: 'Dock 9',
    tagline: 'Warehouses by the dead port.',
    style: { minHeight: 10, maxHeight: 40, density: 0.42, width: 0.9, edge: '#1A2731', windows: ['#3B5566', '#5B2A44', '#1F5A66'], water: false, monument: false, seed: 9 },
  },
  {
    id: 'gr',
    name: 'Glass Row',
    tagline: 'Office towers, all dark glass.',
    style: { minHeight: 40, maxHeight: 110, density: 0.38, width: 0.65, edge: '#20414C', windows: ['#2B6A78', '#3B5566', '#2F8FA0'], water: false, monument: false, seed: 21 },
  },
  {
    id: 'sp',
    name: 'The Spillway',
    tagline: 'Low roofs over the flood channels.',
    style: { minHeight: 8, maxHeight: 26, density: 0.5, width: 1.1, edge: '#1B2A2C', windows: ['#3B5566', '#2F6B5E', '#5B2A44'], water: true, monument: false, seed: 33 },
  },
  {
    id: 'cr',
    name: 'The Crown',
    tagline: 'The old towers on the hill.',
    style: { minHeight: 30, maxHeight: 140, density: 0.32, width: 0.75, edge: '#2A2540', windows: ['#4A3B6E', '#5B2A44', '#3B5566'], water: false, monument: true, seed: 47 },
  },
  {
    id: 'sw',
    name: 'The Sprawl',
    tagline: 'Past the old city line. Never lit, not even before the Dark.',
    style: { minHeight: 6, maxHeight: 60, density: 0.6, width: 0.8, edge: '#2A2A22', windows: ['#5A4A2A', '#3B5566', '#5B2A44', '#2F6B5E'], water: false, monument: false, seed: 59 },
  },
];

export function districtOf(levelId: string): District {
  return DISTRICTS.find((d) => levelId.startsWith(`${d.id}-`)) ?? DISTRICTS[0]!;
}

/** Indexes (in the global level list) of a district's levels. */
export function levelsOf(levels: readonly LoadedLevel[], district: District): number[] {
  return levels.flatMap((l, i) => (l.def.id.startsWith(`${district.id}-`) ? [i] : []));
}
