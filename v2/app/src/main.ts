import { ArcRotateCamera, Camera, Color3, Color4, DirectionalLight, Engine, HemisphericLight, Scene, ShadowGenerator, Vector3, Matrix, Viewport } from '@babylonjs/core';
import { Battle, createHero, heroToCombatant, monsterToCombatant, SeededDice } from '@pickmeup/rules';
import { BattleView } from './battleView';
import { gridBounds } from './board';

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
const W = 8;
const H = 9;

// Diorama camera: looking straight up the board (hex rows level, party at the bottom,
// enemies at the top), pitched about 45 degrees down with a narrow, near-orthographic lens.
// fitCamera() sets the distance and aim from the board size and the HUD heights.
const CAM_ALPHA = -Math.PI / 2;
const CAM_BETA = 0.785; // 45 degrees below horizontal (measured from the reference overlay)
const camera = new ArcRotateCamera('cam', CAM_ALPHA, CAM_BETA, 20, Vector3.Zero(), scene);
camera.lowerBetaLimit = 0.7;
camera.upperBetaLimit = 0.9;
camera.lowerAlphaLimit = CAM_ALPHA;
camera.upperAlphaLimit = CAM_ALPHA;
camera.panningSensibility = 0;
camera.pinchPrecision = 60;
camera.wheelPrecision = 40;
camera.attachControl(canvas, true);
camera.fovMode = Camera.FOVMODE_VERTICAL_FIXED;
camera.fov = 0.4; // about 23 degrees
camera.minZ = 1;
camera.maxZ = 200;

/** Share of the screen width the grid spans. Above 1 the outer half-hexes run off the sides, so each hex is about 14% of a phone's width (Tanshu's choice, matching the reference). */
const FILL_WIDTH = 1.19;
/** Share of the space between the HUDs the grid should fill (binds on wide screens). */
const FILL_HEIGHT = 0.7;
/** World height of the tallest units' heads, so the far row's heads stay in frame. */
const UNIT_TOP = 2.4;
/** Where the grid's centre sits, as a share of the way down the space between the HUDs. */
const CENTER_AT = 0.56;

/**
 * Measure, don't guess: project the grid's corners at the current distance, then scale the
 * distance so the grid fills FILL_WIDTH of the screen or FILL_HEIGHT of the gap between
 * the HUDs, whichever is tighter, and shift the aim so the grid's centre sits CENTER_AT
 * of the way down that gap. A few passes converge because the lens is nearly orthographic.
 */
function fitCamera(): void {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (!w || !h) return;
  const top = $('top').getBoundingClientRect().bottom;
  const bottom = $('bottom').getBoundingClientRect().top;
  const gap = Math.max(40, bottom - top);
  const { halfW, halfD } = gridBounds(W, H);
  const corners = [
    new Vector3(-halfW, 0, -halfD), new Vector3(halfW, 0, -halfD),
    new Vector3(-halfW, 0, halfD), new Vector3(halfW, 0, halfD),
  ];
  const viewport = new Viewport(0, 0, w, h);
  const project = (p: Vector3) => {
    const vp = camera.getViewMatrix(true).multiply(camera.getProjectionMatrix(true));
    return Vector3.Project(p, Matrix.Identity(), vp, viewport);
  };
  camera.lowerRadiusLimit = null;
  camera.upperRadiusLimit = null;
  camera.alpha = CAM_ALPHA;
  camera.beta = CAM_BETA;
  let radius = camera.radius;
  let aimZ = camera.target.z;
  for (let pass = 0; pass < 6; pass++) {
    camera.radius = radius;
    camera.setTarget(new Vector3(0, 0, aimZ), false, false, true);
    const pts = corners.map(project);
    const spanX = Math.max(...pts.map((p) => p.x)) - Math.min(...pts.map((p) => p.x));
    // Height also counts the heads of units standing on the far row.
    const head = project(new Vector3(0, UNIT_TOP, halfD - 0.5));
    const spanY = Math.max(...pts.map((p) => p.y)) - Math.min(head.y, ...pts.map((p) => p.y));
    // Portrait phones fit by width only (the grid may run under the HUDs' fades); wide screens also cap height.
    radius *= w < h ? spanX / (FILL_WIDTH * w) : Math.max(spanX / (FILL_WIDTH * w), spanY / (FILL_HEIGHT * gap));
    camera.radius = radius;
    const c0 = project(Vector3.Zero());
    const pxPerZ = c0.y - project(new Vector3(0, 0, 1)).y;
    aimZ -= (c0.y - (top + CENTER_AT * gap)) / Math.max(1e-3, pxPerZ);
  }
  camera.radius = radius;
  camera.setTarget(new Vector3(0, 0, aimZ), false, false, true);
  // Pinch zoom stays close to the fitted framing.
  camera.lowerRadiusLimit = radius * 0.8;
  camera.upperRadiusLimit = radius * 1.3;
  // Fog only the far scenery, never the board.
  scene.fogStart = radius + halfD + 2;
  scene.fogEnd = radius + halfD + 16;
  fittedGap = gap;
}
let fittedGap = 0;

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
  else if (!n.startsWith('tile') && !n.startsWith('turnRing') && !n.startsWith('grass') && !n.endsWith('Src')) shadows.addShadowCaster(m);
});

