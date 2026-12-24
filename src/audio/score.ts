/**
 * The composed material. Everything here is data plus a compiler that turns one
 * pass of a theme into timed note events. Notation: "D5:1.5 C#5:.5 r:1 | ..." (beats).
 */
import { type Chord, bassMidi, ladder, midiNote, noteMidi, parseChord, rng, voiceLead } from './theory.ts';

export type Inst = 'piano' | 'harp' | 'bell' | 'celesta' | 'strings' | 'solo' | 'choir' | 'organ' | 'pizz'
  | 'drone' | 'ost' | 'brass' | 'taiko' | 'frame' | 'shaker' | 'tick' | 'timp' | 'cym';
export type Stem = 'bed' | 'lead' | 'choir' | 'perc' | 'ost' | 'brass';
export const STEMS: Stem[] = ['bed', 'lead', 'choir', 'perc', 'ost', 'brass'];

export interface Ev { b: number; dur: number; m: number; v: number; inst: Inst; stem: Stem; pan: number }

/**
 * THE ECLIPSE LEITMOTIF, as semitone offsets from the tonic, bar by bar.
 * The falling semitone is the shadow crossing the disc; the leap back up is the light.
 */
export const LEITMOTIF = {
  call: [[0, -1, -5], [3, 2], [-2, -4], [-5]],
  answer: [[0, -1, -5], [8, 7], [5, 3, 2], [0]],
  callMajor: [[0, -1, -5], [4, 2], [-1, -3], [-5]],
  answerMajor: [[0, -1, -5], [9, 7], [5, 4, 2], [0]],
  /** Modal inversion: used underground, where the light is upside down. */
  inverted: [[0, 1, 5], [-4, -2], [3, 2], [5]],
} as const;
const RHYTHM: Record<number, Record<number, number[]>> = {
  3: { 3: [1.5, 0.5, 1], 2: [2, 1], 1: [3] },
  4: { 3: [1.5, 0.5, 2], 2: [3, 1], 1: [4] },
  5: { 3: [2, 1, 2], 2: [3, 2], 1: [5] },
};
/** Quote bars [from,to) of the leitmotif in a key and metre, as notation. */
export function quote(form: keyof typeof LEITMOTIF, tonic: string, meter: 3 | 4 | 5, from = 0, to = 4): string {
  const t = noteMidi(tonic);
  return LEITMOTIF[form].slice(from, to).map((bar) =>
    bar.map((s, i) => `${midiNote(t + s)}:${RHYTHM[meter][bar.length][i]}`).join(' ')).join(' | ');
}

type Part =
  | { kind: 'mel'; inst: Inst; stem?: Stem; notes: string; at?: number; oct?: number; v: number; on?: number[]; pan?: number }
  | { kind: 'pad'; inst: 'strings' | 'choir' | 'organ'; v: number; on?: number[]; oct?: number; voices?: number[] }
  /** pat: tokens into the chord ladder; rate: beats per token */
  | { kind: 'arp'; inst: Inst; pat: string; rate: number; v: number; on?: number[]; oct?: number; pan?: number; ring?: number }
  /** pat: "beat:duration" onsets */
  | { kind: 'bass'; inst: Inst; pat: string; v: number; on?: number[]; oct?: number };

interface Combat {
  div: number; // grid steps per beat
  taiko: string; frame: string; shaker?: string; tick?: string;
  ost: string; brass: string;
}
export interface Theme {
  id: string; bpm: number; meter: 3 | 4 | 5; tonic: string;
  chords: string; cycle: number; parts: Part[]; combat: Combat; boss?: boolean; gain?: number;
}

// ---------------------------------------------------------------- themes

