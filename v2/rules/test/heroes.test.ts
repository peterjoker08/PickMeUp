import { describe, expect, it } from 'vitest';
import { abilityModifier, proficiencyBonus } from '../src/abilities';
import {
  canLevelUp, createHero, gainXp, heroAbilities, heroAC, heroMaxHp, heroSpellSlots, heroToCombatant, LEVEL_CAP, levelUp, promote, XP_FOR_LEVEL,
} from '../src/heroes';

describe('abilities', () => {
  it('uses SRD modifiers and proficiency', () => {
    expect([1, 8, 9, 10, 11, 12, 15, 20, 30].map(abilityModifier)).toEqual([-5, -1, -1, 0, 0, 1, 2, 5, 10]);
    expect([1, 4, 5, 8, 9, 13, 17, 20].map(proficiencyBonus)).toEqual([2, 2, 3, 3, 4, 5, 6, 6]);
  });
});

describe('heroes and rarity', () => {
  const han = createHero({ id: 'han', name: 'Han', classId: 'rogue', rarity: 1, talent: 5 });

  it('a 1-star is an ordinary person', () => {
    const ab = heroAbilities(han);
    expect(ab.dex).toBe(12);
    expect(Math.max(...Object.values(ab))).toBe(12);
    expect(LEVEL_CAP[1]).toBe(4);
  });

  it('a 3-star uses the SRD standard array', () => {
    const h = createHero({ id: 'x', name: 'X', classId: 'fighter', rarity: 3, talent: 5 });
    expect(Object.values(heroAbilities(h)).sort((a, b) => b - a)).toEqual([15, 14, 13, 12, 10, 8]);
    expect(heroAbilities(h).str).toBe(15);
  });

  it('talent raises the main ability', () => {
    const t7 = createHero({ id: 'a', name: 'A', classId: 'wizard', rarity: 3, talent: 7 });
    const t10 = createHero({ id: 'b', name: 'B', classId: 'wizard', rarity: 3, talent: 10 });
    expect(heroAbilities(t7).int).toBe(16);
    expect(heroAbilities(t10).int).toBe(17);
  });

  it('applies ability score improvements at level 4 without passing 20', () => {
    const h = createHero({ id: 'c', name: 'C', classId: 'fighter', rarity: 7, talent: 10, level: 4 });
    expect(heroAbilities(h).str).toBe(20);
    expect(heroAbilities(h).con).toBe(19); // 17 + the 2 points str couldn't take
  });

  it('refuses levels above the rarity cap', () => {
    expect(() => createHero({ id: 'd', name: 'D', classId: 'cleric', rarity: 1, talent: 5, level: 5 })).toThrow(/cap/);
  });

  it('levels with XP and stops at the cap until promoted', () => {
    let h = createHero({ id: 'e', name: 'E', classId: 'fighter', rarity: 1, talent: 5 });
    h = gainXp(h, XP_FOR_LEVEL[5]!);
    for (let i = 0; i < 3; i++) h = levelUp(h);
    expect(h.level).toBe(4);
    expect(canLevelUp(h)).toBe(false);
    expect(() => levelUp(h)).toThrow(/promote/);
    h = promote(h);
    expect(h.rarity).toBe(2);
    expect(levelUp(h).level).toBe(5);
  });

  it('promotion improves scores', () => {
    const before = heroAbilities(han).dex;
    expect(heroAbilities(promote(han)).dex).toBeGreaterThan(before);
    let h = han;
    for (let i = 0; i < 6; i++) h = promote(h);
    expect(h.rarity).toBe(7);
    expect(() => promote(h)).toThrow();
  });

  it('computes HP and AC from class', () => {
    const f = createHero({ id: 'f', name: 'F', classId: 'fighter', rarity: 3, talent: 5 });
    // d10 + Con(14 -> +2)
    expect(heroMaxHp(f)).toBe(12);
    // chain mail 16 + shield 2
    expect(heroAC(f)).toBe(18);
    const f3 = createHero({ id: 'f3', name: 'F', classId: 'fighter', rarity: 3, talent: 5, level: 3 });
    expect(heroMaxHp(f3)).toBe(12 + 2 * (6 + 2));
    const r = createHero({ id: 'r', name: 'R', classId: 'rogue', rarity: 3, talent: 5 });
    expect(heroAC(r)).toBe(11 + 2);
  });

  it('gives casters SRD spell slots', () => {
    const w = createHero({ id: 'w', name: 'W', classId: 'wizard', rarity: 3, talent: 5, level: 5 });
    expect(heroSpellSlots(w)).toEqual([0, 4, 3, 2]);
    expect(heroSpellSlots(createHero({ id: 'z', name: 'Z', classId: 'fighter', rarity: 3, talent: 5 }))).toBeUndefined();
  });

  it('unlocks class features by level', () => {
    const ids = (cls: 'fighter' | 'rogue' | 'wizard' | 'cleric', level: number) =>
      heroToCombatant(createHero({ id: 'q', name: 'Q', classId: cls, rarity: 5, talent: 5, level })).actions.map((a) => a.id);
    expect(ids('fighter', 1)).not.toContain('actionSurge');
    expect(ids('fighter', 2)).toContain('actionSurge');
    expect(ids('rogue', 2)).toContain('cunningDash');
    expect(ids('wizard', 3)).toContain('scorchingRay');
    expect(ids('wizard', 5)).toContain('fireball');
    expect(ids('cleric', 1)).toEqual(expect.arrayContaining(['sacredFlame', 'cureWounds', 'healingWord', 'bless']));
    const f5 = heroToCombatant(createHero({ id: 'q', name: 'Q', classId: 'fighter', rarity: 5, talent: 5, level: 5 }));
    const sword = f5.actions.find((a) => a.id === 'longsword');
    expect(sword && sword.kind === 'attack' && sword.attacks).toBe(2);
    const r5 = heroToCombatant(createHero({ id: 'q', name: 'Q', classId: 'rogue', rarity: 5, talent: 5, level: 5 }));
    expect(r5.sneakAttackDice).toBe(3);
  });

  it('marks very low talent heroes as panicky', () => {
    expect(heroToCombatant(createHero({ id: 'p', name: 'P', classId: 'rogue', rarity: 1, talent: 1 })).panicky).toBe(true);
    expect(heroToCombatant(han).panicky).toBe(false);
  });
});
