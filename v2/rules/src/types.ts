import type { Ability, AbilityScores } from './abilities';

export type DamageType =
  | 'bludgeoning' | 'piercing' | 'slashing'
  | 'fire' | 'cold' | 'lightning' | 'thunder' | 'acid' | 'poison'
  | 'radiant' | 'necrotic' | 'force' | 'psychic';

export type ConditionType =
  | 'prone'
  | 'poisoned'
  | 'frightened'
  | 'paralyzed'
  | 'stunned'
  | 'restrained'
  | 'unconscious'
  | 'blessed'
  | 'dodging';

export interface Condition {
  type: ConditionType;
  /** Rounds left, counted down at the end of the affected creature's turn. Undefined = until removed. */
  rounds?: number;
  /** Repeat this save at the end of each of the creature's turns to end it. */
  saveEnds?: { ability: Ability; dc: number };
  sourceId?: string;
}

/** What happens to a target when an action lands (or a save fails). */
export interface OnHitEffect {
  /** Extra damage, e.g. a giant spider's poison. Halved on a successful save if `save` is given. */
  damage?: { dice: string; type: DamageType };
  condition?: Omit<Condition, 'sourceId'>;
  /** Target makes this save to avoid the effect. */
  save?: { ability: Ability; dc: number; halfOnSuccess?: boolean };
}

/** 'free' costs nothing (Action Surge). */
export type ActionCost = 'action' | 'bonus' | 'free';

interface ActionBase {
  id: string;
  name: string;
  cost: ActionCost;
  /** Spell slot level used, 0 for cantrips/non-spells. */
  slotLevel?: number;
  /** Uses per rest (e.g. Second Wind). */
  usesPerRest?: number;
  /** Range in feet. Melee reach is 5. */
  range: number;
  /** Long range (disadvantage beyond `range`). */
  longRange?: number;
}

/** Roll to hit against AC. */
export interface AttackAction extends ActionBase {
  kind: 'attack';
  attackBonus: number;
  damage: { dice: string; type: DamageType };
  /** Number of attacks made with one use (Multiattack / Extra Attack / Scorching Ray). */
  attacks?: number;
  /** Different damage per attack in a Multiattack (index = attack number). Falls back to `damage`. */
  damageSequence?: { dice: string; type: DamageType }[];
  melee: boolean;
  /** Finesse or ranged weapon: eligible for Sneak Attack. */
  sneakEligible?: boolean;
  spell?: boolean;
  onHit?: OnHitEffect;
}

/** Target makes a saving throw against a DC. */
export interface SaveAction extends ActionBase {
  kind: 'save';
  save: { ability: Ability; dc: number; halfOnSuccess: boolean };
  damage?: { dice: string; type: DamageType };
  condition?: Omit<Condition, 'sourceId'>;
  /** Area radius in feet around a target point. Undefined = single target. */
  radius?: number;
  spell?: boolean;
}

/** Damage that always hits, e.g. Magic Missile darts. */
export interface AutoHitAction extends ActionBase {
  kind: 'autoHit';
  darts: number;
  damage: { dice: string; type: DamageType };
  spell?: boolean;
}

export interface HealAction extends ActionBase {
  kind: 'heal';
  heal: string;
  /** Healing targets self only. */
  selfOnly?: boolean;
  spell?: boolean;
}

/** Applies a condition to up to `targets` allies (e.g. Bless). */
export interface BuffAction extends ActionBase {
  kind: 'buff';
  condition: Omit<Condition, 'sourceId'>;
  targets: number;
  spell?: boolean;
}

/** Built-in actions: dash, dodge, disengage, action surge. */
export interface SpecialAction extends ActionBase {
  kind: 'special';
  special: 'dash' | 'dodge' | 'disengage' | 'actionSurge';
}

export type ActionDef = AttackAction | SaveAction | AutoHitAction | HealAction | BuffAction | SpecialAction;

export type Team = 'heroes' | 'enemies';

export interface Position {
  x: number;
  y: number;
}

/** Everything the combat engine needs to know about a creature. */
export interface CombatantTemplate {
  id: string;
  name: string;
  team: Team;
  kind: 'hero' | 'monster';
  level: number;
  abilities: AbilityScores;
  proficiency: number;
  saveProficiencies: Ability[];
  ac: number;
  maxHp: number;
  /** Speed in feet. */
  speed: number;
  actions: ActionDef[];
  resistances?: DamageType[];
  vulnerabilities?: DamageType[];
  immunities?: DamageType[];
  conditionImmunities?: ConditionType[];
  traits?: Trait[];
  /** Rogue sneak attack dice count. */
  sneakAttackDice?: number;
  /** Spell slots by level (index 1..9). */
  spellSlots?: number[];
  /** Low-talent heroes: disadvantage on saves while frightened, and a chance to freeze. */
  panicky?: boolean;
}

export type Trait = 'packTactics' | 'undead' | 'darkvision';