const title: Theme = {
  id: 'title', bpm: 66, meter: 3, tonic: 'D4', cycle: 3,
  chords: `Dmadd9 Bbmaj7 F/A A7sus4 Dm Gm9 A7 Dmadd9
           Gm7 C/E Fmaj7 Bbmaj7 Ebmaj7 Em7b5 A7sus4 A7`,
  parts: [
    { kind: 'mel', inst: 'piano', v: 0.8, on: [0, 1], notes: `${quote('call', 'D5', 3)} | ${quote('answer', 'D5', 3)}
      | Bb4:1 D5:1 F5:1 | E5:2 C5:1 | A5:1.5 G5:.5 C5:1 | D5:2 F5:1
      | G5:1.5 F5:.5 D5:1 | Bb5:1 G5:1 E5:1 | D5:2 E5:1 | C#5:3` },
    { kind: 'arp', inst: 'piano', pat: '0 3 5 6 5 3', rate: 0.5, v: 0.34, on: [0, 1], pan: -0.15 },
    { kind: 'arp', inst: 'harp', pat: '0 2 4 5 7 5', rate: 0.5, v: 0.42, on: [2], pan: -0.25 },
    { kind: 'pad', inst: 'strings', v: 0.42, on: [1, 2] },
    { kind: 'pad', inst: 'strings', v: 0.24, on: [0], voices: [0, 1] },
    { kind: 'bass', inst: 'strings', pat: '0:3', v: 0.42 },
    // third pass: solo strings sing the theme, the choir answers in the second half
    { kind: 'mel', inst: 'solo', v: 0.62, on: [2], pan: 0.1, notes: `${quote('call', 'D5', 3)} | ${quote('answer', 'D5', 3)}
      | Bb4:1 D5:1 F5:1 | E5:2 C5:1 | A5:1.5 G5:.5 C5:1 | D5:2 F5:1
      | G5:1.5 F5:.5 D5:1 | Bb5:1 G5:1 E5:1 | D5:2 E5:1 | C#5:3` },
    { kind: 'mel', inst: 'choir', v: 0.5, at: 8, on: [1, 2], notes: `D5:3 | C5:3 | C5:2 E5:1 | F5:3 | G5:3 | G5:2 E5:1 | D5:3 | C#5:3` },
    { kind: 'mel', inst: 'bell', v: 0.3, notes: `D5:3 | r:9 | D5:3 | r:9 | G4:3 | r:9 | Eb5:3 | r:3 | A4:3 | r:3`, pan: 0.3 },
  ],
  combat: { div: 6, taiko: 'X.....o..x..x..o..', frame: '...x.....x...x..x.', ost: '0 0 2 0 0 3 0 0 2 0 0 1 0 0 2 0 3 2', brass: 'X.................' + '..................' },
};

const kingdom: Theme = {
  id: 'kingdom', bpm: 76, meter: 4, tonic: 'G4', cycle: 4,
  chords: `Gm Ebmaj7 Bb/D Dm/F Cm9 Gm/Bb Abmaj7 D7
           Gm Dm/F Ebmaj7 Bbmaj7/D Cm7 Fsus4 Dsus4 D7`,
  parts: [
    { kind: 'mel', inst: 'solo', oct: 0, v: 0.6, on: [0, 2, 3], pan: 0.12, notes: `${quote('call', 'G4', 4)}
      | Eb4:1 G4:1 D5:2 | D5:1.5 C5:.5 Bb4:2 | C5:2 G4:1 Eb4:1 | A4:3 F#4:1` },
    { kind: 'mel', inst: 'piano', at: 8, v: 0.68, on: [0, 1, 3], notes: `Bb4:1 D5:1 G5:2 | F5:1.5 E5:.5 D5:1 A4:1 | G4:1 Bb4:1 D5:2 | A4:1 D5:1 F5:2
      | Eb5:1.5 D5:.5 C5:1 G4:1 | C5:2 Bb4:2 | A4:2 G4:2 | F#4:4` },
    { kind: 'mel', inst: 'choir', at: 8, v: 0.42, on: [2, 3], notes: `D5:4 | D5:2 A4:2 | Bb4:4 | A4:2 F4:2 | G4:4 | F4:2 C5:2 | A4:2 G4:2 | A4:4` },
    { kind: 'mel', inst: 'piano', v: 0.5, on: [1], notes: `r:2 D5:1 G5:1 | r:2 D5:1 Bb4:1 | r:2 F5:1 D5:1 | r:4 | r:2 Eb5:1 G5:1 | r:2 D5:1 G5:1 | r:2 Eb5:1 C5:1 | r:2 A4:1 F#4:1` },
    { kind: 'arp', inst: 'harp', pat: '0 2 3 4 5 4 3 2', rate: 0.5, v: 0.38, on: [0, 1, 3], pan: -0.3 },
    { kind: 'pad', inst: 'strings', v: 0.4 },
    { kind: 'bass', inst: 'strings', pat: '0:4', v: 0.45 },
    { kind: 'mel', inst: 'bell', v: 0.28, notes: 'G4:4 | r:24 | r:4 | D5:4 | r:24 | r:4', pan: 0.35 },
    { kind: 'mel', inst: 'brass', stem: 'brass', v: 0.55, on: [1, 3], notes: quote('call', 'G3', 4) },
  ],
  combat: {
    div: 4, taiko: 'X..x..x.o.x...x.X..x..x...x.x.xx', frame: '....x..x....x.x.', shaker: 'x.oxx.oxx.oxx.ox',
    ost: '0 0 3 0 0 2 0 0 3 0 0 2 0 1 2 1', brass: 'X..x............................',
  },
};

