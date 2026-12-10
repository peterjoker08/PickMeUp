import { abilityModifier, type Ability } from './abilities';
import { autoFailsSave, isIncapacitated } from './conditions';
import { resolveMode, rollD20, rollDice, type D20Roll, type Dice, type DiceRoll } from './dice';
import type {
  ActionDef, AttackAction, CombatantTemplate, Condition, ConditionType, DamageType, OnHitEffect, Position, Team,
} from './types';

/** One square on the grid is 5 feet. */
export const TILE_FEET = 5;

export interface TurnState {
  /** Feet of movement left this turn. */
  movement: number;
  actions: number;
  bonus: boolean;
  reaction: boolean;
  sneakUsed: boolean;
  disengaged: boolean;
}

export interface Combatant extends CombatantTemplate {
  hp: number;
  pos: Position;
  conditions: Condition[];
  slots: number[];
  uses: Record<string, number>;
  dead: boolean;
  initiative: number;
  turn: TurnState;
}

export type BattleEvent =
  | { type: 'initiative'; order: { id: string; roll: D20Roll }[] }
  | { type: 'turnStart'; id: string; round: number }
  | { type: 'standUp'; id: string }
  | { type: 'move'; id: string; path: Position[] }
  | { type: 'attack'; attacker: string; target: string; action: string; roll: D20Roll; bless?: number; ac: number; hit: boolean; crit: boolean; opportunity?: boolean }
  | { type: 'save'; target: string; ability: Ability; dc: number; roll: D20Roll | null; bless?: number; success: boolean; autoFail?: boolean }
  | { type: 'damage'; target: string; amount: number; damageType: DamageType; rolls: DiceRoll[]; modifier?: 'resisted' | 'vulnerable' | 'immune'; sneak?: boolean }
  | { type: 'heal'; source: string; target: string; amount: number; roll: DiceRoll }
  | { type: 'condition'; target: string; condition: ConditionType; added: boolean }
  | { type: 'down'; id: string }
  | { type: 'death'; id: string }
  | { type: 'revive'; id: string }
  | { type: 'special'; id: string; special: string }
  | { type: 'spellSlot'; id: string; level: number; left: number }
  | { type: 'turnEnd'; id: string }
  | { type: 'battleEnd'; winner: Team };

export interface BattleSetup {
  width: number;
  height: number;
  blocked?: Position[];
  combatants: { template: CombatantTemplate; pos: Position }[];
  dice: Dice;
}

export type ActionTarget = string | string[] | Position | undefined;

export interface CheckResult {
  ok: boolean;
  reason?: string;
}

const key = (p: Position) => `${p.x},${p.y}`;
export const tileDistance = (a: Position, b: Position) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

/**
 * A turn-based grid battle using d20 rules. The UI and the auto-battle AI both
 * drive it through the same commands: move, act, endTurn.
 */
export class Battle {
  readonly width: number;
  readonly height: number;
  readonly blocked: Set<string>;
  readonly combatants: Combatant[];
  readonly log: BattleEvent[] = [];
  readonly dice: Dice;
  round = 0;
  order: string[] = [];
  turnIndex = -1;
  ended: Team | null = null;

  constructor(setup: BattleSetup) {
    this.width = setup.width;
    this.height = setup.height;
    this.dice = setup.dice;
    this.blocked = new Set((setup.blocked ?? []).map(key));
    const seen = new Set<string>();
    const tiles = new Set<string>();
    this.combatants = setup.combatants.map(({ template, pos }) => {
      if (seen.has(template.id)) throw new Error(`Duplicate combatant id ${template.id}`);
      seen.add(template.id);
      if (!this.inBounds(pos) || this.blocked.has(key(pos)) || tiles.has(key(pos))) throw new Error(`Bad start tile for ${template.id}`);
      tiles.add(key(pos));
      const uses: Record<string, number> = {};
      for (const a of template.actions) if (a.usesPerRest) uses[a.id] = a.usesPerRest;
      return {
        ...template,
        hp: template.maxHp,
        pos: { ...pos },
        conditions: [],
        slots: [...(template.spellSlots ?? [])],
        uses,
        dead: false,
        initiative: 0,
        turn: { movement: 0, actions: 0, bonus: false, reaction: true, sneakUsed: false, disengaged: false },
      };
    });
  }

