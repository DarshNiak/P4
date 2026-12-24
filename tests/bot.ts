import { CFG } from '../src/sim/config'
import type { Level } from '../src/sim/levels'
import { Sim } from '../src/sim/sim'

type Pt = [number, number]
const G = 0.25, W = CFG.worldWidth / G, R = 1.45

/** Shortest grid route through the static geometry, wide enough for the pot. */
export function route(level: Level, start: Pt, goal: (x: number, y: number) => boolean): Pt[] | null {
  const free = (i: number, j: number) => {
    const x = i * G, y = j * G
    if (x < R || x > CFG.worldWidth - R || y < 1 || y > level.exit + 3) return false
    return level.blocks.every((b) => {
      const c = Math.cos(-(b.a ?? 0)), s = Math.sin(-(b.a ?? 0))
      const lx = (x - b.x) * c - (y - b.y) * s, ly = (x - b.x) * s + (y - b.y) * c
      return Math.hypot(Math.max(0, Math.abs(lx) - b.w / 2), Math.max(0, Math.abs(ly) - b.h / 2)) > R - 0.1
    })
  }
  const key = (i: number, j: number) => j * (W + 1) + i
  // The resting pot sits closer to surfaces than R, so begin at the nearest free cell.
  let s: Pt | null = null, best = Infinity
  const ci = Math.round(start[0] / G), cj = Math.round(start[1] / G)
  for (let i = ci - 12; i <= ci + 12; i++) for (let j = cj - 6; j <= cj + 12; j++) {
    const d = Math.hypot(i - ci, j - cj)
    if (d < best && free(i, j)) { best = d; s = [i, j] }
  }
  if (!s) return null
  const from = new Map<number, number>([[key(...s), -1]])
  const queue: Pt[] = [s]
  for (const [i, j] of queue) {
    if (goal(i * G, j * G)) {
      const out: Pt[] = []
      for (let k = key(i, j); k !== -1; k = from.get(k)!) out.push([(k % (W + 1)) * G, Math.floor(k / (W + 1)) * G])
      return out.reverse()
    }
    for (const [a, b] of [[0, 1], [1, 0], [-1, 0], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      const k = key(i + a, j + b)
      if (!from.has(k) && free(i + a, j + b)) { from.set(k, key(i, j)); queue.push([i + a, j + b]) }
    }
  }
  return null
}

/** Flies ledge to ledge, landing to refill, much as a careful team would. */
export function fly(level: Level, players: number, limit = 300): { time: number; sim: Sim } {
  const solo = players === 1
  const beans = Array.from({ length: solo ? 2 : players }, (_, i) => ({ slot: solo ? 0 : i, kind: i }))
  const sim = new Sim(level, beans, solo)
  const ledges = level.blocks.filter((b) => b.w >= 2.4 && !b.a).sort((a, b) => a.y - b.y)
  let path: Pt[] | null = null
  let still = 0
  let seed = 7 + players
  let wobble = 0
  while (!sim.done && sim.t < limit) {
    const p = sim.pot.getPosition(), v = sim.pot.getLinearVelocity()
    still = v.length() < 0.6 ? still + CFG.step : 0
    const full = sim.beans.every((b) => b.gas > 97)
    if (still > 0.4) {
      path = null
      if (full) {
        const above = ledges.find((b) => b.y > p.y + 0.5)
        const row = above ? ledges.filter((b) => b.y === above.y) : []
        // Aim for the part of the ledge clear of flames.
        const ok = (x: number, y: number) => row.length
          ? row.some((b) => Math.abs(y - (b.y + b.h / 2 + 1.6)) < 0.2 && Math.abs(x - b.x) < b.w / 2 - 0.4)
            && level.flames.every((f) => Math.abs(f.y - y) > 3 || Math.abs(f.x - x) > f.w / 2 + 0.7)
          : y > level.exit + 1
        path = route(level, [p.x, p.y], ok)
        still = 0
        // Vary each attempt slightly but repeatably, as a person would.
        seed = (seed * 16807) % 2147483647
        wobble = (seed / 2147483647 - 0.5) * 1.2
      }
    }
    let toot = false, dir = Math.PI / 2
    if (path) {
      let idx = 0, best = Infinity
      path.forEach(([x, y], i) => { const d = Math.hypot(x - p.x, y - p.y); if (d < best) { best = d; idx = i } })
      const end = path[path.length - 1]
      if (Math.hypot(end[0] - p.x, end[1] - p.y) < 0.5) path = null
      else {
        const [tx, ty] = path[Math.min(path.length - 1, idx + 6)]
        const ax = (tx + wobble * 0.4 - p.x) * 9 - v.x * 3.5
        const ay = (ty - p.y) * (9 + wobble) - v.y * 2 + CFG.gravity
        dir = Math.atan2(ay, ax)
        toot = Math.hypot(ax, ay) > 9 && ay > -4
      }
    }
    for (const b of sim.beans) b.input = { dir, toot, mega: false }
    sim.step()
  }
  return { time: sim.done ? sim.t : Infinity, sim }
}
