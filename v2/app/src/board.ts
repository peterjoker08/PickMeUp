import { Color3, Mesh, MeshBuilder, Scene, StandardMaterial, Vector3 } from '@babylonjs/core';
import { hexDistance, type Position } from '@pickmeup/rules';
import { rockPile } from './scenery';

export type TileState = 'none' | 'move' | 'target' | 'area';

/** Hex circumradius in world units. A hex is about 1 unit across (5 feet). */
const R = 0.56;
const HEX_W = Math.sqrt(3) * R;
const ROW_H = 1.5 * R;

/** Half extents of a width x height grid in world units (tile edges included). */
export function gridBounds(width: number, height: number): { halfW: number; halfD: number } {
  return { halfW: (HEX_W * (width + 0.5)) / 2, halfD: (ROW_H * (height - 1)) / 2 + R };
}

/** The hex grid the battle is played on (pointy-top, odd rows shifted right, like the rules engine). */
export class Board {
  private tiles = new Map<string, Mesh>();
  private mats: Record<TileState | 'a' | 'b' | 'faint', StandardMaterial>;
  /** Hexes near a unit; tiles away from these fade out so the grid has no hard edge. */
  private focus: Position[] = [];
  private ring: Mesh;

  constructor(private scene: Scene, readonly width: number, readonly height: number, blocked: Position[]) {
    const mk = (name: string, c: Color3, alpha = 1, emissive = 0) => {
      const m = new StandardMaterial(name, scene);
      m.diffuseColor = c;
      m.specularColor = Color3.Black();
      m.emissiveColor = c.scale(emissive);
      m.alpha = alpha;
      return m;
    };
    // Light, see-through hexes laid on the ground; highlights are stronger.
    this.mats = {
      a: mk('tileA', new Color3(0.98, 0.86, 0.66), 0.28, 0.25),
      b: mk('tileB', new Color3(0.98, 0.86, 0.66), 0.22, 0.25),
      none: mk('tileNone', new Color3(0.98, 0.86, 0.66), 0.32, 0.25),
      move: mk('tileMove', new Color3(0.35, 0.6, 1), 0.55, 0.35),
      target: mk('tileTarget', new Color3(0.95, 0.3, 0.25), 0.7, 0.4),
      faint: mk('tileFaint', new Color3(0.98, 0.86, 0.66), 0.05, 0.25),
      area: mk('tileArea', new Color3(1, 0.55, 0.2), 0.6, 0.35),
    };
    const blockedSet = new Set(blocked.map((p) => `${p.x},${p.y}`));
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const t = MeshBuilder.CreateCylinder(`tile-${x}-${y}`, { diameter: 2 * R * 0.93, height: 0.04, tessellation: 6 }, scene);
        t.rotation.y = Math.PI / 6; // pointy-top
        t.position = this.world({ x, y });
        t.position.y = 0;
        t.material = this.shade(x, y);
        t.metadata = { tile: { x, y } };
        this.tiles.set(`${x},${y}`, t);
        if (blockedSet.has(`${x},${y}`)) {
          for (const m of rockPile(scene, `pile-${x}-${y}`, this.world({ x, y }), x * 31 + y * 7 + 1)) m.metadata = { tile: { x, y } };
        }
      }
    }
    this.ring = MeshBuilder.CreateTorus('turnRing', { diameter: 0.8, thickness: 0.05, tessellation: 32 }, scene);
    const ringMat = mk('ringMat', new Color3(1, 0.8, 0.3), 1, 0.9);
    this.ring.material = ringMat;
    this.ring.isPickable = false;
    this.ring.position.y = 0.05;
  }

  /** Half extents of the grid in world units, for keeping scenery off it. */
  get bounds(): { halfW: number; halfD: number } {
    return gridBounds(this.width, this.height);
  }

  /** Grid position to world position. y=0 is the far (enemy) side. */
  world(p: Position): Vector3 {
    const x = HEX_W * (p.x + 0.5 * (p.y & 1)) - (HEX_W * (this.width - 0.5)) / 2;
    const z = (ROW_H * (this.height - 1)) / 2 - ROW_H * p.y;
    return new Vector3(x, 0.02, z);
  }

  clear(): void {
    for (const [k, t] of this.tiles) {
      const [x, y] = k.split(',').map(Number) as [number, number];
      t.material = this.shade(x, y);
    }
  }

  /** Three-colour pattern so neighbouring hexes never share a shade. */
  /** Keep full-strength tiles only within a hex of these positions (the units). */
  setFocus(positions: Position[]): void {
    this.focus = positions;
  }

  private shade(x: number, y: number): StandardMaterial {
    if (this.focus.length && !this.focus.some((p) => hexDistance(p, { x, y }) <= 1)) return this.mats.faint;
    const q = x - (y - (y & 1)) / 2;
    const k = (((q - y) % 3) + 3) % 3;
    return k === 0 ? this.mats.a : k === 1 ? this.mats.b : this.mats.none;
  }

  mark(positions: Position[], state: TileState): void {
    for (const p of positions) {
      const t = this.tiles.get(`${p.x},${p.y}`);
      if (t) t.material = this.mats[state];
    }
  }

  showRing(p: Position | null): void {
    this.ring.setEnabled(!!p);
    if (p) {
      const w = this.world(p);
      this.ring.position.x = w.x;
      this.ring.position.z = w.z;
    }
  }
}