const garden: Theme = {
  id: 'garden', bpm: 96, meter: 3, tonic: 'B3', cycle: 4,
  chords: `Bmadd9 Gmaj7 D/F# Em9 Bm/D C#m7b5 F#7sus4 F#7
           Gmaj7 A/G F#m7 Bm7 Em9 Cmaj7 F#7sus4 F#7`,
  parts: [
    { kind: 'mel', inst: 'celesta', v: 0.52, on: [0, 1, 3], pan: 0.15, notes: `${quote('call', 'B4', 3)}
      | D5:1 F#5:1 B5:1 | B5:1.5 G5:.5 E5:1 | C#5:2 B4:1 | A#4:3
      | D5:1 F#5:1 B5:1 | A5:1.5 C#5:.5 E5:1 | C#5:2 A4:1 | D5:3
      | G5:1 F#5:1 B4:1 | E5:1.5 D5:.5 B4:1 | C#5:2 B4:1 | A#4:1 C#5:1 F#5:1` },
    { kind: 'mel', inst: 'solo', v: 0.5, on: [2, 3], pan: -0.1, notes: `${quote('call', 'B4', 3)}
      | F#5:3 | E5:2 G5:1 | F#5:2 E5:1 | C#5:3
      | B4:2 D5:1 | C#5:3 | A4:2 C#5:1 | F#5:3 | G5:2 F#5:1 | E5:3 | C#5:2 B4:1 | A#4:3` },
    { kind: 'arp', inst: 'harp', pat: '0 4 5', rate: 1, v: 0.5, on: [0, 2], pan: -0.25, ring: 2 },
    { kind: 'arp', inst: 'piano', pat: '0 3 5 7 5 4', rate: 0.5, v: 0.36, on: [1, 3], pan: -0.2 },
    { kind: 'pad', inst: 'strings', v: 0.32 },
    { kind: 'pad', inst: 'choir', v: 0.22, on: [1, 3], voices: [2, 3] },
    { kind: 'bass', inst: 'pizz', pat: '0:2', v: 0.5 },
    { kind: 'mel', inst: 'brass', stem: 'brass', v: 0.5, on: [1, 3], notes: quote('call', 'B3', 3) },
  ],
  combat: {
    div: 4, taiko: 'X.....x...x.X...x...x.xx', frame: '....x..xx...', shaker: 'x.xx.xx.xx.x',
    ost: '0 0 2 0 3 0 2 0 0 2 3 2', brass: 'X...........' + 'x..x........' + '............' + '............',
  },
};

const orrery: Theme = {
  id: 'orrery', bpm: 96, meter: 5, tonic: 'E4', cycle: 4,
  // a hexatonic cycle: every chord turns into the next by a semitone, like gears
  chords: 'Em9 Cmaj7 Cm Abmaj7 G#m7 Emaj7 Am6 B7',
  parts: [
    { kind: 'arp', inst: 'celesta', pat: '3 5 6 4 7 6 5 8 6 4', rate: 0.5, v: 0.27, oct: 12, pan: 0.3 },
    { kind: 'arp', inst: 'piano', pat: '0 . . 3 . . 0 . 4 .', rate: 0.5, v: 0.45, on: [0, 1, 3], ring: 2, pan: -0.2 },
    { kind: 'mel', inst: 'bell', v: 0.42, on: [0, 2, 3], notes: `${quote('call', 'E5', 5, 0, 3)} | C5:5
      | B4:1 D#5:1 G#5:3 | G#5:2 F#5:1 B4:2 | C5:2 E5:1 F#5:2 | D#5:3 A4:2` },
    { kind: 'mel', inst: 'solo', v: 0.5, on: [1, 3], notes: `B4:5 | E5:3 G5:2 | G5:3 Eb5:2 | C5:5 | D#5:3 B4:2 | B4:3 G#4:2 | A4:2 C5:1 E5:2 | D#5:5`, pan: 0.1 },
    { kind: 'pad', inst: 'strings', v: 0.34 },
    { kind: 'pad', inst: 'choir', v: 0.24, on: [2, 3], voices: [1, 3] },
    { kind: 'bass', inst: 'pizz', pat: '0:2 3:1.5', v: 0.5 },
    { kind: 'mel', inst: 'brass', stem: 'brass', v: 0.5, on: [1, 3], notes: quote('call', 'E4', 5, 0, 3) },
  ],
  combat: {
    div: 4, taiko: 'X.....x.....X...x...', frame: '....x..x..x....xx.x.', tick: 'x.o.x.o.x.o.x.o.x.o.', shaker: 'x.xxx.xxx.xxx.xxx.xx',
    ost: '0 0 2 0 0 3 0 0 2 0 0 0 3 0 2 0 1 2 3 2', brass: 'X...........x.......' + '....................',
  },
};

