/**
 * Cosmetic looks sold in the Workshop: floor themes and rail styles. Pieces
 * keep their colours and marks in every look, and yellow stays for actions.
 */

import { palette } from './palette';

export interface FloorTheme {
  tile: string;
  tileEdge: string;
  rack: string;
  rackEdge: string;
  rackSlot: string;
  /** The floor's surroundings (CSS background of the build floor). */
  ground: string;
}

export const FLOOR_THEMES: Record<string, FloorTheme> = {
  standard: { tile: palette.tile, tileEdge: palette.tileEdge, rack: '#0A0F14', rackEdge: '#1F2E39', rackSlot: '#16222B', ground: palette.background },
  'floor-blueprint': { tile: '#0C1C2C', tileEdge: '#1F4A70', rack: '#08131F', rackEdge: '#1B3A57', rackSlot: '#12283D', ground: '#07111B' },
  'floor-rust': { tile: '#1A1310', tileEdge: '#4A2F23', rack: '#100B09', rackEdge: '#3A2519', rackSlot: '#24180F', ground: '#0C0807' },
  'floor-chrome': { tile: '#171C21', tileEdge: '#56636D', rack: '#0D1115', rackEdge: '#3E4A53', rackSlot: '#232B32', ground: '#0A0C0F' },
  'floor-market': { tile: '#170F1A', tileEdge: '#4C2449', rack: '#0E0910', rackEdge: '#3A1C38', rackSlot: '#221425', ground: '#0B070D' },
};

export type RailMode = 'standard' | 'neon' | 'cable' | 'belt';

export const RAIL_STYLES: Record<string, RailMode> = {
  standard: 'standard',
  'rail-neon': 'neon',
  'rail-cable': 'cable',
  'rail-belt': 'belt',
};

export function floorTheme(id: string): FloorTheme {
  return FLOOR_THEMES[id] ?? FLOOR_THEMES['standard']!;
}

export function railMode(id: string): RailMode {
  return RAIL_STYLES[id] ?? 'standard';
}
