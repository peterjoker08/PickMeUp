import type { Position } from './types';

/**
 * Hex grid geometry. Positions are "odd-r" offset coordinates: pointy-top hexes in
 * rows, with odd rows shifted half a hex to the right. Each hex is 5 feet across,
 * and every creature has six neighbours (the hex-grid variant of the D&D grid rules).
 */

function toCube(p: Position): { q: number; r: number; s: number } {
  const q = p.x - (p.y - (p.y & 1)) / 2;
  const r = p.y;
  return { q, r, s: -q - r };
}

/** Distance in hexes. */
export function hexDistance(a: Position, b: Position): number {
  const ca = toCube(a);
  const cb = toCube(b);
  return Math.max(Math.abs(ca.q - cb.q), Math.abs(ca.r - cb.r), Math.abs(ca.s - cb.s));
}

const EVEN_ROW: [number, number][] = [[1, 0], [-1, 0], [0, -1], [-1, -1], [0, 1], [-1, 1]];
const ODD_ROW: [number, number][] = [[1, 0], [-1, 0], [1, -1], [0, -1], [1, 1], [0, 1]];

/** The six neighbouring hexes (some may be off the board). */
export function hexNeighbors(p: Position): Position[] {
  const dirs = p.y & 1 ? ODD_ROW : EVEN_ROW;
  return dirs.map(([dx, dy]) => ({ x: p.x + dx, y: p.y + dy }));
}
