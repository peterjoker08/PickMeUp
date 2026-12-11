import {
  ArcRotateCamera, Camera, Color3, Color4, DefaultRenderingPipeline, DynamicTexture, Engine, GlowLayer,
  HemisphericLight, Mesh, MeshBuilder, ParticleSystem, PointLight, Scene, StandardMaterial, Vector3,
} from '@babylonjs/core';
import { Mannequin } from '../mannequin';
import type { CameraKey } from './beats';

/** The room set sits far from the Tower so the two never share a frame. */
export const ROOM_ORIGIN = new Vector3(400, 0, 0);

const mat = (scene: Scene, name: string, color: Color3, emissive?: Color3) => {
  const m = new StandardMaterial(name, scene);
  m.diffuseColor = color;
  m.specularColor = new Color3(0.05, 0.05, 0.05);
  if (emissive) m.emissiveColor = emissive;
  return m;
};

/** A soft round dot, for particles. */
function dotTexture(scene: Scene): DynamicTexture {
  const t = new DynamicTexture('dot', { width: 64, height: 64 }, scene, false);
  const ctx = t.getContext() as CanvasRenderingContext2D;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.4, 'rgba(255,240,200,0.6)');
  g.addColorStop(1, 'rgba(255,220,150,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  t.hasAlpha = true;
  t.update();
  return t;
}

export class Stage {
  readonly engine: Engine;
  readonly scene: Scene;
  readonly camera: ArcRotateCamera;
  readonly pipeline: DefaultRenderingPipeline;
  readonly guide: Mannequin;
  private crystal!: Mesh;
  private shards!: ParticleSystem;
  private fall!: ParticleSystem;
  private dust!: ParticleSystem;

  constructor(canvas: HTMLCanvasElement) {
    this.engine = new Engine(canvas, true, { antialias: true, stencil: true }, false);
    this.engine.setHardwareScalingLevel(1 / Math.min(window.devicePixelRatio || 1, 2));
    const scene = (this.scene = new Scene(this.engine));
    scene.clearColor = new Color4(0.03, 0.03, 0.08, 1);
    this.camera = new ArcRotateCamera('cam', -Math.PI / 2, 1.4, 20, new Vector3(0, 20, 0), scene);
    this.camera.fovMode = Camera.FOVMODE_VERTICAL_FIXED;
    this.camera.fov = 0.7;
    this.camera.minZ = 0.1;
    this.camera.maxZ = 600;
    const glow = new GlowLayer('glow', scene, { blurKernelSize: 48 });
    glow.intensity = 0.55;
    this.buildTower();
    this.guide = this.buildRoom();
    this.pipeline = new DefaultRenderingPipeline('pp', true, scene, [this.camera]);
    this.pipeline.depthOfField.focalLength = 50;
    this.pipeline.depthOfField.fStop = 1.4;
    this.pipeline.depthOfField.focusDistance = 2000;
    this.pipeline.depthOfFieldEnabled = false;
    this.pipeline.imageProcessingEnabled = true;
    this.pipeline.imageProcessing.vignetteEnabled = true;
    this.pipeline.imageProcessing.vignetteWeight = 2.2;
    this.engine.runRenderLoop(() => scene.render());
    window.addEventListener('resize', () => this.engine.resize());
  }

