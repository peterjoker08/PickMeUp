import { averageDice } from './dice';
import { isIncapacitated } from './conditions';
import { Battle, TILE_FEET, tileDistance, type Combatant } from './battle';
import type { ActionDef, AttackAction, AutoHitAction, Position, SaveAction, Team } from './types';

/**
 * Auto mode: a simple, readable tactician that plays one creature's turn with
 * the same commands a player uses. Used for auto-battle, idle farming and enemies.
 */

type DamageAction = AttackAction | AutoHitAction | SaveAction;

function isDamaging(a: ActionDef): a is DamageAction {
  return (a.kind === 'attack' || a.kind === 'autoHit' || (a.kind === 'save' && !!a.damage && !a.radius));
}

function saveFailChance(b: Battle, t: Combatant, a: SaveAction): number {
  const need = a.save.dc - b.saveModifier(t, a.save.ability);
  return Math.min(1, Math.max(0, (need - 1) / 20));
}

/** Expected damage of an action against a target from where the attacker stands now. */
export function expectedDamage(b: Battle, c: Combatant, t: Combatant, a: DamageAction): number {
  if (a.kind === 'autoHit') return a.darts * averageDice(a.damage.dice);
  if (a.kind === 'save') {
    const fail = saveFailChance(b, t, a);
    const avg = averageDice(a.damage!.dice);
    return fail * avg + (a.save.halfOnSuccess ? (1 - fail) * avg / 2 : 0);
  }
  const n = a.attacks ?? 1;
  let total = 0;
  for (let i = 0; i < n; i++) total += averageDice((a.damageSequence?.[i] ?? a.damage).dice);
  let sneak = 0;
  if (c.sneakAttackDice && a.sneakEligible && !c.turn.sneakUsed) sneak = c.sneakAttackDice * 3.5;
  return b.hitChance(c, t, a) * (total + sneak);
}

/** Abilities held back for the player during the current takeTurn call. */
let reserved: ReadonlySet<string> = new Set();

function usable(b: Battle, c: Combatant, a: ActionDef): boolean {
  return !reserved.has(a.id) && b.canUse(c.id, a.id).ok;
}

/** Best tile from which `a` can reach `t`, preferring no adjacent enemies for ranged attacks and the shortest walk. */
function bestTileFor(b: Battle, c: Combatant, t: Combatant | Position, rangeFeet: number, ranged: boolean): Position | null {
  const tp = 'pos' in t ? t.pos : t;
  if (tileDistance(c.pos, tp) * TILE_FEET <= rangeFeet && !(ranged && enemyAdjacent(b, c, c.pos))) return c.pos;
  let best: { pos: Position; score: number } | null = null;
  for (const r of b.reachable(c.id).values()) {
    if (tileDistance(r.pos, tp) * TILE_FEET > rangeFeet) continue;
    const score = r.cost + (ranged && enemyAdjacent(b, c, r.pos) ? 1000 : 0) + provokes(b, c, r.path) * 500;
    if (!best || score < best.score) best = { pos: r.pos, score };
  }
  if (!best && tileDistance(c.pos, tp) * TILE_FEET <= rangeFeet) return c.pos;
  return best?.pos ?? null;
}

function enemyAdjacent(b: Battle, c: Combatant, p: Position): boolean {
  return b.enemiesOf(c).some((e) => !isIncapacitated(b.conditionSet(e)) && tileDistance(e.pos, p) <= 1);
}

function provokes(b: Battle, c: Combatant, path: Position[]): number {
  if (c.turn.disengaged) return 0;
  let n = 0;
  let from = c.pos;
  for (const step of path) {
    for (const e of b.enemiesOf(c)) if (tileDistance(e.pos, from) <= 1 && tileDistance(e.pos, step) > 1) n++;
    from = step;
  }
  return n;
}

/** Walk as far as possible towards a position, using an unlimited-budget path. */
function approach(b: Battle, c: Combatant, goal: Position): void {
  const all = b.reachable(c.id, 10_000);
  let best: { pos: Position; d: number; cost: number } | null = null;
  for (const r of all.values()) {
    const d = tileDistance(r.pos, goal);
    if (!best || d < best.d || (d === best.d && r.cost < best.cost)) best = { pos: r.pos, d, cost: r.cost };
  }
  if (!best) return;
  const path = all.get(`${best.pos.x},${best.pos.y}`)!.path;
  const near = b.reachable(c.id);
  for (let i = path.length - 1; i >= 0; i--) {
    const step = path[i]!;
    if (near.has(`${step.x},${step.y}`)) {
      b.move(c.id, step);
      return;
    }
  }
}

