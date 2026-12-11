import { Color3, PointerEventTypes, Scene, Vector3, Matrix, type Camera } from '@babylonjs/core';
import {
  Battle, takeTurn, tileDistance, TILE_FEET, type ActionDef, type BattleEvent, type Combatant, type Position,
} from '@pickmeup/rules';
import { Board } from './board';
import { clock } from './speed';
import { Mannequin, type MannequinStyle } from './mannequin';
import { narrate } from './narrate';
import { buildScenery } from './scenery';

/** Colours, props and head shapes that tell units apart while every model is the same mannequin. */
/**
 * Units are drawn larger than life against the 5-foot hexes, diorama style, so they
 * read clearly on a phone (about 10-11% of a phone screen's height, with 8 hexes across the width).
 */
const UNIT_SCALE = 1.4;
const UNIT_SLIM = 0.9;

export function styleFor(c: Combatant): MannequinStyle {
  const byAction = (id: string) => c.actions.some((a) => a.id === id);
  if (c.kind === 'hero') {
    if (byAction('secondWind')) return { color: new Color3(0.45, 0.6, 0.85), scale: 1, prop: 'sword', hat: 'helm' };
    if (byAction('shortbow')) return { color: new Color3(0.42, 0.32, 0.55), scale: 0.95, prop: 'shortsword', hat: 'hood' };
    if (byAction('fireBolt')) return { color: new Color3(0.25, 0.65, 0.65), scale: 0.95, prop: 'staff', hat: 'pointed' };
    return { color: new Color3(0.9, 0.78, 0.45), scale: 1, prop: 'mace', hat: 'halo' };
  }
  const name = c.name.toLowerCase();
  if (name.startsWith('hobgoblin')) return { color: new Color3(0.8, 0.4, 0.25), scale: 1, prop: 'sword', hat: 'ears' };
  if (name.startsWith('goblin')) return { color: new Color3(0.4, 0.62, 0.3), scale: 0.95, prop: 'shortsword', hat: 'ears' };
  if (name.startsWith('orc')) return { color: new Color3(0.35, 0.5, 0.35), scale: 1.05, prop: 'axe', hat: 'horns' };
  return { color: new Color3(0.6, 0.55, 0.5), scale: 1, prop: 'claws', hat: 'none' };
}

const PORTRAIT_COLOR = (c: Combatant) => styleFor(c).color.toHexString();

interface UI {
  order: HTMLElement;
  roster?: HTMLElement;
  tags: HTMLElement;
  log: HTMLElement;
  actions: HTMLElement;
  prompt: HTMLElement;
  floaters: HTMLElement;
  cancel: HTMLButtonElement;
  auto: HTMLButtonElement;
  end: HTMLButtonElement;
  result: HTMLElement;
  resultText: HTMLElement;
  battle?: HTMLButtonElement;
  speed?: HTMLButtonElement;
  powerAlly?: HTMLElement;
  powerEnemy?: HTMLElement;
}

/** Party slots shown on the deploy step. */
const PARTY_SLOTS = 6;

/** A rough strength score for the power read-out: our own formula, not a rules value. */
function power(c: Combatant): number {
  return Math.round(c.maxHp * 6 + c.level * 45 + c.ac * 8);
}

type Mode = { kind: 'move' } | { kind: 'target'; action: ActionDef };

export class BattleView {
  private board: Board;
  private avatars = new Map<string, Mannequin>();
  private cursor = 0;
  private busy = false;
  private auto = false;
  /** 'deploy' is the pre-fight step: party shown in its start area, waiting for Battle. */
  private phase: 'deploy' | 'fight' = 'deploy';
  private mode: Mode = { kind: 'move' };
  private lines: string[] = [];
  private floaters: { el: HTMLElement; pos: Vector3; born: number }[] = [];
  private tags = new Map<string, HTMLElement>();
  private disposed = false;
  private cleanups: (() => void)[] = [];