  private buildTower(): void {
    const s = this.scene;
    const sky = new HemisphericLight('towerSky', new Vector3(0, 1, 0), s);
    sky.intensity = 0.35;
    sky.diffuse = new Color3(0.5, 0.55, 0.9);
    sky.groundColor = new Color3(0.08, 0.06, 0.15);
    sky.includedOnlyMeshes = [];

    const ground = MeshBuilder.CreateGround('land', { width: 260, height: 260, subdivisions: 2 }, s);
    ground.material = mat(s, 'landMat', new Color3(0.08, 0.1, 0.16));
    sky.includedOnlyMeshes.push(ground);

    // The Tower: tapering drums with a ring at each step.
    const stone = mat(s, 'stone', new Color3(0.22, 0.2, 0.3));
    let y = 0;
    for (let i = 0; i < 7; i++) {
      const h = 3;
      const d = 7 - i * 0.75;
      const drum = MeshBuilder.CreateCylinder(`drum${i}`, { height: h, diameterBottom: d, diameterTop: d - 0.6, tessellation: 18 }, s);
      drum.position.y = y + h / 2;
      drum.material = stone;
      sky.includedOnlyMeshes.push(drum);
      const ring = MeshBuilder.CreateTorus(`ring${i}`, { diameter: d - 0.3, thickness: 0.25, tessellation: 24 }, s);
      ring.position.y = y + h;
      ring.material = mat(s, `ringMat${i}`, new Color3(0.4, 0.35, 0.2), new Color3(0.25, 0.18, 0.05));
      sky.includedOnlyMeshes.push(ring);
      y += h;
    }
    // Crystal at the peak.
    this.crystal = MeshBuilder.CreatePolyhedron('crystal', { type: 1, size: 1.1 }, s);
    this.crystal.scaling.y = 1.8;
    this.crystal.position.y = 21.6;
    this.crystal.material = mat(s, 'crystalMat', new Color3(1, 0.85, 0.5), new Color3(1, 0.75, 0.35));
    s.onBeforeRenderObservable.add(() => { this.crystal.rotation.y += 0.004; });
    const light = new PointLight('crystalLight', new Vector3(0, 21.6, 0), s);
    light.diffuse = new Color3(1, 0.8, 0.5);
    light.intensity = 1.2;
    light.range = 40;

    // Town lights scattered around the base.
    const lamp = mat(s, 'lamp', new Color3(1, 0.6, 0.3), new Color3(1, 0.55, 0.2));
    const roof = mat(s, 'roof', new Color3(0.15, 0.13, 0.2));
    for (let i = 0; i < 40; i++) {
      const a = i * 2.4;
      const r = 12 + (i * 37) % 60;
      const house = MeshBuilder.CreateBox(`house${i}`, { width: 1.6, height: 1.2, depth: 1.4 }, s);
      house.position.set(Math.cos(a) * r, 0.6, Math.sin(a) * r);
      house.rotation.y = a;
      house.material = roof;
      sky.includedOnlyMeshes.push(house);
      const w = MeshBuilder.CreateSphere(`window${i}`, { diameter: 0.35, segments: 4 }, s);
      w.position.set(house.position.x, 1.4, house.position.z);
      w.material = lamp;
    }

    const dot = dotTexture(s);
    // Shards burst from the crystal (shot 1 end).
    this.shards = new ParticleSystem('shards', 400, s);
    this.shards.particleTexture = dot;
    this.shards.emitter = new Vector3(0, 21.6, 0);
    this.shards.createSphereEmitter(0.8);
    this.shards.color1 = new Color4(1, 0.9, 0.6, 1);
    this.shards.color2 = new Color4(1, 0.7, 0.3, 1);
    this.shards.colorDead = new Color4(1, 0.5, 0.2, 0);
    this.shards.minSize = 0.15; this.shards.maxSize = 0.5;
    this.shards.minLifeTime = 2; this.shards.maxLifeTime = 5;
    this.shards.minEmitPower = 2; this.shards.maxEmitPower = 7;
    this.shards.emitRate = 0;
    this.shards.blendMode = ParticleSystem.BLENDMODE_ADD;
    this.shards.start();
    // Light falling over the land (shot 2).
    this.fall = new ParticleSystem('fall', 1500, s);
    this.fall.particleTexture = dot;
    this.fall.emitter = new Vector3(0, 40, 0);
    this.fall.minEmitBox = new Vector3(-80, 0, -80);
    this.fall.maxEmitBox = new Vector3(80, 10, 80);
    this.fall.direction1 = new Vector3(-0.3, -1, 0.1);
    this.fall.direction2 = new Vector3(0.3, -1, -0.1);
    this.fall.color1 = new Color4(1, 0.85, 0.5, 1);
    this.fall.color2 = new Color4(0.7, 0.75, 1, 1);
    this.fall.colorDead = new Color4(1, 1, 1, 0);
    this.fall.minSize = 0.2; this.fall.maxSize = 0.7;
    this.fall.minLifeTime = 4; this.fall.maxLifeTime = 8;
    this.fall.minEmitPower = 3; this.fall.maxEmitPower = 6;
    this.fall.emitRate = 0;
    this.fall.blendMode = ParticleSystem.BLENDMODE_ADD;
    this.fall.start();
    // Dust motes drifting across the frame, always on.
    this.dust = new ParticleSystem('dust', 300, s);
    this.dust.particleTexture = dot;
    this.dust.emitter = new Vector3(0, 12, 0);
    this.dust.minEmitBox = new Vector3(-30, -10, -30);
    this.dust.maxEmitBox = new Vector3(30, 14, 30);
    this.dust.direction1 = new Vector3(0.2, 0.05, 0);
    this.dust.direction2 = new Vector3(0.4, 0.15, 0.1);
    this.dust.color1 = new Color4(1, 0.9, 0.7, 0.5);
    this.dust.color2 = new Color4(0.8, 0.8, 1, 0.4);
    this.dust.colorDead = new Color4(1, 1, 1, 0);
    this.dust.minSize = 0.05; this.dust.maxSize = 0.18;
    this.dust.minLifeTime = 6; this.dust.maxLifeTime = 10;
    this.dust.minEmitPower = 0.2; this.dust.maxEmitPower = 0.6;
    this.dust.emitRate = 40;
    this.dust.blendMode = ParticleSystem.BLENDMODE_ADD;
    this.dust.start();
  }

  /** Cold-open effects, driven by time in the beat. */
  towerEffects(t: number): void {
    this.shards.emitRate = t > 9 && t < 12 ? 260 : 0;
    this.fall.emitRate = t > 12 && t < 26 ? 140 : t >= 26 && t < 30 ? 30 : 0;
    const pulse = 1 + 0.06 * Math.sin(t * 3);
    this.crystal.scaling.set(pulse, 1.8 * pulse, pulse);
  }

