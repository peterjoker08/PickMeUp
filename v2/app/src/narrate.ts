import type { Battle, BattleEvent } from '@pickmeup/rules';

const ABIL: Record<string, string> = { str: 'Str', dex: 'Dex', con: 'Con', int: 'Int', wis: 'Wis', cha: 'Cha' };

/** One readable line per event, for the battle log. Returns null for events not worth a line. */
export function narrate(b: Battle, e: BattleEvent): string | null {
  const n = (id: string) => b.get(id).name;
  switch (e.type) {
    case 'attack': {
      const dice = e.roll.dice.length > 1 ? `[${e.roll.dice.join(', ')}]` : `${e.roll.natural}`;
      const bless = e.bless ? ` +${e.bless} bless` : '';
      const verdict = e.crit ? 'CRITICAL' : e.hit ? 'hit' : 'miss';
      const action = b.get(e.attacker).actions.find((a) => a.id === e.action)?.name ?? e.action;
      return `${e.opportunity ? 'Opportunity: ' : ''}${n(e.attacker)} ${action} → ${n(e.target)}: 🎲${dice}${e.roll.modifier >= 0 ? '+' : ''}${e.roll.modifier}${bless} = ${e.roll.total + (e.bless ?? 0)} vs AC ${e.ac}, ${verdict}`;
    }
    case 'damage':
      return `${n(e.target)} takes ${e.amount} ${e.damageType}${e.sneak ? ' (sneak attack)' : ''}${e.modifier ? ` (${e.modifier})` : ''}`;
    case 'save':
      if (e.autoFail) return `${n(e.target)} automatically fails the ${ABIL[e.ability]} save`;
      return `${n(e.target)} ${ABIL[e.ability]} save: 🎲${e.roll!.natural}${e.roll!.modifier >= 0 ? '+' : ''}${e.roll!.modifier} vs DC ${e.dc}, ${e.success ? 'success' : 'fail'}`;
    case 'heal':
      return `${n(e.source)} heals ${n(e.target)} for ${e.amount}`;
    case 'condition':
      if (e.condition === 'dodging') return null;
      return e.added ? `${n(e.target)} is ${e.condition}` : `${n(e.target)} is no longer ${e.condition}`;
    case 'down':
      return `${n(e.id)} is down!`;
    case 'death':
      return `${n(e.id)} is defeated`;
    case 'revive':
      return `${n(e.id)} gets back up`;
    case 'special':
      return `${n(e.id)} uses ${e.special === 'actionSurge' ? 'Action Surge' : e.special}`;
    case 'battleEnd':
      return e.winner === 'heroes' ? 'Victory!' : 'Defeat…';
    default:
      return null;
  }
}
