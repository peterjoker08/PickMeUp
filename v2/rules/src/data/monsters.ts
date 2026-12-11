import { proficiencyForCR, scores, type AbilityScores } from '../abilities';
import type { ActionDef, CombatantTemplate, ConditionType, DamageType, Team, Trait } from '../types';

/**
 * Starter monsters from the SRD 5.1 (CC-BY-4.0). Stat blocks are simplified:
 * every creature fills one 5-foot tile, and reactions, legendary actions and
 * some special traits are left out for now.
 */
export interface MonsterDef {
  id: string;
  name: string;
  cr: number;
  xp: number;
  ac: number;
  hp: number;
  speed: number;
  abilities: AbilityScores;
  saveProficiencies?: (keyof AbilityScores)[];
  actions: ActionDef[];
  resistances?: DamageType[];
  vulnerabilities?: DamageType[];
  immunities?: DamageType[];
  conditionImmunities?: ConditionType[];
  traits?: Trait[];
}

const melee = (id: string, name: string, bonus: number, dice: string, type: DamageType, extra: Partial<ActionDef> = {}): ActionDef =>
  ({ id, name, kind: 'attack', cost: 'action', range: 5, melee: true, attackBonus: bonus, damage: { dice, type }, ...extra }) as ActionDef;

const ranged = (id: string, name: string, bonus: number, dice: string, type: DamageType, range: number, longRange: number): ActionDef => ({
  id, name, kind: 'attack', cost: 'action', range, longRange, melee: false, attackBonus: bonus, damage: { dice, type },
});