const ui = {
  order: $('order'), roster: $('roster'), tags: $('tags'), log: $('log'), actions: $('actions'), prompt: $('prompt'), floaters: $('floaters'),
  cancel: $<HTMLButtonElement>('btn-cancel'), auto: $<HTMLButtonElement>('btn-auto'), end: $<HTMLButtonElement>('btn-end'),
  result: $('result'), resultText: $('result-text'),
  battle: $<HTMLButtonElement>('btn-battle'), speed: $<HTMLButtonElement>('btn-speed'), powerAlly: $('power-ally'), powerEnemy: $('power-enemy'),
};

/** The party's start area, drawn as solid hexes on the deploy step. */
const DEPLOY_ZONE = [
  { x: 1, y: 6 }, { x: 2, y: 6 }, { x: 3, y: 6 },
  { x: 1, y: 7 }, { x: 2, y: 7 }, { x: 3, y: 7 },
  { x: 1, y: 8 }, { x: 2, y: 8 }, { x: 3, y: 8 },
];

function newBattle(seed: number): Battle {
  const heroes = [
    createHero({ id: 'rogue', name: 'Rogue', classId: 'rogue', rarity: 1, talent: 6, level: 3 }),
    createHero({ id: 'fighter', name: 'Fighter', classId: 'fighter', rarity: 4, talent: 5, level: 3 }),
    createHero({ id: 'wizard', name: 'Wizard', classId: 'wizard', rarity: 3, talent: 7, level: 3 }),
    createHero({ id: 'cleric', name: 'Cleric', classId: 'cleric', rarity: 3, talent: 5, level: 3 }),
  ];
  // The outer half-columns are cropped on phones, so units start inside columns 1-6.
  const heroPos = [{ x: 2, y: 6 }, { x: 2, y: 7 }, { x: 1, y: 7 }, { x: 2, y: 8 }];
  const enemies = [
    monsterToCombatant('goblin', 'g1', 'enemies', 'A'),
    monsterToCombatant('goblin', 'g2', 'enemies', 'B'),
    monsterToCombatant('goblin', 'g3', 'enemies', 'C'),
    monsterToCombatant('hobgoblin', 'hob', 'enemies'),
  ];
  const enemyPos = [{ x: 4, y: 2 }, { x: 5, y: 1 }, { x: 6, y: 2 }, { x: 5, y: 0 }];
  return new Battle({
    width: W,
    height: H,
    blocked: [{ x: 1, y: 4 }, { x: 5, y: 4 }],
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
  view = new BattleView(scene, camera, newBattle(seed), ui, DEPLOY_ZONE);
  void view.start();
}
$('btn-restart').onclick = () => startBattle();
// Leaving the floor returns to a fresh deploy for now; floor select comes later.
$('btn-back').onclick = () => startBattle();
$('btn-menu').onclick = () => { $('menu').hidden = !$('menu').hidden; };
$('menu-close').onclick = () => { $('menu').hidden = true; };
$('menu-restart').onclick = () => { $('menu').hidden = true; startBattle(); };

startBattle();
fitCamera();
engine.runRenderLoop(() => scene.render());
window.addEventListener('resize', () => {
  engine.resize();
  fitCamera();
});
// Refit when a HUD changes height by a noticeable amount (not on every small change).
new ResizeObserver(() => {
  const gap = $('bottom').getBoundingClientRect().top - $('top').getBoundingClientRect().bottom;
  if (Math.abs(gap - fittedGap) > 24) fitCamera();
}).observe($('bottom'));
// Expose for debugging and automated checks.
(window as unknown as { __pmu: unknown }).__pmu = {
  scene,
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
