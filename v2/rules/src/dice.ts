/**
 * Dice. Everything random in the rules goes through a Dice object so battles
 * can be replayed exactly from a seed, and tests can script exact rolls.
 */

export interface Dice {
  /** Roll one die with the given number of sides (1..sides). */
  d(sides: number): number;
}

/** Seeded dice (mulberry32). Same seed, same rolls, on every device. */
export class SeededDice implements Dice {
  private state: number;
  constructor(seed: number) {
    this.state = seed >>> 0;
  }
  next(): number {
    let t = (this.state = (this.state + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  d(sides: number): number {
    return 1 + Math.floor(this.next() * sides);
  }
}

/** Dice that return a scripted list of results, for tests. */
export class ScriptedDice implements Dice {
  private queue: number[];
  constructor(results: number[], private fallback?: Dice) {
    this.queue = [...results];
  }
  d(sides: number): number {
    const v = this.queue.shift();
    if (v === undefined) {
      if (this.fallback) return this.fallback.d(sides);
      throw new Error(`ScriptedDice ran out of results (asked for d${sides})`);
    }
    if (v < 1 || v > sides) throw new Error(`Scripted result ${v} impossible on d${sides}`);
    return v;
  }
  get remaining(): number {
    return this.queue.length;
  }
}

export interface DiceExpr {
  count: number;
  sides: number;
  bonus: number;
}

/** Parse "2d6+3", "1d8", "d20-1", "5" into a DiceExpr. */
export function parseDice(expr: string): DiceExpr {
  const s = expr.replace(/\s+/g, '');
  const m = /^(\d*)d(\d+)([+-]\d+)?$/i.exec(s);
  if (m) {
    return {
      count: m[1] === '' || m[1] === undefined ? 1 : Number(m[1]),
      sides: Number(m[2]),
      bonus: m[3] ? Number(m[3]) : 0,
    };
  }
  if (/^[+-]?\d+$/.test(s)) return { count: 0, sides: 0, bonus: Number(s) };
  throw new Error(`Bad dice expression: ${expr}`);
}

export interface DiceRoll {
  expr: string;
  rolls: number[];
  bonus: number;
  total: number;
}

/** Roll a dice expression. `extraDiceMultiplier` doubles dice on a critical hit. */
export function rollDice(dice: Dice, expr: string | DiceExpr, extraDiceMultiplier = 1): DiceRoll {
  const e = typeof expr === 'string' ? parseDice(expr) : expr;
  const rolls: number[] = [];
  for (let i = 0; i < e.count * extraDiceMultiplier; i++) rolls.push(dice.d(e.sides));
  const total = Math.max(0, rolls.reduce((a, b) => a + b, 0) + e.bonus);
  return { expr: typeof expr === 'string' ? expr : formatDice(e), rolls, bonus: e.bonus, total };
}

export function formatDice(e: DiceExpr): string {
  const b = e.bonus === 0 ? '' : e.bonus > 0 ? `+${e.bonus}` : `${e.bonus}`;
  return e.count === 0 ? `${e.bonus}` : `${e.count}d${e.sides}${b}`;
}

export function averageDice(expr: string | DiceExpr): number {
  const e = typeof expr === 'string' ? parseDice(expr) : expr;
  return e.count * (e.sides + 1) / 2 + e.bonus;
}

export type RollMode = 'normal' | 'advantage' | 'disadvantage';

export interface D20Roll {
  mode: RollMode;
  /** Both dice when rolled with advantage or disadvantage. */
  dice: number[];
  /** The die that counts. */
  natural: number;
  modifier: number;
  total: number;
}

/** Combine sources of advantage and disadvantage: any of each cancels out. */
export function resolveMode(advantage: boolean, disadvantage: boolean): RollMode {
  if (advantage && !disadvantage) return 'advantage';
  if (disadvantage && !advantage) return 'disadvantage';
  return 'normal';
}

export function rollD20(dice: Dice, modifier: number, mode: RollMode = 'normal'): D20Roll {
  const first = dice.d(20);
  if (mode === 'normal') return { mode, dice: [first], natural: first, modifier, total: first + modifier };
  const second = dice.d(20);
  const natural = mode === 'advantage' ? Math.max(first, second) : Math.min(first, second);
  return { mode, dice: [first, second], natural, modifier, total: natural + modifier };
}
