import { clock } from './speed';
import {
  Color3, Mesh, MeshBuilder, Scene, StandardMaterial, TransformNode, Vector3,
} from '@babylonjs/core';

/**
 * Placeholder character: a faceless jointed mannequin built from primitives.
 * Same joint layout as a Mixamo humanoid (hips, spine, head, arms, legs), so a
 * rigged model (for example Mixamo Y Bot) can replace it later without changing
 * the battle code. All animation is procedural.
 */

export type PropKind = 'sword' | 'shortsword' | 'staff' | 'bow' | 'mace' | 'claws' | 'axe' | 'none';

export interface MannequinStyle {
  color: Color3;
  scale: number;
  prop: PropKind;
  /** Extra head shape for telling classes apart. */
  hat?: 'hood' | 'pointed' | 'helm' | 'halo' | 'horns' | 'ears' | 'none';
}

type Mode = 'idle' | 'walk' | 'attack' | 'down' | 'dead';

const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

export class Mannequin {
  readonly root: TransformNode;
  private hips: TransformNode;
  private spine: TransformNode;
  private lShoulder: TransformNode;
  private rShoulder: TransformNode;
  private lElbow!: TransformNode;
  private rElbow!: TransformNode;
  private lHip: TransformNode;
  private rHip: TransformNode;
  private lKnee!: TransformNode;
  private rKnee!: TransformNode;
  private mat: StandardMaterial;
  private meshes: Mesh[] = [];
  private mode: Mode = 'idle';
  private t = Math.random() * 10;
  private attackT = -1;
  private flashT = 0;
  private downT = 0;
  private fade = 1;
  private observer: ReturnType<Scene['onBeforeRenderObservable']['add']>;

