import type { Level } from './levels'

function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Same date, same pot, on every device. Ledges stay within one tank of gas of each other,
 * and hazards sit beside the landing spot rather than on it.
 */
export const makeDaily = (day: number) => build(day, 9, `daily-${day}`, 'Daily Pot', 'A new climb every day. Everyone gets the same one.')

/** Race courses are short, and new every round so nobody has practised. */
export const makeRace = (seed: number) => build(seed, 5, `race-${seed}`, 'Pot Race', 'First pot to the top wins the round!')

function build(seed: number, rows: number, id: string, name: string, hint: string): Level {
  const r = rng(seed)
  const between = (a: number, b: number) => Math.round((a + r() * (b - a)) * 10) / 10
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]
  const theme = pick(['sink', 'drawer', 'stove', 'fridge', 'chimney', 'roof'] as const)
  const level: Level = {
    id, name, theme, hint,
    start: [5, 1], exit: 0, blocks: [], movers: [], flames: [], steam: [], critters: [], checkpoints: [], peppers: [],
  }
  let y = 0
  let left = r() < 0.5
  for (let i = 0; i < rows; i++) {
    y = Math.round((y + between(7, 8.4)) * 10) / 10
    const w = between(4.2, 4.9)
    const wall = left ? 0 : 10, inward = left ? 1 : -1
    level.blocks.push({ x: wall + (inward * w) / 2, y, w, h: 0.7, slip: theme === 'fridge' })
    if (i > 0) {
      const phase = between(0, 1)
      switch (pick(['flame', 'wind', 'lift', 'soot', 'bird', 'tray', 'calm'] as const)) {
        case 'flame': level.flames.push({ x: wall + inward * 0.9, y: y + 0.35, w: 1.2, h: 2.6, period: between(3.4, 4.4), on: 0.4, phase }); break
        case 'wind': level.steam.push({ x: 5, y: y + 1.5, w: 10, h: 4, period: 5, on: 0.45, phase, fx: pick([-6, 6]), fy: 0 }); break
        case 'lift': level.steam.push({ x: wall - inward * -7.6, y: y - 5, w: 3, h: 7, period: 4.5, on: 0.6, phase, fx: 0, fy: 8 }); break
        case 'soot': level.critters!.push({ kind: 'soot', x: 5 + inward * 2.6, y: y + 6, r: 0.4, dy: 11, period: between(3, 4), phase }); break
        case 'bird': level.critters!.push({ kind: 'bird', x: 5, y: y + 4, r: 0.4, dx: 3.4, period: between(5, 7), phase }); break
        case 'tray': level.movers.push({ x: 5, y: y + 4, w: 1.8, h: 0.5, dx: 3, period: between(6, 8), phase }); break
      }
    }
    if (i === 2 || i === 5) level.checkpoints.push([wall + (inward * w) / 2, y + 1.3])
    if (i % 2 === 0) level.peppers.push([wall - inward * -between(6.8, 8.4), Math.round((y + 1.5) * 10) / 10])
    left = !left
  }
  level.exit = Math.round(y + 9)
  return level
}
