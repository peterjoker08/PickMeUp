import { MONSTERS } from './data/monsters';

/** SRD 5.1 XP thresholds per character, levels 1-20: [easy, medium, hard, deadly]. */
export const XP_THRESHOLDS: [number, number, number, number][] = [
  [0, 0, 0, 0],
  [25, 50, 75, 100], [50, 100, 150, 200], [75, 150, 225, 400], [125, 250, 375, 500], [250, 500, 750, 1100],
  [300, 600, 900, 1400], [350, 750, 1100, 1700], [450, 900, 1400, 2100], [550, 1100, 1600, 2400], [600, 1200, 1900, 2800],
  [800, 1600, 2400, 3600], [1000, 2000, 3000, 4500], [1100, 2200, 3400, 5100], [1250, 2500, 3800, 5700], [1400, 2800, 4300, 6400],
  [1600, 3200, 4800, 7200], [2000, 3900, 5900, 8800], [2100, 4200, 6300, 9500], [2400, 4900, 7300, 10900], [2800, 5700, 8500, 12700],
];

export type Difficulty = 'trivial' | 'easy' | 'medium' | 'hard' | 'deadly';

export function encounterMultiplier(monsterCount: number): number {
  if (monsterCount <= 1) return 1;
  if (monsterCount === 2) return 1.5;
  if (monsterCount <= 6) return 2;
  if (monsterCount <= 10) return 2.5;
  if (monsterCount <= 14) return 3;
  return 4;
}

/** Rate an encounter for a party, using the SRD's adjusted-XP method. */
export function rateEncounter(partyLevels: number[], monsterIds: string[]): { adjustedXp: number; difficulty: Difficulty; rawXp: number } {
  const rawXp = monsterIds.reduce((sum, id) => {
    const m = MONSTERS[id];
    if (!m) throw new Error(`Unknown monster ${id}`);
    return sum + m.xp;
  }, 0);
  const adjustedXp = rawXp * encounterMultiplier(monsterIds.length);
  const t = [0, 0, 0, 0];
  for (const lvl of partyLevels) {
    const row = XP_THRESHOLDS[Math.min(20, Math.max(1, lvl))]!;
    for (let i = 0; i < 4; i++) t[i]! += row[i]!;
  }
  let difficulty: Difficulty = 'trivial';
  if (adjustedXp >= t[3]!) difficulty = 'deadly';
  else if (adjustedXp >= t[2]!) difficulty = 'hard';
  else if (adjustedXp >= t[1]!) difficulty = 'medium';
  else if (adjustedXp >= t[0]!) difficulty = 'easy';
  return { adjustedXp, difficulty, rawXp };
}