function tryHeal(b: Battle, c: Combatant, cost: 'action' | 'bonus', onlyId?: string): boolean {
  const heals = c.actions.filter((a) => a.kind === 'heal' && a.cost === cost && !a.selfOnly && usable(b, c, a) && (!onlyId || a.id === onlyId));
  if (!heals.length) return false;
  // On its own the AI waits until someone is badly hurt; when the player asks, heal whoever is lowest.
  const threshold = onlyId ? 1 : 0.3;
  const hurt = b
    .alliesOf(c, true)
    .concat([c])
    .filter((x) => x.hp === 0 || (x.hp < x.maxHp && x.hp <= x.maxHp * threshold))
    .sort((x, y) => x.hp / x.maxHp - y.hp / y.maxHp)[0];
  if (!hurt) return false;
  for (const h of heals) {
    const tile = bestTileFor(b, c, hurt, h.range, false);
    if (!tile) continue;
    if (tile !== c.pos) b.move(c.id, tile);
    if (b.act(c.id, h.id, hurt.id).ok) return true;
  }
  return false;
}

function tryFireball(b: Battle, c: Combatant, minTargets = 2): boolean {
  const fb = c.actions.find((a): a is SaveAction => a.kind === 'save' && !!a.radius && usable(b, c, a));
  if (!fb) return false;
  const r = fb.radius! / TILE_FEET;
  let best: { pos: Position; n: number } | null = null;
  for (const e of b.enemiesOf(c)) {
    const center = e.pos;
    if (tileDistance(c.pos, center) * TILE_FEET > fb.range) continue;
    const hitsAllies = b.alliesOf(c, true).concat([c]).some((a) => tileDistance(a.pos, center) <= r);
    if (hitsAllies) continue;
    const n = b.enemiesOf(c).filter((x) => tileDistance(x.pos, center) <= r).length;
    if (n >= minTargets && (!best || n > best.n)) best = { pos: center, n };
  }
  return !!best && b.act(c.id, fb.id, best.pos).ok;
}

function tryBless(b: Battle, c: Combatant, force = false): boolean {
  const bless = c.actions.find((a) => a.kind === 'buff' && usable(b, c, a));
  if (!bless || bless.kind !== 'buff' || (b.round > 1 && !force)) return false;
  const targets = [c, ...b.alliesOf(c)]
    .filter((x) => !b.has(x, 'blessed') && b.distanceFeet(c, x) <= bless.range)
    .slice(0, bless.targets)
    .map((x) => x.id);
  if (targets.length < (force ? 1 : 2)) return false;
  return b.act(c.id, bless.id, targets).ok;
}

/** Pick and execute the best damaging action, moving into range first if needed. */
function tryAttack(b: Battle, c: Combatant, onlyId?: string): boolean {
  const enemies = b.enemiesOf(c);
  if (!enemies.length) return false;
  const actions = c.actions.filter((a): a is DamageAction => isDamaging(a) && a.cost === 'action' && usable(b, c, a) && (!onlyId || a.id === onlyId));
  const cantripBest = Math.max(0, ...actions.filter((a) => !a.slotLevel).map((a) => averageDice(('damage' in a && a.damage ? a.damage : { dice: '0' }).dice)));
  let best: { a: DamageAction; t: Combatant; tile: Position; score: number } | null = null;
  for (const a of actions) {
    const ranged = a.kind !== 'attack' || !a.melee;
    for (const t of enemies) {
      // Save spell slots for targets worth them.
      if (a.slotLevel && t.hp <= cantripBest && !onlyId) continue;
      const tile = bestTileFor(b, c, t, a.range, ranged);
      if (!tile) continue;
      let score = expectedDamage(b, c, t, a);
      if (score >= t.hp) score += 10; // finishing blows first
      score -= (a.slotLevel ?? 0) * 0.5; // mild preference to save slots
      score -= tileDistance(c.pos, tile) * 0.01;
      if (!best || score > best.score) best = { a, t, tile, score };
    }
  }
  if (!best) return false;
  if (best.tile !== c.pos) b.move(c.id, best.tile);
  if (!b.isActive(c)) return true;
  return b.act(c.id, best.a.id, best.t.id).ok;
}

