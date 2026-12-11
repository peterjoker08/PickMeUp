import type { TalkLine } from './beats';

const CHARS_PER_SECOND = 38;

/**
 * Dialogue box: name plate, typewriter text, tap to finish or advance, Auto and Skip,
 * and choices that appear once a line is typed. Choices never branch.
 */
export class Talk {
  private root: HTMLElement;
  private name: HTMLElement;
  private text: HTMLElement;
  private choices: HTMLElement;
  private autoBtn: HTMLButtonElement;
  private auto = false;
  private skipped = false;
  private onTap: (() => void) | null = null;

  constructor(host: HTMLElement, private onSkip: () => void) {
    this.root = document.createElement('div');
    this.root.id = 'talk';
    this.root.hidden = true;
    this.root.innerHTML = `
      <div class="talk-choices"></div>
      <div class="talk-box">
        <div class="talk-name"></div>
        <div class="talk-rule"></div>
        <div class="talk-text"></div>
        <div class="talk-more">&#x25BE;</div>
      </div>
      <div class="talk-ctl">
        <button class="talk-auto" aria-label="Auto">Auto</button>
        <button class="talk-skip" aria-label="Skip">Skip &#x23ED;</button>
      </div>`;
    host.appendChild(this.root);
    this.name = this.root.querySelector('.talk-name')!;
    this.text = this.root.querySelector('.talk-text')!;
    this.choices = this.root.querySelector('.talk-choices')!;
    this.autoBtn = this.root.querySelector('.talk-auto')!;
    this.autoBtn.onclick = (e) => {
      e.stopPropagation();
      this.auto = !this.auto;
      this.autoBtn.classList.toggle('on', this.auto);
      if (this.auto) this.onTap?.();
    };
    (this.root.querySelector('.talk-skip') as HTMLButtonElement).onclick = (e) => {
      e.stopPropagation();
      this.skipped = true;
      this.onTap?.();
      this.onSkip();
    };
    this.root.querySelector('.talk-box')!.addEventListener('pointerup', () => this.onTap?.());
  }

  /** Play every line in order. Resolves when the last line is dismissed or Skip is pressed. */
  async play(lines: TalkLine[]): Promise<void> {
    this.skipped = false;
    this.root.hidden = false;
    for (const line of lines) {
      if (this.skipped) break;
      await this.say(line);
    }
    this.root.hidden = true;
    this.choices.innerHTML = '';
  }

  private async say(line: TalkLine): Promise<void> {
    this.name.textContent = line.speaker;
    this.text.textContent = '';
    this.choices.innerHTML = '';
    this.root.classList.remove('done');
    // Type the line; a tap shows it all at once.
    let shown = 0;
    let finish = false;
    this.onTap = () => { finish = true; };
    await new Promise<void>((resolve) => {
      const start = performance.now();
      const tick = () => {
        if (this.skipped) return resolve();
        shown = finish ? line.text.length : Math.floor(((performance.now() - start) / 1000) * CHARS_PER_SECOND);
        this.text.textContent = line.text.slice(0, shown);
        if (shown >= line.text.length) return resolve();
        requestAnimationFrame(tick);
      };
      tick();
    });
    if (this.skipped) return;
    this.root.classList.add('done');
    if (line.choices?.length) {
      await new Promise<void>((resolve) => {
        this.onTap = () => { if (this.skipped) resolve(); };
        for (const c of line.choices!) {
          const b = document.createElement('button');
          b.className = 'talk-choice';
          b.textContent = c;
          b.onclick = (e) => { e.stopPropagation(); resolve(); };
          this.choices.appendChild(b);
        }
      });
      this.choices.innerHTML = '';
      return;
    }
    // Wait for a tap, or move on by itself in Auto (longer lines get longer).
    await new Promise<void>((resolve) => {
      let timer = 0;
      const arm = () => {
        clearTimeout(timer);
        if (this.auto) timer = window.setTimeout(resolve, 1100 + line.text.length * 30);
      };
      this.onTap = () => {
        if (this.skipped || !this.auto) { clearTimeout(timer); resolve(); } else arm();
      };
      arm();
    });
  }
}