  // ---------- queries ----------

  get(id: string): Combatant {
    const c = this.combatants.find((x) => x.id === id);
    if (!c) throw new Error(`No combatant ${id}`);
    return c;
  }

  get current(): Combatant | undefined {
    const id = this.order[this.turnIndex];
    return id ? this.get(id) : undefined;
  }

  inBounds(p: Position): boolean {
    return p.x >= 0 && p.y >= 0 && p.x < this.width && p.y < this.height;
  }

  has(c: Combatant, t: ConditionType): boolean {
    return c.conditions.some((x) => x.type === t);
  }

  conditionSet(c: Combatant): Set<ConditionType> {
    return new Set(c.conditions.map((x) => x.type));
  }

  /** Alive and conscious: can still take part. */
  isActive(c: Combatant): boolean {
    return !c.dead && c.hp > 0;
  }

  /** Still occupies its tile (dead monsters are removed, downed heroes stay). */
  occupies(c: Combatant): boolean {
    return !c.dead;
  }

  occupantAt(p: Position): Combatant | undefined {
    return this.combatants.find((c) => this.occupies(c) && c.pos.x === p.x && c.pos.y === p.y);
  }

  enemiesOf(c: Combatant): Combatant[] {
    return this.combatants.filter((x) => x.team !== c.team && this.isActive(x));
  }

  alliesOf(c: Combatant, includeDowned = false): Combatant[] {
    return this.combatants.filter((x) => x.team === c.team && x.id !== c.id && !x.dead && (includeDowned || x.hp > 0));
  }

  distanceFeet(a: Combatant | Position, b: Combatant | Position): number {
    const pa = 'pos' in a ? a.pos : a;
    const pb = 'pos' in b ? b.pos : b;
    return tileDistance(pa, pb) * TILE_FEET;
  }

  winner(): Team | null {
    const heroes = this.combatants.some((c) => c.team === 'heroes' && this.isActive(c));
    const enemies = this.combatants.some((c) => c.team === 'enemies' && this.isActive(c));
    if (heroes && !enemies) return 'heroes';
    if (enemies && !heroes) return 'enemies';
    return null;
  }

