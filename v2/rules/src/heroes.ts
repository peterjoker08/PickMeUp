import { ABILITIES, abilityModifier, proficiencyBonus, type Ability, type AbilityScores } from './abilities';
import { CLASSES, FULL_CASTER_SLOTS, type ClassId } from './data/classes';
import { WEAPONS } from './data/weapons';
import type { ActionDef, CombatantTemplate, Team } from './types';

/**
 * Star rarity from the novel's gacha. Rarity sets the starting ability scores
 * and the level cap: a 1-star is an ordinary person, a 7-star a legend.
 * Promotion raises both.
 */
export type Rarity = 1 | 2 | 3 | 4 | 5 | 6 | 7;

/** Score arrays by rarity, highest first. 3-star is the SRD standard array. */
export const RARITY_SCORES: Record<Rarity, number[]> = {
  1: [12, 11, 10, 10, 9, 8],
  2: [13, 12, 11, 10, 10, 8],
  3: [15, 14, 13, 12, 10, 8],
  4: [15, 15, 14, 12, 10, 9],
  5: [16, 15, 14, 13, 12, 10],
  6: [17, 16, 15, 13, 12, 10],
  7: [18, 17, 16, 14, 13, 12],
};

export const LEVEL_CAP: Record<Rarity, number> = { 1: 4, 2: 6, 3: 8, 4: 11, 5: 14, 6: 17, 7: 20 };

/** XP needed to reach each level (SRD 5.1). Index = level. */
export const XP_FOR_LEVEL = [
  0, 0, 300, 900, 2700, 6500, 14000, 23000, 34000, 48000, 64000,
  85000, 100000, 120000, 140000, 165000, 195000, 225000, 265000, 305000, 355000,
];

/** Saved hero data. Everything else is derived, so saves stay small and rule fixes apply to old saves. */
export interface Hero {
  id: string;
  name: string;
  classId: ClassId;
  rarity: Rarity;
  /** 0..10 from the gacha roll. High talent boosts the main ability; very low talent makes a hero panicky. */
  talent: number;
  level: number;
  xp: number;
}

export function createHero(input: { id: string; name: string; classId: ClassId; rarity: Rarity; talent: number; level?: number }): Hero {
  const level = input.level ?? 1;
  if (!CLASSES[input.classId]) throw new Error(`Unknown class ${input.classId}`);
  if (input.rarity < 1 || input.rarity > 7) throw new Error(`Rarity must be 1..7`);
  if (input.talent < 0 || input.talent > 10) throw new Error(`Talent must be 0..10`);
  if (level < 1 || level > LEVEL_CAP[input.rarity]) {
    throw new Error(`Level ${level} is above the ${input.rarity}-star cap of ${LEVEL_CAP[input.rarity]}`);
  }
  return { id: input.id, name: input.name, classId: input.classId, rarity: input.rarity, talent: input.talent, level, xp: XP_FOR_LEVEL[level] ?? 0 };
}

export function canLevelUp(hero: Hero): boolean {
  return hero.level < LEVEL_CAP[hero.rarity] && hero.xp >= (XP_FOR_LEVEL[hero.level + 1] ?? Infinity);
}

/** Adds XP. Levels are applied by levelUp so the UI can show each one. */
export function gainXp(hero: Hero, xp: number): Hero {
  return { ...hero, xp: hero.xp + Math.max(0, Math.floor(xp)) };
}

export function levelUp(hero: Hero): Hero {
  if (hero.level >= LEVEL_CAP[hero.rarity]) throw new Error(`${hero.name} is at the ${hero.rarity}-star level cap; promote first`);
  if (!canLevelUp(hero)) throw new Error(`${hero.name} needs more XP`);
  return { ...hero, level: hero.level + 1 };
}

/** Promotion: one more star, a higher cap and better base scores. */
export function promote(hero: Hero): Hero {
  if (hero.rarity >= 7) throw new Error(`${hero.name} is already 7-star`);
  return { ...hero, rarity: (hero.rarity + 1) as Rarity };
}

export function isPanicky(hero: Hero): boolean {
  return hero.talent <= 2;
}