const hall: Theme = {
  id: 'hall', bpm: 60, meter: 4, tonic: 'C4', cycle: 3,
  chords: `Cm Abmaj7 Eb/G Fm9 Cm/Eb Dbmaj7 G7sus4 G7
           Ab Bb/Ab Gm7 Cm7 Fm9 Dm7b5 Gsus4 C`,
  parts: [
    { kind: 'mel', inst: 'choir', v: 0.62, on: [0, 2], notes: `${quote('call', 'C5', 4)}
      | C5:1 Eb5:1 G5:2 | F5:3 C5:1 | D5:2 C5:2 | B4:4
      | C5:2 Eb5:2 | D5:3 F5:1 | D5:2 Bb4:2 | Eb5:4 | Ab4:1 C5:1 G5:2 | F5:2 D5:2 | D5:2 C5:2 | E5:4` },
    { kind: 'mel', inst: 'piano', v: 0.6, on: [1], notes: `${quote('call', 'C5', 4)}
      | C5:1 Eb5:1 G5:2 | F5:3 C5:1 | D5:2 C5:2 | B4:4
      | C5:1 Eb5:1 Ab5:2 | F5:1.5 Eb5:.5 D5:2 | Bb4:1 D5:1 F5:2 | Eb5:3 D5:1 | C5:1 Ab4:1 G5:2 | F5:2 D5:2 | C5:2 D5:2 | E5:4` },
    { kind: 'pad', inst: 'organ', v: 0.4 },
    { kind: 'pad', inst: 'choir', v: 0.22, on: [0, 2], voices: [0, 1] },
    { kind: 'pad', inst: 'strings', v: 0.3, on: [1, 2] },
    { kind: 'bass', inst: 'organ', pat: '0:4', v: 0.45 },
    { kind: 'arp', inst: 'piano', pat: '. . 3 5 6 5 4 .', rate: 0.5, v: 0.32, on: [1, 2], pan: -0.2, ring: 2 },
    { kind: 'mel', inst: 'bell', v: 0.36, notes: 'C4:4 | r:12 | r:12 | G4:4 | r:12 | Eb4:4 | r:12 | C4:4', pan: 0.25 },
    { kind: 'mel', inst: 'brass', stem: 'brass', v: 0.55, on: [1, 2], notes: quote('call', 'C4', 4) },
  ],
  combat: {
    div: 6, taiko: 'X.....x..x..X..x..x..x..', frame: '...x..x.....x..x.x...x..', shaker: 'x.ox.ox.ox.ox.ox.ox.ox.o',
    ost: '0 0 0 2 0 0 3 0 0 2 0 0 0 0 0 2 0 0 3 0 0 2 1 2', brass: 'X.....x.................' + '........................',
  },
};

const undercroft: Theme = {
  id: 'undercroft', bpm: 60, meter: 4, tonic: 'F#4', cycle: 3,
  chords: 'F#m G/F# F#m Em6 Bm Cdim7 C#7sus4 C#7',
  parts: [
    { kind: 'bass', inst: 'drone', pat: '0:4', v: 0.55 },
    { kind: 'mel', inst: 'solo', v: 0.5, on: [0, 2], oct: -12, notes: `${quote('inverted', 'F#4', 4)}
      | F#4:1.5 G4:.5 D5:2 | C5:3 A4:1 | B4:2 G#4:2 | F4:4` },
    { kind: 'mel', inst: 'piano', v: 0.48, on: [1, 2], notes: `r:2 F#5:.5 G5:.5 r:1 | r:4 | r:1 C#5:.5 A4:.5 r:2 | r:3 E5:1 | r:2 F#5:.5 G5:.5 r:1 | r:4 | r:1 B4:1 G#4:2 | r:2 F5:2` },
    { kind: 'pad', inst: 'choir', v: 0.26, on: [1, 2], voices: [0, 1, 2], oct: 0 },
    { kind: 'pad', inst: 'strings', v: 0.24, voices: [0, 1] },
    { kind: 'mel', inst: 'bell', v: 0.25, on: [0, 2], notes: 'r:4 | r:2 D5:2 | r:8 | r:4 | C5:4 | r:8', pan: -0.4 },
    { kind: 'mel', inst: 'brass', stem: 'brass', v: 0.55, on: [1, 2], notes: quote('inverted', 'F#3', 4) },
  ],
  combat: {
    div: 6, taiko: 'X..x........x..x.....x..', frame: '......x..x.x......x.x...', tick: 'o.....o.....o.....o.....',
    ost: '0 . 0 0 1 0 0 . 0 0 2 0 0 . 0 0 1 0 0 0 3 0 2 1', brass: 'X.......................' + '..................x.x...',
  },
};

