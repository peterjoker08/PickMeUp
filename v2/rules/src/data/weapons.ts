import type { DamageType } from '../types';

/** SRD 5.1 weapons used by the starter classes. Range in feet. */
export interface WeaponDef {
  id: string;
  name: string;
  damage: string;
  type: DamageType;
  finesse?: boolean;
  ranged?: boolean;
  range?: number;
  longRange?: number;
  category: 'simple' | 'martial';
}

export const WEAPONS: Record<string, WeaponDef> = {
  dagger: { id: 'dagger', name: 'Dagger', damage: '1d4', type: 'piercing', finesse: true, category: 'simple' },
  mace: { id: 'mace', name: 'Mace', damage: '1d6', type: 'bludgeoning', category: 'simple' },
  quarterstaff: { id: 'quarterstaff', name: 'Quarterstaff', damage: '1d6', type: 'bludgeoning', category: 'simple' },
  shortsword: { id: 'shortsword', name: 'Shortsword', damage: '1d6', type: 'piercing', finesse: true, category: 'martial' },
  longsword: { id: 'longsword', name: 'Longsword', damage: '1d8', type: 'slashing', category: 'martial' },
  greataxe: { id: 'greataxe', name: 'Greataxe', damage: '1d12', type: 'slashing', category: 'martial' },
  shortbow: { id: 'shortbow', name: 'Shortbow', damage: '1d6', type: 'piercing', ranged: true, range: 80, longRange: 320, category: 'simple' },
  longbow: { id: 'longbow', name: 'Longbow', damage: '1d8', type: 'piercing', ranged: true, range: 150, longRange: 600, category: 'martial' },
};
