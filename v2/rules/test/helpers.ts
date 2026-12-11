import { Battle } from '../src/battle';
import { ScriptedDice, SeededDice, type Dice } from '../src/dice';
import type { CombatantTemplate, Position } from '../src/types';
import { scores } from '../src/abilities';

export function dummy(id: string, team: 'heroes' | 'enemies', over: Partial<CombatantTemplate> = {}): CombatantTemplate {
  return {
    id,
    name: id,
    team,
    kind: team === 'heroes' ? 'hero' : 'monster',
    level: 1,
    abilities: scores(10, 10, 10, 10, 10, 10),
    proficiency: 2,
    saveProficiencies: [],
    ac: 10,
    maxHp: 20,
    speed: 30,
    actions: [
      { id: 'club', name: 'Club', kind: 'attack', cost: 'action', range: 5, melee: true, attackBonus: 4, damage: { dice: '1d6+2', type: 'bludgeoning' } },
      { id: 'bow', name: 'Bow', kind: 'attack', cost: 'action', range: 80, longRange: 320, melee: false, attackBonus: 4, damage: { dice: '1d6', type: 'piercing' } },
    ],
    ...over,
  };
}

/** Build a battle whose initiative order follows the list order (scripted d20s). */
export function battleOf(list: { t: CombatantTemplate; pos: Position }[], dice: Dice | number[] = [], width = 8, height = 8): Battle {
  const init = list.map((_, i) => Math.max(1, 20 - i * 6));
  const d = Array.isArray(dice) ? new ScriptedDice([...init, ...dice]) : dice;
  const b = new Battle({ width, height, combatants: list.map((x) => ({ template: x.t, pos: x.pos })), dice: d });
  b.start();
  return b;
}

export const seeded = (n: number) => new SeededDice(n);
