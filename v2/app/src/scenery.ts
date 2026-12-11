import {
  Color3, Mesh, MeshBuilder, PointLight, Scene, StandardMaterial, TransformNode, Vector3,
} from '@babylonjs/core';
import { onField } from './arena';

/**
 * Placeholder terrain around the arena: dusty ground, a raised cliff, boulders,
 * dry grass, dead trees and two braziers. All primitives, all our own.
 * Placement is seeded, so the same floor always looks the same.
 */

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const mat = (scene: Scene, name: string, c: Color3, emissive?: Color3) => {
  const m = new StandardMaterial(name, scene);
  m.diffuseColor = c;
  m.specularColor = new Color3(0.04, 0.04, 0.04);
  if (emissive) m.emissiveColor = emissive;
  return m;
};

export function buildScenery(scene: Scene, seed = 1): void {
  const r = rng(seed);
  const sand = mat(scene, 'sand', new Color3(0.72, 0.5, 0.3));
  const sandDark = mat(scene, 'sandDark', new Color3(0.62, 0.42, 0.25));
  const rockMat = mat(scene, 'rock', new Color3(0.42, 0.34, 0.3));
  const cliffMat = mat(scene, 'cliff', new Color3(0.55, 0.36, 0.22));
  const cliffSide = mat(scene, 'cliffSide', new Color3(0.3, 0.19, 0.14));
  const grassMat = mat(scene, 'grass', new Color3(0.78, 0.6, 0.33));
  const woodMat = mat(scene, 'deadwood', new Color3(0.25, 0.17, 0.13));
  const ironMat = mat(scene, 'iron', new Color3(0.2, 0.18, 0.18));
  const flameMat = mat(scene, 'flame', new Color3(1, 0.6, 0.2), new Color3(1, 0.55, 0.15));

  // Ground.
  const ground = MeshBuilder.CreateGround('ground', { width: 60, height: 60 }, scene);
  ground.position.y = -0.01;
  ground.material = sand;
  ground.isPickable = false;
  // Darker dusty patches for variation.
  for (let i = 0; i < 14; i++) {
    const p = MeshBuilder.CreateDisc(`patch${i}`, { radius: 1 + r() * 2.5, tessellation: 18 }, scene);
    p.rotation.x = Math.PI / 2;
    p.scaling.y = 0.5 + r() * 0.8;
    p.position.set((r() - 0.5) * 24, 0, (r() - 0.3) * 24);
    p.material = sandDark;
    p.isPickable = false;
  }

  const clear = (x: number, z: number, margin = 0.6) => !onField(x, z, margin);

  // A raised cliff across the far left, with a rocky lip.
  const cliff = MeshBuilder.CreateBox('cliff', { width: 14, height: 1.6, depth: 8 }, scene);
  cliff.position.set(-8, 0.8, 5);
  cliff.rotation.y = -Math.PI / 3;
  cliff.material = cliffMat;
  cliff.isPickable = false;
  const lip = MeshBuilder.CreateBox('cliffLip', { width: 14.2, height: 1.62, depth: 0.5 }, scene);
  lip.parent = cliff;
  lip.position.z = -4;
  lip.material = cliffSide;
  lip.isPickable = false;

  // Boulders.
  const boulder = MeshBuilder.CreateIcoSphere('boulderSrc', { radius: 0.5, subdivisions: 1, flat: true }, scene);
  boulder.material = rockMat;
  boulder.isPickable = false;
  boulder.setEnabled(false);
  let placed = 0;
  for (let i = 0; i < 80 && placed < 18; i++) {
    const x = (r() - 0.5) * 16;
    const z = (r() - 0.5) * 18;
    if (!clear(x, z, 0.8)) continue;
    const b = boulder.createInstance(`boulder${placed++}`);
    const s = 0.4 + r() * 0.9;
    b.scaling.set(s * (0.8 + r() * 0.5), s * (0.5 + r() * 0.4), s * (0.8 + r() * 0.5));
    b.position.set(x, s * 0.15, z);
    b.rotation.y = r() * Math.PI;
  }

  // Dry grass tufts: a few thin cones per tuft.
  const blade = MeshBuilder.CreateCylinder('grassSrc', { diameterTop: 0, diameterBottom: 0.06, height: 0.45, tessellation: 3 }, scene);
  blade.material = grassMat;
  blade.isPickable = false;
  blade.setEnabled(false);
  let tufts = 0;
  for (let i = 0; i < 200 && tufts < 45; i++) {
    const x = (r() - 0.5) * 18;
    const z = (r() - 0.5) * 20;
    if (!clear(x, z, 0.3)) continue;
    tufts++;
    for (let k = 0; k < 5; k++) {
      const g = blade.createInstance(`grass${tufts}-${k}`);
      g.position.set(x + (r() - 0.5) * 0.25, 0.2, z + (r() - 0.5) * 0.25);
      g.rotation.set((r() - 0.5) * 0.7, r() * Math.PI, (r() - 0.5) * 0.7);
      g.scaling.y = 0.6 + r() * 0.8;
    }
  }

  // Dead trees.
  const tree = (name: string, x: number, z: number, h: number) => {
    const root = new TransformNode(name, scene);
    root.position.set(x, 0, z);
    root.rotation.y = r() * Math.PI * 2;
    const trunk = MeshBuilder.CreateCylinder(`${name}-trunk`, { diameterTop: 0.06, diameterBottom: 0.16, height: h, tessellation: 6 }, scene);
    trunk.parent = root;
    trunk.position.y = h / 2;
    trunk.material = woodMat;
    trunk.isPickable = false;
    for (let k = 0; k < 4; k++) {
      const br = MeshBuilder.CreateCylinder(`${name}-br${k}`, { diameterTop: 0.01, diameterBottom: 0.06, height: h * 0.45, tessellation: 5 }, scene);
      br.parent = root;
      br.setPivotPoint(new Vector3(0, -h * 0.225, 0));
      br.position.y = h * (0.45 + k * 0.12) + h * 0.225;
      br.rotation.set(0.7 + r() * 0.4, (k * Math.PI) / 2 + r(), 0);
      br.material = woodMat;
      br.isPickable = false;
    }
  };
  tree('tree1', -4.6, 4.2, 1.8);
  tree('tree2', 4.8, -2.6, 1.4);
  tree('tree3', -2.6, -6.4, 1.6);
  tree('tree4', 6.4, 2.4, 2.0);

  // Braziers at two corners of the arena.
  const brazier = (name: string, x: number, z: number) => {
    const root = new TransformNode(name, scene);
    root.position.set(x, 0, z);
    for (const a of [0, (2 * Math.PI) / 3, (4 * Math.PI) / 3]) {
      const leg = MeshBuilder.CreateCylinder(`${name}-leg`, { diameter: 0.05, height: 1.0, tessellation: 4 }, scene);
      leg.parent = root;
      leg.position.set(Math.cos(a) * 0.12, 0.48, Math.sin(a) * 0.12);
      leg.rotation.set(Math.sin(a) * 0.25, 0, -Math.cos(a) * 0.25);
      leg.material = woodMat;
      leg.isPickable = false;
    }
    const bowl = MeshBuilder.CreateCylinder(`${name}-bowl`, { diameterTop: 0.42, diameterBottom: 0.22, height: 0.16, tessellation: 10 }, scene);
    bowl.parent = root;
    bowl.position.y = 1.0;
    bowl.material = ironMat;
    bowl.isPickable = false;
    const flame = MeshBuilder.CreateCylinder(`${name}-flame`, { diameterTop: 0, diameterBottom: 0.3, height: 0.42, tessellation: 8 }, scene);
    flame.parent = root;
    flame.position.y = 1.28;
    flame.material = flameMat;
    flame.isPickable = false;
    const light = new PointLight(`${name}-light`, new Vector3(x, 1.5, z), scene);
    light.diffuse = new Color3(1, 0.6, 0.3);
    light.intensity = 0.6;
    light.range = 5;
    const phase = r() * 10;
    scene.onBeforeRenderObservable.add(() => {
      const t = performance.now() / 1000 + phase;
      const f = 1 + Math.sin(t * 13) * 0.08 + Math.sin(t * 7.3) * 0.06;
      flame.scaling.set(f, 1 + Math.sin(t * 9) * 0.15, f);
      light.intensity = 0.5 + Math.sin(t * 11) * 0.08;
    });
  };
  brazier('brazier1', -1.2, 6.4);
  brazier('brazier2', 5.4, -0.4);
}