  constructor(private scene: Scene, private camera: Camera, private battle: Battle, private ui: UI, private deployZone: Position[] = []) {
    this.board = new Board(scene, battle.width, battle.height, [...battle.blocked].map((k) => {
      const [x, y] = k.split(',').map(Number) as [number, number];
      return { x, y };
    }));
    buildScenery(scene, this.board.bounds, 7);
    for (const c of battle.combatants) {
      const style = styleFor(c);
      const m = new Mannequin(scene, c.id, { ...style, scale: style.scale * UNIT_SCALE });
      // Slimmer than tall, so neighbours on adjacent hexes overlap less.
      m.root.scaling.x *= UNIT_SLIM;
      m.root.scaling.z *= UNIT_SLIM;
      m.setTile(this.board.world(c.pos));
      // Face the middle of the other side, so the two lines look at each other.
      const foes = battle.combatants.filter((o) => o.team !== c.team);
      const mid = foes.reduce((acc, o) => acc.addInPlace(this.board.world(o.pos)), Vector3.Zero()).scaleInPlace(1 / Math.max(1, foes.length));
      m.face(mid);
      this.avatars.set(c.id, m);
      const tag = document.createElement('div');
      tag.className = `tag ${c.team}`;
      tag.innerHTML = `<div class="pill"><span class="glyph" style="background:${PORTRAIT_COLOR(c)}">${glyphFor(c)}</span>Lv ${c.level}</div><div class="hp"><i></i></div>`;
      ui.tags.appendChild(tag);
      this.tags.set(c.id, tag);
    }
    const obs = scene.onPointerObservable.add((pi) => {
      if (pi.type !== PointerEventTypes.POINTERTAP) return;
      const pick = scene.pick(scene.pointerX, scene.pointerY, (m) => !!m.metadata);
      const md = pick?.pickedMesh?.metadata as { tile?: Position; unitId?: string } | undefined;
      if (!md) return;
      const pos = md.tile ?? (md.unitId ? battle.get(md.unitId).pos : undefined);
      if (pos) void this.onTap(pos, md.unitId);
    });
    const frame = scene.onAfterRenderObservable.add(() => this.updateFloaters());
    this.cleanups.push(() => scene.onPointerObservable.remove(obs), () => scene.onAfterRenderObservable.remove(frame));
    const on = (el: HTMLElement, fn: () => void) => {
      el.onclick = fn;
      this.cleanups.push(() => (el.onclick = null));
    };
    if (ui.speed) {
      const speed = ui.speed;
      speed.textContent = `×${clock.scale}`;
      on(speed, () => {
        clock.scale = clock.scale === 1 ? 2 : 1;
        speed.textContent = `×${clock.scale}`;
      });
    }
    document.body.classList.add('deploy');
    this.cleanups.push(() => document.body.classList.remove('deploy'));
    on(ui.cancel, () => this.setMode({ kind: 'move' }));
    on(ui.end, () => void this.endHeroTurn());
    on(ui.auto, () => {
      this.auto = !this.auto;
      this.refresh();
      if (this.auto && this.isHeroTurn() && !this.busy) void this.runAi();
    });
  }

  async start(): Promise<void> {
    // Deploy step: the party waits in its start area until the player taps Battle.
    this.phase = 'deploy';
    this.ui.prompt.textContent = 'Your party is in position. Tap Battle to begin.';
    this.refresh();
    const battleBtn = this.ui.battle;
    if (battleBtn) {
      await new Promise<void>((resolve) => {
        battleBtn.onclick = () => resolve();
        this.cleanups.push(() => (battleBtn.onclick = null));
      });
      battleBtn.onclick = null;
    }
    if (this.disposed) return;
    this.phase = 'fight';
    document.body.classList.remove('deploy');
    this.battle.start();
    await this.playLog();
    await this.continueFlow();
  }

  dispose(): void {
    this.disposed = true;
    this.cleanups.forEach((f) => f());
    for (const f of this.floaters) f.el.remove();
    for (const t of this.tags.values()) t.remove();
    this.ui.result.hidden = true;
  }

  private isHeroTurn(): boolean {
    const c = this.battle.current;
    return !!c && c.team === 'heroes' && !this.battle.ended;
  }

  /** Run enemy turns (and hero turns on auto) until a hero needs input. */
  private async continueFlow(): Promise<void> {
    while (!this.disposed && !this.battle.ended) {
      const c = this.battle.current!;
      if (c.team === 'heroes' && !this.auto && this.battle.isActive(c)) break;
      await this.runAi(false);
    }
    this.setMode({ kind: 'move' });
  }

  private async runAi(thenContinue = true): Promise<void> {
    this.busy = true;
    this.refresh();
    takeTurn(this.battle);
    await this.playLog();
    this.busy = false;
    if (thenContinue) await this.continueFlow();
  }

  private async endHeroTurn(): Promise<void> {
    if (this.busy || !this.isHeroTurn()) return;
    this.battle.endTurn();
    await this.playLog();
    await this.continueFlow();
  }

