import { Color3, MeshBuilder, PointLight, PointerEventTypes, StandardMaterial, Vector3 } from '@babylonjs/core';
import { Mannequin, type MannequinStyle } from '../mannequin';
import type { Stage } from './stage';

/** The player's look and name, saved so later beats (and the battle) can use them. */
export interface PlayerLook {
  build: 'slim' | 'broad';
  height: 0 | 1 | 2;
  color: string;
  head: NonNullable<MannequinStyle['hat']>;
  name: string;
}

const COLORS = ['#e0b08f', '#c98a64', '#8d5a3c', '#5b3a29', '#b9c4d8', '#9fbf8a'];
const HEADS: { id: PlayerLook['head']; label: string }[] = [
  { id: 'none', label: 'Bare' }, { id: 'hood', label: 'Hood' }, { id: 'pointed', label: 'Peak' },
  { id: 'helm', label: 'Helm' }, { id: 'ears', label: 'Ears' }, { id: 'horns', label: 'Horns' },
];
const NAMES = ['Wren', 'Ashby', 'Corin', 'Maelis', 'Tobin', 'Iska', 'Rowan', 'Vesper', 'Quill', 'Saffi'];
const KEY = 'pmu.player';

export function loadLook(): PlayerLook {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as PlayerLook | null;
    if (saved) return saved;
  } catch { /* fall through */ }
  return { build: 'slim', height: 1, color: COLORS[0]!, head: 'none', name: NAMES[Math.floor(Math.random() * NAMES.length)]! };
}

/** The creator set: a round dais under a warm key light, away from the other sets. */
export const CREATOR_ORIGIN = new Vector3(400, 0, 40);

export function styleOf(look: PlayerLook): MannequinStyle {
  return { color: Color3.FromHexString(look.color), scale: 1.12 + look.height * 0.08, prop: 'none', hat: look.head };
}

export class Creator {
  private look = loadLook();
  private model: Mannequin | null = null;
  private spin = 0;
  private host: HTMLElement;
  private built = false;

  constructor(private stage: Stage, ui: HTMLElement) {
    this.host = document.createElement('div');
    this.host.id = 'creator';
    this.host.hidden = true;
    ui.appendChild(this.host);
  }

  private buildSet(): void {
    if (this.built) return;
    this.built = true;
    const s = this.stage.scene;
    const o = CREATOR_ORIGIN;
    const dais = MeshBuilder.CreateCylinder('dais', { height: 0.2, diameter: 2.2, tessellation: 40 }, s);
    dais.position = o.add(new Vector3(0, 0.1, 0));
    const dm = new StandardMaterial('daisMat', s);
    dm.diffuseColor = new Color3(0.32, 0.27, 0.42);
    dm.emissiveColor = new Color3(0.05, 0.04, 0.08);
    dais.material = dm;
    const rim = MeshBuilder.CreateTorus('daisRim', { diameter: 2.2, thickness: 0.04, tessellation: 48 }, s);
    rim.position = o.add(new Vector3(0, 0.2, 0));
    const rm = new StandardMaterial('rimMat', s);
    rm.emissiveColor = new Color3(0.45, 0.33, 0.14);
    rim.material = rm;
    const back = MeshBuilder.CreatePlane('creatorBack', { width: 14, height: 9 }, s);
    back.position = o.add(new Vector3(0, 3, 4));
    const bm = new StandardMaterial('creatorBackMat', s);
    bm.diffuseColor = new Color3(0.13, 0.11, 0.2);
    bm.emissiveColor = new Color3(0.02, 0.02, 0.04);
    back.material = bm;
    const key = new PointLight('creatorKey', o.add(new Vector3(-1.5, 3, -2.5)), s);
    key.diffuse = new Color3(1, 0.88, 0.75);
    key.intensity = 1.3;
    key.range = 10;
    const rimLight = new PointLight('creatorRim', o.add(new Vector3(1.8, 2.2, 1.5)), s);
    rimLight.diffuse = new Color3(0.6, 0.7, 1);
    rimLight.intensity = 0.6;
    rimLight.range = 8;
    // Drag sideways anywhere on the canvas to turn the model.
    let lastX: number | null = null;
    s.onPointerObservable.add((p) => {
      if (this.host.hidden) return;
      if (p.type === PointerEventTypes.POINTERDOWN) lastX = p.event.clientX;
      else if (p.type === PointerEventTypes.POINTERUP) lastX = null;
      else if (p.type === PointerEventTypes.POINTERMOVE && lastX !== null) {
        this.spin += (p.event.clientX - lastX) * 0.012;
        lastX = p.event.clientX;
      }
    });
    s.onBeforeRenderObservable.add(() => {
      if (this.model && !this.host.hidden) this.model.root.rotation.y = Math.PI + this.spin;
    });
  }

