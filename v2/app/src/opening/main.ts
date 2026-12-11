import { BEATS, SHEET_START, type Beat } from './beats';
import { Stage } from './stage';
import { Talk } from './talk';
import { Creator } from './creator';

/**
 * Plays the opening beat by beat. ?debug shows the clock against the pacing sheet,
 * ?beat=b4 starts at a given beat.
 */
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const params = new URLSearchParams(location.search);
const stage = new Stage($<HTMLCanvasElement>('scene'));
const overlay = $('overlay');
const caption = $('caption');
const skipBtn = $<HTMLButtonElement>('skip');
const debug = $('debug');
debug.hidden = !params.has('debug');

let skipRequested = false;
skipBtn.onclick = () => { skipRequested = true; };
const talk = new Talk($('ui'), () => { skipRequested = true; });
const creator = new Creator(stage, $('ui'));

const clock = { beatStart: 0, runStart: 0, index: 0 };
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function drawDebug(): void {
  const b = BEATS[clock.index]!;
  const now = performance.now() / 1000;
  const inBeat = now - clock.beatStart;
  const total = SHEET_START[clock.index]! + inBeat;
  const over = inBeat > b.target * 1.2 ? ' over' : '';
  debug.innerHTML = `<b>${b.id} ${b.title}</b><br>beat ${inBeat.toFixed(1)} / ${b.target} s<span class="${over}"></span><br>sheet ${fmt(total)} (started ${fmt(SHEET_START[clock.index]!)})`;
  debug.classList.toggle('over', !!over);
  requestAnimationFrame(drawDebug);
}
if (!debug.hidden) requestAnimationFrame(drawDebug);

/** Run a frame callback for `seconds`, or until Skip. */
function during(seconds: number, frame: (t: number) => void, skippable = true): Promise<void> {
  skipRequested = false;
  skipBtn.hidden = !skippable;
  return new Promise((resolve) => {
    const start = performance.now();
    const step = () => {
      const t = (performance.now() - start) / 1000;
      if (t >= seconds || (skippable && skipRequested)) {
        skipBtn.hidden = true;
        return resolve();
      }
      frame(t);
      requestAnimationFrame(step);
    };
    step();
  });
}

function showCaption(text: string | null): void {
  if (text && caption.textContent !== text) caption.textContent = text;
  caption.classList.toggle('on', !!text);
}

function fadeOverlay(color: string, opacity: number): void {
  overlay.style.background = color;
  overlay.style.opacity = String(opacity);
}