  constructor(private scene: Scene, readonly id: string, style: MannequinStyle) {
    this.root = new TransformNode(`m-${id}`, scene);
    this.root.scaling.setAll(style.scale);
    this.mat = new StandardMaterial(`mat-${id}`, scene);
    this.mat.diffuseColor = style.color;
    this.mat.specularColor = new Color3(0.15, 0.15, 0.15);
    const jointMat = new StandardMaterial(`jmat-${id}`, scene);
    jointMat.diffuseColor = style.color.scale(0.6);
    jointMat.specularColor = new Color3(0.1, 0.1, 0.1);

    const node = (name: string, parent: TransformNode, x: number, y: number, z = 0) => {
      const n = new TransformNode(`${id}-${name}`, scene);
      n.parent = parent;
      n.position.set(x, y, z);
      return n;
    };
    const capsule = (name: string, parent: TransformNode, height: number, radius: number, down = true, mat = this.mat) => {
      const m = MeshBuilder.CreateCapsule(`${id}-${name}`, { height, radius, tessellation: 10, subdivisions: 1 }, scene);
      m.parent = parent;
      m.position.y = down ? -height / 2 : height / 2;
      m.material = mat;
      this.track(m);
      return m;
    };
    const ball = (name: string, parent: TransformNode, d: number, y = 0, mat = jointMat) => {
      const m = MeshBuilder.CreateSphere(`${id}-${name}`, { diameter: d, segments: 8 }, scene);
      m.parent = parent;
      m.position.y = y;
      m.material = mat;
      this.track(m);
      return m;
    };

    this.hips = node('hips', this.root, 0, 0.56);
    const pelvis = MeshBuilder.CreateSphere(`${id}-pelvis`, { diameterX: 0.3, diameterY: 0.16, diameterZ: 0.2, segments: 8 }, scene);
    pelvis.parent = this.hips;
    pelvis.material = this.mat;
    this.track(pelvis);
    this.spine = node('spine', this.hips, 0, 0.06);
    capsule('torso', this.spine, 0.42, 0.15, false);
    const chest = MeshBuilder.CreateSphere(`${id}-chest`, { diameterX: 0.4, diameterY: 0.2, diameterZ: 0.24, segments: 8 }, scene);
    chest.parent = this.spine;
    chest.position.y = 0.32;
    chest.material = this.mat;
    this.track(chest);
    const neck = node('neck', this.spine, 0, 0.44);
    ball('neckJoint', neck, 0.08);
    const head = node('head', neck, 0, 0.13);
    const skull = MeshBuilder.CreateSphere(`${id}-skull`, { diameterX: 0.19, diameterY: 0.23, diameterZ: 0.2, segments: 10 }, scene);
    skull.parent = head;
    skull.material = this.mat;
    this.track(skull);
    this.addHat(head, style.hat ?? 'none', jointMat);

    this.lShoulder = node('lShoulder', this.spine, -0.23, 0.36);
    this.rShoulder = node('rShoulder', this.spine, 0.23, 0.36);
    for (const [s, side] of [[this.lShoulder, 'l'], [this.rShoulder, 'r']] as const) {
      ball(`${side}ShoulderJoint`, s, 0.1);
      capsule(`${side}Upper`, s, 0.27, 0.05);
      const elbow = node(`${side}Elbow`, s, 0, -0.27);
      ball(`${side}ElbowJoint`, elbow, 0.08);
      capsule(`${side}Fore`, elbow, 0.25, 0.045);
      ball(`${side}Hand`, elbow, 0.08, -0.27, this.mat);
      if (side === 'l') this.lElbow = elbow;
      else this.rElbow = elbow;
    }
    this.lHip = node('lHip', this.hips, -0.09, -0.04);
    this.rHip = node('rHip', this.hips, 0.09, -0.04);
    for (const [h, side] of [[this.lHip, 'l'], [this.rHip, 'r']] as const) {
      capsule(`${side}Thigh`, h, 0.27, 0.06);
      const knee = node(`${side}Knee`, h, 0, -0.27);
      ball(`${side}KneeJoint`, knee, 0.09);
      capsule(`${side}Shin`, knee, 0.25, 0.05);
      const foot = MeshBuilder.CreateBox(`${id}-${side}Foot`, { width: 0.08, height: 0.05, depth: 0.15 }, scene);
      foot.parent = knee;
      foot.position.set(0, -0.26, 0.03);
      foot.material = this.mat;
      this.track(foot);
      if (side === 'l') this.lKnee = knee;
      else this.rKnee = knee;
    }
    // Arms hang slightly out, like an A-pose relaxing.
    this.lShoulder.rotation.z = -0.12;
    this.rShoulder.rotation.z = 0.12;
    this.addProp(style.prop);

    this.observer = scene.onBeforeRenderObservable.add(() => this.update((scene.getEngine().getDeltaTime() / 1000) * clock.scale));
  }

  private track(m: Mesh): void {
    m.isPickable = true;
    m.metadata = { unitId: this.id };
    this.meshes.push(m);
  }

  private addHat(head: TransformNode, hat: NonNullable<MannequinStyle['hat']>, mat: StandardMaterial): void {
    const s = this.scene;
    let m: Mesh | null = null;
    if (hat === 'pointed') {
      m = MeshBuilder.CreateCylinder(`${this.id}-hat`, { diameterTop: 0, diameterBottom: 0.26, height: 0.3, tessellation: 12 }, s);
      m.position.y = 0.2;
    } else if (hat === 'hood') {
      m = MeshBuilder.CreateSphere(`${this.id}-hat`, { diameter: 0.25, segments: 8, slice: 0.6 }, s);
      m.position.y = 0.02;
      m.position.z = -0.02;
    } else if (hat === 'helm') {
      m = MeshBuilder.CreateCylinder(`${this.id}-hat`, { diameter: 0.23, height: 0.12, tessellation: 12 }, s);
      m.position.y = 0.07;
    } else if (hat === 'halo') {
      m = MeshBuilder.CreateTorus(`${this.id}-hat`, { diameter: 0.22, thickness: 0.02, tessellation: 16 }, s);
      m.position.y = 0.2;
      const gold = new StandardMaterial(`${this.id}-gold`, s);
      gold.diffuseColor = new Color3(1, 0.85, 0.35);
      gold.emissiveColor = new Color3(0.5, 0.4, 0.1);
      m.material = gold;
    } else if (hat === 'horns' || hat === 'ears') {
      for (const side of [-1, 1]) {
        const h = MeshBuilder.CreateCylinder(`${this.id}-hat${side}`, { diameterTop: 0, diameterBottom: 0.05, height: hat === 'horns' ? 0.14 : 0.12, tessellation: 6 }, s);
        h.parent = head;
        h.position.set(side * 0.09, 0.08, 0);
        h.rotation.z = -side * (hat === 'horns' ? 0.4 : 1.1);
        h.material = mat;
        this.track(h);
      }
      return;
    }
    if (m) {
      m.parent = head;
      if (!m.material) m.material = mat;
      this.track(m);
    }
  }

