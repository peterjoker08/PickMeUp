import { describe, expect, it } from 'vitest';
import { Battle } from '../src/battle';
import { ScriptedDice } from '../src/dice';
import { monsterToCombatant } from '../src/data/monsters';
import type { ActionDef } from '../src/types';
import { battleOf, dummy } from './helpers';

const lastAttack = (b: Battle) => [...b.log].reverse().find((e) => e.type === 'attack') as Extract<Battle['log'][number], { type: 'attack' }>;

describe('attacks', () => {
  it('hits when d20 + bonus meets AC and rolls damage', () => {
    const b = battleOf([{ t: dummy('A', 'heroes'), pos: { x: 0, y: 0 } }, { t: dummy('B', 'enemies', { maxHp: 15 }), pos: { x: 1, y: 0 } }], [10, 3]);
    expect(b.act('A', 'club', 'B').ok).toBe(true);
    expect(b.get('B').hp).toBe(10);
  });

  it('a natural 1 always misses', () => {
    const b = battleOf([{ t: dummy('A', 'heroes'), pos: { x: 0, y: 0 } }, { t: dummy('B', 'enemies', { ac: 2 }), pos: { x: 1, y: 0 } }], [1]);
    b.act('A', 'club', 'B');
    expect(lastAttack(b).hit).toBe(false);
    expect(b.get('B').hp).toBe(20);
  });

  it('a natural 20 always hits and doubles the damage dice', () => {
    const b = battleOf([{ t: dummy('A', 'heroes'), pos: { x: 0, y: 0 } }, { t: dummy('B', 'enemies', { ac: 30, maxHp: 15 }), pos: { x: 1, y: 0 } }], [20, 3, 4]);
    b.act('A', 'club', 'B');
    expect(lastAttack(b).crit).toBe(true);
    expect(b.get('B').hp).toBe(15 - 9);
  });

  it('melee against a prone target has advantage', () => {
    const b = battleOf([{ t: dummy('A', 'heroes'), pos: { x: 0, y: 0 } }, { t: dummy('B', 'enemies'), pos: { x: 1, y: 0 } }], [3, 15, 2]);
    b.addCondition(b.get('B'), { type: 'prone' });
    b.act('A', 'club', 'B');
    expect(lastAttack(b).roll.mode).toBe('advantage');
    expect(b.get('B').hp).toBe(16);
  });

  it('ranged attacks with an enemy adjacent have disadvantage', () => {
    const b = battleOf([{ t: dummy('A', 'heroes'), pos: { x: 0, y: 0 } }, { t: dummy('B', 'enemies'), pos: { x: 1, y: 0 } }], [15, 3]);
    b.act('A', 'bow', 'B');
    expect(lastAttack(b).roll.mode).toBe('disadvantage');
    expect(lastAttack(b).hit).toBe(false);
  });

  it('hits on a paralyzed target from 5 feet are critical, and it fails Dex saves', () => {
    const b = battleOf([{ t: dummy('A', 'heroes'), pos: { x: 0, y: 0 } }, { t: dummy('B', 'enemies'), pos: { x: 1, y: 0 } }], [2, 12, 1, 1]);
    b.addCondition(b.get('B'), { type: 'paralyzed' });
    b.act('A', 'club', 'B');
    expect(lastAttack(b).crit).toBe(true);
    expect(b.get('B').hp).toBe(16);
    expect(b.savingThrow(b.get('B'), 'dex', 10)).toBe(false);
  });

  it('applies vulnerability (skeletons take double bludgeoning)', () => {
    const b = battleOf([{ t: dummy('A', 'heroes'), pos: { x: 0, y: 0 } }, { t: monsterToCombatant('skeleton', 'S'), pos: { x: 1, y: 0 } }], [15, 4]);
    b.act('A', 'club', 'S');
    expect(b.get('S').hp).toBe(13 - 12);
  });

  it('pack tactics gives advantage when an ally is next to the target', () => {
    const b = battleOf(
      [
        { t: monsterToCombatant('wolf', 'W1'), pos: { x: 0, y: 0 } },
        { t: dummy('H', 'heroes'), pos: { x: 1, y: 0 } },
        { t: monsterToCombatant('wolf', 'W2'), pos: { x: 2, y: 0 } },
      ],
      [4, 16, 1, 1, 15],
    );
    b.act('W1', 'bite', 'H');
    expect(lastAttack(b).roll.mode).toBe('advantage');
    expect(b.get('H').hp).toBe(16);
    expect(b.has(b.get('H'), 'prone')).toBe(false);
  });
});

