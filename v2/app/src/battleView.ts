import { Color3, PointerEventTypes, Scene, Vector3, Matrix, type Camera } from '@babylonjs/core';
import {
  Battle, takeTurn, tileDistance, TILE_FEET, type ActionDef, type BattleEvent, type Combatant, type Position,
} from '@pickmeup/rules';
import { Board } from './board';
import { Mannequin, type MannequinStyle } from './mannequin';
import { narrate } from './narrate';
import { buildScenery } from './scenery';

/** Colours, props and head shapes that tell units apart while every model is the same mannequin. */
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
  if (name.startsWith('goblin')) return { color: new Color3(0.4, 0.62, 0.3), scale: 0.72, prop: 'shortsword', hat: 'ears' };
  if (name.startsWith('orc')) return { color: new Color3(0.35, 0.5, 0.35), scale: 1.05, prop: 'axe', hat: 'horns' };
  return { color: new Color3(0.6, 0.55, 0.5), scale: 1, prop: 'claws', hat: 'none' };
}

const PORTRAIT_COLOR = (c: Combatant) => styleFor(c).color.toHexString();

interface UI {
  order: HTMLElement;
  tags: HTMLElement;
  log: HTMLElement;
  actions: HTMLElement;
  prompt: HTMLElement;
  floaters: HTMLElement;
  cancel: HTMLButtonElement;
  auto: HTMLButtonElement;
  end: HTMLButtonElement;
  modeBtn: HTMLButtonElement;
  pause: HTMLButtonElement;
  result: HTMLElement;
  resultText: HTMLElement;
}

type Mode = { kind: 'move' } | { kind: 'target'; action: ActionDef };

export class BattleView {
  private board: Board;
  private avatars = new Map<string, Mannequin>();
  private cursor = 0;
  private busy = false;
  /** Real-time: everyone acts on staggered timers and heroes fight on their own; you tap abilities. */
  private realtime = true;
  private paused = false;
  private loopRunning = false;
  private queued = new Map<string, string>();
  private chains = new Map<string, Promise<void>>();
  private auto = false;
  private mode: Mode = { kind: 'move' };
  private lines: string[] = [];
  private floaters: { el: HTMLElement; pos: Vector3; born: number }[] = [];
  private tags = new Map<string, HTMLElement>();
  private disposed = false;
  private cleanups: (() => void)[] = [];