  private rebuildModel(): void {
    this.model?.dispose();
    this.model = new Mannequin(this.stage.scene, 'player', styleOf(this.look));
    this.model.setTile(CREATOR_ORIGIN.add(new Vector3(0, 0.2, 0)));
    const w = this.look.build === 'broad' ? 1.14 : 0.94;
    this.model.root.scaling.x *= w;
    this.model.root.scaling.z *= w;
  }

  /** Show the creator, then the name card. Resolves with the finished look. */
  async run(): Promise<PlayerLook> {
    this.buildSet();
    this.rebuildModel();
    this.stage.pipeline.depthOfFieldEnabled = false;
    this.stage.pose({ at: 0, set: 'room', alpha: -Math.PI / 2, beta: 1.42, radius: 7.4, target: [0, 0.45, 40] });
    this.host.hidden = false;
    await this.pickLook();
    const name = await this.pickName();
    this.look.name = name;
    localStorage.setItem(KEY, JSON.stringify(this.look));
    this.host.hidden = true;
    this.host.innerHTML = '';
    return this.look;
  }

  private pickLook(): Promise<void> {
    type Tab = 'build' | 'colour' | 'head';
    let tab: Tab = 'build';
    return new Promise((resolve) => {
      const render = () => {
        const opts = (() => {
          if (tab === 'build') {
            return `
              <div class="cr-row"><span>Frame</span>${(['slim', 'broad'] as const).map((b) =>
                `<button class="cr-pill${this.look.build === b ? ' on' : ''}" data-build="${b}">${b === 'slim' ? 'Slim' : 'Broad'}</button>`).join('')}</div>
              <div class="cr-row"><span>Height</span>${([0, 1, 2] as const).map((h) =>
                `<button class="cr-pill${this.look.height === h ? ' on' : ''}" data-height="${h}">${['Short', 'Middle', 'Tall'][h]}</button>`).join('')}</div>`;
          }
          if (tab === 'colour') {
            return `<div class="cr-swatches">${COLORS.map((c) =>
              `<button class="cr-swatch${this.look.color === c ? ' on' : ''}" data-color="${c}" style="background:${c}" aria-label="${c}"></button>`).join('')}</div>`;
          }
          return `<div class="cr-grid">${HEADS.map((h) =>
            `<button class="cr-tile${this.look.head === h.id ? ' on' : ''}" data-head="${h.id}">${h.label}</button>`).join('')}</div>`;
        })();
        this.host.innerHTML = `
          <div class="cr-top"><div class="cr-title">Who are you?</div><button class="cr-next">Next &#x203A;</button></div>
          <div class="cr-hint">Drag to turn</div>
          <div class="cr-panel">
            <div class="cr-tabs">${(['build', 'colour', 'head'] as const).map((t) =>
              `<button class="cr-tab${tab === t ? ' on' : ''}" data-tab="${t}">${{ build: 'Build', colour: 'Colour', head: 'Head' }[t]}</button>`).join('')}</div>
            <div class="cr-opts">${opts}</div>
          </div>`;
        this.host.querySelectorAll<HTMLButtonElement>('button').forEach((b) => {
          b.onclick = () => {
            const d = b.dataset;
            if (d.tab) tab = d.tab as Tab;
            else if (d.build) this.look.build = d.build as PlayerLook['build'];
            else if (d.height) this.look.height = Number(d.height) as PlayerLook['height'];
            else if (d.color) this.look.color = d.color;
            else if (d.head) this.look.head = d.head as PlayerLook['head'];
            else if (b.classList.contains('cr-next')) return resolve();
            if (!d.tab) this.rebuildModel();
            render();
          };
        });
      };
      render();
    });
  }

  private pickName(): Promise<string> {
    return new Promise((resolve) => {
      this.host.innerHTML = `
        <div class="cr-namecard">
          <div class="cr-title">What should they call you?</div>
          <div class="cr-namerow">
            <input class="cr-name" maxlength="14" autocomplete="off" spellcheck="false" />
            <button class="cr-dice" aria-label="Random name">&#x2684;</button>
          </div>
          <div class="cr-error"></div>
          <button class="cr-go">Set out</button>
        </div>`;
      const input = this.host.querySelector<HTMLInputElement>('.cr-name')!;
      const err = this.host.querySelector<HTMLElement>('.cr-error')!;
      input.value = this.look.name;
      this.host.querySelector<HTMLButtonElement>('.cr-dice')!.onclick = () => {
        const others = NAMES.filter((n) => n !== input.value);
        input.value = others[Math.floor(Math.random() * others.length)]!;
        err.textContent = '';
      };
      this.host.querySelector<HTMLButtonElement>('.cr-go')!.onclick = () => {
        const v = input.value.trim().replace(/\s+/g, ' ');
        if (v.length < 2) { err.textContent = 'At least 2 letters.'; return; }
        if (!/^[\p{L}\p{N} '\-]+$/u.test(v)) { err.textContent = 'Letters, numbers, spaces, apostrophes and dashes only.'; return; }
        input.blur();
        resolve(v);
      };
    });
  }
}