  private addProp(kind: PropKind): void {
    if (kind === 'none' || kind === 'claws') return;
    const s = this.scene;
    const metal = new StandardMaterial(`${this.id}-metal`, s);
    metal.diffuseColor = new Color3(0.78, 0.8, 0.85);
    metal.specularColor = new Color3(0.6, 0.6, 0.6);
    const wood = new StandardMaterial(`${this.id}-wood`, s);
    wood.diffuseColor = new Color3(0.45, 0.3, 0.18);
    const hand = new TransformNode(`${this.id}-grip`, s);
    hand.parent = kind === 'bow' ? this.lElbow : this.rElbow;
    hand.position.y = -0.27;
    const add = (m: Mesh, mat: StandardMaterial) => {
      m.parent = hand;
      m.material = mat;
      this.track(m);
      return m;
    };
    if (kind === 'sword' || kind === 'shortsword') {
      const len = kind === 'sword' ? 0.5 : 0.34;
      const blade = add(MeshBuilder.CreateBox(`${this.id}-blade`, { width: 0.04, height: len, depth: 0.012 }, s), metal);
      blade.position.set(0, 0, len / 2 + 0.05);
      blade.rotation.x = Math.PI / 2;
      const guard = add(MeshBuilder.CreateBox(`${this.id}-guard`, { width: 0.14, height: 0.025, depth: 0.025 }, s), wood);
      guard.position.z = 0.05;
    } else if (kind === 'staff') {
      const pole = add(MeshBuilder.CreateCylinder(`${this.id}-staff`, { diameter: 0.03, height: 1.0, tessellation: 6 }, s), wood);
      pole.position.y = 0.15;
      const orb = MeshBuilder.CreateSphere(`${this.id}-orb`, { diameter: 0.09, segments: 8 }, s);
      const glow = new StandardMaterial(`${this.id}-glow`, s);
      glow.emissiveColor = new Color3(0.3, 0.8, 1);
      add(orb, glow).position.y = 0.67;
    } else if (kind === 'bow') {
      const arc = add(MeshBuilder.CreateTorus(`${this.id}-bow`, { diameter: 0.6, thickness: 0.025, tessellation: 20, arc: 0.5 } as never, s), wood);
      arc.rotation.z = Math.PI / 2;
    } else if (kind === 'mace' || kind === 'axe') {
      const shaft = add(MeshBuilder.CreateCylinder(`${this.id}-shaft`, { diameter: 0.03, height: 0.42, tessellation: 6 }, s), wood);
      shaft.rotation.x = Math.PI / 2;
      shaft.position.z = 0.18;
      const head = kind === 'mace'
        ? MeshBuilder.CreateSphere(`${this.id}-mhead`, { diameter: 0.11, segments: 6 }, s)
        : MeshBuilder.CreateBox(`${this.id}-ahead`, { width: 0.02, height: 0.16, depth: 0.12 }, s);
      add(head, metal).position.z = 0.4;
    }
  }

  setTile(world: Vector3): void {
    this.root.position.copyFrom(world);
  }

  face(target: Vector3): void {
    const d = target.subtract(this.root.position);
    if (d.lengthSquared() > 1e-6) this.root.rotation.y = Math.atan2(d.x, d.z);
  }