  private setMode(m: Mode): void {
    this.mode = m;
    this.refresh();
  }

  // ---------- input ----------

  private async onTap(pos: Position, unitId?: string): Promise<void> {
    if (this.busy || !this.isHeroTurn() || this.auto) return;
    const c = this.battle.current!;
    if (this.mode.kind === 'move') {
      if (unitId) return;
      const r = this.battle.move(c.id, pos);
      if (r.ok) await this.afterCommand();
      return;
    }
    const a = this.mode.action;
    const target = a.kind === 'save' && a.radius ? pos : this.battle.occupantAt(pos)?.id;
    if (!target) return;
    const r = this.battle.act(c.id, a.id, target);
    if (r.ok) {
      this.mode = { kind: 'move' };
      await this.afterCommand();
    } else {
      this.flashPrompt(r.reason ?? 'Can’t do that');
    }
  }

  private async onAction(a: ActionDef): Promise<void> {
    if (this.busy || !this.isHeroTurn()) return;
    const c = this.battle.current!;
    const selfOnly = a.kind === 'special' || (a.kind === 'heal' && a.selfOnly);
    if (selfOnly) {
      if (this.battle.act(c.id, a.id).ok) await this.afterCommand();
      return;
    }
    if (a.kind === 'buff') {
      // Bless: the caster and the nearest allies in range.
      const ids = [c, ...this.battle.alliesOf(c)]
        .filter((x) => this.battle.distanceFeet(c, x) <= a.range)
        .sort((x, y) => this.battle.distanceFeet(c, x) - this.battle.distanceFeet(c, y))
        .slice(0, a.targets)
        .map((x) => x.id);
      const r = this.battle.act(c.id, a.id, ids);
      if (r.ok) await this.afterCommand();
      else this.flashPrompt(r.reason ?? 'Can’t do that');
      return;
    }
    this.setMode(this.mode.kind === 'target' && this.mode.action.id === a.id ? { kind: 'move' } : { kind: 'target', action: a });
  }

  private async afterCommand(): Promise<void> {
    this.busy = true;
    this.refresh();
    await this.playLog();
    this.busy = false;
    if (this.battle.ended) return this.refresh();
    const c = this.battle.current!;
    // Nothing left to do this turn: end it for the player.
    if (c.turn.actions <= 0 && !c.turn.bonus && c.turn.movement <= 0) return this.endHeroTurn();
    this.refresh();
  }

  // ---------- playback ----------

  private async playLog(): Promise<void> {
    while (this.cursor < this.battle.log.length) {
      const e = this.battle.log[this.cursor++]!;
      const line = narrate(this.battle, e);
      if (line) this.pushLine(line);
      await this.animate(e);
    }
    this.refresh();
  }

  private async animate(e: BattleEvent): Promise<void> {
    const av = (id: string) => this.avatars.get(id)!;
    const at = (id: string) => av(id).root.position.add(new Vector3(0, 1.3, 0));
    switch (e.type) {
      case 'move':
        await av(e.id).walk(e.path.map((p) => this.board.world(p)));
        break;
      case 'attack': {
        const attacker = this.battle.get(e.attacker);
        const action = attacker.actions.find((a) => a.id === e.action);
        const ranged = !!action && action.kind === 'attack' && !action.melee;
        await av(e.attacker).attack(av(e.target).root.position, ranged);
        if (!e.hit) this.float(at(e.target), 'miss', 'miss');
        else if (e.crit) this.float(at(e.target).add(new Vector3(0, 0.3, 0)), 'CRIT!', 'crit small');
        break;
      }
      case 'damage':
        if (e.amount > 0) {
          av(e.target).hit();
          this.float(at(e.target), `-${e.amount}`, 'dmg');
          await wait(220);
        }
        break;
      case 'heal':
        this.float(at(e.target), `+${e.amount}`, 'heal');
        await wait(250);
        break;
      case 'save':
        this.float(at(e.target).add(new Vector3(0, 0.35, 0)), `${e.ability.toUpperCase()} save ${e.success ? '✓' : '✗'}`, 'small');
        await wait(150);
        break;
      case 'down':
        av(e.id).down(false);
        await wait(300);
        break;
      case 'death':
        av(e.id).down(true);
        await wait(300);
        break;
      case 'revive':
        av(e.id).revive();
        break;
      case 'condition':
        if (e.added && e.condition !== 'dodging' && e.condition !== 'unconscious') this.float(at(e.target).add(new Vector3(0, 0.6, 0)), e.condition, 'small');
        break;
      case 'special':
        this.float(at(e.id), e.special === 'actionSurge' ? 'Action Surge!' : e.special, 'small');
        await wait(200);
        break;
      case 'turnStart':
        this.refresh();
        await wait(120);
        break;
    }
  }

