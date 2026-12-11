import { describe, expect, it } from 'vitest';
import { averageDice, parseDice, resolveMode, rollD20, rollDice, ScriptedDice, SeededDice } from '../src/dice';

describe('dice', () => {
  it('parses notation', () => {
    expect(parseDice('2d6+3')).toEqual({ count: 2, sides: 6, bonus: 3 });
    expect(parseDice('d20-1')).toEqual({ count: 1, sides: 20, bonus: -1 });
    expect(parseDice('5')).toEqual({ count: 0, sides: 0, bonus: 5 });
    expect(() => parseDice('banana')).toThrow();
  });

  it('is deterministic for a seed', () => {
    const a = new SeededDice(42);
    const b = new SeededDice(42);
    const ra = Array.from({ length: 50 }, () => a.d(20));
    const rb = Array.from({ length: 50 }, () => b.d(20));
    expect(ra).toEqual(rb);
  });

  it('produces every face with roughly even frequency', () => {
    const d = new SeededDice(7);
    const counts = new Array(21).fill(0);
    for (let i = 0; i < 20000; i++) counts[d.d(20)]++;
    for (let f = 1; f <= 20; f++) expect(counts[f]).toBeGreaterThan(850);
    expect(counts[0]).toBe(0);
  });

  it('doubles dice (not the bonus) on a critical', () => {
    const r = rollDice(new ScriptedDice([3, 4]), '1d6+2', 2);
    expect(r.rolls).toEqual([3, 4]);
    expect(r.total).toBe(9);
  });

  it('never returns negative damage', () => {
    expect(rollDice(new ScriptedDice([1]), '1d4-3').total).toBe(0);
  });

  it('takes the higher die with advantage and the lower with disadvantage', () => {
    expect(rollD20(new ScriptedDice([5, 17]), 2, 'advantage').natural).toBe(17);
    expect(rollD20(new ScriptedDice([5, 17]), 2, 'disadvantage').total).toBe(7);
  });

  it('cancels advantage with disadvantage', () => {
    expect(resolveMode(true, true)).toBe('normal');
    expect(resolveMode(true, false)).toBe('advantage');
  });

  it('computes averages', () => {
    expect(averageDice('2d6+3')).toBe(10);
  });

  it('rejects impossible scripted results', () => {
    expect(() => new ScriptedDice([7]).d(6)).toThrow();
  });
});