export const MONSTERS: Record<string, MonsterDef> = {
  giantRat: { id: 'giantRat', name: 'Giant Rat', cr: 0.125, xp: 25, ac: 12, hp: 7, speed: 30, abilities: scores(7, 15, 11, 2, 10, 4), traits: ['packTactics', 'darkvision'],
    actions: [melee('bite', 'Bite', 4, '1d4+2', 'piercing')] },
  kobold: { id: 'kobold', name: 'Kobold', cr: 0.125, xp: 25, ac: 12, hp: 5, speed: 30, abilities: scores(7, 15, 9, 8, 7, 8), traits: ['packTactics', 'darkvision'],
    actions: [melee('dagger', 'Dagger', 4, '1d4+2', 'piercing'), ranged('sling', 'Sling', 4, '1d4+2', 'bludgeoning', 30, 120)] },
  bandit: { id: 'bandit', name: 'Bandit', cr: 0.125, xp: 25, ac: 12, hp: 11, speed: 30, abilities: scores(11, 12, 12, 10, 10, 10),
    actions: [melee('scimitar', 'Scimitar', 3, '1d6+1', 'slashing'), ranged('lightCrossbow', 'Light Crossbow', 3, '1d8+1', 'piercing', 80, 320)] },
  cultist: { id: 'cultist', name: 'Cultist', cr: 0.125, xp: 25, ac: 12, hp: 9, speed: 30, abilities: scores(11, 12, 10, 10, 11, 10),
    actions: [melee('scimitar', 'Scimitar', 3, '1d6+1', 'slashing')] },
  goblin: { id: 'goblin', name: 'Goblin', cr: 0.25, xp: 50, ac: 15, hp: 7, speed: 30, abilities: scores(8, 14, 10, 10, 8, 8), traits: ['darkvision'],
    actions: [melee('scimitar', 'Scimitar', 4, '1d6+2', 'slashing'), ranged('shortbow', 'Shortbow', 4, '1d6+2', 'piercing', 80, 320)] },
  skeleton: { id: 'skeleton', name: 'Skeleton', cr: 0.25, xp: 50, ac: 13, hp: 13, speed: 30, abilities: scores(10, 14, 15, 6, 8, 5), traits: ['undead', 'darkvision'],
    vulnerabilities: ['bludgeoning'], immunities: ['poison'], conditionImmunities: ['poisoned'],
    actions: [melee('shortsword', 'Shortsword', 4, '1d6+2', 'piercing'), ranged('shortbow', 'Shortbow', 4, '1d6+2', 'piercing', 80, 320)] },
  zombie: { id: 'zombie', name: 'Zombie', cr: 0.25, xp: 50, ac: 8, hp: 22, speed: 20, abilities: scores(13, 6, 16, 3, 6, 5), traits: ['undead', 'darkvision'],
    saveProficiencies: ['wis'], immunities: ['poison'], conditionImmunities: ['poisoned'],
    actions: [melee('slam', 'Slam', 3, '1d6+1', 'bludgeoning')] },
  wolf: { id: 'wolf', name: 'Wolf', cr: 0.25, xp: 50, ac: 13, hp: 11, speed: 40, abilities: scores(12, 15, 12, 3, 12, 6), traits: ['packTactics'],
    actions: [melee('bite', 'Bite', 4, '2d4+2', 'piercing', { onHit: { condition: { type: 'prone' }, save: { ability: 'str', dc: 11 } } })] },
  orc: { id: 'orc', name: 'Orc', cr: 0.5, xp: 100, ac: 13, hp: 15, speed: 30, abilities: scores(16, 12, 16, 7, 11, 10), traits: ['darkvision'],
    actions: [melee('greataxe', 'Greataxe', 5, '1d12+3', 'slashing'), ranged('javelin', 'Javelin', 5, '1d6+3', 'piercing', 30, 120)] },
  hobgoblin: { id: 'hobgoblin', name: 'Hobgoblin', cr: 0.5, xp: 100, ac: 18, hp: 11, speed: 30, abilities: scores(13, 12, 12, 10, 10, 9), traits: ['darkvision'],
    actions: [melee('longsword', 'Longsword', 3, '1d8+1', 'slashing'), ranged('longbow', 'Longbow', 3, '1d8+1', 'piercing', 150, 600)] },
  gnoll: { id: 'gnoll', name: 'Gnoll', cr: 0.5, xp: 100, ac: 15, hp: 22, speed: 30, abilities: scores(14, 12, 11, 6, 10, 7), traits: ['darkvision'],
    actions: [melee('spear', 'Spear', 4, '1d6+2', 'piercing'), ranged('longbow', 'Longbow', 3, '1d8+1', 'piercing', 150, 600)] },
  thug: { id: 'thug', name: 'Thug', cr: 0.5, xp: 100, ac: 11, hp: 32, speed: 30, abilities: scores(15, 11, 14, 10, 10, 11), traits: ['packTactics'],
    actions: [melee('mace', 'Mace (x2)', 4, '1d6+2', 'bludgeoning', { attacks: 2 }), ranged('heavyCrossbow', 'Heavy Crossbow', 2, '1d10', 'piercing', 100, 400)] },
  bugbear: { id: 'bugbear', name: 'Bugbear', cr: 1, xp: 200, ac: 16, hp: 27, speed: 30, abilities: scores(15, 14, 13, 8, 11, 9), traits: ['darkvision'],
    actions: [melee('morningstar', 'Morningstar', 4, '2d8+2', 'piercing'), ranged('javelin', 'Javelin', 4, '2d6+2', 'piercing', 30, 120)] },
  ghoul: { id: 'ghoul', name: 'Ghoul', cr: 1, xp: 200, ac: 12, hp: 22, speed: 30, abilities: scores(13, 15, 10, 7, 10, 6), traits: ['undead', 'darkvision'],
    immunities: ['poison'], conditionImmunities: ['poisoned'],
    actions: [melee('claws', 'Claws', 4, '2d4+2', 'slashing', { onHit: { condition: { type: 'paralyzed', rounds: 10, saveEnds: { ability: 'con', dc: 10 } }, save: { ability: 'con', dc: 10 } } })] },
  giantSpider: { id: 'giantSpider', name: 'Giant Spider', cr: 1, xp: 200, ac: 14, hp: 26, speed: 30, abilities: scores(14, 16, 12, 2, 11, 4), traits: ['darkvision'],
    actions: [melee('bite', 'Bite', 5, '1d8+3', 'piercing', { onHit: { damage: { dice: '2d8', type: 'poison' }, save: { ability: 'con', dc: 11, halfOnSuccess: true } } })] },
  direWolf: { id: 'direWolf', name: 'Dire Wolf', cr: 1, xp: 200, ac: 14, hp: 37, speed: 50, abilities: scores(17, 15, 15, 3, 12, 7), traits: ['packTactics'],
    actions: [melee('bite', 'Bite', 5, '2d6+3', 'piercing', { onHit: { condition: { type: 'prone' }, save: { ability: 'str', dc: 13 } } })] },
  banditCaptain: { id: 'banditCaptain', name: 'Bandit Captain', cr: 2, xp: 450, ac: 15, hp: 65, speed: 30, abilities: scores(15, 16, 14, 14, 11, 14),
    saveProficiencies: ['str', 'dex', 'wis'],
    actions: [melee('multiattack', 'Scimitar, Scimitar, Dagger', 5, '1d6+3', 'slashing', { attacks: 3, damageSequence: [{ dice: '1d6+3', type: 'slashing' }, { dice: '1d6+3', type: 'slashing' }, { dice: '1d4+3', type: 'piercing' }] }), ranged('dagger', 'Thrown Dagger', 5, '1d4+3', 'piercing', 20, 60)] },
  ogre: { id: 'ogre', name: 'Ogre', cr: 2, xp: 450, ac: 11, hp: 59, speed: 40, abilities: scores(19, 8, 16, 5, 7, 7), traits: ['darkvision'],
    actions: [melee('greatclub', 'Greatclub', 6, '2d8+4', 'bludgeoning'), ranged('javelin', 'Javelin', 6, '2d6+4', 'piercing', 30, 120)] },
  owlbear: { id: 'owlbear', name: 'Owlbear', cr: 3, xp: 700, ac: 13, hp: 59, speed: 40, abilities: scores(20, 12, 17, 3, 12, 7), traits: ['darkvision'],
    actions: [melee('multiattack', 'Beak and Claws', 7, '1d10+5', 'piercing', { attacks: 2, damageSequence: [{ dice: '1d10+5', type: 'piercing' }, { dice: '2d8+5', type: 'slashing' }] })] },
  minotaur: { id: 'minotaur', name: 'Minotaur', cr: 3, xp: 700, ac: 14, hp: 76, speed: 40, abilities: scores(18, 11, 16, 6, 16, 9), traits: ['darkvision'],
    actions: [melee('greataxe', 'Greataxe', 6, '2d12+4', 'slashing'), melee('gore', 'Gore', 6, '2d8+4', 'piercing')] },
};

export function monsterToCombatant(monsterId: string, id: string, team: Team = 'enemies', nameSuffix = ''): CombatantTemplate {
  const m = MONSTERS[monsterId];
  if (!m) throw new Error(`Unknown monster ${monsterId}`);
  return {
    id,
    name: nameSuffix ? `${m.name} ${nameSuffix}` : m.name,
    team,
    kind: 'monster',
    level: Math.max(1, Math.round(m.cr)),
    abilities: { ...m.abilities },
    proficiency: proficiencyForCR(m.cr),
    saveProficiencies: [...(m.saveProficiencies ?? [])],
    ac: m.ac,
    maxHp: m.hp,
    speed: m.speed,
    actions: m.actions.map((a) => ({ ...a })),
    resistances: m.resistances,
    vulnerabilities: m.vulnerabilities,
    immunities: m.immunities,
    conditionImmunities: m.conditionImmunities,
    traits: m.traits,
  };
}
