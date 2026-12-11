import { Color3, Mesh, MeshBuilder, Scene, StandardMaterial, Vector3 } from '@babylonjs/core';
import type { Position } from '@pickmeup/rules';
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
  private mats: Record<TileState | 'faint' | 'deploy' | 'enemy', StandardMaterial>;
  private enemies: Position[] = [];
  private deploy: Position[] = [];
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
    // The grid reads as thin drawn outlines; fills appear only where they mean something.
    this.mats = {
      none: mk('tileNone', new Color3(0.98, 0.9, 0.75), 0.06, 0.3),
      deploy: mk('tileDeploy', new Color3(0.93, 0.86, 0.72), 0.62, 0.45),
      enemy: mk('tileEnemy', new Color3(0.85, 0.25, 0.2), 0.4, 0.35),
      move: mk('tileMove', new Color3(0.35, 0.6, 1), 0.55, 0.35),
      target: mk('tileTarget', new Color3(0.95, 0.3, 0.25), 0.7, 0.4),
      faint: mk('tileFaint', new Color3(0.98, 0.86, 0.66), 0.05, 0.25),
      area: mk('tileArea', new Color3(1, 0.55, 0.2), 0.6, 0.35),
    };
    const blockedSet = new Set(blocked.map((p) => `${p.x},${p.y}`));
    // One outline mesh, instanced on every hex: a flat six-sided ring.
    const lineMat = mk('hexLine', new Color3(1, 0.97, 0.9), 0.55, 0.9);
    const lineSrc = MeshBuilder.CreateTorus('hexLineSrc', { diameter: 2 * R * 0.985, thickness: 0.035, tessellation: 6 }, scene);
    lineSrc.rotation.y = Math.PI / 6;
    lineSrc.scaling.y = 0.25;
    lineSrc.material = lineMat;
    lineSrc.isPickable = false;
    lineSrc.setEnabled(false);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const t = MeshBuilder.CreateCylinder(`tile-${x}-${y}`, { diameter: 2 * R * 0.95, height: 0.02, tessellation: 6 }, scene);
        const line = lineSrc.createInstance(`tileLine-${x}-${y}`);
        line.position = this.world({ x, y });
        line.position.y = 0.025;
        line.isPickable = false;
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

  /** Hexes held by enemies get a red fill; the deploy area a solid light fill. */
  setMarks(enemies: Position[], deploy: Position[]): void {
    this.enemies = enemies;
    this.deploy = deploy;
  }

  private shade(x: number, y: number): StandardMaterial {
    const at = (p: Position) => p.x === x && p.y === y;
    if (this.enemies.some(at)) return this.mats.enemy;
    if (this.deploy.some(at)) return this.mats.deploy;
    return this.mats.none;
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
