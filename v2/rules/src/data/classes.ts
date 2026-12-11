import type { Ability } from '../abilities';

/**
 * The four starter classes, built from SRD 5.1 rules (CC-BY-4.0).
 * Features are implemented up to level 5; HP, proficiency and ability score
 * increases work to level 20.
 */
export type ClassId = 'fighter' | 'rogue' | 'wizard' | 'cleric';

export interface ClassDef {
  id: ClassId;
  name: string;
  hitDie: number;
  /** Ability scores in priority order; the best rolled score goes first. */
  priority: Ability[];
  saves: Ability[];
  /** Armour: base AC, max Dex bonus (undefined = no cap), shield. */
  armor: { base: number; maxDex?: number; shield: boolean };
  weapons: string[];
  spellcasting?: Ability;
  /** Levels that grant an Ability Score Improvement. */
  asiLevels: number[];
}

export const CLASSES: Record<ClassId, ClassDef> = {
  fighter: {
    id: 'fighter',
    name: 'Fighter',
    hitDie: 10,
    priority: ['str', 'con', 'dex', 'wis', 'cha', 'int'],
    saves: ['str', 'con'],
    armor: { base: 16, maxDex: 0, shield: true }, // chain mail + shield
    weapons: ['longsword'],
    asiLevels: [4, 6, 8, 12, 14, 16, 19],
  },
  rogue: {
    id: 'rogue',
    name: 'Rogue',
    hitDie: 8,
    priority: ['dex', 'con', 'wis', 'int', 'cha', 'str'],
    saves: ['dex', 'int'],
    armor: { base: 11, shield: false }, // leather
    weapons: ['shortsword', 'shortbow'],
    asiLevels: [4, 8, 10, 12, 16, 19],
  },
  wizard: {
    id: 'wizard',
    name: 'Wizard',
    hitDie: 6,
    priority: ['int', 'dex', 'con', 'wis', 'cha', 'str'],
    saves: ['int', 'wis'],
    armor: { base: 10, shield: false },
    weapons: ['quarterstaff'],
    spellcasting: 'int',
    asiLevels: [4, 8, 12, 16, 19],
  },
  cleric: {
    id: 'cleric',
    name: 'Cleric',
    hitDie: 8,
    priority: ['wis', 'con', 'str', 'dex', 'cha', 'int'],
    saves: ['wis', 'cha'],
    armor: { base: 14, maxDex: 2, shield: true }, // scale mail + shield
    weapons: ['mace'],
    spellcasting: 'wis',
    asiLevels: [4, 8, 12, 16, 19],
  },
};

/** Full-caster spell slots by character level (SRD 5.1). Index = slot level. */
export const FULL_CASTER_SLOTS: number[][] = [
  [],
  [0, 2],
  [0, 3],
  [0, 4, 2],
  [0, 4, 3],
  [0, 4, 3, 2],
  [0, 4, 3, 3],
  [0, 4, 3, 3, 1],
  [0, 4, 3, 3, 2],
  [0, 4, 3, 3, 3, 1],
  [0, 4, 3, 3, 3, 2],
  [0, 4, 3, 3, 3, 2, 1],
  [0, 4, 3, 3, 3, 2, 1],
  [0, 4, 3, 3, 3, 2, 1, 1],
  [0, 4, 3, 3, 3, 2, 1, 1],
  [0, 4, 3, 3, 3, 2, 1, 1, 1],
  [0, 4, 3, 3, 3, 2, 1, 1, 1],
  [0, 4, 3, 3, 3, 2, 1, 1, 1, 1],
  [0, 4, 3, 3, 3, 3, 1, 1, 1, 1],
  [0, 4, 3, 3, 3, 3, 2, 1, 1, 1],
  [0, 4, 3, 3, 3, 3, 2, 2, 1, 1],
];