  constructor(private scene: Scene, private camera: Camera, private battle: Battle, private ui: UI) {
    this.board = new Board(scene, battle.width, battle.height);
    buildScenery(scene, 7);
    for (const c of battle.combatants) {
      const m = new Mannequin(scene, c.id, styleFor(c));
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
    on(ui.cancel, () => this.setMode({ kind: 'move' }));
    on(ui.end, () => void this.endHeroTurn());
    on(ui.modeBtn, () => {
      if (this.battle.ended) return;
      this.realtime = !this.realtime;
      this.queued.clear();
      this.mode = { kind: 'move' };
      this.refresh();
      if (this.realtime && !this.loopRunning && !this.busy) void this.realtimeLoop();
    });
    on(ui.pause, () => {
      this.paused = !this.paused;
      this.refresh();
    });
    on(ui.auto, () => {
      this.auto = !this.auto;
      this.refresh();
      if (this.auto && this.isHeroTurn() && !this.busy) void this.runAi();
    });
  }

  async start(): Promise<void> {
    // Show the numbered formation for a moment before the fight starts.
    const controls = this.ui.modeBtn.parentElement;
    if (controls) controls.style.visibility = 'hidden';
    this.ui.prompt.textContent = 'Formation: heroes fill slots 1 to 13, front first';
    this.ui.prompt.hidden = false;
    await wait(1500);
    if (this.disposed) return;
    if (controls) controls.style.visibility = '';
    this.board.hideSlotNumbers();
    this.battle.start();
    await this.playLog();
    if (this.realtime) await this.realtimeLoop();
    else await this.continueFlow();
  }

  /**
   * Real-time play. The rules still resolve one creature at a time in initiative order,
   * but a new creature starts acting every TURN_GAP ms while others are still animating,
   * so the fight plays out simultaneously. A creature waits for its own last animation
   * before acting again.
   */
  private async realtimeLoop(): Promise<void> {
    if (this.loopRunning) return;
    this.loopRunning = true;
    const TURN_GAP = 380;
    while (!this.disposed && !this.battle.ended && this.realtime) {
      if (this.paused) {
        await wait(100);
        continue;
      }
      const c = this.battle.current!;
      await (this.chains.get(c.id) ?? Promise.resolve());
      if (!this.realtime || this.disposed || this.paused) continue;
      const prefer = c.team === 'heroes' ? this.queued.get(c.id) : undefined;
      // Heroes keep their big ability for the player to trigger.
      const ult = c.team === 'heroes' ? this.ultimateFor(c) : undefined;
      const res = takeTurn(this.battle, { prefer, reserve: ult ? [ult.id] : [] });
      if (res.usedPreferred) this.queued.delete(c.id);
      const events = this.battle.log.slice(this.cursor);
      this.cursor = this.battle.log.length;
      this.enqueue(c.id, events);
      if (!this.battle.ended) this.refresh();
      await wait(TURN_GAP);
    }
    this.loopRunning = false;
    if (this.battle.ended) {
      await Promise.all([...this.chains.values()]);
      this.refresh();
    } else if (!this.realtime && !this.disposed) {
      await Promise.all([...this.chains.values()]);
      await this.continueFlow();
    }
  }

  /** Queue a creature's events on its own animation track. */
  private enqueue(actorId: string, events: BattleEvent[]): void {
    const prev = this.chains.get(actorId) ?? Promise.resolve();
    const next = prev.then(async () => {
      for (const e of events) {
        if (this.disposed) return;
        if (e.type === 'battleEnd') continue;
        const line = narrate(this.battle, e);
        if (line) this.pushLine(line);
        await this.animate(e);
      }
    });
    this.chains.set(actorId, next);
  }

  /** The one ability shown as a hero's big button in real-time mode. */
  private ultimateFor(c: Combatant): ActionDef | undefined {
    const order = ['fireball', 'scorchingRay', 'magicMissile', 'healingWord', 'actionSurge', 'secondWind', 'shortbow'];
    for (const id of order) {
      const a = c.actions.find((x) => x.id === id);
      if (a) return a;
    }
    return undefined;
  }

  private ultimateReady(c: Combatant, a: ActionDef): boolean {
    if (!this.battle.isActive(c)) return false;
    if (a.usesPerRest && (c.uses[a.id] ?? 0) <= 0) return false;
    if (a.slotLevel && this.battle.slotFor(c, a.slotLevel) === null) return false;
    return true;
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
    if (this.realtime || this.busy || !this.isHeroTurn() || this.auto) return;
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
    if (this.realtime || this.busy || !this.isHeroTurn()) return;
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
        if (!this.realtime) {
          this.refresh();
          await wait(120);
        }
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
    this.board.clear();
    this.ui.modeBtn.textContent = this.realtime ? 'Real-time' : 'Turn-based';
    this.ui.pause.hidden = !this.realtime || !!b.ended;
    this.ui.pause.textContent = this.paused ? 'Resume' : 'Pause';
    this.ui.auto.hidden = this.realtime;
    this.ui.end.hidden = this.realtime;
    if (this.realtime && !b.ended) {
      this.board.showRing(null);
      this.ui.cancel.hidden = true;
      this.ui.prompt.textContent = this.paused ? 'Paused' : 'Tap a hero’s ability to use it on their next move';
      // Update the ability buttons in place, so a tap is never lost to a re-render.
      const heroes = b.combatants.filter((x) => x.team === 'heroes');
      if (this.ui.actions.dataset.mode !== 'rt') {
        this.ui.actions.innerHTML = '';
        this.ui.actions.dataset.mode = 'rt';
        for (const h of heroes) {
          const btn = document.createElement('button');
          btn.className = 'act ult';
          btn.dataset.hero = h.id;
          btn.onclick = () => {
            const a = this.ultimateFor(h);
            if (!a || !this.ultimateReady(h, a)) return;
            if (this.queued.get(h.id) === a.id) this.queued.delete(h.id);
            else this.queued.set(h.id, a.id);
            this.refresh();
          };
          this.ui.actions.appendChild(btn);
        }
      }
      for (const h of heroes) {
        const btn = this.ui.actions.querySelector<HTMLButtonElement>(`[data-hero="${h.id}"]`);
        if (!btn) continue;
        const a = this.ultimateFor(h);
        const ready = !!a && this.ultimateReady(h, a);
        if (!ready) this.queued.delete(h.id);
        const queued = this.queued.has(h.id);
        btn.classList.toggle('queued', queued);
        btn.disabled = !ready;
        const html = `<span class="who" style="color:${PORTRAIT_COLOR(h)}">${escapeHtml(h.name)}</span>${a ? escapeHtml(a.name) : '—'}<small>${queued ? 'Ready' : a ? describe(h, a) : ''}</small>`;
        if (btn.innerHTML !== html) btn.innerHTML = html;
      }
      return;
    }
    this.board.showRing(cur && !b.ended ? cur.pos : null);
    delete this.ui.actions.dataset.mode;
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

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