describe('hit points, downing and healing', () => {
  it('heroes at 0 HP go down and can be healed back up; monsters die', () => {
    const cure: ActionDef = { id: 'cure', name: 'Cure', kind: 'heal', cost: 'action', range: 5, heal: '1d8+3' };
    const b = battleOf(
      [
        { t: dummy('M', 'enemies'), pos: { x: 0, y: 0 } },
        { t: dummy('H', 'heroes', { maxHp: 5 }), pos: { x: 1, y: 0 } },
        { t: dummy('C', 'heroes', { actions: [cure] }), pos: { x: 2, y: 0 } },
      ],
      [15, 6, 5],
    );
    b.act('M', 'club', 'H');
    const h = b.get('H');
    expect(h.hp).toBe(0);
    expect(b.has(h, 'unconscious')).toBe(true);
    expect(b.has(h, 'prone')).toBe(true);
    b.endTurn(); // H's turn is skipped in effect: it can't act
    expect(b.current?.id).toBe('H');
    expect(b.act('H', 'club', 'M').ok).toBe(false);
    b.endTurn();
    expect(b.act('C', 'cure', 'H').ok).toBe(true);
    expect(h.hp).toBe(5);
    expect(b.has(h, 'unconscious')).toBe(false);
  });

  it('a dead monster frees its tile and the battle ends', () => {
    const b = battleOf([{ t: dummy('A', 'heroes'), pos: { x: 0, y: 0 } }, { t: dummy('B', 'enemies', { maxHp: 3 }), pos: { x: 1, y: 0 } }], [15, 6]);
    b.act('A', 'club', 'B');
    expect(b.get('B').dead).toBe(true);
    expect(b.occupantAt({ x: 1, y: 0 })).toBeUndefined();
    expect(b.ended).toBe('heroes');
    expect(b.log.at(-1)).toEqual({ type: 'battleEnd', winner: 'heroes' });
  });
});

describe('turns and action economy', () => {
  it('one action per turn, rounds advance in initiative order', () => {
    const b = battleOf([{ t: dummy('A', 'heroes'), pos: { x: 0, y: 0 } }, { t: dummy('B', 'enemies'), pos: { x: 1, y: 0 } }], [2, 2]);
    expect(b.act('A', 'club', 'B').ok).toBe(true);
    expect(b.act('A', 'club', 'B')).toEqual({ ok: false, reason: 'No action left' });
    expect(b.act('B', 'club', 'A').reason).toMatch(/turn/);
    b.endTurn();
    expect(b.current?.id).toBe('B');
    b.endTurn();
    expect(b.current?.id).toBe('A');
    expect(b.round).toBe(2);
  });

  it('rolls initiative with d20 + Dex', () => {
    const b = new Battle({
      width: 5, height: 5, dice: new ScriptedDice([5, 18]),
      combatants: [{ template: dummy('A', 'heroes'), pos: { x: 0, y: 0 } }, { template: dummy('B', 'enemies'), pos: { x: 4, y: 4 } }],
    });
    b.start();
    expect(b.order).toEqual(['B', 'A']);
  });

  it('spends spell slots and refuses when they run out', () => {
    const mm: ActionDef = { id: 'mm', name: 'Magic Missile', kind: 'autoHit', cost: 'action', range: 120, slotLevel: 1, darts: 3, damage: { dice: '1d4+1', type: 'force' } };
    const b = battleOf([{ t: dummy('W', 'heroes', { actions: [mm], spellSlots: [0, 1] }), pos: { x: 0, y: 0 } }, { t: dummy('B', 'enemies'), pos: { x: 7, y: 7 } }], [1, 2, 3]);
    b.act('W', 'mm', 'B');
    expect(b.get('B').hp).toBe(20 - 9);
    b.endTurn();
    b.endTurn();
    expect(b.act('W', 'mm', 'B')).toEqual({ ok: false, reason: 'No spell slot' });
  });

  it('Sneak Attack applies once per turn with an ally next to the target', () => {
    const surge: ActionDef = { id: 'surge', name: 'Surge', kind: 'special', special: 'actionSurge', cost: 'free', range: 0 };
    const sword: ActionDef = { id: 'sword', name: 'Shortsword', kind: 'attack', cost: 'action', range: 5, melee: true, attackBonus: 4, sneakEligible: true, damage: { dice: '1d6+2', type: 'piercing' } };
    const b = battleOf(
      [
        { t: dummy('R', 'heroes', { actions: [sword, surge], sneakAttackDice: 2 }), pos: { x: 0, y: 0 } },
        { t: dummy('B', 'enemies', { maxHp: 30 }), pos: { x: 1, y: 0 } },
        { t: dummy('F', 'heroes'), pos: { x: 2, y: 0 } },
      ],
      [12, 3, 4, 5, 12, 3],
    );
    b.act('R', 'sword', 'B');
    expect(b.get('B').hp).toBe(30 - 14);
    b.act('R', 'surge');
    b.act('R', 'sword', 'B');
    expect(b.get('B').hp).toBe(30 - 14 - 5);
  });
});

