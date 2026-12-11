import { Color3, Mesh, MeshBuilder, Scene, StandardMaterial, Vector3 } from '@babylonjs/core';
import type { Position } from '@pickmeup/rules';

export type TileState = 'none' | 'move' | 'target' | 'area';

/** Hex circumradius in world units. A hex is about 1 unit across (5 feet). */
const R = 0.56;
const HEX_W = Math.sqrt(3) * R;
const ROW_H = 1.5 * R;

/** The hex grid the battle is played on (pointy-top, odd rows shifted right, like the rules engine). */
export class Board {
  private tiles = new Map<string, Mesh>();
  private mats: Record<TileState | 'a' | 'b', StandardMaterial>;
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
    this.mats = {
      a: mk('tileA', new Color3(0.27, 0.29, 0.25)),
      b: mk('tileB', new Color3(0.24, 0.26, 0.22)),
      none: mk('tileNone', new Color3(0.3, 0.32, 0.27)),
      move: mk('tileMove', new Color3(0.26, 0.4, 0.62), 1, 0.12),
      target: mk('tileTarget', new Color3(0.85, 0.3, 0.25), 1, 0.3),
      area: mk('tileArea', new Color3(0.8, 0.5, 0.2), 1, 0.2),
    };
    const base = MeshBuilder.CreateBox('boardBase', { width: HEX_W * (width + 0.5) + 0.3, height: 0.3, depth: ROW_H * (height - 1) + 2 * R + 0.3 }, scene);
    base.position.y = -0.16;
    base.material = mk('baseMat', new Color3(0.16, 0.15, 0.14));
    base.isPickable = false;
    const blockedSet = new Set(blocked.map((p) => `${p.x},${p.y}`));
    const stone = mk('stone', new Color3(0.45, 0.43, 0.48));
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
          const pillar = MeshBuilder.CreateCylinder(`pillar-${x}-${y}`, { diameterTop: 0.6, diameterBottom: 0.75, height: 1.3, tessellation: 8 }, scene);
          pillar.position = this.world({ x, y }).add(new Vector3(0, 0.65, 0));
          pillar.material = stone;
          pillar.metadata = { tile: { x, y } };
        }
      }
    }
    this.ring = MeshBuilder.CreateTorus('turnRing', { diameter: 0.8, thickness: 0.05, tessellation: 32 }, scene);
    const ringMat = mk('ringMat', new Color3(1, 0.8, 0.3), 1, 0.9);
    this.ring.material = ringMat;
    this.ring.isPickable = false;
    this.ring.position.y = 0.04;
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
  private shade(x: number, y: number): StandardMaterial {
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
