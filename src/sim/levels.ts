import sink from '../levels/sink.json'
import drawer from '../levels/drawer.json'
import stovetop from '../levels/stovetop.json'

/** Centre-based rectangle. Movers slide by (dx, dy) or spin (rad/s). */
export interface Block {
  x: number; y: number; w: number; h: number
  a?: number
  slip?: boolean
  dx?: number; dy?: number; period?: number; phase?: number
  spin?: number
}
/** Zone anchored at its bottom centre. */
export interface Zone { x: number; y: number; w: number; h: number; period: number; on: number; phase?: number }
export interface Steam extends Zone { fx: number; fy: number }
export interface Level {
  id: string; name: string; hint: string; theme: 'sink' | 'drawer' | 'stove'
  start: [number, number]; exit: number
  blocks: Block[]; movers: Block[]; flames: Zone[]; steam: Steam[]
  checkpoints: [number, number][]; peppers: [number, number][]
}

export const LEVELS = [sink, drawer, stovetop] as unknown as Level[]

/** Movers are pure functions of time, so they never need to be sent over the network. */
export function moverPose(m: Block, t: number): { x: number; y: number; a: number } {
  const s = m.period ? Math.sin(((t / m.period) + (m.phase ?? 0)) * Math.PI * 2) : 0
  return { x: m.x + (m.dx ?? 0) * s, y: m.y + (m.dy ?? 0) * s, a: (m.a ?? 0) + (m.spin ?? 0) * t }
}

export const zonePhase = (z: Zone, t: number) => (((t / z.period + (z.phase ?? 0)) % 1) + 1) % 1
export const zoneOn = (z: Zone, t: number) => zonePhase(z, t) < z.on