/** Ability scores from rarity, class priority, talent and ability score improvements. */
export function heroAbilities(hero: Hero): AbilityScores {
  const cls = CLASSES[hero.classId];
  const arr = RARITY_SCORES[hero.rarity];
  const out = {} as AbilityScores;
  cls.priority.forEach((ab, i) => {
    out[ab] = arr[i] ?? 8;
  });
  // Talent: 7+ gives +1 to the main ability, 10 gives +2.
  const main = cls.priority[0]!;
  if (hero.talent >= 10) out[main] += 2;
  else if (hero.talent >= 7) out[main] += 1;
  // Ability score improvements: +2 to the highest-priority ability below 20.
  const asis = cls.asiLevels.filter((l) => l <= hero.level).length;
  for (let i = 0; i < asis; i++) {
    let points = 2;
    for (const ab of cls.priority) {
      while (points > 0 && out[ab] < 20) {
        out[ab] += 1;
        points -= 1;
      }
      if (points === 0) break;
    }
  }
  for (const ab of ABILITIES) out[ab] = Math.min(out[ab], 20);
  return out;
}

export function heroMaxHp(hero: Hero): number {
  const cls = CLASSES[hero.classId];
  const con = abilityModifier(heroAbilities(hero).con);
  const perLevel = cls.hitDie / 2 + 1;
  return Math.max(1, cls.hitDie + con + (hero.level - 1) * (perLevel + con));
}

export function heroAC(hero: Hero): number {
  const cls = CLASSES[hero.classId];
  const dex = abilityModifier(heroAbilities(hero).dex);
  const dexBonus = cls.armor.maxDex === undefined ? dex : Math.min(dex, cls.armor.maxDex);
  return cls.armor.base + dexBonus + (cls.armor.shield ? 2 : 0);
}

function weaponAction(id: string, ab: AbilityScores, prof: number, attacks: number, cost: 'action' = 'action'): ActionDef {
  const w = WEAPONS[id];
  if (!w) throw new Error(`Unknown weapon ${id}`);
  const str = abilityModifier(ab.str);
  const dex = abilityModifier(ab.dex);
  const mod = w.ranged ? dex : w.finesse ? Math.max(str, dex) : str;
  const bonus = mod === 0 ? '' : mod > 0 ? `+${mod}` : `${mod}`;
  return {
    id: w.id,
    name: w.name,
    kind: 'attack',
    cost,
    range: w.ranged ? w.range! : 5,
    longRange: w.longRange,
    melee: !w.ranged,
    attackBonus: prof + mod,
    damage: { dice: `${w.damage}${bonus}`, type: w.type },
    attacks,
    sneakEligible: !!(w.finesse || w.ranged),
  };
}

const COMMON_ACTIONS: ActionDef[] = [
  { id: 'dash', name: 'Dash', kind: 'special', special: 'dash', cost: 'action', range: 0 },
  { id: 'dodge', name: 'Dodge', kind: 'special', special: 'dodge', cost: 'action', range: 0 },
  { id: 'disengage', name: 'Disengage', kind: 'special', special: 'disengage', cost: 'action', range: 0 },
];

