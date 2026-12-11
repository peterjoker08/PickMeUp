/**
 * The opening, as data. One entry per beat on the pacing sheet
 * (https://claude.ai/artifact/1aPG6uD8hGBdQYVnNgyHAu). `target` is the beat's length on the
 * sheet in seconds; the debug overlay (?debug) compares real time against it.
 *
 * Roles are placeholders (Guide, Companion, Ally) until the cast is decided.
 */

export interface CameraKey {
  /** Seconds from the start of the beat. */
  at: number;
  /** Which set the camera looks at. */
  set: 'tower' | 'room';
  alpha: number;
  beta: number;
  radius: number;
  target: [number, number, number];
  /** Jump to this key instead of easing into it. */
  cut?: boolean;
}

export interface Caption { at: number; until: number; text: string }

export interface TalkLine {
  speaker: string;
  text: string;
  /** Choices shown once the line is typed. They don't branch: any pick moves on. */
  choices?: string[];
}

export type Beat =
  | { kind: 'cinematic'; id: string; title: string; target: number; keys: CameraKey[]; captions: Caption[] }
  | { kind: 'fade'; id: string; title: string; target: number; color: string }
  | { kind: 'wake'; id: string; title: string; target: number; speaker: string; lines: string[] }
  | { kind: 'talk'; id: string; title: string; target: number; place?: 'room' | 'gate'; lines: TalkLine[] }
  | { kind: 'card'; id: string; title: string; target: number; name: string; tags: string[] }
  | { kind: 'banked'; id: string; title: string; target: number; note: string }
  | { kind: 'creator'; id: string; title: string; target: number }
  | { kind: 'establish'; id: string; title: string; target: number; loading: number; keys: CameraKey[] }
  | { kind: 'stub'; id: string; title: string; target: number; note: string };

const D = Math.PI / 180;

