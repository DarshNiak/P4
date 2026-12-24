import type { Level } from './levels'

/** One point every half metre down the middle. `h` is the heading, `w` half the width. */
export interface Sample { x: number; y: number; h: number; w: number }
export interface Edge { from: number; to: number; side: -1 | 1; kind: 'fork' | 'open' }
export interface Bumper { x: number; y: number; r: number }
export interface Whirl { x: number; y: number; r: number; spin: 1 | -1 }
export interface Course { samples: Sample[]; length: number; edges: Edge[]; bumpers: Bumper[]; whirls: Whirl[]; gates: number[] }

export const GAP = 0.5
export const START = 6
/** Radius of the doughnut the pot sits in. */
export const FLOAT_R = 1.8

type Spot = [s: number, off: number]
interface Plan {
  id: string; name: string; hint: string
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
      samples, length, edges: p.edges ?? [], gates: p.gates,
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
    id: 'river-broth', name: 'Broth Bend', hint: 'Toots shove you away from your back. Run round the tube to steer!',
    legs: [[34, 0, 5.2], [26, 55, 5], [20, 0, 5], [34, -100, 5.2], [22, 0, 4.8], [30, 80, 5], [24, 0, 5.4], [26, -50, 5], [44, 15, 5]],
    gates: [76, 146, 200], peppers: [[30, 0], [66, 0.5], [108, -0.4], [160, 0.4], [214, -0.4]],
    bumpers: [[54, -0.55, 1], [94, 0.6, 1.1], [120, -0.6, 1], [172, 0.35, 1.1], [206, 0.6, 1], [226, -0.55, 1]],
    edges: [{ from: 84, to: 98, side: -1, kind: 'fork' }, { from: 150, to: 164, side: 1, kind: 'fork' }, { from: 210, to: 224, side: 1, kind: 'fork' }],
    pins: [[188, -0.32, 3.4, 7]],
  }),
  build({
    id: 'river-pumpkin', name: 'Pumpkin Rapids', hint: 'Whirlpools drag you in. Toot hard past them!',
    legs: [[30, 0, 5.2], [30, -75, 5], [22, 0, 4.8], [34, 110, 5], [26, 0, 5.4], [30, -90, 4.8], [28, 0, 5.2], [34, 95, 5], [24, 0, 5], [28, -60, 5], [40, 20, 5]],
    gates: [68, 124, 184, 246], peppers: [[24, -0.4], [74, 0.4], [134, 0], [196, -0.4], [270, 0.3]],
    bumpers: [[48, 0.55, 1], [90, -0.55, 1.1], [98, 0.55, 1.1], [166, -0.6, 1], [226, 0.6, 1.1], [292, 0.35, 1.1]],
    edges: [{ from: 34, to: 52, side: -1, kind: 'fork' }, { from: 86, to: 104, side: 1, kind: 'fork' }, { from: 146, to: 166, side: -1, kind: 'open' },
      { from: 212, to: 230, side: 1, kind: 'open' }, { from: 272, to: 288, side: -1, kind: 'fork' }],
    pins: [[80, -0.32, 3.4, 6], [194, 0.32, 3.4, -5.5], [260, -0.3, 3.6, 5]],
    toast: [[128, 7, 0], [250, 6, 0.3]], whirls: [[116, 0.35, 3, 1], [204, -0.3, 3.2, -1]],
  }),
  build({
    id: 'river-gulp', name: 'The Big Gulp', hint: 'No railings here. Slow is smooth, smooth is dry.',
    legs: [[28, 0, 5.2], [30, 80, 4.8], [24, 0, 4.8], [34, -120, 5], [28, 0, 4.6], [36, 120, 5], [30, 0, 5], [32, -110, 4.8], [26, 0, 5], [32, 100, 5], [26, 0, 4.8], [28, -70, 5], [42, 0, 5.2]],
    gates: [66, 122, 186, 248, 310], peppers: [[26, 0.4], [88, -0.4], [148, 0.4], [234, 0], [330, -0.3]],
    bumpers: [[44, -0.55, 1], [100, 0.55, 1], [134, 0.4, 1], [172, -0.55, 1.1], [240, 0.6, 1], [284, -0.5, 1.1], [344, 0.5, 1.1], [350, -0.5, 1.1]],
    edges: [{ from: 32, to: 54, side: 1, kind: 'open' }, { from: 90, to: 112, side: -1, kind: 'open' }, { from: 126, to: 140, side: 1, kind: 'fork' },
      { from: 126, to: 140, side: -1, kind: 'fork' }, { from: 154, to: 176, side: 1, kind: 'open' }, { from: 214, to: 238, side: -1, kind: 'open' },
      { from: 272, to: 294, side: 1, kind: 'open' }, { from: 320, to: 340, side: -1, kind: 'fork' }, { from: 320, to: 340, side: 1, kind: 'open' }],
    pins: [[76, 0.32, 3.4, 5.5], [196, -0.32, 3.4, -5], [258, 0.32, 3.4, 4.6], [318, -0.32, 3.4, -5]],
    toast: [[116, 6, 0], [204, 5.5, 0.4], [300, 5.5, 0.2], [360, 6, 0.6]], whirls: [[144, -0.3, 3, -1], [266, 0.35, 3, 1]],
  }),
]