  /**
   * Tiles the creature can reach with its remaining movement, with the cost and path.
   * Allies can be passed through but not stopped on; enemies block.
   */
  reachable(id: string, budgetFeet?: number): Map<string, { pos: Position; cost: number; path: Position[] }> {
    const c = this.get(id);
    const budget = budgetFeet ?? c.turn.movement;
    const out = new Map<string, { pos: Position; cost: number; path: Position[] }>();
    const start = { pos: { ...c.pos }, cost: 0, path: [] as Position[] };
    const frontier = [start];
    const best = new Map<string, number>([[key(c.pos), 0]]);
    while (frontier.length) {
      const cur = frontier.shift()!;
      const occ = this.occupantAt(cur.pos);
      if (!occ || occ.id === id) out.set(key(cur.pos), cur);
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          if (!dx && !dy) continue;
          const np = { x: cur.pos.x + dx, y: cur.pos.y + dy };
          if (!this.inBounds(np) || this.blocked.has(key(np))) continue;
          const o = this.occupantAt(np);
          if (o && o.team !== c.team && o.id !== id) continue;
          const cost = cur.cost + TILE_FEET;
          if (cost > budget) continue;
          if ((best.get(key(np)) ?? Infinity) <= cost) continue;
          best.set(key(np), cost);
          frontier.push({ pos: np, cost, path: [...cur.path, np] });
        }
      }
    }
    return out;
  }

  /** Remaining uses / slots check for an action, ignoring targets. */
  canUse(id: string, actionId: string): CheckResult {
    if (this.ended) return { ok: false, reason: 'Battle is over' };
    const c = this.get(id);
    if (this.current?.id !== id) return { ok: false, reason: 'Not this creature’s turn' };
    if (isIncapacitated(this.conditionSet(c))) return { ok: false, reason: 'Incapacitated' };
    const a = c.actions.find((x) => x.id === actionId);
    if (!a) return { ok: false, reason: 'Unknown action' };
    if (a.cost === 'action' && c.turn.actions <= 0) return { ok: false, reason: 'No action left' };
    if (a.cost === 'bonus' && !c.turn.bonus) return { ok: false, reason: 'No bonus action left' };
    if (a.usesPerRest && (c.uses[a.id] ?? 0) <= 0) return { ok: false, reason: 'No uses left' };
    if (a.slotLevel && this.slotFor(c, a.slotLevel) === null) return { ok: false, reason: 'No spell slot' };
    return { ok: true };
  }

  slotFor(c: Combatant, level: number): number | null {
    for (let l = level; l < c.slots.length; l++) if ((c.slots[l] ?? 0) > 0) return l;
    return null;
  }

  action(c: Combatant, actionId: string): ActionDef {
    const a = c.actions.find((x) => x.id === actionId);
    if (!a) throw new Error(`${c.name} has no action ${actionId}`);
    return a;
  }

  // ---------- flow ----------

  start(): void {
    if (this.round > 0) throw new Error('Battle already started');
    const rolls = this.combatants.map((c) => ({ c, roll: rollD20(this.dice, abilityModifier(c.abilities.dex)) }));
    rolls.sort((a, b) => b.roll.total - a.roll.total || b.c.abilities.dex - a.c.abilities.dex || a.c.id.localeCompare(b.c.id));
    for (const r of rolls) r.c.initiative = r.roll.total;
    this.order = rolls.map((r) => r.c.id);
    this.log.push({ type: 'initiative', order: rolls.map((r) => ({ id: r.c.id, roll: r.roll })) });
    this.round = 1;
    this.turnIndex = -1;
    this.advance();
  }

  private advance(): void {
    for (let guard = 0; guard < this.order.length * 2 + 2; guard++) {
      this.turnIndex += 1;
      if (this.turnIndex >= this.order.length) {
        this.turnIndex = 0;
        this.round += 1;
      }
      const c = this.current!;
      if (c.dead) continue;
      this.beginTurn(c);
      return;
    }
  }

  private beginTurn(c: Combatant): void {
    c.turn = { movement: c.speed, actions: 1, bonus: true, reaction: true, sneakUsed: false, disengaged: false };
    this.removeCondition(c, 'dodging');
    this.log.push({ type: 'turnStart', id: c.id, round: this.round });
    if (this.has(c, 'restrained')) c.turn.movement = 0;
    if (c.hp > 0 && this.has(c, 'prone') && !isIncapacitated(this.conditionSet(c))) {
      this.removeCondition(c, 'prone');
      c.turn.movement = Math.floor(c.speed / 2);
      this.log.push({ type: 'standUp', id: c.id });
    }
  }

  endTurn(): void {
    if (this.ended) return;
    const c = this.current;
    if (!c) throw new Error('Battle not started');
    // End-of-turn saves and durations.
    for (const cond of [...c.conditions]) {
      if (cond.saveEnds && c.hp > 0) {
        const ok = this.savingThrow(c, cond.saveEnds.ability, cond.saveEnds.dc);
        if (ok) {
          this.removeCondition(c, cond.type);
          continue;
        }
      }
      if (cond.rounds !== undefined) {
        cond.rounds -= 1;
        if (cond.rounds <= 0) this.removeCondition(c, cond.type);
      }
    }
    this.log.push({ type: 'turnEnd', id: c.id });
    const w = this.winner();
    if (w) {
      this.ended = w;
      this.log.push({ type: 'battleEnd', winner: w });
      return;
    }
    this.advance();
  }

  // ---------- commands ----------

  /** Move along the cheapest path. Leaving an enemy's reach provokes an opportunity attack unless disengaged. */
  move(id: string, to: Position): CheckResult {
    const c = this.get(id);
    if (this.ended) return { ok: false, reason: 'Battle is over' };
    if (this.current?.id !== id) return { ok: false, reason: 'Not this creature’s turn' };
    if (isIncapacitated(this.conditionSet(c))) return { ok: false, reason: 'Incapacitated' };
    const r = this.reachable(id).get(key(to));
    if (!r) return { ok: false, reason: 'Out of reach' };
    const walked: Position[] = [];
    for (const step of r.path) {
      const from = { ...c.pos };
      if (!c.turn.disengaged) {
        for (const e of this.enemiesOf(c)) {
          if (tileDistance(e.pos, from) <= 1 && tileDistance(e.pos, step) > 1) this.opportunityAttack(e, c);
          if (!this.isActive(c)) break;
        }
      }
      if (!this.isActive(c)) break;
      c.pos = { ...step };
      c.turn.movement -= TILE_FEET;
      walked.push({ ...step });
    }
    if (walked.length) this.log.push({ type: 'move', id, path: walked });
    // A downed creature can't end in an ally's square; push it back to the last free tile.
    if (!this.isActive(c)) this.settle(c, walked);
    return { ok: true };
  }

  private settle(c: Combatant, walked: Position[]): void {
    const others = this.combatants.filter((o) => o.id !== c.id && this.occupies(o));
    const free = (p: Position) => !others.some((o) => o.pos.x === p.x && o.pos.y === p.y);
    if (free(c.pos)) return;
    for (let i = walked.length - 2; i >= 0; i--) {
      if (free(walked[i]!)) {
        c.pos = { ...walked[i]! };
        return;
      }
    }
  }

  private opportunityAttack(attacker: Combatant, target: Combatant): void {
    if (!attacker.turn.reaction || isIncapacitated(this.conditionSet(attacker))) return;
    const a = attacker.actions.find((x): x is AttackAction => x.kind === 'attack' && x.melee);
    if (!a) return;
    attacker.turn.reaction = false;
    this.resolveAttack(attacker, target, a, 0, true);
  }

  /** Check whether an action can be used on a target right now. */
  check(id: string, actionId: string, target?: ActionTarget): CheckResult {
    const base = this.canUse(id, actionId);
    if (!base.ok) return base;
    const c = this.get(id);
    const a = this.action(c, actionId);
    const maxRange = a.longRange ?? a.range;
    const one = (tid: string): CheckResult => {
      const t = this.combatants.find((x) => x.id === tid);
      if (!t || t.dead) return { ok: false, reason: 'No such target' };
      if (this.distanceFeet(c, t) > maxRange) return { ok: false, reason: 'Out of range' };
      return { ok: true };
    };
    switch (a.kind) {
      case 'special':
        return { ok: true };
      case 'heal':
        if (a.selfOnly) return { ok: true };
        if (typeof target !== 'string') return { ok: false, reason: 'Pick an ally' };
        if (this.get(target).team !== c.team) return { ok: false, reason: 'Heal allies only' };
        return one(target);
      case 'buff': {
        const ids = Array.isArray(target) ? target : typeof target === 'string' ? [target] : [];
        if (!ids.length || ids.length > a.targets) return { ok: false, reason: `Pick 1-${a.targets} allies` };
        for (const t of ids) {
          const r = one(t);
          if (!r.ok) return r;
        }
        return { ok: true };
      }
      case 'save':
        if (a.radius) {
          if (!target || typeof target === 'string' || Array.isArray(target)) return { ok: false, reason: 'Pick a tile' };
          if (!this.inBounds(target)) return { ok: false, reason: 'Off the map' };
          return this.distanceFeet(c.pos, target) <= a.range ? { ok: true } : { ok: false, reason: 'Out of range' };
        }
      // falls through
      default: {
        if (typeof target !== 'string') return { ok: false, reason: 'Pick a target' };
        const t = this.get(target);
        if (t.team === c.team) return { ok: false, reason: 'Can’t target allies' };
        if (!this.isActive(t)) return { ok: false, reason: 'Target is down' };
        return one(target);
      }
    }
  }

  act(id: string, actionId: string, target?: ActionTarget): CheckResult {
    const ok = this.check(id, actionId, target);
    if (!ok.ok) return ok;
    const c = this.get(id);
    const a = this.action(c, actionId);
    if (a.cost === 'action') c.turn.actions -= 1;
    if (a.cost === 'bonus') c.turn.bonus = false;
    if (a.usesPerRest) c.uses[a.id] = (c.uses[a.id] ?? 0) - 1;
    if (a.slotLevel) {
      const lvl = this.slotFor(c, a.slotLevel)!;
      c.slots[lvl] = (c.slots[lvl] ?? 0) - 1;
      this.log.push({ type: 'spellSlot', id, level: lvl, left: c.slots[lvl]! });
    }
    switch (a.kind) {
      case 'attack': {
        const n = a.attacks ?? 1;
        let t = this.get(target as string);
        for (let i = 0; i < n; i++) {
          if (!this.isActive(t)) {
            // Extra attacks move to the nearest enemy still in range.
            const next = this.enemiesOf(c)
              .filter((e) => this.distanceFeet(c, e) <= (a.longRange ?? a.range))
              .sort((x, y) => this.distanceFeet(c, x) - this.distanceFeet(c, y))[0];
            if (!next) break;
            t = next;
          }
          this.resolveAttack(c, t, a, i, false);
          if (!this.isActive(c)) break;
        }
        break;
      }
      case 'autoHit': {
        const t = this.get(target as string);
        for (let i = 0; i < a.darts; i++) this.dealDamage(t, rollDice(this.dice, a.damage.dice), a.damage.type);
        break;
      }
      case 'save': {
        const victims = a.radius
          ? this.combatants.filter((x) => !x.dead && x.hp > 0 && tileDistance(x.pos, target as Position) * TILE_FEET <= a.radius!)
          : [this.get(target as string)];
        const roll = a.damage ? rollDice(this.dice, a.damage.dice) : undefined;
        for (const v of victims) {
          const saved = this.savingThrow(v, a.save.ability, a.save.dc);
          if (roll && a.damage) {
            if (!saved) this.dealDamage(v, roll, a.damage.type);
            else if (a.save.halfOnSuccess) this.dealDamage(v, { ...roll, total: Math.floor(roll.total / 2) }, a.damage.type);
          }
          if (!saved && a.condition) this.addCondition(v, { ...a.condition, sourceId: c.id });
        }
        break;
      }
      case 'heal': {
        const t = a.selfOnly ? c : this.get(target as string);
        const roll = rollDice(this.dice, a.heal);
        this.heal(c, t, roll);
        break;
      }
      case 'buff': {
        const ids = Array.isArray(target) ? target : [target as string];
        for (const tid of ids) this.addCondition(this.get(tid), { ...a.condition, sourceId: c.id });
        break;
      }
      case 'special':
        if (a.special === 'dash') c.turn.movement += c.speed;
        if (a.special === 'dodge') this.addCondition(c, { type: 'dodging' });
        if (a.special === 'disengage') c.turn.disengaged = true;
        if (a.special === 'actionSurge') c.turn.actions += 1;
        this.log.push({ type: 'special', id, special: a.special });
        break;
    }
    const w = this.winner();
    if (w && !this.ended) {
      this.ended = w;
      this.log.push({ type: 'battleEnd', winner: w });
    }
    return { ok: true };
  }

  // ---------- rules ----------

  attackMode(attacker: Combatant, target: Combatant, a: AttackAction): { advantage: boolean; disadvantage: boolean } {
    const dist = this.distanceFeet(attacker, target);
    const tc = this.conditionSet(target);
    const ac = this.conditionSet(attacker);
    let adv = false;
    let dis = false;
    if (tc.has('paralyzed') || tc.has('stunned') || tc.has('restrained') || tc.has('unconscious')) adv = true;
    if (tc.has('prone')) {
      if (dist <= TILE_FEET) adv = true;
      else dis = true;
    }
    if (tc.has('dodging')) dis = true;
    if (ac.has('poisoned') || ac.has('frightened') || ac.has('restrained') || ac.has('prone')) dis = true;
    if (attacker.traits?.includes('packTactics') && this.alliesOf(attacker).some((al) => !isIncapacitated(this.conditionSet(al)) && tileDistance(al.pos, target.pos) <= 1)) adv = true;
    if (!a.melee) {
      if (this.enemiesOf(attacker).some((e) => !isIncapacitated(this.conditionSet(e)) && tileDistance(e.pos, attacker.pos) <= 1)) dis = true;
      if (dist > a.range) dis = true;
    }
    return { advantage: adv, disadvantage: dis };
  }

  /** Chance to hit before rolling, for the UI and the AI. */
  hitChance(attacker: Combatant, target: Combatant, a: AttackAction): number {
    const need = target.ac - a.attackBonus - (this.has(attacker, 'blessed') ? 2.5 : 0);
    const p = Math.min(0.95, Math.max(0.05, (21 - need) / 20));
    const { advantage, disadvantage } = this.attackMode(attacker, target, a);
    const mode = resolveMode(advantage, disadvantage);
    if (mode === 'advantage') return 1 - (1 - p) ** 2;
    if (mode === 'disadvantage') return p * p;
    return p;
  }

  private resolveAttack(attacker: Combatant, target: Combatant, a: AttackAction, index: number, opportunity: boolean): void {
    const { advantage, disadvantage } = this.attackMode(attacker, target, a);
    const mode = resolveMode(advantage, disadvantage);
    const roll = rollD20(this.dice, a.attackBonus, mode);
    const bless = this.has(attacker, 'blessed') ? this.dice.d(4) : undefined;
    const total = roll.total + (bless ?? 0);
    const hit = roll.natural === 20 || (roll.natural !== 1 && total >= target.ac);
    const close = this.distanceFeet(attacker, target) <= TILE_FEET;
    const tc = this.conditionSet(target);
    const crit = hit && (roll.natural === 20 || (close && (tc.has('paralyzed') || tc.has('unconscious'))));
    this.log.push({ type: 'attack', attacker: attacker.id, target: target.id, action: a.id, roll, bless, ac: target.ac, hit, crit, opportunity: opportunity || undefined });
    if (!hit) return;
    const dmg = a.damageSequence?.[index] ?? a.damage;
    const mult = crit ? 2 : 1;
    const rolls = [rollDice(this.dice, dmg.dice, mult)];
    let sneak = false;
    // Sneak Attack: once per turn, with advantage or an active ally next to the target (and no disadvantage).
    if (attacker.sneakAttackDice && a.sneakEligible && !attacker.turn.sneakUsed) {
      const allyNear = this.alliesOf(attacker).some((al) => !isIncapacitated(this.conditionSet(al)) && tileDistance(al.pos, target.pos) <= 1);
      if (mode === 'advantage' || (allyNear && mode !== 'disadvantage')) {
        attacker.turn.sneakUsed = true;
        sneak = true;
        rolls.push(rollDice(this.dice, `${attacker.sneakAttackDice}d6`, mult));
      }
    }
    this.dealDamageRolls(target, rolls, dmg.type, sneak);
    if (a.onHit && this.isActive(target)) this.applyOnHit(attacker, target, a.onHit);
  }

  private applyOnHit(source: Combatant, target: Combatant, e: OnHitEffect): void {
    const saved = e.save ? this.savingThrow(target, e.save.ability, e.save.dc) : false;
    if (e.damage) {
      const roll = rollDice(this.dice, e.damage.dice);
      if (!saved) this.dealDamage(target, roll, e.damage.type);
      else if (e.save?.halfOnSuccess) this.dealDamage(target, { ...roll, total: Math.floor(roll.total / 2) }, e.damage.type);
    }
    if (e.condition && !saved && this.isActive(target)) this.addCondition(target, { ...e.condition, sourceId: source.id });
  }

  saveModifier(c: Combatant, ability: Ability): number {
    return abilityModifier(c.abilities[ability]) + (c.saveProficiencies.includes(ability) ? c.proficiency : 0);
  }

  /** Roll a saving throw. Returns true on success. */
  savingThrow(c: Combatant, ability: Ability, dc: number): boolean {
    const conds = this.conditionSet(c);
    if (autoFailsSave(conds, ability)) {
      this.log.push({ type: 'save', target: c.id, ability, dc, roll: null, success: false, autoFail: true });
      return false;
    }
    const adv = ability === 'dex' && conds.has('dodging');
    const dis = (ability === 'dex' && conds.has('restrained')) || (!!c.panicky && conds.has('frightened'));
    const roll = rollD20(this.dice, this.saveModifier(c, ability), resolveMode(adv, dis));
    const bless = conds.has('blessed') ? this.dice.d(4) : undefined;
    const success = roll.total + (bless ?? 0) >= dc;
    this.log.push({ type: 'save', target: c.id, ability, dc, roll, bless, success });
    return success;
  }

  private dealDamage(target: Combatant, roll: DiceRoll, type: DamageType): void {
    this.dealDamageRolls(target, [roll], type, false);
  }

  private dealDamageRolls(target: Combatant, rolls: DiceRoll[], type: DamageType, sneak: boolean): void {
    let amount = rolls.reduce((s, r) => s + r.total, 0);
    let modifier: 'resisted' | 'vulnerable' | 'immune' | undefined;
    if (target.immunities?.includes(type)) {
      amount = 0;
      modifier = 'immune';
    } else if (target.resistances?.includes(type)) {
      amount = Math.floor(amount / 2);
      modifier = 'resisted';
    } else if (target.vulnerabilities?.includes(type)) {
      amount *= 2;
      modifier = 'vulnerable';
    }
    this.log.push({ type: 'damage', target: target.id, amount, damageType: type, rolls, modifier, sneak: sneak || undefined });
    if (target.hp <= 0 || amount <= 0) return;
    target.hp = Math.max(0, target.hp - amount);
    if (target.hp === 0) {
      if (target.kind === 'hero') {
        this.addCondition(target, { type: 'unconscious' });
        this.addCondition(target, { type: 'prone' });
        this.log.push({ type: 'down', id: target.id });
      } else {
        target.dead = true;
        target.conditions = [];
        this.log.push({ type: 'death', id: target.id });
      }
    }
  }

  private heal(source: Combatant, target: Combatant, roll: DiceRoll): void {
    if (target.dead) return;
    const wasDown = target.hp === 0;
    const amount = Math.min(target.maxHp - target.hp, roll.total);
    target.hp += amount;
    this.log.push({ type: 'heal', source: source.id, target: target.id, amount, roll });
    if (wasDown && target.hp > 0) {
      this.removeCondition(target, 'unconscious');
      this.log.push({ type: 'revive', id: target.id });
    }
  }

  addCondition(c: Combatant, cond: Condition): void {
    if (c.conditionImmunities?.includes(cond.type)) return;
    const existing = c.conditions.find((x) => x.type === cond.type);
    if (existing) {
      if (existing.rounds !== undefined && (cond.rounds === undefined || cond.rounds > existing.rounds)) existing.rounds = cond.rounds;
      return;
    }
    c.conditions.push({ ...cond, saveEnds: cond.saveEnds ? { ...cond.saveEnds } : undefined });
    this.log.push({ type: 'condition', target: c.id, condition: cond.type, added: true });
  }

  removeCondition(c: Combatant, type: ConditionType): void {
    const before = c.conditions.length;
    c.conditions = c.conditions.filter((x) => x.type !== type);
    if (c.conditions.length !== before) this.log.push({ type: 'condition', target: c.id, condition: type, added: false });
  }
}