  // ---------- UI ----------

  private pushLine(s: string): void {
    this.lines.push(s);
    if (this.lines.length > 3) this.lines.shift();
    this.ui.log.innerHTML = this.lines.map((l) => `<div>${escapeHtml(l)}</div>`).join('');
  }

  private flashPrompt(s: string): void {
    this.ui.prompt.textContent = s;
    setTimeout(() => this.refresh(), 1200);
  }

  private float(pos: Vector3, text: string, cls: string): void {
    const el = document.createElement('div');
    el.className = `floater ${cls}`;
    el.textContent = text;
    this.ui.floaters.appendChild(el);
    this.floaters.push({ el, pos, born: performance.now() });
    this.updateFloaters();
  }

  private updateFloaters(): void {
    const engine = this.scene.getEngine();
    const w = engine.getRenderWidth();
    const h = engine.getRenderHeight();
    const vp = this.camera.viewport.toGlobal(w, h);
    const cssScale = (this.ui.floaters.clientWidth || w) / w;
    const now = performance.now();
    const project = (v: Vector3) => Vector3.Project(v, Matrix.Identity(), this.scene.getTransformMatrix(), vp);
    for (const [id, tag] of this.tags) {
      const c = this.battle.get(id);
      const av = this.avatars.get(id)!;
      if (c.dead) {
        tag.style.display = 'none';
        continue;
      }
      const p = project(av.root.position.add(new Vector3(0, 1.3 * av.root.scaling.y, 0)));
      tag.style.left = `${p.x * cssScale}px`;
      tag.style.top = `${p.y * cssScale}px`;
      tag.classList.toggle('down', c.hp === 0);
      tag.classList.toggle('current', this.battle.current?.id === id && !this.battle.ended);
      (tag.querySelector('.hp i') as HTMLElement).style.width = `${Math.round((c.hp / c.maxHp) * 100)}%`;
    }
    this.floaters = this.floaters.filter((f) => {
      if (now - f.born > 1150) {
        f.el.remove();
        return false;
      }
      const p = project(f.pos);
      f.el.style.left = `${p.x * cssScale}px`;
      f.el.style.top = `${p.y * cssScale}px`;
      return true;
    });
  }