function nearestEnemy(b: Battle, c: Combatant): Combatant | undefined {
  return b.enemiesOf(c).sort((x, y) => tileDistance(c.pos, x.pos) - tileDistance(c.pos, y.pos) || x.hp - y.hp)[0];
}

/** Use one chosen ability as well as possible (the player's "ultimate" tap). */
function usePreferred(b: Battle, c: Combatant, id: string): boolean {
  const a = c.actions.find((x) => x.id === id);
  if (!a || !usable(b, c, a)) return false;
  switch (a.kind) {
    case 'special':
      return b.act(c.id, a.id).ok;
    case 'heal':
      return a.selfOnly ? b.act(c.id, a.id).ok : tryHeal(b, c, a.cost === 'bonus' ? 'bonus' : 'action', a.id);
    case 'buff':
      return tryBless(b, c, true);
    case 'save':
      if (a.radius) return tryFireball(b, c, 1);
      return tryAttack(b, c, a.id);
    default:
      return tryAttack(b, c, a.id);
  }
}

export interface TurnOptions {
  /** An ability the player asked this creature to use on this turn. */
  prefer?: string;
  /** Abilities the AI must not use by itself (saved for the player to trigger). */
  reserve?: string[];
}

/** Play the current creature's whole turn, then end it. Returns whether a preferred ability was used. */
export function takeTurn(b: Battle, opts: TurnOptions = {}): { usedPreferred: boolean } {
  const c = b.current;
  if (!c || b.ended) return { usedPreferred: false };
  if (!b.isActive(c) || isIncapacitated(b.conditionSet(c))) {
    b.endTurn();
    return { usedPreferred: false };
  }
  reserved = new Set();
  const usedPreferred = opts.prefer ? usePreferred(b, c, opts.prefer) : false;
  reserved = new Set(opts.reserve ?? []);
  try {
    playTurn(b, c);
  } finally {
    reserved = new Set();
  }
  return { usedPreferred };
}

function playTurn(b: Battle, c: Combatant): void {
  if (b.ended) return;
  // Bonus actions that should come first.
  const sw = c.actions.find((a) => a.id === 'secondWind');
  if (sw && c.hp <= c.maxHp / 2 && usable(b, c, sw)) b.act(c.id, sw.id);
  tryHeal(b, c, 'bonus');
  const surge = c.actions.find((a) => a.kind === 'special' && a.special === 'actionSurge');
  if (surge && usable(b, c, surge) && b.enemiesOf(c).length > 0) b.act(c.id, surge.id);

  let guard = 0;
  while (c.turn.actions > 0 && !b.ended && b.isActive(c) && guard++ < 5) {
    if (tryHeal(b, c, 'action')) continue;
    if (tryBless(b, c)) continue;
    if (tryFireball(b, c)) continue;
    if (tryAttack(b, c)) continue;
    // Nothing in reach: close the distance, dashing if needed.
    const target = nearestEnemy(b, c);
    if (!target) break;
    approach(b, c, target.pos);
    if (tryAttack(b, c)) continue;
    const dash = c.actions.find((a) => a.kind === 'special' && a.special === 'dash' && usable(b, c, a));
    if (dash) {
      b.act(c.id, dash.id);
      approach(b, c, target.pos);
      continue;
    }
    break;
  }
  // Rogues: use the bonus action to close in if they still have movement to spare.
  if (b.isActive(c) && !b.ended && c.turn.bonus) {
    const cd = c.actions.find((a) => a.id === 'cunningDash');
    const t = nearestEnemy(b, c);
    if (cd && t && c.turn.actions === 0 && tileDistance(c.pos, t.pos) > 1 && c.actions.every((a) => a.kind !== 'attack' || a.melee)) {
      b.act(c.id, cd.id);
      approach(b, c, t.pos);
    }
  }
  if (!b.ended) b.endTurn();
}

export interface SimulationResult {
  winner: Team | null;
  rounds: number;
  survivors: { id: string; hp: number; maxHp: number }[];
}

/** Run a whole battle on auto mode. Same seed and setup give the same result. */
export function simulate(b: Battle, maxRounds = 50): SimulationResult {
  if (b.round === 0) b.start();
  let turns = 0;
  const maxTurns = maxRounds * b.combatants.length + 10;
  while (!b.ended && b.round <= maxRounds && turns++ < maxTurns) takeTurn(b);
  return {
    winner: b.ended,
    rounds: b.round,
    survivors: b.combatants.filter((x) => b.isActive(x)).map((x) => ({ id: x.id, hp: x.hp, maxHp: x.maxHp })),
  };
}
