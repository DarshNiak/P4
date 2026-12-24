import sink from '../levels/sink.json'
import drawer from '../levels/drawer.json'
import stovetop from '../levels/stovetop.json'
import fridge from '../levels/fridge.json'
import chimney from '../levels/chimney.json'
import roof from '../levels/roof.json'
import { makeDaily, makeRace } from './daily'
import { type Course, RIVERS } from './course'

/** Centre-based rectangle. Movers slide by (dx, dy) or spin (rad/s). */
export interface Block {
  x: number; y: number; w: number; h: number
  a?: number
  slip?: boolean
  dx?: number; dy?: number; period?: number; phase?: number
  spin?: number
  /** Swing amplitude in radians. With `hinge`, x/y is the pivot and the centre sits this far along. */
  swing?: number; hinge?: number
}
/** Zone anchored at its bottom centre. */
export interface Zone { x: number; y: number; w: number; h: number; period: number; on: number; phase?: number }
export interface Steam extends Zone { fx: number; fy: number }
/** Soot drops `dy` and starts again; birds glide side to side by `dx`. Both just shove the pot. */
export interface Critter { kind: 'soot' | 'bird'; x: number; y: number; r: number; dx?: number; dy?: number; period: number; phase?: number }
export interface Level {
  id: string; name: string; hint: string; theme: 'sink' | 'drawer' | 'stove' | 'fridge' | 'chimney' | 'roof'
  start: [number, number]; exit: number
  blocks: Block[]; movers: Block[]; flames: Zone[]; steam: Steam[]; critters?: Critter[]
  checkpoints: [number, number][]; peppers: [number, number][]
  /** Set on River Run levels, which are seen from above and behind. */
  river?: Course
}

export const LEVELS = [sink, drawer, stovetop, fridge, chimney, roof] as unknown as Level[]

export const PRACTICE = 99
export const RIVER_BASE = 200
export const isRiver = (n: number) => !!RIVERS[n - RIVER_BASE]
const practice: Level = {
  id: 'practice', name: 'Practice Flight', theme: 'sink', hint: '', start: [5, 1], exit: 23,
  blocks: [{ x: 2.4, y: 7, w: 4.8, h: 0.7 }, { x: 7.6, y: 14, w: 4.8, h: 0.7 }],
  movers: [], flames: [], steam: [], checkpoints: [[7.6, 15.3]], peppers: [[7.6, 10.4]],
}

const made = new Map<number, Level>()
/** Small numbers are the built-in climbs; a date such as 20261224 is that day's pot;
 * numbers from RACE_BASE up are race courses. */
export function getLevel(n: number): Level | null {
  if (LEVELS[n]) return LEVELS[n]
  if (n === PRACTICE) return practice
  if (isRiver(n)) return RIVERS[n - RIVER_BASE]
  if (!isDaily(n) && !isRace(n)) return null
  if (!made.has(n)) {
    if (made.size > 8) made.clear()
    made.set(n, isRace(n) ? makeRace(n) : makeDaily(n))
  }
  return made.get(n)!
}
export const isDaily = (n: number) => Number.isInteger(n) && n > 20260000 && n < 21000000
export const RACE_BASE = 30_000_000
export const isRace = (n: number) => Number.isInteger(n) && n >= RACE_BASE && n < RACE_BASE + 1_000_000
export const today = (d = new Date()) => d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate()

/** Movers are pure functions of time, so they never need to be sent over the network. */
export function moverPose(m: Block, t: number): { x: number; y: number; a: number } {
  const s = m.period ? Math.sin(((t / m.period) + (m.phase ?? 0)) * Math.PI * 2) : 0
  const a = (m.a ?? 0) + (m.spin ?? 0) * t + (m.swing ?? 0) * s
  const h = m.hinge ?? 0
  return { x: m.x + (m.dx ?? 0) * s + Math.cos(a) * h, y: m.y + (m.dy ?? 0) * s + Math.sin(a) * h, a }
}

export function critterPose(c: Critter, t: number): { x: number; y: number; vx: number } {
  const k = (((t / c.period + (c.phase ?? 0)) % 1) + 1) % 1
  if (c.kind === 'soot') return { x: c.x, y: c.y - (c.dy ?? 0) * k, vx: 0 }
  return { x: c.x + (c.dx ?? 0) * Math.sin(k * Math.PI * 2), y: c.y + Math.sin(k * Math.PI * 4) * 0.4, vx: Math.cos(k * Math.PI * 2) }
}

export const zonePhase = (z: Zone, t: number) => (((t / z.period + (z.phase ?? 0)) % 1) + 1) % 1
export const zoneOn = (z: Zone, t: number) => zonePhase(z, t) < z.on