  refresh(): void {
    const b = this.battle;
    const cur = b.current;
    // Turn order strip.
    this.ui.order.innerHTML = b.order
      .map((id) => b.get(id))
      .filter((c) => !c.dead)
      .map((c) => {
        const pct = Math.round((c.hp / c.maxHp) * 100);
        const cls = ['chip', c.team, c.id === cur?.id ? 'current' : '', c.hp === 0 ? 'down' : ''].join(' ');
        return `<div class="${cls}"><div class="face" style="background:${PORTRAIT_COLOR(c)}">${escapeHtml(c.name.slice(0, 2))}</div><div class="bar"><i style="width:${pct}%"></i></div></div>`;
      })
      .join('');
    // Party cards in the bottom panel.
    if (this.ui.roster) {
      this.ui.roster.innerHTML = b.combatants
        .filter((c) => c.team === 'heroes')
        .map((c) => {
          const pct = Math.round((c.hp / c.maxHp) * 100);
          const cls = ['card', c.id === cur?.id && !b.ended ? 'current' : '', c.hp === 0 ? 'down' : ''].join(' ');
          return `<div class="${cls}" style="--tint:${PORTRAIT_COLOR(c)}"><div class="art"><span class="glyph">${glyphFor(c)}</span><span class="init">${escapeHtml(c.name.slice(0, 1))}</span></div><div class="name">${escapeHtml(c.name)}</div><div class="lv">Lv ${c.level}</div><div class="hp"><i style="width:${pct}%"></i></div></div>`;
        })
        .join('') + (this.phase === 'deploy' ? '<div class="card empty"></div>'.repeat(Math.max(0, PARTY_SLOTS - b.combatants.filter((c) => c.team === 'heroes').length)) : '');
    }
    const alive = b.combatants.filter((c) => !c.dead);
    this.board.setMarks(alive.filter((c) => c.team === 'enemies').map((c) => c.pos), this.phase === 'deploy' ? this.deployZone : []);
    if (this.ui.powerAlly) this.ui.powerAlly.textContent = alive.filter((c) => c.team === 'heroes').reduce((n, c) => n + power(c), 0).toLocaleString();
    if (this.ui.powerEnemy) this.ui.powerEnemy.textContent = alive.filter((c) => c.team === 'enemies').reduce((n, c) => n + power(c), 0).toLocaleString();
    this.board.clear();
    this.board.showRing(cur && !b.ended ? cur.pos : null);
    const heroTurn = this.isHeroTurn() && !this.busy && !this.auto;
    this.ui.end.disabled = !heroTurn;
    this.ui.auto.textContent = `Auto: ${this.auto ? 'on' : 'off'}`;
    this.ui.auto.classList.toggle('on', this.auto);
    this.ui.cancel.hidden = this.mode.kind !== 'target' || !heroTurn;
    this.ui.actions.innerHTML = '';
    if (b.ended) {
      this.ui.prompt.textContent = '';
      this.ui.result.hidden = false;
      this.ui.resultText.textContent = b.ended === 'heroes' ? 'Victory' : 'Defeat';
      return;
    }
    if (!cur) return;
    if (!heroTurn) {
      this.ui.prompt.textContent = this.busy ? `${cur.name}’s turn` : '';
      return;
    }
    // Action buttons for the current hero.
    for (const a of cur.actions) {
      const btn = document.createElement('button');
      btn.className = 'act';
      const check = b.canUse(cur.id, a.id);
      btn.disabled = !check.ok;
      if (this.mode.kind === 'target' && this.mode.action.id === a.id) btn.classList.add('selected');
      btn.innerHTML = `${escapeHtml(a.name)}<small>${describe(cur, a)}</small>`;
      btn.onclick = () => void this.onAction(a);
      this.ui.actions.appendChild(btn);
    }
    if (this.mode.kind === 'move') {
      const tiles = [...b.reachable(cur.id).values()].map((r) => r.pos).filter((p) => p.x !== cur.pos.x || p.y !== cur.pos.y);
      this.board.mark(tiles, 'move');
      this.ui.prompt.textContent = `${cur.name}: move ${cur.turn.movement} ft, or pick an action`;
    } else {
      const a = this.mode.action;
      if (a.kind === 'save' && a.radius) {
        const tiles: Position[] = [];
        for (let y = 0; y < b.height; y++) for (let x = 0; x < b.width; x++) if (tileDistance(cur.pos, { x, y }) * TILE_FEET <= a.range) tiles.push({ x, y });
        this.board.mark(tiles, 'area');
        this.ui.prompt.textContent = `Pick the centre for ${a.name}`;
      } else {
        const targets = b.combatants.filter((t) => !t.dead && b.check(cur.id, a.id, t.id).ok).map((t) => t.pos);
        this.board.mark(targets, 'target');
        this.ui.prompt.textContent = targets.length ? `Pick a target for ${a.name}` : `No target in range for ${a.name}`;
      }
    }
  }
}

function describe(c: Combatant, a: ActionDef): string {
  const cost = a.cost === 'bonus' ? 'bonus' : a.cost === 'free' ? 'free' : '';
  let what = '';
  if (a.kind === 'attack') what = `${a.damage.dice}${a.attacks && a.attacks > 1 ? ` ×${a.attacks}` : ''}`;
  else if (a.kind === 'autoHit') what = `${a.darts}× ${a.damage.dice}`;
  else if (a.kind === 'save') what = a.damage ? `${a.damage.dice} ${a.save.ability.toUpperCase()}` : a.save.ability.toUpperCase();
  else if (a.kind === 'heal') what = `+${a.heal}`;
  else if (a.kind === 'buff') what = `${a.targets} allies`;
  const slot = a.slotLevel ? ` · L${a.slotLevel} (${c.slots.slice(a.slotLevel).reduce((s, n) => s + n, 0)})` : '';
  const uses = a.usesPerRest ? ` · ${c.uses[a.id] ?? 0} left` : '';
  return [what, cost].filter(Boolean).join(' · ') + slot + uses;
}

/** A small class glyph for the floating tag. */
function glyphFor(c: Combatant): string {
  const has = (id: string) => c.actions.some((a) => a.id === id);
  if (c.kind === 'monster') return '◆';
  if (has('secondWind')) return '⚔';
  if (has('shortbow')) return '➶';
  if (has('fireBolt')) return '✦';
  return '✚';
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms / clock.scale));
const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
