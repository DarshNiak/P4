import type { Scene } from '../looks'
import type { Level } from './levels'

/** One point every half metre down the middle. `h` is the heading, `w` half the width. */
export interface Sample { x: number; y: number; h: number; w: number }
export interface Edge { from: number; to: number; side: -1 | 1; kind: 'fork' | 'open' }
export interface Bumper { x: number; y: number; r: number }
export interface Whirl { x: number; y: number; r: number; spin: 1 | -1 }
/** How the liquid handles: how fast it carries you, and how quickly a glide dies away. */
export interface Feel { current: number; damping: number }
export interface Course { scene: Scene; feel: Feel; samples: Sample[]; length: number; edges: Edge[]; bumpers: Bumper[]; whirls: Whirl[]; gates: number[] }

export const GAP = 0.5
export const START = 6
/** Radius of the doughnut the pot sits in. */
export const FLOAT_R = 1.8

type Spot = [s: number, off: number]
interface Plan {
  id: string; name: string; hint: string; scene: Scene; feel?: Feel
  /** Metres, degrees of turn (positive is left), half width at the end. */
  legs: [number, number, number][]
  gates: number[]; peppers: Spot[]; bumpers?: [...Spot, number][]
  /** Rolling pins: length, seconds per turn (negative goes the other way). */
  pins?: [...Spot, number, number][]
  /** Toast rafts that slide from bank to bank: seconds per trip, starting phase. */
  toast?: [number, number, number][]
  whirls?: [...Spot, number, 1 | -1][]
  edges?: Edge[]
}

const at = (c: Sample[], s: number): Sample => c[Math.max(0, Math.min(c.length - 1, Math.round(s / GAP)))]
/** Offset runs from -1 (left bank) to 1 (right bank). */
const place = (c: Sample[], [s, off]: Spot): [number, number] => {
  const p = at(c, s), d = off * p.w
  return [p.x + Math.sin(p.h) * d, p.y - Math.cos(p.h) * d]
}

function build(p: Plan): Level {
  const bend: number[] = [], wide: number[] = []
  let w0 = p.legs[0][2]
  for (const [len, deg, w] of p.legs) {
    const n = Math.round(len / GAP)
    for (let i = 0; i < n; i++) { bend.push((deg * Math.PI) / 180 / n); wide.push(w0 + (w - w0) * Math.min(1, (i / n) * 2)) }
    w0 = w
  }
  const samples: Sample[] = []
  let x = 0, y = 0, h = Math.PI / 2
  bend.forEach((_, i) => {
    samples.push({ x, y, h, w: wide[i] })
    // Ease into and out of every bend.
    let k = 0
    for (let j = -8; j <= 8; j++) k += bend[i + j] ?? 0
    h += k / 17
    x += Math.cos(h) * GAP
    y += Math.sin(h) * GAP
  })
  const length = samples.length * GAP
  const spot = (s: number, off: number) => place(samples, [s, off])
  return {
    id: p.id, name: p.name, hint: p.hint, theme: 'roof', start: spot(START, 0), exit: length - 10,
    blocks: [], flames: [], steam: [],
    movers: [
      ...(p.pins ?? []).map(([s, off, len, secs]) => { const [px, py] = spot(s, off); return { x: px, y: py, w: len, h: 0.7, spin: (Math.PI * 2) / secs } }),
      ...(p.toast ?? []).map(([s, period, phase]) => {
        const q = at(samples, s), reach = q.w - 1.3
        return { x: q.x, y: q.y, w: 2.4, h: 1.5, a: q.h - Math.PI / 2, dx: Math.sin(q.h) * reach, dy: -Math.cos(q.h) * reach, period, phase }
      }),
    ],
    checkpoints: p.gates.map((s) => spot(s, 0)), peppers: p.peppers.map(([s, off]) => spot(s, off)),
    river: {
      scene: p.scene, feel: p.feel ?? { current: 2.4, damping: 0.8 }, samples, length, edges: p.edges ?? [], gates: p.gates,
      bumpers: (p.bumpers ?? []).map(([s, off, r]) => { const [bx, by] = spot(s, off); return { x: bx, y: by, r } }),
      whirls: (p.whirls ?? []).map(([s, off, r, spin]) => { const [bx, by] = spot(s, off); return { x: bx, y: by, r, spin } }),
    },
  }
}