export function heroActions(hero: Hero): ActionDef[] {
  const cls = CLASSES[hero.classId];
  const ab = heroAbilities(hero);
  const prof = proficiencyBonus(hero.level);
  const L = hero.level;
  const actions: ActionDef[] = [];
  const castMod = cls.spellcasting ? abilityModifier(ab[cls.spellcasting]) : 0;
  const spellAttack = prof + castMod;
  const spellDC = 8 + prof + castMod;
  const cantripDice = L >= 17 ? 4 : L >= 11 ? 3 : L >= 5 ? 2 : 1;

  switch (hero.classId) {
    case 'fighter':
      actions.push(weaponAction('longsword', ab, prof, L >= 5 ? 2 : 1));
      actions.push({ id: 'secondWind', name: 'Second Wind', kind: 'heal', cost: 'bonus', range: 0, heal: `1d10+${L}`, selfOnly: true, usesPerRest: 1 });
      if (L >= 2) actions.push({ id: 'actionSurge', name: 'Action Surge', kind: 'special', special: 'actionSurge', cost: 'free', range: 0, usesPerRest: 1 });
      break;
    case 'rogue':
      actions.push(weaponAction('shortsword', ab, prof, 1));
      actions.push(weaponAction('shortbow', ab, prof, 1));
      if (L >= 2) {
        actions.push({ id: 'cunningDash', name: 'Cunning Action: Dash', kind: 'special', special: 'dash', cost: 'bonus', range: 0 });
        actions.push({ id: 'cunningDisengage', name: 'Cunning Action: Disengage', kind: 'special', special: 'disengage', cost: 'bonus', range: 0 });
      }
      break;
    case 'wizard':
      actions.push(weaponAction('quarterstaff', ab, prof, 1));
      actions.push({ id: 'fireBolt', name: 'Fire Bolt', kind: 'attack', cost: 'action', range: 120, melee: false, spell: true, attackBonus: spellAttack, damage: { dice: `${cantripDice}d10`, type: 'fire' } });
      actions.push({ id: 'magicMissile', name: 'Magic Missile', kind: 'autoHit', cost: 'action', range: 120, spell: true, slotLevel: 1, darts: 3, damage: { dice: '1d4+1', type: 'force' } });
      if (L >= 3) actions.push({ id: 'scorchingRay', name: 'Scorching Ray', kind: 'attack', cost: 'action', range: 120, melee: false, spell: true, slotLevel: 2, attacks: 3, attackBonus: spellAttack, damage: { dice: '2d6', type: 'fire' } });
      if (L >= 5) actions.push({ id: 'fireball', name: 'Fireball', kind: 'save', cost: 'action', range: 150, radius: 20, spell: true, slotLevel: 3, save: { ability: 'dex', dc: spellDC, halfOnSuccess: true }, damage: { dice: '8d6', type: 'fire' } });
      break;
    case 'cleric':
      actions.push(weaponAction('mace', ab, prof, 1));
      actions.push({ id: 'sacredFlame', name: 'Sacred Flame', kind: 'save', cost: 'action', range: 60, spell: true, save: { ability: 'dex', dc: spellDC, halfOnSuccess: false }, damage: { dice: `${cantripDice}d8`, type: 'radiant' } });
      actions.push({ id: 'guidingBolt', name: 'Guiding Bolt', kind: 'attack', cost: 'action', range: 120, melee: false, spell: true, slotLevel: 1, attackBonus: spellAttack, damage: { dice: '4d6', type: 'radiant' } });
      actions.push({ id: 'cureWounds', name: 'Cure Wounds', kind: 'heal', cost: 'action', range: 5, spell: true, slotLevel: 1, heal: `1d8+${castMod}` });
      actions.push({ id: 'healingWord', name: 'Healing Word', kind: 'heal', cost: 'bonus', range: 60, spell: true, slotLevel: 1, heal: `1d4+${castMod}` });
      actions.push({ id: 'bless', name: 'Bless', kind: 'buff', cost: 'action', range: 30, spell: true, slotLevel: 1, targets: 3, condition: { type: 'blessed', rounds: 10 } });
      break;
  }
  return [...actions, ...COMMON_ACTIONS];
}

export function heroSpellSlots(hero: Hero): number[] | undefined {
  if (!CLASSES[hero.classId].spellcasting) return undefined;
  return [...(FULL_CASTER_SLOTS[hero.level] ?? [])];
}

/** Turn a saved hero into what the combat engine needs. */
export function heroToCombatant(hero: Hero, team: Team = 'heroes'): CombatantTemplate {
  const cls = CLASSES[hero.classId];
  const abilities = heroAbilities(hero);
  return {
    id: hero.id,
    name: hero.name,
    team,
    kind: 'hero',
    level: hero.level,
    abilities,
    proficiency: proficiencyBonus(hero.level),
    saveProficiencies: [...cls.saves] as Ability[],
    ac: heroAC(hero),
    maxHp: heroMaxHp(hero),
    speed: 30,
    actions: heroActions(hero),
    sneakAttackDice: hero.classId === 'rogue' ? Math.ceil(hero.level / 2) : undefined,
    spellSlots: heroSpellSlots(hero),
    panicky: isPanicky(hero),
  };
}
