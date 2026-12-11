import { describe, expect, it } from 'vitest';
import { simulate } from '../src/ai';
import { Battle } from '../src/battle';
import { MONSTERS, monsterToCombatant } from '../src/data/monsters';
import { SeededDice } from '../src/dice';
import { rateEncounter } from '../src/encounters';
import { createHero, heroToCombatant, type Rarity } from '../src/heroes';
import type { ClassId } from '../src/data/classes';

function party(level: number, rarity: Rarity) {
  const classes: ClassId[] = ['fighter', 'rogue', 'wizard', 'cleric'];
  return classes.map((c, i) => ({
    template: heroToCombatant(createHero({ id: `h${i}`, name: c, classId: c, rarity, talent: 5, level })),
    pos: { x: i * 2, y: 9 },
  }));
}

function fight(seed: number, level: number, rarity: Rarity, monsters: string[]) {
  const enemies = monsters.map((m, i) => ({ template: monsterToCombatant(m, `m${i}`), pos: { x: 1 + i * 2, y: 1 } }));
  const b = new Battle({ width: 10, height: 10, combatants: [...party(level, rarity), ...enemies], dice: new SeededDice(seed) });
  return { b, result: simulate(b, 60) };
}

describe('auto mode', () => {
  it('is deterministic for the same seed', () => {
    const a = fight(123, 3, 3, ['goblin', 'goblin', 'orc']);
    const b = fight(123, 3, 3, ['goblin', 'goblin', 'orc']);
    expect(a.result).toEqual(b.result);
    expect(a.b.log).toEqual(b.b.log);
  });

  it('always finishes', () => {
    for (let s = 0; s < 40; s++) {
      const { result } = fight(s, 2, 3, ['skeleton', 'zombie', 'wolf']);
      expect(result.winner).not.toBeNull();
    }
  });

  it('a level 5 party beats a band of goblins almost every time', () => {
    let wins = 0;
    for (let s = 0; s < 100; s++) if (fight(s, 5, 3, ['goblin', 'goblin', 'goblin', 'goblin']).result.winner === 'heroes') wins++;
    expect(wins).toBeGreaterThanOrEqual(95);
  });

  it('a level 1 party of 1-stars usually loses to an owlbear', () => {
    let losses = 0;
    for (let s = 0; s < 100; s++) if (fight(s, 1, 1, ['owlbear']).result.winner === 'enemies') losses++;
    expect(losses).toBeGreaterThanOrEqual(70);
  });

  it('casters use their spells and healers heal', () => {
    let fireballs = 0;
    let heals = 0;
    for (let s = 0; s < 20; s++) {
      const { b } = fight(s, 5, 4, ['orc', 'orc', 'gnoll', 'hobgoblin', 'bugbear']);
      fireballs += b.log.filter((e) => e.type === 'spellSlot' && e.id === 'h2' && e.level >= 3).length;
      heals += b.log.filter((e) => e.type === 'heal' && e.source === 'h3').length;
    }
    expect(fireballs).toBeGreaterThan(0);
    expect(heals).toBeGreaterThan(0);
  });
});

describe('monster data', () => {
  it('has 20 valid starter monsters', () => {
    const all = Object.values(MONSTERS);
    expect(all).toHaveLength(20);
    for (const m of all) {
      expect(m.hp).toBeGreaterThan(0);
      expect(m.ac).toBeGreaterThan(0);
      expect(m.actions.length).toBeGreaterThan(0);
      const c = monsterToCombatant(m.id, 'x');
      expect(c.team).toBe('enemies');
    }
  });

  it('rates encounters with SRD XP thresholds', () => {
    expect(rateEncounter([1, 1, 1, 1], ['goblin']).difficulty).toBe('trivial');
    expect(rateEncounter([1, 1, 1, 1], ['goblin', 'goblin']).difficulty).toBe('easy');
    expect(rateEncounter([1, 1, 1, 1], ['goblin', 'goblin', 'goblin']).difficulty).toBe('hard');
    expect(rateEncounter([5, 5, 5, 5], ['owlbear']).difficulty).toBe('trivial');
    expect(rateEncounter([1, 1, 1, 1], ['owlbear']).difficulty).toBe('deadly');
  });
});
