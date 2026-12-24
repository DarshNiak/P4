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
  it('interpolates and ignores stale snapshots', () => {
    const b = new SnapBuffer(0.1)
    b.push(1, { ...view(), t: 0, x: 1 }, 10)
    b.push(2, { ...view(), t: 0.1, x: 2 }, 10.1)
    b.push(1, { ...view(), t: 0.05, x: 99 }, 10.1)
    expect(b.sample(10.15)!.x).toBeCloseTo(1.5)
  })
})
