import { Color3, DynamicTexture, Mesh, MeshBuilder, Scene, StandardMaterial, Vector3 } from '@babylonjs/core';
import type { Position } from '@pickmeup/rules';
import { DEPLOY, fieldCorners, hexWorld, R, VOIDS, WALLS } from './arena';
import { stoneWall } from './scenery';

const key = (p: Position) => `${p.x},${p.y}`;

export type TileState = 'none' | 'move' | 'target' | 'area';

/** The hex grid the battle is played on (pointy-top, odd rows shifted right, like the rules engine). */
export class Board {
  private tiles = new Map<string, Mesh>();
  private mats: Record<TileState | 'a' | 'b' | 'zone', StandardMaterial>;
  private ring: Mesh;
  private slotLabels: Mesh[] = [];

  constructor(private scene: Scene, readonly width: number, readonly height: number) {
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
      a: mk('tileA', new Color3(0.98, 0.86, 0.66), 0.2, 0.25),
      b: mk('tileB', new Color3(0.98, 0.86, 0.66), 0.15, 0.25),
      none: mk('tileNone', new Color3(0.98, 0.86, 0.66), 0.24, 0.25),
      move: mk('tileMove', new Color3(0.35, 0.6, 1), 0.55, 0.35),
      target: mk('tileTarget', new Color3(0.95, 0.3, 0.25), 0.7, 0.4),
      area: mk('tileArea', new Color3(1, 0.55, 0.2), 0.6, 0.35),
      zone: mk('tileZone', new Color3(1, 0.98, 0.94), 0.62, 0.7),
    };
    const voids = new Set(VOIDS.map(key));
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (voids.has(key({ x, y }))) continue;
        const t = MeshBuilder.CreateCylinder(`tile-${x}-${y}`, { diameter: 2 * R * 0.9, height: 0.04, tessellation: 6 }, scene);
        t.rotation.y = Math.PI / 6; // pointy-top
        t.position = this.world({ x, y });
        t.position.y = 0;
        t.material = this.shade(x, y);
        t.metadata = { tile: { x, y } };
        this.tiles.set(key({ x, y }), t);
      }
    }
    // Low stone walls: each hex's stones line up with its wall neighbours.
    for (const p of WALLS) {
      const at = this.world(p);
      const next = WALLS.find((q) => q !== p && Math.abs(this.world(q).x - at.x) + Math.abs(this.world(q).z - at.z) < 1.5);
      const angle = next ? -Math.atan2(this.world(next).z - at.z, this.world(next).x - at.x) : 0;
      for (const m of stoneWall(scene, `wall-${p.x}-${p.y}`, at, angle, p.x * 31 + p.y * 7 + 1)) m.metadata = { tile: p };
    }
    // Dark edge round the field, so its diamond shape reads at a glance.
    const edgeMat = mk('fieldEdge', new Color3(0.22, 0.14, 0.1), 0.85, 0);
    const cs = fieldCorners(0.45);
    cs.forEach((c, i) => {
      const n = cs[(i + 1) % cs.length]!;
      const len = Math.hypot(n.x - c.x, n.z - c.z);
      const e = MeshBuilder.CreateBox(`fieldEdge-${i}`, { width: len + 0.07, height: 0.02, depth: 0.07 }, scene);
      e.position.set((c.x + n.x) / 2, 0.01, (c.z + n.z) / 2);
      e.rotation.y = -Math.atan2(n.z - c.z, n.x - c.x);
      e.material = edgeMat;
      e.isPickable = false;
    });
    // Numbered deployment slots in the party's corner.
    DEPLOY.forEach((p, i) => {
      const label = MeshBuilder.CreatePlane(`slot-${i + 1}`, { size: 0.6 }, scene);
      const tex = new DynamicTexture(`slotTex-${i + 1}`, { width: 128, height: 128 }, scene, true);
      tex.hasAlpha = true;
      tex.drawText(String(i + 1), null, 92, 'bold 72px sans-serif', i < 4 ? '#b3261e' : '#6b5a48', 'transparent', true);
      const m = new StandardMaterial(`slotMat-${i + 1}`, scene);
      m.diffuseTexture = tex;
      m.emissiveColor = new Color3(0.6, 0.6, 0.6);
      m.specularColor = Color3.Black();
      m.useAlphaFromDiffuseTexture = true;
      label.material = m;
      label.rotation.x = Math.PI / 2;
      label.position = this.world(p);
      label.position.y = 0.035;
      label.isPickable = false;
      this.slotLabels.push(label);
    });
    this.ring = MeshBuilder.CreateTorus('turnRing', { diameter: 0.8, thickness: 0.05, tessellation: 32 }, scene);
    const ringMat = mk('ringMat', new Color3(1, 0.8, 0.3), 1, 0.9);
    this.ring.material = ringMat;
    this.ring.isPickable = false;
    this.ring.position.y = 0.05;
  }

  /** Fade the slot numbers once the fight is under way; the zone tint stays. */
  hideSlotNumbers(): void {
    for (const l of this.slotLabels) l.setEnabled(false);
  }

  /** Grid position to world position. y=0 is the far (enemy) side. */
  world(p: Position): Vector3 {
    const w = hexWorld(p);
    return new Vector3(w.x, 0.02, w.z);
  }

  clear(): void {
    for (const [k, t] of this.tiles) {
      const [x, y] = k.split(',').map(Number) as [number, number];
      t.material = this.shade(x, y);
    }
  }

  /** Three-colour pattern so neighbouring hexes never share a shade. */
  private shade(x: number, y: number): StandardMaterial {
    if (DEPLOY.some((p) => p.x === x && p.y === y)) return this.mats.zone;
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
