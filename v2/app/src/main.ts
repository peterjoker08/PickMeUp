import { ArcRotateCamera, Camera, Color3, Color4, DirectionalLight, Engine, HemisphericLight, Scene, ShadowGenerator, Vector3, Matrix } from '@babylonjs/core';
import { Battle, createHero, heroToCombatant, monsterToCombatant, SeededDice } from '@pickmeup/rules';
import { BattleView } from './battleView';
import { CAMERA_TARGET, DEPLOY, ENEMY_START, H, VOIDS, W, WALLS } from './arena';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('scene');
const engine = new Engine(canvas, true, { preserveDrawingBuffer: false, stencil: false, antialias: true }, false);
// Cap the pixel ratio at 2 to keep iPhones cool.
engine.setHardwareScalingLevel(1 / Math.min(window.devicePixelRatio || 1, 2));

const scene = new Scene(engine);
scene.clearColor = new Color4(0.36, 0.25, 0.17, 1);
scene.fogMode = Scene.FOGMODE_LINEAR;
scene.fogColor = new Color3(0.36, 0.25, 0.17);
scene.fogStart = 22;
scene.fogEnd = 34;

// Fairly low three-quarter view looking straight up the board, so hex rows run level across
// the screen while the diamond-shaped field runs corner to corner: party bottom-left,
// enemies top-right (matched to Tanshu's reference lines).
const CAM_ALPHA = -Math.PI / 2;
const camera = new ArcRotateCamera('cam', CAM_ALPHA, 0.95, 13, new Vector3(CAMERA_TARGET.x, 0, CAMERA_TARGET.z), scene);
camera.lowerRadiusLimit = 8;
camera.upperRadiusLimit = 20;
camera.lowerBetaLimit = 0.7;
camera.upperBetaLimit = 1.15;
camera.lowerAlphaLimit = CAM_ALPHA - 0.3;
camera.upperAlphaLimit = CAM_ALPHA + 0.3;
camera.panningSensibility = 0;
camera.pinchPrecision = 60;
camera.wheelPrecision = 40;
camera.attachControl(canvas, true);
// Fix the horizontal field of view so the whole board width fits on a narrow phone.
camera.fovMode = Camera.FOVMODE_HORIZONTAL_FIXED;
camera.fov = 0.8;

function fitCamera(): void {
  // Portrait screens need the camera further back to fit the board's width.
  const aspect = engine.getRenderWidth() / Math.max(1, engine.getRenderHeight());
  // Wide screens switch back to a vertical field of view so the board's length fits.
  camera.fovMode = aspect < 1 ? Camera.FOVMODE_HORIZONTAL_FIXED : Camera.FOVMODE_VERTICAL_FIXED;
  camera.fov = aspect < 1 ? 0.8 : 0.7;
  camera.radius = 13;
}

const hemi = new HemisphericLight('sky', new Vector3(0.2, 1, -0.3), scene);
hemi.intensity = 0.75;
hemi.groundColor = new Color3(0.35, 0.25, 0.2);
const sun = new DirectionalLight('sun', new Vector3(-0.4, -1, 0.5), scene);
sun.position = new Vector3(6, 12, -6);
sun.intensity = 0.8;
const shadows = new ShadowGenerator(1024, sun);
shadows.useBlurExponentialShadowMap = true;
scene.onNewMeshAddedObservable.add((m) => {
  const n = m.name;
  if (n === 'ground' || n.startsWith('patch') || n === 'cliff') m.receiveShadows = true;
  else if (!n.startsWith('tile') && !n.startsWith('fieldEdge') && !n.startsWith('slot') && !n.startsWith('turnRing') && !n.startsWith('grass') && !n.endsWith('Src')) shadows.addShadowCaster(m);
});

const ui = {
  order: $('order'), tags: $('tags'), log: $('log'), actions: $('actions'), prompt: $('prompt'), floaters: $('floaters'),
  cancel: $<HTMLButtonElement>('btn-cancel'), auto: $<HTMLButtonElement>('btn-auto'), modeBtn: $<HTMLButtonElement>('btn-mode'), pause: $<HTMLButtonElement>('btn-pause'), end: $<HTMLButtonElement>('btn-end'),
  result: $('result'), resultText: $('result-text'),
};

function newBattle(seed: number): Battle {
  const heroes = [
    createHero({ id: 'han', name: 'Han', classId: 'rogue', rarity: 1, talent: 6, level: 3 }),
    createHero({ id: 'shay', name: 'Shay', classId: 'fighter', rarity: 4, talent: 5, level: 3 }),
    createHero({ id: 'mira', name: 'Mira', classId: 'wizard', rarity: 3, talent: 7, level: 3 }),
    createHero({ id: 'oren', name: 'Oren', classId: 'cleric', rarity: 3, talent: 5, level: 3 }),
  ];
  // Front-liners take the front deployment slots (1 = nearest the enemy).
  const heroPos = [DEPLOY[1]!, DEPLOY[0]!, DEPLOY[3]!, DEPLOY[2]!];
  const enemies = [
    monsterToCombatant('goblin', 'g1', 'enemies', 'A'),
    monsterToCombatant('goblin', 'g2', 'enemies', 'B'),
    monsterToCombatant('goblin', 'g3', 'enemies', 'C'),
    monsterToCombatant('hobgoblin', 'hob', 'enemies'),
  ];
  const enemyPos = ENEMY_START;
  return new Battle({
    width: W,
    height: H,
    blocked: [...VOIDS, ...WALLS],
    combatants: [
      ...heroes.map((h, i) => ({ template: heroToCombatant(h), pos: heroPos[i]! })),
      ...enemies.map((e, i) => ({ template: e, pos: enemyPos[i]! })),
    ],
    dice: new SeededDice(seed),
  });
}

let view: BattleView | null = null;
function startBattle(): void {
  view?.dispose();
  // Clear previous meshes except lights and camera.
  for (const m of [...scene.meshes]) m.dispose();
  for (const t of [...scene.transformNodes]) t.dispose();
  for (const mat of [...scene.materials]) mat.dispose();
  ui.result.hidden = true;
  ui.log.innerHTML = '';
  const seed = Number(new URLSearchParams(location.search).get('seed')) || (Date.now() % 1e9);
  view = new BattleView(scene, camera, newBattle(seed), ui);
  void view.start();
}
$('btn-restart').onclick = () => startBattle();

startBattle();
fitCamera();
engine.runRenderLoop(() => scene.render());
window.addEventListener('resize', () => {
  engine.resize();
  fitCamera();
});
// Expose for debugging and automated checks.
(window as unknown as { __pmu: unknown }).__pmu = {
  scene,
  camera,
  get view() { return view; },
  /** World point to CSS pixels, for automated tap tests. */
  project(p: Vector3) {
    const w = engine.getRenderWidth();
    const h = engine.getRenderHeight();
    const s = Vector3.Project(p, Matrix.Identity(), scene.getTransformMatrix(), camera.viewport.toGlobal(w, h));
    const k = canvas.clientWidth / w;
    return { x: s.x * k, y: s.y * k };
  },
};