  private buildRoom(): Mannequin {
    const s = this.scene;
    const o = ROOM_ORIGIN;
    const warm = new PointLight('roomLamp', o.add(new Vector3(-1.2, 2.4, -1)), s);
    warm.diffuse = new Color3(1, 0.72, 0.45);
    warm.intensity = 0.9;
    warm.range = 12;
    const fill = new PointLight('roomFill', o.add(new Vector3(1.5, 1.8, -2.5)), s);
    fill.diffuse = new Color3(0.6, 0.65, 0.9);
    fill.intensity = 0.35;
    fill.range = 10;
    const wood = mat(s, 'wood', new Color3(0.38, 0.24, 0.15));
    const wall = mat(s, 'wall', new Color3(0.3, 0.22, 0.18));
    const floor = MeshBuilder.CreateGround('roomFloor', { width: 10, height: 10 }, s);
    floor.position = o.clone();
    floor.material = wood;
    const back = MeshBuilder.CreatePlane('roomBack', { width: 10, height: 5 }, s);
    back.position = o.add(new Vector3(0, 2.5, 3));
    back.material = wall;
    // Shelves, a table, a candle and a bright window behind the Guide, for the blur to work on.
    for (let i = 0; i < 3; i++) {
      const shelf = MeshBuilder.CreateBox(`shelf${i}`, { width: 2.2, height: 0.06, depth: 0.4 }, s);
      shelf.position = o.add(new Vector3(-2.2, 1 + i * 0.6, 2.75));
      shelf.material = wood;
      for (let j = 0; j < 5; j++) {
        const jar = MeshBuilder.CreateCylinder(`jar${i}${j}`, { height: 0.3, diameter: 0.16 }, s);
        jar.position = o.add(new Vector3(-3 + j * 0.4, 1.18 + i * 0.6, 2.7));
        jar.material = mat(s, `jarMat${i}${j}`, Color3.FromHSV((i * 70 + j * 40) % 360, 0.4, 0.6));
      }
    }
    const win = MeshBuilder.CreatePlane('roomWindow', { width: 0.9, height: 1.5 }, s);
    win.position = o.add(new Vector3(1.05, 2.3, 2.98));
    win.material = mat(s, 'winMat', new Color3(0.9, 0.8, 0.6), new Color3(1, 0.85, 0.6));
    const table = MeshBuilder.CreateBox('table', { width: 1.6, height: 0.08, depth: 0.9 }, s);
    table.position = o.add(new Vector3(-1.6, 0.8, 0.4));
    table.material = wood;
    const candle = MeshBuilder.CreateSphere('candle', { diameter: 0.12, segments: 6 }, s);
    candle.position = o.add(new Vector3(-1.4, 1.0, 0.4));
    candle.material = mat(s, 'candleMat', new Color3(1, 0.7, 0.3), new Color3(1, 0.6, 0.2));

    const guide = new Mannequin(s, 'guide', { color: new Color3(0.86, 0.55, 0.42), scale: 1.25, prop: 'none', hat: 'hood' });
    guide.setTile(o.add(new Vector3(0, 0, 0.6)));
    guide.face(o.add(new Vector3(0, 0, -5)));
    return guide;
  }

  /** Put the camera on a key's pose. */
  pose(k: CameraKey): void {
    const off = k.set === 'room' ? ROOM_ORIGIN : Vector3.Zero();
    this.camera.alpha = k.alpha;
    this.camera.beta = k.beta;
    this.camera.radius = k.radius;
    this.camera.setTarget(new Vector3(k.target[0], k.target[1], k.target[2]).add(off), false, false, true);
  }

  /** Ease between camera keys for time t (seconds into the beat). */
  follow(keys: CameraKey[], t: number): void {
    let i = 0;
    while (i < keys.length - 1 && keys[i + 1]!.at <= t) i++;
    const a = keys[i]!;
    const b = keys[i + 1];
    if (!b || b.cut) { this.pose(a); return; }
    const k = Math.min(1, Math.max(0, (t - a.at) / (b.at - a.at)));
    const e = k * k * (3 - 2 * k);
    const lerp = (x: number, y: number) => x + (y - x) * e;
    this.pose({
      at: t, set: a.set,
      alpha: lerp(a.alpha, b.alpha), beta: lerp(a.beta, b.beta), radius: lerp(a.radius, b.radius),
      target: [lerp(a.target[0], b.target[0]), lerp(a.target[1], b.target[1]), lerp(a.target[2], b.target[2])],
    });
  }

  /** Portrait framing for talk scenes: the speaker's upper body in the top half, the room blurred. */
  talkShot(): void {
    this.pose({ at: 0, set: 'room', alpha: -Math.PI / 2, beta: 1.52, radius: 4.6, target: [0, 0.62, 0.6] });
    this.pipeline.depthOfFieldEnabled = true;
    this.pipeline.depthOfField.focusDistance = 4600;
    this.pipeline.depthOfField.fStop = 1.2;
  }
}