describe('movement', () => {
  it('limits movement to speed and routes around blocked tiles', () => {
    const b = new Battle({
      width: 8, height: 8, dice: new ScriptedDice([20, 1]), blocked: [{ x: 1, y: 0 }],
      combatants: [{ template: dummy('A', 'heroes'), pos: { x: 0, y: 0 } }, { template: dummy('B', 'enemies'), pos: { x: 7, y: 7 } }],
    });
    b.start();
    // (1,0) is blocked, so the path bends through row 1: three hexes.
    expect(b.move('A', { x: 2, y: 0 }).ok).toBe(true);
    expect(b.get('A').turn.movement).toBe(15);
    expect(b.move('A', { x: 6, y: 0 }).ok).toBe(false);
    expect(b.move('A', { x: 5, y: 0 }).ok).toBe(true);
    expect(b.get('A').turn.movement).toBe(0);
  });

  it('can pass allies but not stop on them, and enemies block', () => {
    const b = battleOf([
      { t: dummy('A', 'heroes'), pos: { x: 0, y: 0 } },
      { t: dummy('F', 'heroes'), pos: { x: 1, y: 0 } },
      { t: dummy('B', 'enemies'), pos: { x: 3, y: 3 } },
    ]);
    const r = b.reachable('A');
    expect(r.has('1,0')).toBe(false);
    expect(r.has('2,0')).toBe(true);
    expect(r.has('3,3')).toBe(false);
  });

  it('leaving an enemy’s reach provokes an opportunity attack, unless disengaged', () => {
    const disengage: ActionDef = { id: 'disengage', name: 'Disengage', kind: 'special', special: 'disengage', cost: 'action', range: 0 };
    const b = battleOf([{ t: dummy('A', 'heroes'), pos: { x: 0, y: 0 } }, { t: dummy('B', 'enemies'), pos: { x: 1, y: 0 } }], [15, 3]);
    b.move('A', { x: 0, y: 2 });
    expect(lastAttack(b).opportunity).toBe(true);
    expect(b.get('A').hp).toBe(15);
    expect(b.get('B').turn.reaction).toBe(false);

    const c = battleOf([{ t: dummy('A', 'heroes', { actions: [disengage] }), pos: { x: 0, y: 0 } }, { t: dummy('B', 'enemies'), pos: { x: 1, y: 0 } }]);
    c.act('A', 'disengage');
    c.move('A', { x: 0, y: 3 });
    expect(c.get('A').hp).toBe(20);
  });
});

describe('saves and conditions', () => {
  it('Fireball hits everyone in the area, allies included, half damage on a save', () => {
    const fireball: ActionDef = { id: 'fireball', name: 'Fireball', kind: 'save', cost: 'action', range: 150, radius: 20, slotLevel: 3, save: { ability: 'dex', dc: 13, halfOnSuccess: true }, damage: { dice: '8d6', type: 'fire' } };
    const b = battleOf(
      [
        { t: dummy('W', 'heroes', { actions: [fireball], spellSlots: [0, 0, 0, 1] }), pos: { x: 0, y: 0 } },
        { t: dummy('E1', 'enemies', { maxHp: 60 }), pos: { x: 5, y: 5 } },
        { t: dummy('E2', 'enemies', { maxHp: 60 }), pos: { x: 6, y: 6 } },
        { t: dummy('F', 'heroes', { maxHp: 60 }), pos: { x: 7, y: 7 } },
        { t: dummy('E3', 'enemies', { maxHp: 60 }), pos: { x: 0, y: 7 } },
      ],
      [6, 6, 6, 6, 6, 6, 6, 6, 2, 19, 2],
      12,
      12,
    );
    expect(b.act('W', 'fireball', { x: 5, y: 5 }).ok).toBe(true);
    expect(b.get('E1').hp).toBe(12);
    expect(b.get('E2').hp).toBe(36);
    expect(b.get('F').hp).toBe(12);
    expect(b.get('E3').hp).toBe(60);
  });

  it('a ghoul’s claws paralyze until the target saves at the end of its turn', () => {
    const b = battleOf([{ t: monsterToCombatant('ghoul', 'G'), pos: { x: 0, y: 0 } }, { t: dummy('H', 'heroes'), pos: { x: 1, y: 0 } }], [15, 2, 2, 3, 15]);
    b.act('G', 'claws', 'H');
    expect(b.has(b.get('H'), 'paralyzed')).toBe(true);
    b.endTurn();
    expect(b.move('H', { x: 2, y: 0 }).ok).toBe(false);
    b.endTurn();
    expect(b.has(b.get('H'), 'paralyzed')).toBe(false);
  });

  it('respects condition immunities', () => {
    const b = battleOf([{ t: monsterToCombatant('skeleton', 'S'), pos: { x: 0, y: 0 } }, { t: dummy('H', 'heroes'), pos: { x: 1, y: 0 } }]);
    b.addCondition(b.get('S'), { type: 'poisoned' });
    expect(b.has(b.get('S'), 'poisoned')).toBe(false);
  });

  it('Bless adds 1d4 to attack rolls', () => {
    const b = battleOf([{ t: dummy('A', 'heroes'), pos: { x: 0, y: 0 } }, { t: dummy('B', 'enemies', { ac: 16 }), pos: { x: 1, y: 0 } }], [10, 4, 3]);
    b.addCondition(b.get('A'), { type: 'blessed', rounds: 10 });
    b.act('A', 'club', 'B');
    expect(lastAttack(b).bless).toBe(4);
    expect(lastAttack(b).hit).toBe(true);
  });
});
