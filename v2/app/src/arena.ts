import type { Position } from '@pickmeup/rules';

/**
 * Battlefield layout, shared by the rules setup (main.ts) and the 3D board.
 *
 * The field is a rectangle turned 45 degrees on the ground, so on screen it reads as a
 * diamond: the party's corner is bottom-left and the enemies' corner is top-right.
 * Hexes outside the diamond are "void": blocked for the rules and never drawn.
 */

/** Hex circumradius in world units. A hex is about 1 unit across (5 feet). */
export const R = 0.56;
export const HEX_W = Math.sqrt(3) * R;
export const ROW_H = 1.5 * R;

export const W = 13;
export const H = 15;
/** Half-length of the field along the fight axis (bottom-left to top-right), in world units. */
const HALF_LONG = 5.6;
/** Half-width of the field across the fight axis. */
const HALF_SHORT = 3.4;
/**
 * Angle of the fight axis on the ground. Steeper than 45 degrees so that, after the camera's
 * foreshortening, it reads as a 45-degree diagonal on a portrait phone.
 */
const THETA = (60 * Math.PI) / 180;

/** Grid position to world x/z. y=0 is the far (top) side. */
export function hexWorld(p: Position): { x: number; z: number } {
  return {
    x: HEX_W * (p.x + 0.5 * (p.y & 1)) - (HEX_W * (W - 0.5)) / 2,
    z: (ROW_H * (H - 1)) / 2 - ROW_H * p.y,
  };
}

/** Distances along the fight axis (a, toward the enemy corner) and across it (b). */
export function fieldAxes(x: number, z: number): { a: number; b: number } {
  return { a: x * Math.cos(THETA) + z * Math.sin(THETA), b: -x * Math.sin(THETA) + z * Math.cos(THETA) };
}

/** Whether a world point is on the field, with an optional margin outside it. */
export function onField(x: number, z: number, margin = 0): boolean {
  const { a, b } = fieldAxes(x, z);
  return Math.abs(a) <= HALF_LONG + margin && Math.abs(b) <= HALF_SHORT + margin;
}

/** The four corners of the field in world x/z, going round. */
export function fieldCorners(margin = 0): { x: number; z: number }[] {
  const A = HALF_LONG + margin;
  const B = HALF_SHORT + margin;
  return [[A, B], [A, -B], [-A, -B], [-A, B]].map(([a, b]) => ({
    x: a! * Math.cos(THETA) - b! * Math.sin(THETA),
    z: a! * Math.sin(THETA) + b! * Math.cos(THETA),
  }));
}

export const VOIDS: Position[] = [];
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const w = hexWorld({ x, y });
    if (!onField(w.x, w.z)) VOIDS.push({ x, y });
  }
}

/**
 * The 13-hex deployment zone in the party's corner, in fill order: slot 1 is the front
 * (nearest the enemy) and slot 13 the very back, zigzagging the way Tanshu drew it.
 */
export const DEPLOY: Position[] = [
  { x: 3, y: 9 }, { x: 4, y: 10 }, { x: 2, y: 9 }, { x: 4, y: 11 }, { x: 3, y: 10 },
  { x: 1, y: 9 }, { x: 3, y: 11 }, { x: 2, y: 10 }, { x: 4, y: 12 }, { x: 2, y: 11 },
  { x: 1, y: 10 }, { x: 3, y: 12 }, { x: 1, y: 11 },
];

/** Low stone walls the units can hide behind. */
export const WALLS: Position[] = [
  { x: 2, y: 7 }, { x: 3, y: 7 }, { x: 4, y: 7 },
  { x: 6, y: 8 }, { x: 6, y: 9 }, { x: 7, y: 10 },
];

/** Where the enemies start, in their corner. */
export const ENEMY_START: Position[] = [{ x: 6, y: 1 }, { x: 8, y: 1 }, { x: 8, y: 2 }, { x: 7, y: 0 }];

/** Camera aim: between the deployment zone and the enemy corner. */
export const CAMERA_TARGET = { x: -0.7, z: 0.3 };
