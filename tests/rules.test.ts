import { describe, expect, it } from 'vitest'
import { CFG } from '../src/sim/config'
import { LEVELS } from '../src/sim/levels'
import { Sim } from '../src/sim/sim'

const run = (s: Sim, secs: number) => { for (let i = 0; i < secs * 60; i++) s.step() }
const team = (n: number) => Array.from({ length: n }, (_, i) => ({ slot: i, kind: i }))
const UP = { dir: Math.PI / 2, toot: true, mega: false }

describe('rules', () => {
  it('drains gas while tooting and refills at rest', () => {
    const s = new Sim(LEVELS[0], team(2), false)
    s.setInput(0, UP)
    run(s, 1)
    expect(s.beans[0].gas).toBeCloseTo(CFG.gasMax - CFG.gasDrain, 0)
    expect(s.beans[1].gas).toBe(CFG.gasMax)
    s.setInput(0, { ...UP, toot: false })
    run(s, 3)
    expect(s.beans[0].gas).toBe(CFG.gasMax)
  })
  it('one bean of two cannot lift the pot, both can', () => {
    const s = new Sim(LEVELS[0], team(2), false)
    run(s, 1)
    const y0 = s.view().y
    s.setInput(0, UP); run(s, 1)
    const alone = s.view().y - y0
    const s2 = new Sim(LEVELS[0], team(2), false)
    run(s2, 1); s2.setInput(0, UP); s2.setInput(1, UP); run(s2, 1)
    expect(s2.view().y - y0).toBeGreaterThan(alone + 1)
  })
  it('mega toot fires once on release and costs gas', () => {
    const s = new Sim(LEVELS[0], team(2), false)
    s.setInput(0, { dir: Math.PI / 2, toot: false, mega: true }); run(s, 1.1)
    s.setInput(0, { dir: Math.PI / 2, toot: false, mega: false }); s.step()
    expect(s.beans[0].burst).toBe(1)
    expect(s.beans[0].gas).toBeCloseTo(CFG.gasMax - CFG.megaGas, 0)
  })
  it('gives a struggling team longer-lasting gas until the next ladle', () => {
    const spend = (falls: number) => {
      const s = new Sim(LEVELS[0], team(2), false)
      for (let i = 0; i < falls; i++) {
        s.pot.setPosition({ x: 5, y: 12 }); s.step()
        s.pot.setPosition({ x: 5, y: 1 }); s.step()
      }
      run(s, 2); s.setInput(0, UP); run(s, 1)
      return CFG.gasMax - s.beans[0].gas
    }
    expect(spend(3)).toBeLessThan(spend(2) * 0.8)
  })
  it('needs a majority to respawn', () => {
    const s = new Sim(LEVELS[0], team(3), false)
    s.checkpoint = 0
    s.voteRespawn(0)
    expect(s.view().y).toBeLessThan(5)
    s.voteRespawn(1)
    expect(s.view().y).toBeGreaterThan(20)
  })
  it('keeps flying after a player is removed', () => {
    const s = new Sim(LEVELS[0], team(4), false)
    run(s, 0.5)
    s.setBeans(s.beans.filter((b) => b.slot !== 2))
    expect(s.beans.map((b) => b.slot)).toEqual([0, 1, 3])
    run(s, 0.5)
    expect(s.pot.getMass()).toBe(1)
  })
})