const arena: Theme = {
  id: 'arena', bpm: 84, meter: 4, tonic: 'D4', cycle: 2,
  chords: 'Dm Dm Eb/D Dm Bbmaj7 Gm A7sus4 A7',
  parts: [
    { kind: 'bass', inst: 'drone', pat: '0:4', v: 0.5 },
    { kind: 'bass', inst: 'taiko', pat: '0:1 1.5:1', v: 0.35 },
    { kind: 'mel', inst: 'solo', v: 0.55, oct: -12, notes: `${quote('call', 'D5', 4, 0, 1)} | r:4 | Eb5:1.5 D5:.5 Bb4:2 | r:4 | ${quote('call', 'D5', 4, 1, 2)} | Bb4:2 G4:2 | D5:4 | C#5:4` },
    { kind: 'pad', inst: 'strings', v: 0.36 },
    { kind: 'pad', inst: 'choir', v: 0.3, on: [1], voices: [0, 2] },
    { kind: 'mel', inst: 'bell', v: 0.35, notes: 'D4:4 | r:12 | D4:4 | r:12' },
    { kind: 'mel', inst: 'brass', stem: 'brass', v: 0.6, on: [1], notes: `${quote('call', 'D4', 4, 0, 1)} | r:4 | Eb4:4 | D4:4` },
  ],
  combat: {
    div: 4, taiko: 'X..x..x.X..x..x.X..x..x.X.x.x.xx', frame: '....x.......x..x', shaker: 'x.xxx.xxx.xxx.xx',
    ost: '0 0 1 0 0 2 0 0 1 0 0 2 0 3 2 1', brass: 'X.....x.........' + '................',
  },
};

const ending: Theme = {
  id: 'ending', bpm: 63, meter: 3, tonic: 'D4', cycle: 3,
  chords: `Dadd9 Bm7 F#m Gmaj9 D/F# Gmaj7 A7sus4 D
           Gmaj7 A/G F#m7 Bm7 Em9 Gm6 D/A A7`,
  parts: [
    { kind: 'mel', inst: 'piano', v: 0.72, on: [0, 1], notes: `${quote('callMajor', 'D5', 3)} | ${quote('answerMajor', 'D5', 3)}
      | B4:1 D5:1 F#5:1 | E5:2 C#5:1 | A5:1.5 E5:.5 C#5:1 | D5:3 | G5:1 F#5:1 D5:1 | Bb4:1 D5:1 E5:1 | F#5:2 D5:1 | C#5:3` },
    { kind: 'mel', inst: 'solo', v: 0.58, on: [1, 2], pan: 0.12, notes: `${quote('callMajor', 'D5', 3)} | ${quote('answerMajor', 'D5', 3)}
      | B4:3 | C#5:2 E5:1 | C#5:3 | F#5:3 | G5:2 B4:1 | Bb4:3 | A4:2 D5:1 | E5:3` },
    { kind: 'pad', inst: 'choir', v: 0.28, on: [1, 2], voices: [1, 2, 3] },
    { kind: 'arp', inst: 'harp', pat: '0 2 4 5 7 5', rate: 0.5, v: 0.4, pan: -0.25 },
    { kind: 'pad', inst: 'strings', v: 0.4 },
    { kind: 'bass', inst: 'strings', pat: '0:3', v: 0.4 },
    { kind: 'mel', inst: 'celesta', v: 0.32, at: 8, on: [1, 2], pan: 0.35, notes: `r:2 F#6:1 | r:2 E6:1 | r:2 E6:1 | r:2 D6:1 | r:2 B5:1 | r:2 Bb5:1 | r:1 A5:1 F#6:1 | r:2 E6:1` },
  ],
  combat: { div: 6, taiko: 'x.................', frame: '.........x........', ost: '0 0 2 0 0 3 0 0 2 0 0 1 0 0 2 0 3 2', brass: '..................' },
};

