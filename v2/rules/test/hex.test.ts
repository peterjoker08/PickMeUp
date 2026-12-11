import { describe, expect, it } from 'vitest';
import { hexDistance, hexNeighbors } from '../src/hex';

describe('hex grid', () => {
  it('every hex has six neighbours, all at distance 1', () => {
    for (const p of [{ x: 3, y: 2 }, { x: 3, y: 3 }]) {
      const n = hexNeighbors(p);
      expect(n).toHaveLength(6);
      expect(new Set(n.map((q) => `${q.x},${q.y}`)).size).toBe(6);
      for (const q of n) expect(hexDistance(p, q)).toBe(1);
    }
  });

  it('odd rows are shifted right', () => {
    const keys = (p: { x: number; y: number }) => hexNeighbors(p).map((q) => `${q.x},${q.y}`).sort();
    expect(keys({ x: 2, y: 2 })).toEqual(['1,1', '1,2', '1,3', '2,1', '2,3', '3,2'].sort());
    expect(keys({ x: 2, y: 3 })).toEqual(['1,3', '2,2', '2,4', '3,2', '3,3', '3,4'].sort());
  });

  it('measures distance along rows and diagonals', () => {
    expect(hexDistance({ x: 0, y: 0 }, { x: 5, y: 0 })).toBe(5);
    expect(hexDistance({ x: 0, y: 0 }, { x: 0, y: 4 })).toBe(4);
    expect(hexDistance({ x: 0, y: 0 }, { x: 2, y: 4 })).toBe(4);
    expect(hexDistance({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5);
    expect(hexDistance({ x: 4, y: 1 }, { x: 1, y: 6 })).toBe(hexDistance({ x: 1, y: 6 }, { x: 4, y: 1 }));
  });
});