export const BEATS: Beat[] = [
  {
    kind: 'cinematic', id: 'b1', title: 'Cold open', target: 46,
    keys: [
      // Shot 1: slow push-in on the crystal at the top of the Tower.
      { at: 0, set: 'tower', alpha: -90 * D, beta: 82 * D, radius: 26, target: [0, 21, 0], cut: true },
      { at: 11.5, set: 'tower', alpha: -80 * D, beta: 84 * D, radius: 9, target: [0, 21.5, 0] },
      // Shot 2: high pan across the land as the light falls.
      { at: 11.6, set: 'tower', alpha: -140 * D, beta: 38 * D, radius: 60, target: [0, 2, 0], cut: true },
      { at: 25.5, set: 'tower', alpha: -40 * D, beta: 44 * D, radius: 52, target: [0, 2, 0] },
      // Shot 3: low angle up the Tower.
      { at: 25.6, set: 'tower', alpha: -100 * D, beta: 102 * D, radius: 20, target: [0, 10, 0], cut: true },
      { at: 39.5, set: 'tower', alpha: -70 * D, beta: 100 * D, radius: 15, target: [0, 15, 0] },
      // Shot 4: push into the light.
      { at: 39.6, set: 'tower', alpha: -90 * D, beta: 80 * D, radius: 14, target: [0, 21, 0], cut: true },
      { at: 46, set: 'tower', alpha: -90 * D, beta: 80 * D, radius: 2.5, target: [0, 21, 0] },
    ],
    captions: [
      { at: 4.5, until: 10.5, text: 'At the top of the Tower, something cracked.' },
      { at: 12.5, until: 18.5, text: 'Its light fell across every land below.' },
      { at: 19.5, until: 25, text: 'Gates that had been sealed for an age began to open.' },
      { at: 26.5, until: 32.5, text: 'And from very far away, someone was called.' },
      { at: 33.5, until: 39, text: 'Someone with no past here.' },
      { at: 41, until: 45.5, text: 'You.' },
    ],
  },
  { kind: 'fade', id: 'b2', title: 'Fade to white', target: 4, color: '#fff3d6' },
  {
    kind: 'wake', id: 'b3', title: 'Wake-up', target: 10, speaker: 'Guide',
    lines: ['Hey... can you hear me?', 'Are you okay?'],
  },
  {
    kind: 'talk', id: 'b4', title: 'Talk: the emergency', target: 75,
    lines: [
      { speaker: 'Guide', text: "You're awake. Good. You were out cold on the floor when I found you.", choices: ['Where am I?', 'Who are you?'] },
      { speaker: 'Guide', text: "Don't remember me? That's alright. Nobody remembers much on their first day." },
      { speaker: 'Guide', text: "You're at the foot of the Tower. People arrive here with nothing but a name, and some don't even keep that." },
      { speaker: 'Guide', text: "But there's no time for the long version. The Tower's first gate broke open an hour ago." },
      { speaker: 'Guide', text: 'Things are crawling out of it, and the town sits right below the gate.', choices: ['What kind of things?'] },
      { speaker: 'Guide', text: "Your companion didn't wait to find out. They grabbed a weapon and ran straight there." },
      { speaker: 'Guide', text: 'Reckless, I know. Will you go after them?', choices: ["I'll go.", 'Do I have a choice?'] },
      { speaker: 'Guide', text: 'Ha. Fair enough. One more thing before you run off.' },
      { speaker: 'Guide', text: 'Nobody out there has seen you before. Take a moment and decide how you want to look.' },
    ],
  },
  { kind: 'creator', id: 'b5', title: 'Character creator and name', target: 65 },
  {
    kind: 'establish', id: 'b6', title: 'Loading and wipe into the world', target: 10, loading: 3,
    keys: [
      { at: 0, set: 'tower', alpha: -120 * D, beta: 30 * D, radius: 70, target: [0, 4, 0], cut: true },
      { at: 7, set: 'tower', alpha: -100 * D, beta: 58 * D, radius: 42, target: [0, 6, 0] },
    ],
  },
  // Open world is banked for now (Tanshu, Dec 11): beats 7, 10 and 17 are skipped.
  { kind: 'banked', id: 'b7', title: 'Walk tutorial', target: 0, note: 'Open world, banked.' },
  {
    kind: 'talk', id: 'b8', title: 'Meet the Companion', target: 10, place: 'gate',
    lines: [
      { speaker: 'Companion', text: "There you are! I was starting to think you'd sleep through the whole thing." },
      { speaker: 'Companion', text: 'Something big came through that gate. Stay behind me and let me take the hits.' },
    ],
  },
  { kind: 'card', id: 'b9', title: 'New hero card', target: 6, name: 'Companion', tags: ['Vanguard', 'Defender', 'Steadfast'] },
  { kind: 'banked', id: 'b10', title: 'Walk with the Companion', target: 0, note: 'Open world, banked.' },
  { kind: 'stub', id: 'b11', title: 'Action cutscene', target: 20, note: 'Letterboxed: the Ally holds the gate against a wave, then shouts for help.' },
  { kind: 'stub', id: 'b12', title: 'Loading', target: 4, note: '' },
  { kind: 'stub', id: 'b13', title: 'First story battle', target: 20, note: 'Companion and Ally vs the wave, scripted prompt for the first ultimate.' },
  { kind: 'stub', id: 'b14', title: 'Victory', target: 8, note: 'MVP, party pose, rewards.' },
  { kind: 'stub', id: 'b15', title: 'Talk with the Ally', target: 62, note: 'The Ally introduces themself and the town, sets the goal "find what broke the gate".' },
  { kind: 'stub', id: 'b16', title: 'Upgrade tutorial', target: 22, note: 'Guided taps: hero screen, level up, back.' },
  { kind: 'banked', id: 'b17', title: 'Track auto-path', target: 0, note: 'Open world, banked.' },
];

/** Where each beat starts on the sheet, in seconds. */
export const SHEET_START: number[] = BEATS.reduce<number[]>((acc, b, i) => {
  acc.push(i === 0 ? 0 : acc[i - 1]! + BEATS[i - 1]!.target);
  return acc;
}, []);
