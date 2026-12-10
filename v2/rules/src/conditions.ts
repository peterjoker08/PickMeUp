import type { Ability } from './abilities';
import type { ConditionType } from './types';

/** Short tooltips for the UI. Paraphrased from the SRD 5.1 conditions appendix. */
export const CONDITION_INFO: Record<ConditionType, string> = {
  prone: 'Knocked down. Melee attacks against it have advantage, ranged attacks disadvantage. Standing up costs half its movement.',
  poisoned: 'Disadvantage on attack rolls.',
  frightened: 'Disadvantage on attack rolls.',
  paralyzed: 'Can’t move or act. Fails Strength and Dexterity saves. Attacks against it have advantage, and hits from within 5 feet are critical.',
  stunned: 'Can’t move or act. Fails Strength and Dexterity saves. Attacks against it have advantage.',
  restrained: 'Speed 0. Its attacks have disadvantage, attacks against it have advantage, disadvantage on Dexterity saves.',
  unconscious: 'Down at 0 HP. Can’t move or act. Attacks against it have advantage, and hits from within 5 feet are critical. Healing brings it back.',
  blessed: 'Adds 1d4 to attack rolls and saving throws.',
  dodging: 'Attacks against it have disadvantage, and it has advantage on Dexterity saves.',
};

export function isIncapacitated(types: Set<ConditionType>): boolean {
  return types.has('paralyzed') || types.has('stunned') || types.has('unconscious');
}

export function autoFailsSave(types: Set<ConditionType>, ability: Ability): boolean {
  return isIncapacitated(types) && (ability === 'str' || ability === 'dex');
}
