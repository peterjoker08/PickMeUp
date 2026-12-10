import { Color3, Mesh, MeshBuilder, Scene, StandardMaterial, Vector3 } from '@babylonjs/core';
import type { Position } from '@pickmeup/rules';

export type TileState = 'none' | 'move' | 'target' | 'area';

/** The grid the battle is played on. One tile = 1 world unit = 5 feet. */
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
      none: mk('tileNone', new Color3(0.27, 0.29, 0.25)),
      move: mk('tileMove', new Color3(0.26, 0.4, 0.62), 1, 0.12),
      target: mk('tileTarget', new Color3(0.85, 0.3, 0.25), 1, 0.3),
      area: mk('tileArea', new Color3(0.8, 0.5, 0.2), 1, 0.2),
    };
    const base = MeshBuilder.CreateBox('boardBase', { width: width + 0.4, height: 0.3, depth: height + 0.4 }, scene);
    base.position.y = -0.16;
    base.material = mk('baseMat', new Color3(0.16, 0.15, 0.14));
    base.isPickable = false;
    const blockedSet = new Set(blocked.map((p) => `${p.x},${p.y}`));
    const stone = mk('stone', new Color3(0.45, 0.43, 0.48));
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const t = MeshBuilder.CreateBox(`tile-${x}-${y}`, { width: 0.94, height: 0.04, depth: 0.94 }, scene);
        t.position = this.world({ x, y });
        t.position.y = 0;
        t.material = (x + y) % 2 ? this.mats.a : this.mats.b;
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
    return new Vector3(p.x - (this.width - 1) / 2, 0.02, (this.height - 1) / 2 - p.y);
  }

  clear(): void {
    for (const [k, t] of this.tiles) {
      const [x, y] = k.split(',').map(Number) as [number, number];
      t.material = (x + y) % 2 ? this.mats.a : this.mats.b;
    }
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