// The boss theme: one tune, three keys. D minor -> F minor -> F# minor breaking into D/A major light.
const boss1: Theme = {
  id: 'boss1', bpm: 126, meter: 4, tonic: 'D4', cycle: 2, boss: true,
  chords: 'Dm Bb F/A Gm Dm Eb A7sus4 A7',
  parts: [
    { kind: 'mel', inst: 'brass', stem: 'brass', v: 0.75, notes: `${quote('call', 'D4', 4)} | D4:1.5 C#4:.5 A3:2 | G4:3 F4:1 | E4:2 D4:2 | C#4:4` },
    { kind: 'mel', inst: 'strings', stem: 'lead', v: 0.55, on: [1], notes: `${quote('call', 'D5', 4)} | ${quote('answer', 'D5', 4, 0, 1)} | G5:3 F5:1 | E5:2 D5:2 | C#5:4` },
    { kind: 'pad', inst: 'strings', v: 0.4 },
    { kind: 'bass', inst: 'strings', pat: '0:4', v: 0.45 },
    { kind: 'bass', inst: 'timp', pat: '0:1 2.5:1 3.5:.5', v: 0.6 },
  ],
  combat: {
    div: 4, taiko: 'X.....x...x.....X.....x...x.x.x.', frame: '....x.......x..x', shaker: 'x.o.x.o.x.o.x.oo',
    ost: '0 0 2 0 0 2 0 0 3 0 0 2 0 1 2 1', brass: 'X...............' + '......x.x.......',
  },
};
const boss2: Theme = {
  id: 'boss2', bpm: 132, meter: 4, tonic: 'F4', cycle: 2, boss: true,
  chords: 'Fm Db Ab/C Bbm Fm Gb C7sus4 C7b9',
  parts: [
    { kind: 'mel', inst: 'choir', v: 0.72, notes: `${quote('call', 'F5', 4)} | ${quote('answer', 'F5', 4, 0, 1)} | Bb5:3 Ab5:1 | G5:2 F5:2 | E5:4` },
    { kind: 'mel', inst: 'brass', stem: 'brass', v: 0.72, notes: `F3:4 | F4:2 Db4:2 | Eb4:2 C4:2 | Db4:4 | F4:1.5 E4:.5 C4:2 | Bb4:3 Ab4:1 | G4:2 F4:2 | E4:2 Db4:2` },
    { kind: 'arp', inst: 'ost', pat: '4 5 6 5 4 6 5 6', rate: 0.5, v: 0.42, pan: 0.35, ring: 0.7 },
    { kind: 'pad', inst: 'strings', v: 0.4 },
    { kind: 'bass', inst: 'strings', pat: '0:4', v: 0.45 },
    { kind: 'bass', inst: 'timp', pat: '0:1 1.5:.5 2:1 3.5:.5', v: 0.6 },
    { kind: 'mel', inst: 'bell', v: 0.4, notes: 'F4:4 | r:12 | F4:4 | r:12' },
  ],
  combat: {
    div: 4, taiko: 'X..x..x...x.x...X..x..x.x.x.x.xx', frame: '....x..x....x.x.', shaker: 'x.oxx.oxx.oxx.ox',
    ost: '0 0 3 0 0 2 0 0 3 0 0 2 0 3 2 1', brass: 'X..x..x.........' + '................',
  },
};
const boss3: Theme = {
  id: 'boss3', bpm: 140, meter: 4, tonic: 'F#4', cycle: 2, boss: true,
  chords: `F#m D A/C# Bm F#m G C#7sus4 C#7
           D E/D C#m7 F#m Bm7 G C#7sus4 C#7`,
  parts: [
    { kind: 'mel', inst: 'choir', v: 0.7, notes: `${quote('call', 'F#5', 4)} | ${quote('answer', 'F#5', 4, 0, 1)} | B5:3 A5:1 | G#5:2 F#5:2 | F5:4
      | ${quote('callMajor', 'D5', 4, 0, 1)} | E5:3 G#5:1 | G#5:2 E5:2 | A5:4 | F#5:1 A5:1 D5:2 | B5:3 D5:1 | C#5:2 F#5:2 | F5:4` },
    { kind: 'mel', inst: 'solo', at: 8, v: 0.75, notes: `${quote('callMajor', 'D6', 4, 0, 1)} | B5:3 G#5:1 | G#5:2 E5:2 | C#6:4 | D6:1 C#6:1 B5:2 | B5:3 D6:1 | C#6:2 B5:2 | G#5:4` },
    { kind: 'mel', inst: 'brass', stem: 'brass', v: 0.75, notes: `${quote('call', 'F#4', 4)} | F#4:1.5 F4:.5 C#4:2 | G4:3 D4:1 | F#4:2 G#4:2 | F4:4
      | D4:4 | E4:4 | E4:2 G#4:2 | F#4:4 | B3:1 D4:1 F#4:2 | G4:4 | F#4:4 | F4:4` },
    { kind: 'arp', inst: 'ost', pat: '4 6 5 6 7 6 5 6', rate: 0.5, v: 0.42, pan: 0.35, ring: 0.7 },
    { kind: 'pad', inst: 'strings', v: 0.42 },
    { kind: 'bass', inst: 'strings', pat: '0:4', v: 0.45 },
    { kind: 'bass', inst: 'timp', pat: '0:1 1.5:.5 2:1 3:.5 3.5:.5', v: 0.6 },
    { kind: 'mel', inst: 'bell', v: 0.42, notes: 'F#4:4 | r:12 | F#4:4 | r:12 | D5:4 | r:12 | B4:4 | r:12' },
  ],
  combat: {
    div: 4, taiko: 'X..x..x.X..x..x.X..x..x.X.xxx.xx', frame: '..x.x..x..x.x.xx', shaker: 'xoxxxoxxxoxxxoxx',
    ost: '0 0 3 0 4 0 3 0 0 0 3 0 4 3 2 1', brass: 'X..x..x.........' + '............x.x.',
  },
};

