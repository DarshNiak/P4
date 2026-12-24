import { describe, expect, it } from 'vitest'
import { SnapBuffer, cleanName, packView, parseClient, unpackView } from '../src/net/protocol'
import { LEVELS } from '../src/sim/levels'
import { Sim } from '../src/sim/sim'

const view = () => new Sim(LEVELS[0], [{ slot: 0, kind: 1 }, { slot: 2, kind: 3 }], false).view()

describe('protocol', () => {
  it('round-trips a snapshot in a small message', () => {
    const v = view()
    const packed = JSON.parse(JSON.stringify(packView(v)))
    const back = unpackView(packed)!
    expect(back.beans[1]).toMatchObject({ slot: 2, kind: 3, gas: 100, toot: false })
    expect(back.beans[0].dir).toBeCloseTo(v.beans[0].dir, 1)
    expect({ ...back, beans: 0 }).toEqual({ ...v, beans: 0 })
    expect(JSON.stringify(packed).length).toBeLessThan(400)
  })
  it('rejects malformed messages', () => {
    for (const bad of [null, 5, {}, { k: 'input', n: 1, dir: 'x', toot: true, mega: false },
      { k: 'input', n: 1, dir: NaN, toot: true, mega: false }, { k: 'look', kind: 9, hat: 0 }, { k: 'look', kind: 1, hat: 99 }, { k: 'emote', e: 1.5 }]) {
      expect(parseClient(bad)).toBeNull()
    }
    expect(unpackView([1, 2])).toBeNull()
    expect(cleanName('  a\u0000very long nickname')).toBe('avery long n')
    expect(cleanName(7)).toBe('Bean')
  })
  it('stays smooth at 150 ms round trip with 2% loss', () => {
    // Reliable channels turn a lost packet into a stall: everything behind it waits for the resend.
    let seed = 5
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    const arrivals: { at: number; n: number; t: number }[] = []
    let clear = 0
    for (let n = 0; n < 1200; n++) {
      const t = n * 0.05
      const at = t + 0.075 + rand() * 0.025 + (rand() < 0.02 ? 0.2 : 0)
      clear = Math.max(clear, at)
      arrivals.push({ at: clear, n, t })
    }
    const b = new SnapBuffer(), base = view()
    let i = 0, prev: number | null = null, frozen = 0, frames = 0, worst = 0
    for (let now = 1; now < 59; now += 1 / 60) {
      while (i < arrivals.length && arrivals[i].at <= now) { const q = arrivals[i++]; b.push(q.n, { ...base, t: q.t, x: q.t }, now) }
      const x = b.sample(now)!.x
      if (prev !== null && now > 3) {
        frames++
        if (x - prev < 0.002) frozen++
        worst = Math.max(worst, Math.abs(x - prev))
      }
      prev = x
    }
    expect(frozen / frames).toBeLessThan(0.02)
    // Moving at 1 m/s, no frame may jump more than a tenth of a metre.
    expect(worst).toBeLessThan(0.1)
  })
  it('keeps traffic well under budget for four players', () => {
    const v = new Sim(LEVELS[5], [0, 1, 2, 3].map((k) => ({ slot: k, kind: k })), false).view()
    const long = { ...v, t: 512.317, x: 3.217, y: 101.553, a: -0.217, beans: v.beans.map((q) => ({ ...q, dir: -2.17, charge: 0.55, burst: 14 })) }
    expect(JSON.stringify({ k: 'snap', n: 9999, r: 3, v: packView(long) }).length * 20).toBeLessThan(15_000)
  })
  it('interpolates and ignores stale snapshots', () => {
    const b = new SnapBuffer(0.1)
    b.push(1, { ...view(), t: 0, x: 1 }, 10)
    b.push(2, { ...view(), t: 0.1, x: 2 }, 10.1)
    b.push(1, { ...view(), t: 0.05, x: 99 }, 10.1)
    expect(b.sample(10.15)!.x).toBeCloseTo(1.5)
  })
})