/** One hex of a low dry-stone wall, running along `angle` (radians about y). */
export function stoneWall(scene: Scene, name: string, at: Vector3, angle: number, seed: number): Mesh[] {
  const r = rng(seed);
  const m = (scene.getMaterialByName('wallStone') as StandardMaterial | null) ?? mat(scene, 'wallStone', new Color3(0.5, 0.44, 0.4));
  const out: Mesh[] = [];
  const along = new Vector3(Math.cos(angle), 0, -Math.sin(angle));
  for (let row = 0; row < 2; row++) {
    for (let i = 0; i < 3; i++) {
      const w = 0.3 + r() * 0.08;
      const b = MeshBuilder.CreateBox(`${name}-${row}-${i}`, { width: w, height: 0.2, depth: 0.32 }, scene);
      const off = (i - 1) * 0.33 + (row ? 0.15 : 0);
      if (row && i === 2) { b.dispose(); continue; }
      b.position = at.add(along.scale(off)).add(new Vector3((r() - 0.5) * 0.04, 0.1 + row * 0.2, (r() - 0.5) * 0.04));
      b.rotation.y = angle + (r() - 0.5) * 0.2;
      b.rotation.z = (r() - 0.5) * 0.08;
      b.material = m;
      out.push(b);
    }
  }
  return out;
}