export interface Fix { s: number; /** Metres right of the middle. */ d: number; h: number; w: number }
/** Finds a point's place on the course. `near` keeps the search local, which is faster and never jumps. */
export function locate(c: Course, x: number, y: number, near?: number): Fix {
  const n = c.samples.length
  const mid = near === undefined ? 0 : Math.round(near / GAP)
  const lo = near === undefined ? 0 : Math.max(0, mid - 24), hi = near === undefined ? n : Math.min(n, mid + 25)
  let best = lo, d2 = Infinity
  for (let i = lo; i < hi; i++) {
    const p = c.samples[i], q = (p.x - x) ** 2 + (p.y - y) ** 2
    if (q < d2) { d2 = q; best = i }
  }
  const p = c.samples[best], dx = x - p.x, dy = y - p.y
  return { s: best * GAP + dx * Math.cos(p.h) + dy * Math.sin(p.h), d: dx * Math.sin(p.h) - dy * Math.cos(p.h), h: p.h, w: p.w }
}
/** The way "up the screen" points here. Averaged, so the view never twitches. */
export function heading(c: Course, s: number): number {
  let sum = 0
  for (let k = -3; k <= 5; k++) sum += at(c.samples, s + k * 1.2).h
  return sum / 9
}
export const edgeAt = (c: Course, s: number, side: number) => c.edges.find((e) => e.side === side && s >= e.from && s <= e.to)
/** How far a pot that has gone over the edge has dropped: a plain function of position, so it is never sent. */
export function drop(c: Course, f: Fix): number {
  const over = Math.abs(f.d) - f.w
  return over > 0 && edgeAt(c, f.s, Math.sign(f.d)) ?.kind === 'open' ? over * over * 0.55 : 0
}
/** Metres travelled, for climbs and rivers alike. */
export const along = (l: Level, v: { x: number; y: number }) => l.river ? locate(l.river, v.x, v.y).s : v.y