async function play(beat: Beat): Promise<void> {
  switch (beat.kind) {
    case 'cinematic': {
      stage.pipeline.depthOfFieldEnabled = false;
      fadeOverlay('#000', 1);
      await during(beat.target, (t) => {
        stage.follow(beat.keys, t);
        stage.towerEffects(t);
        // Fade in from black, dip briefly at each cut, and brighten toward white at the end.
        const cutDip = beat.keys.some((k) => k.cut && Math.abs(t - k.at) < 0.25) ? 0.6 : 0;
        const start = Math.max(0, 1 - t / 2.5);
        const end = Math.max(0, (t - (beat.target - 3)) / 3);
        if (end > 0) fadeOverlay('#fff3d6', end);
        else fadeOverlay('#000', Math.max(start, cutDip));
        const c = beat.captions.find((x) => t >= x.at && t < x.until);
        showCaption(c ? c.text : null);
      });
      showCaption(null);
      return;
    }
    case 'fade':
      await during(beat.target, () => fadeOverlay(beat.color, 1), false);
      return;
    case 'wake': {
      // First person, out of focus; the Guide's voice; then focus pulls in on her.
      stage.talkShot();
      const dof = stage.pipeline.depthOfField;
      await during(beat.target, (t) => {
        fadeOverlay('#fff3d6', Math.max(0, 1 - t / 1.5));
        const k = Math.min(1, Math.max(0, (t - 4) / 3));
        dof.focusDistance = 300 + (4600 - 300) * (k * k * (3 - 2 * k));
        dof.fStop = 0.6 + 0.6 * k;
        stage.camera.radius = 3.4 + 1.2 * k + 0.03 * Math.sin(t * 1.7);
        showCaption(t < 4.5 ? beat.lines[0]! : t > 7.2 ? beat.lines[1]! : null);
      });
      showCaption(null);
      fadeOverlay('#000', 0);
      return;
    }
    case 'talk':
      stage.talkShot(beat.place);
      fadeOverlay('#000', 0);
      await talk.play(beat.lines);
      return;
    case 'creator':
      fadeOverlay('#000', 0);
      await creator.run();
      return;
    case 'establish': {
      // A short loading card, then a diamond wipe opens on a high shot that settles lower.
      stage.pipeline.depthOfFieldEnabled = false;
      const loading = $('loading');
      loading.hidden = false;
      fadeOverlay('#08070f', 1);
      await during(beat.loading, () => {}, false);
      loading.hidden = true;
      fadeOverlay('#000', 0);
      const wipe = $('wipe');
      wipe.hidden = false;
      await during(beat.target - beat.loading, (t) => {
        stage.follow(beat.keys, t);
        const k = Math.min(1, t / 1.6);
        wipe.style.setProperty('--open', `${(k * k * 160).toFixed(1)}%`);
      }, false);
      wipe.hidden = true;
      return;
    }
    case 'card': {
      const card = $('herocard');
      card.querySelector('.hc-name')!.textContent = beat.name;
      card.querySelector('.hc-tags')!.innerHTML = beat.tags.map((t) => `<span>${t}</span>`).join('');
      card.classList.remove('in');
      card.hidden = false;
      void card.offsetWidth;
      card.classList.add('in');
      fadeOverlay('#fff3d6', 0.9);
      let tapped = false;
      card.onclick = () => { tapped = true; };
      skipRequested = false;
      // Plays at least its sheet length; after that, waits for a tap.
      await new Promise<void>((resolve) => {
        const start = performance.now();
        const step = () => {
          const t = (performance.now() - start) / 1000;
          stage.cardShot(t);
          fadeOverlay('#fff3d6', Math.max(0, 0.9 - t * 2));
          card.classList.toggle('ready', t > 1.5);
          if (tapped && t > 1.5) return resolve();
          tapped = false;
          requestAnimationFrame(step);
        };
        step();
      });
      card.hidden = true;
      return;
    }
    case 'banked':
      return;
    case 'stub':
      await stub(beat);
      return;
  }
}

/** Placeholder card for beats that are not built yet. */
function stub(beat: Extract<Beat, { kind: 'stub' }>): Promise<void> {
  const card = $('stub');
  card.querySelector('.stub-title')!.textContent = `${beat.id.slice(1)}. ${beat.title}`;
  card.querySelector('.stub-len')!.textContent = `${beat.target} s on the sheet · not built yet`;
  card.querySelector('.stub-note')!.textContent = beat.note;
  card.hidden = false;
  fadeOverlay('#14121c', 0.85);
  return new Promise((resolve) => {
    card.onclick = () => { card.hidden = true; resolve(); };
  });
}

async function run(): Promise<void> {
  const from = Math.max(0, BEATS.findIndex((b) => b.id === params.get('beat')));
  clock.runStart = performance.now() / 1000;
  for (let i = from; i < BEATS.length; i++) {
    clock.index = i;
    clock.beatStart = performance.now() / 1000;
    await play(BEATS[i]!);
  }
  $('stub').hidden = true;
  fadeOverlay('#000', 0.9);
  showCaption('End of the opening so far. Reload to watch again.');
}

// iOS needs a tap before audio later on; it also gives the player a clean start.
$('start').onclick = () => {
  $('start').hidden = true;
  void run();
};
(window as unknown as { __opening: unknown }).__opening = { stage, BEATS };