export const THEMES = { title, kingdom, garden, orrery, hall, undercroft, arena, ending, boss1, boss2, boss3 };

// ---------------------------------------------------------------- compiler

const VEL: Record<string, number> = { X: 1, x: 0.7, o: 0.36 };
const tok = (s: string) => s.trim().split(/\s+/);
export const themeBars = (th: Theme) => tok(th.chords).length;
export const passBeats = (th: Theme) => themeBars(th) * th.meter;

/** Turn pass n of a theme into events sorted by beat. */
export function compile(th: Theme, pass: number): Ev[] {
  const out: Ev[] = [];
  const rnd = rng(pass * 977 + th.bpm * 31 + th.id.length);
  const chords: Chord[] = tok(th.chords).map(parseChord);
  const voicings = voiceLead(chords);
  const M = th.meter, bars = chords.length, total = bars * M;
  const push = (b: number, dur: number, m: number, v: number, inst: Inst, stem: Stem, pan = 0) => {
    if (b < total) out.push({ b, dur, m, v: Math.min(1, v), inst, stem, pan });
  };
  const p = pass % th.cycle;

  for (const part of th.parts) {
    if (part.on && !part.on.includes(p)) continue;
    const oct = part.oct ?? 0;
    const stemOf = (d: Stem): Stem => (part.inst === 'choir' ? 'choir' : d);
    if (part.kind === 'mel') {
      let b = (part.at ?? 0) * M;
      for (const n of part.notes.replace(/\|/g, ' ').trim().split(/\s+/)) {
        const [name, d] = n.split(':');
        const dur = Number(d);
        if (name !== 'r') {
          // phrase arch over four bars, plus a slight stress on the barline
          const arch = 0.84 + 0.16 * Math.sin((Math.PI * (b % (4 * M))) / (4 * M));
          const v = part.v * arch * (b % M === 0 ? 1.06 : 0.95) * (0.96 + rnd() * 0.08);
          push(b, dur, noteMidi(name) + oct, v, part.inst, part.stem ?? stemOf('lead'), part.pan ?? 0);
        }
        b += dur;
      }
    } else if (part.kind === 'pad') {
      for (const i of part.voices ?? [0, 1, 2, 3]) {
        // tie common tones over the barline (max 3 bars) for real legato
        for (let k = 0; k < bars;) {
          let n = 1;
          while (k + n < bars && n < 3 && voicings[k + n][i] === voicings[k][i]) n++;
          push(k * M, n * M, voicings[k][i] + oct, part.v * (i === 3 ? 1 : 0.88), part.inst, stemOf('bed'), (i - 1.5) * 0.36);
          k += n;
        }
      }
    } else if (part.kind === 'arp') {
      const pat = tok(part.pat);
      for (let k = 0; k < bars; k++) {
        const lad = ladder(chords[k], bassMidi(chords[k]) + 12, 12);
        for (let i = 0; i * part.rate < M; i++) {
          let t = pat[i % pat.length];
          if (t === '.') continue;
          // controlled variation: at phrase ends the figure turns back on itself
          if (k % 4 === 3 && i * part.rate >= M - 1 && pat.length > 3 && t !== '0') t = String(Math.max(1, Number(t) - 1));
          const v = part.v * (i === 0 ? 1.12 : 0.85 + rnd() * 0.2);
          push(k * M + i * part.rate, part.rate * (part.ring ?? 3), lad[Number(t)] + oct, v, part.inst, part.inst === 'ost' ? 'ost' : 'bed', part.pan ?? 0);
        }
      }
    } else {
      for (let k = 0; k < bars; k++) for (const o of tok(part.pat)) {
        const [at, d] = o.split(':').map(Number);
        const inst = part.inst, perc = inst === 'taiko' || inst === 'timp';
        push(k * M + at, d, bassMidi(chords[k]) + (inst === 'timp' ? 12 : 0) + oct, part.v * (at === 0 ? 1 : 0.8), inst, perc && th.boss ? 'perc' : 'bed');
      }
    }
  }

  // combat stems share the same bars, chords and grid
  const c = th.combat, steps = M * c.div, last = bars * steps;
  const ost = tok(c.ost);
  for (let s = 0; s < last; s++) {
    const bar = Math.floor(s / steps), b = s / c.div, inBar = s % steps;
    const fill = bar % 8 === 7 && inBar >= steps - c.div * 2;
    const hit = (pat: string | undefined, inst: Inst, v: number, pan: number, m = 0) => {
      const ch = pat && pat[s % pat.length];
      if (ch && VEL[ch]) push(b, 0.5, m, v * VEL[ch] * (0.93 + rnd() * 0.14), inst, 'perc', pan);
    };
    if (fill) {
      const g = (inBar - (steps - c.div * 2)) / (c.div * 2);
      push(b, 0.5, inBar % 3 === 0 ? 2 : inBar % 3 === 1 ? 5 : 0, 0.35 + 0.55 * g, 'taiko', 'perc', (g - 0.5) * 0.7);
    } else {
      hit(c.taiko, 'taiko', 0.95, -0.1);
      hit(c.frame, 'frame', 0.7, 0.25);
    }
    hit(c.shaker, 'shaker', 0.4, -0.35);
    hit(c.tick, 'tick', 0.5, 0.4);
    const t = ost[s % ost.length];
    if (t !== '.') {
      const acc = inBar % c.div === 0 ? 1 : 0.72;
      push(b, 0.85 / c.div, ladder(chords[bar], bassMidi(chords[bar]) + 12, 8)[Number(t)], 0.7 * acc, 'ost', 'ost', -0.2);
    }
    const br = c.brass[s % c.brass.length];
    if (VEL[br]) {
      const root = bassMidi(chords[bar]) + 12;
      for (const m of [root, ...voicings[bar].slice(1, 3)]) push(b, 0.7, m, 0.62 * VEL[br], 'brass', 'brass', 0.1);
    }
    if (bar % 8 === 7 && inBar === 0) push(b, M, 0, 0.6, 'cym', 'perc', 0.2);
  }
  return out.sort((x, y) => x.b - y.b);
}