export const RIVERS: Level[] = [
  build({
    id: 'river-broth', name: 'Broth Bend', scene: 'picnic', hint: 'Toots shove you away from your back. Run round the tube to steer!',
    legs: [[34, 0, 5.2], [26, 55, 5], [20, 0, 5], [34, -100, 5.2], [22, 0, 4.8], [30, 80, 5], [24, 0, 5.4], [26, -50, 5], [44, 15, 5]],
    gates: [76, 146, 200], peppers: [[30, 0], [66, 0.5], [108, -0.4], [160, 0.4], [214, -0.4]],
    bumpers: [[54, -0.55, 1], [94, 0.6, 1.1], [120, -0.6, 1], [172, 0.35, 1.1], [206, 0.6, 1], [226, -0.55, 1]],
    edges: [{ from: 84, to: 98, side: -1, kind: 'fork' }, { from: 150, to: 164, side: 1, kind: 'fork' }, { from: 210, to: 224, side: 1, kind: 'fork' }],
    pins: [[188, -0.32, 3.4, 7]],
  }),
  build({
    id: 'river-pumpkin', name: 'Pumpkin Rapids', scene: 'harvest', hint: 'Whirlpools drag you in. Toot hard past them!',
    legs: [[30, 0, 5.2], [30, -75, 5], [22, 0, 4.8], [34, 110, 5], [26, 0, 5.4], [30, -90, 4.8], [28, 0, 5.2], [34, 95, 5], [24, 0, 5], [28, -60, 5], [40, 20, 5]],
    gates: [68, 124, 184, 246], peppers: [[24, -0.4], [74, 0.4], [134, 0], [196, -0.4], [270, 0.3]],
    bumpers: [[48, 0.55, 1], [90, -0.55, 1.1], [98, 0.55, 1.1], [166, -0.6, 1], [226, 0.6, 1.1], [292, 0.35, 1.1]],
    edges: [{ from: 34, to: 52, side: -1, kind: 'fork' }, { from: 86, to: 104, side: 1, kind: 'fork' }, { from: 146, to: 166, side: -1, kind: 'open' },
      { from: 212, to: 230, side: 1, kind: 'open' }, { from: 272, to: 288, side: -1, kind: 'fork' }],
    pins: [[80, -0.32, 3.4, 6], [194, 0.32, 3.4, -5.5], [260, -0.3, 3.6, 5]],
    toast: [[128, 7, 0], [250, 6, 0.3]], whirls: [[116, 0.35, 3, 1], [204, -0.3, 3.2, -1]],
  }),
  build({
    id: 'river-gulp', name: 'The Big Gulp', scene: 'lagoon', hint: 'No railings here. Slow is smooth, smooth is dry.',
    legs: [[28, 0, 5.2], [30, 80, 4.8], [24, 0, 4.8], [34, -120, 5], [28, 0, 4.6], [36, 120, 5], [30, 0, 5], [32, -110, 4.8], [26, 0, 5], [32, 100, 5], [26, 0, 4.8], [28, -70, 5], [42, 0, 5.2]],
    gates: [66, 122, 186, 248, 310], peppers: [[26, 0.4], [88, -0.4], [148, 0.4], [234, 0], [330, -0.3]],
    bumpers: [[44, -0.55, 1], [100, 0.55, 1], [134, 0.4, 1], [172, -0.55, 1.1], [240, 0.6, 1], [284, -0.5, 1.1], [344, 0.5, 1.1], [350, -0.5, 1.1]],
    edges: [{ from: 32, to: 54, side: 1, kind: 'open' }, { from: 90, to: 112, side: -1, kind: 'open' }, { from: 126, to: 140, side: 1, kind: 'fork' },
      { from: 126, to: 140, side: -1, kind: 'fork' }, { from: 154, to: 176, side: 1, kind: 'open' }, { from: 214, to: 238, side: -1, kind: 'open' },
      { from: 272, to: 294, side: 1, kind: 'open' }, { from: 320, to: 340, side: -1, kind: 'fork' }, { from: 320, to: 340, side: 1, kind: 'open' }],
    pins: [[76, 0.32, 3.4, 5.5], [196, -0.32, 3.4, -5], [258, 0.32, 3.4, 4.6], [318, -0.32, 3.4, -5]],
    toast: [[116, 6, 0], [204, 5.5, 0.4], [300, 5.5, 0.2], [360, 6, 0.6]], whirls: [[144, -0.3, 3, -1], [266, 0.35, 3, 1]],
  }),
  build({
    id: 'river-frost', name: 'Frosty Float', scene: 'frost', feel: { current: 2.2, damping: 0.52 }, hint: 'Slippery! Brake early: run to the front and toot.',
    legs: [[30, 0, 5.6], [30, 70, 5.4], [20, 0, 5.4], [32, -120, 5.6], [24, 0, 5.4], [36, 110, 5.6], [26, 0, 5.4], [30, -100, 5.4], [26, 0, 5.6], [34, 90, 5.4], [22, 0, 5.4], [30, -50, 5.6], [44, 0, 5.6]],
    gates: [72, 134, 196, 262, 322], peppers: [[26, 0.3], [90, 0], [150, -0.4], [230, 0.2], [304, 0.3]],
    bumpers: [[50, 0.55, 1], [98, -0.55, 1.1], [104, 0.55, 1.1], [160, 0.1, 1], [222, -0.55, 1], [248, 0.5, 1.1], [300, -0.5, 1], [348, 0.45, 1.1]],
    edges: [{ from: 36, to: 54, side: -1, kind: 'open' }, { from: 110, to: 124, side: 1, kind: 'fork' }, { from: 146, to: 164, side: 1, kind: 'open' },
      { from: 208, to: 222, side: 1, kind: 'fork' }, { from: 274, to: 292, side: -1, kind: 'open' }, { from: 334, to: 348, side: -1, kind: 'fork' }],
    pins: [[84, -0.32, 3.4, 7], [184, 0.32, 3.4, -6.5], [312, -0.32, 3.4, 6]], toast: [[174, 7, 0.2], [238, 7, 0.5]],
  }),
  build({
    id: 'river-cocoa', name: 'Cocoa Canyon', scene: 'cocoa', feel: { current: 1.9, damping: 1.15 }, hint: 'Thick stuff. Keep tooting or you barely move.',
    legs: [[28, 0, 5.2], [28, -60, 5], [24, 0, 5], [36, 120, 4.8], [24, 0, 5], [24, -70, 4.8], [24, 70, 4.8], [24, -70, 4.8], [26, 0, 5.2], [34, -50, 5], [24, 0, 4.8], [36, 110, 5], [42, -50, 5.2]],
    gates: [66, 126, 190, 250, 312], peppers: [[24, -0.4], [80, 0.4], [150, 0], [220, -0.3], [330, 0.3]],
    bumpers: [[44, 0.5, 1.2], [52, -0.5, 1.2], [104, -0.5, 1.2], [146, 0.55, 1.1], [158, -0.55, 1.1], [170, 0.55, 1.1], [236, 0.55, 1.1], [284, -0.5, 1.2], [346, 0.5, 1.1]],
    edges: [{ from: 82, to: 98, side: -1, kind: 'fork' }, { from: 138, to: 152, side: -1, kind: 'fork' }, { from: 160, to: 176, side: 1, kind: 'fork' },
      { from: 202, to: 220, side: 1, kind: 'open' }, { from: 262, to: 280, side: 1, kind: 'fork' }, { from: 322, to: 340, side: -1, kind: 'open' }],
    pins: [[76, 0.32, 3.4, 5], [180, -0.32, 3.4, -5], [226, -0.32, 3.4, 4.6], [298, 0.32, 3.4, -4.8]], toast: [[114, 6, 0.1], [272, 6, 0.6]],
  }),
  build({
    id: 'river-matcha', name: 'Matcha Garden', scene: 'blossom', hint: 'Pretty, but narrow. Small toots, big smiles.',
    legs: [[26, 0, 4.8], [30, 40, 4.6], [30, -80, 4.5], [30, 80, 4.5], [30, -80, 4.6], [24, 0, 4.6], [30, 90, 4.5], [26, 0, 4.6], [30, -100, 4.5], [28, 0, 4.6], [34, 100, 4.6], [44, -50, 4.8]],
    gates: [60, 118, 176, 236, 296], peppers: [[24, 0.3], [70, -0.3], [132, 0.3], [206, 0], [322, -0.3]],
    bumpers: [[44, 0.6, 0.9], [84, -0.6, 0.9], [104, 0.6, 0.9], [146, -0.6, 0.9], [164, 0.6, 0.9], [222, -0.6, 0.9], [264, 0.6, 0.9], [310, -0.55, 0.9], [338, 0.55, 0.9]],
    edges: [{ from: 34, to: 50, side: -1, kind: 'fork' }, { from: 90, to: 106, side: -1, kind: 'open' }, { from: 128, to: 142, side: 1, kind: 'fork' },
      { from: 188, to: 206, side: -1, kind: 'fork' }, { from: 248, to: 266, side: -1, kind: 'open' }, { from: 306, to: 322, side: 1, kind: 'open' }],
    toast: [[74, 7, 0], [154, 6.5, 0.4], [212, 6.5, 0.7], [280, 6, 0.2]],
  }),
  build({
    id: 'river-midnight', name: 'Midnight Minestrone', scene: 'midnight', hint: 'Whirlpools everywhere. Do not stop to look!',
    legs: [[30, 0, 5.4], [30, -80, 5.2], [26, 0, 5.4], [36, 140, 5.4], [26, 0, 5.4], [36, -130, 5.2], [28, 0, 5.4], [36, 130, 5.4], [28, 0, 5.4], [32, -120, 5.2], [26, 0, 5.4], [30, 60, 5.2], [44, 0, 5.4]],
    gates: [70, 132, 194, 258, 324], peppers: [[24, 0.4], [96, 0.4], [160, 0], [232, -0.4], [342, 0.3]],
    bumpers: [[62, -0.55, 1], [108, 0.5, 1.1], [184, -0.5, 1], [246, 0.55, 1.1], [290, -0.55, 1], [354, -0.5, 1.1], [360, 0.5, 1.1]],
    edges: [{ from: 34, to: 52, side: 1, kind: 'fork' }, { from: 98, to: 116, side: -1, kind: 'open' }, { from: 160, to: 178, side: 1, kind: 'open' },
      { from: 224, to: 242, side: -1, kind: 'fork' }, { from: 290, to: 308, side: 1, kind: 'open' }, { from: 338, to: 352, side: 1, kind: 'fork' }],
    pins: [[144, 0.32, 3.4, 5], [270, -0.32, 3.4, -4.8], [312, 0.32, 3.4, 4.8]], toast: [[204, 6, 0.3], [372, 6, 0.1]],
    whirls: [[46, -0.3, 3, 1], [84, 0.3, 3.1, -1], [152, -0.35, 3, 1], [214, 0.35, 3.1, -1], [282, 0.3, 3, 1], [334, -0.35, 3, -1]],
  }),
  build({
    id: 'river-salsa', name: 'Salsa Volcano', scene: 'volcano', feel: { current: 3.1, damping: 0.8 }, hint: 'Fast and spicy. Hold on to your beans!',
    legs: [[28, 0, 5.4], [28, 80, 5.2], [24, 0, 5.2], [34, -140, 5.4], [26, 0, 5.2], [34, 130, 5.2], [26, 0, 5.4], [34, -140, 5.4], [26, 0, 5.2], [34, 140, 5.4], [26, 0, 5.2], [30, -130, 5.4], [24, 0, 5.2], [28, 60, 5.2], [44, 0, 5.6]],
    gates: [66, 124, 186, 246, 308, 368], peppers: [[24, -0.4], [94, 0.3], [170, -0.3], [260, 0], [384, 0.3]],
    bumpers: [[46, -0.55, 1], [100, 0.55, 1], [152, -0.5, 1.1], [198, 0.5, 1.1], [234, -0.55, 1], [288, 0.55, 1], [346, -0.5, 1.1], [398, 0.5, 1.1], [404, -0.5, 1.1]],
    edges: [{ from: 32, to: 52, side: 1, kind: 'open' }, { from: 88, to: 108, side: -1, kind: 'fork' }, { from: 136, to: 156, side: 1, kind: 'open' },
      { from: 206, to: 226, side: -1, kind: 'open' }, { from: 264, to: 284, side: 1, kind: 'fork' }, { from: 324, to: 344, side: -1, kind: 'fork' }, { from: 324, to: 344, side: 1, kind: 'open' }, { from: 380, to: 396, side: 1, kind: 'fork' }],
    pins: [[78, 0.32, 3.4, 5], [174, 0.32, 3.4, -4.6], [256, -0.32, 3.4, 4.4], [358, 0.32, 3.4, -4.4]], toast: [[114, 5.5, 0], [240, 5.5, 0.4], [316, 5.5, 0.2], [418, 5.5, 0.6]],
    whirls: [[160, -0.35, 3, -1], [298, 0.3, 3, 1]],
  }),
]