  /** Walk through world points, one tile at a time. */
  async walk(points: Vector3[], speed = 4.5): Promise<void> {
    this.mode = 'walk';
    for (const p of points) {
      this.face(p);
      const from = this.root.position.clone();
      const dist = Vector3.Distance(from, p);
      await this.tween(dist / speed, (k) => Vector3.LerpToRef(from, p, k, this.root.position));
    }
    this.mode = 'idle';
  }

  /** Swing at a target: lunge forward and back. */
  async attack(target: Vector3, ranged: boolean): Promise<void> {
    this.face(target);
    const home = this.root.position.clone();
    const dir = target.subtract(home).normalize().scale(ranged ? -0.08 : 0.3);
    this.mode = 'attack';
    this.attackT = 0;
    await this.tween(0.18, (k) => Vector3.LerpToRef(home, home.add(dir), ease(k), this.root.position));
    await this.tween(0.22, (k) => Vector3.LerpToRef(home.add(dir), home, ease(k), this.root.position));
    this.attackT = -1;
    this.mode = 'idle';
  }

  hit(): void {
    this.flashT = 0.25;
  }

  down(dead: boolean): void {
    this.mode = dead ? 'dead' : 'down';
    this.downT = 0;
  }

  revive(): void {
    this.mode = 'idle';
    this.root.rotation.x = 0;
    this.hips.position.y = 0.56;
  }

  private tween(seconds: number, fn: (k: number) => void): Promise<void> {
    return new Promise((resolve) => {
      let el = 0;
      const obs = this.scene.onBeforeRenderObservable.add(() => {
        el += (this.scene.getEngine().getDeltaTime() / 1000) * clock.scale;
        const k = Math.min(1, el / Math.max(0.001, seconds));
        fn(k);
        if (k >= 1) {
          this.scene.onBeforeRenderObservable.remove(obs);
          resolve();
        }
      });
    });
  }

  private update(dt: number): void {
    this.t += dt;
    const t = this.t;
    if (this.flashT > 0) {
      this.flashT -= dt;
      this.mat.emissiveColor = new Color3(0.9, 0.15, 0.1).scale(Math.max(0, this.flashT * 4));
    }
    if (this.mode === 'down' || this.mode === 'dead') {
      this.downT = Math.min(1, this.downT + dt * 2.5);
      this.root.rotation.x = -ease(this.downT) * Math.PI / 2;
      this.hips.position.y = 0.56 - 0.4 * ease(this.downT);
      if (this.mode === 'dead' && this.downT >= 1) {
        this.fade = Math.max(0, this.fade - dt * 1.2);
        for (const m of this.meshes) m.visibility = this.fade;
        if (this.fade === 0) this.root.setEnabled(false);
      }
      return;
    }
    const walk = this.mode === 'walk';
    const swing = walk ? Math.sin(t * 11) * 0.7 : 0;
    this.lHip.rotation.x = swing;
    this.rHip.rotation.x = -swing;
    this.lKnee.rotation.x = walk ? Math.max(0, -Math.sin(t * 11)) * 0.9 : 0;
    this.rKnee.rotation.x = walk ? Math.max(0, Math.sin(t * 11)) * 0.9 : 0;
    this.lShoulder.rotation.x = -swing * 0.6;
    this.hips.position.y = 0.56 + (walk ? Math.abs(Math.sin(t * 11)) * 0.03 : Math.sin(t * 2) * 0.008);
    this.spine.rotation.x = walk ? 0.08 : 0;
    if (this.attackT >= 0) {
      this.attackT += dt;
      const k = Math.min(1, this.attackT / 0.4);
      // Raise then strike.
      this.rShoulder.rotation.x = k < 0.45 ? -2.4 * ease(k / 0.45) : -2.4 + 3.0 * ease((k - 0.45) / 0.55);
      this.rElbow.rotation.x = -0.5 * Math.sin(k * Math.PI);
    } else {
      this.rShoulder.rotation.x = swing * 0.6 - 0.15;
      this.rElbow.rotation.x = -0.35;
      this.lElbow.rotation.x = -0.15;
    }
  }

  dispose(): void {
    this.scene.onBeforeRenderObservable.remove(this.observer);
    this.root.dispose(false, true);
  }
}