/** Checks notation against the metre; used by the verification scripts. */
export function validateScore(): string[] {
  const errs: string[] = [];
  for (const th of Object.values(THEMES) as Theme[]) {
    const bars = themeBars(th);
    for (const part of th.parts) if (part.kind === 'mel') {
      const lens = part.notes.split('|').map((x) => tok(x).reduce((s, n) => s + Number(n.split(':')[1]), 0));
      lens.forEach((l, i) => { if (!(l > 0) || Math.abs(l % th.meter) > 1e-6) errs.push(`${th.id}/${part.inst} bar ${i}: ${l} beats`); });
      const sum = lens.reduce((a, b) => a + b, 0) / th.meter + (part.at ?? 0);
      if (sum > bars) errs.push(`${th.id}/${part.inst}: ${sum} bars > ${bars}`);
    }
    const st = th.meter * th.combat.div;
    for (const k of ['taiko', 'frame', 'shaker', 'tick', 'brass'] as const) {
      const s = th.combat[k];
      if (s && s.length % st) errs.push(`${th.id}/${k}: length ${s.length} not multiple of ${st}`);
    }
    if (tok(th.combat.ost).length % st) errs.push(`${th.id}/ost: length ${tok(th.combat.ost).length} vs ${st}`);
    for (let p = 0; p < th.cycle; p++) for (const e of compile(th, p)) if (!Number.isFinite(e.m + e.b + e.dur + e.v)) { errs.push(`${th.id} bad event ${JSON.stringify(e)}`); break; }
  }
  return errs;
}
