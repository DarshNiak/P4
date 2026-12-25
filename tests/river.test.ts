import { describe, expect, it } from 'vitest'
import { FLOAT_R, GAP, RIVERS, along, edgeAt, heading, locate } from '../src/sim/course'
import { RIVER_BASE, moverPose } from '../src/sim/levels'
import { makeSim } from '../src/sim/river'

/** Steers for the clearest line a few metres ahead and eases off in the bends. */
function paddle(n: number, players: number, limit = 240) {
  const level = RIVERS[n], c = level.river!
  const beans = Array.from({ length: players }, (_, i) => ({ slot: i, kind: i }))
  const sim = makeSim(RIVER_BASE + n, beans, players === 1)
  let aim = 0, think = 0
  while (!sim.done && sim.t < limit) {
    const p = sim.pot.getPosition(), v = sim.pot.getLinearVelocity(), f = locate(c, p.x, p.y)
    if (sim.t >= think) {
      think = sim.t + 0.15
      let best = -Infinity
      for (let o = -0.62; o <= 0.63; o += 0.155) {
        let score = -Math.abs(o) * 0.7 - Math.abs(o - aim) * 1.2
        for (let s = f.s + 1; s < f.s + 11; s += 1) {
          const q = c.samples[Math.min(c.samples.length - 1, Math.round(s / GAP))], d = o * q.w
          const x = q.x + Math.sin(q.h) * d, y = q.y - Math.cos(q.h) * d, when = sim.t + (s - f.s) / 5
          const near = 1.5 - (s - f.s) / 12
          const gap = (r: number) => { if (r < FLOAT_R + 0.5) score -= (FLOAT_R + 0.5 - r) * 4 * near }
          for (const b of c.bumpers) gap(Math.hypot(b.x - x, b.y - y) - b.r)
          for (const w of c.whirls) gap(Math.hypot(w.x - x, w.y - y) - w.r * 0.4)
          for (const m of level.movers) {
            const g = moverPose(m, when), dx = x - g.x, dy = y - g.y
            const lx = dx * Math.cos(g.a) + dy * Math.sin(g.a), ly = dy * Math.cos(g.a) - dx * Math.sin(g.a)
            gap(Math.hypot(Math.max(0, Math.abs(lx) - m.w / 2), Math.max(0, Math.abs(ly) - m.h / 2)))
          }
          const side = Math.sign(d)
          if (side && edgeAt(c, s, side)) gap(q.w - Math.abs(d) - 0.8)
        }
        if (score > best) { best = score; aim = o }
      }
    }
    const look = c.samples[Math.min(c.samples.length - 1, Math.round((f.s + 4.5) / GAP))]
    const tx = look.x + Math.sin(look.h) * aim * look.w, ty = look.y - Math.cos(look.h) * aim * look.w
    const d = Math.hypot(tx - p.x, ty - p.y) || 1, cruise = 5.5
    const ax = ((tx - p.x) / d) * cruise - v.x, ay = ((ty - p.y) / d) * cruise - v.y
    // Stand on the side opposite to where the raft should go, and toot once there.
    const want = Math.atan2(ay, ax) + Math.PI, need = Math.hypot(ax, ay) > 1.2
    for (const b of sim.beans) {
      const off = want - b.at - sim.pot.getAngle()
      b.input = { dir: want - heading(c, f.s) + Math.PI / 2, run: need, toot: need && Math.cos(off) > 0.6, mega: false }
    }
    sim.step()
  }
  return { sim, time: sim.done ? sim.t : Infinity }
}

RIVERS.forEach((level, n) => describe(level.name, () => {
  const c = level.river!
  for (const players of [1, 2, 3, 4]) {
    it(`can be finished by ${players}`, () => {
      const { sim, time } = paddle(n, players)
      console.log(level.id, players, 'time', time.toFixed(0), 'falls', sim.falls, 'hits', sim.hits, 's', along(level, sim.view()).toFixed(0), 'of', level.exit)
      expect(time).toBeLessThan(200)
    })
  }
  it('never crosses itself', () => {
    for (let i = 0; i < c.samples.length; i += 4) for (let j = i + 60; j < c.samples.length; j += 4) {
      expect(Math.hypot(c.samples[i].x - c.samples[j].x, c.samples[i].y - c.samples[j].y)).toBeGreaterThan(17)
    }
  })
  it('keeps ladles away from hazards', () => {
    for (const [x, y] of level.checkpoints) {
      for (const b of c.bumpers) expect(Math.hypot(b.x - x, b.y - y)).toBeGreaterThan(b.r + FLOAT_R + 0.5)
      for (const m of level.movers) expect(Math.hypot(m.x - x, m.y - y)).toBeGreaterThan(m.spin ? m.w / 2 + FLOAT_R : 3)
    }
    expect(level.peppers.length).toBe(5)
  })
}))

describe('river rules', () => {
  const start = () => makeSim(RIVER_BASE + 2, [{ slot: 0, kind: 0 }, { slot: 1, kind: 1 }], false)
  it('drifts downstream on its own', () => {
    const sim = start()
    for (let i = 0; i < 180; i++) sim.step()
    expect(along(sim.level, sim.view())).toBeGreaterThan(9)
  })
  it('drops you off an open edge and puts you back at the last ladle', () => {
    const sim = start(), c = sim.level.river!, p = c.samples[80]
    sim.pot.setPosition({ x: p.x + Math.sin(p.h) * (p.w - 0.5), y: p.y - Math.cos(p.h) * (p.w - 0.5) })
    ;(sim as unknown as { fix: { s: number } }).fix.s = 40
    sim.pot.setLinearVelocity({ x: Math.sin(p.h) * 8, y: -Math.cos(p.h) * 8 })
    for (let i = 0; i < 120 && !sim.falls; i++) sim.step()
    expect(sim.falls).toBe(1)
    expect(along(sim.level, sim.view())).toBeLessThan(10)
  })
  it('bursts on the forks, hangs a moment, then goes back to the last ladle', () => {
    for (const side of [-1, 1]) {
      const sim = start(), c = sim.level.river!, p = c.samples[266], d = side * (p.w - FLOAT_R - 1)
      sim.checkpoint = 0
      sim.pot.setPosition({ x: p.x + Math.sin(p.h) * d, y: p.y - Math.cos(p.h) * d })
      ;(sim as unknown as { fix: { s: number } }).fix.s = 133
      sim.setInput(0, { dir: 0, toot: true, mega: false })
      sim.step(); sim.step()
      expect(sim.view().pop).toBeGreaterThan(0)
      expect(sim.view().beans[0].toot).toBe(false)
      const heir = makeSim(RIVER_BASE + 2, sim.view().beans, false)
      heir.restore(sim.view())
      for (const q of [sim, heir]) {
        let n = 0
        while (q.view().pop && n < 200) { q.step(); n++ }
        expect(n / 60).toBeCloseTo(1.3, 0)
        const [x, y] = q.level.checkpoints[0], v = q.view()
        expect(Math.hypot(v.x - x, v.y - y)).toBeLessThan(1)
        expect([q.falls, q.hits]).toEqual([1, 1])
      }
    }
  })
  it('never puts you back within reach of a fork', () => {
    for (let n = 0; n < RIVERS.length; n++) for (let g = -1; g < RIVERS[n].checkpoints.length; g++) {
      const sim = makeSim(RIVER_BASE + n, [{ slot: 0, kind: 0 }], true)
      sim.checkpoint = g
      sim.respawn()
      for (let i = 0; i < 120; i++) sim.step()
      expect(sim.hits).toBe(0)
    }
  })
  it('rescues a pot that gets squeezed through a bank', () => {
    const sim = start(), p = sim.level.river!.samples[20]
    sim.pot.setPosition({ x: p.x + p.w + 1, y: p.y })
    for (let i = 0; i < 5; i++) sim.step()
    const { x, y } = sim.view()
    expect(Math.abs(locate(sim.level.river!, x, y).d)).toBeLessThan(1)
    expect(sim.falls).toBe(0)
  })
  const at = (sim: ReturnType<typeof start>, i: number) => Math.sin(sim.beans[i].at + sim.pot.getAngle())
  it('shoves the raft away from the bean', () => {
    const sim = start()
    const go = (dir: number, toot: boolean, secs: number) => { for (let i = 0; i < secs * 60; i++) { sim.setInput(0, { dir, run: true, toot, mega: false }); sim.step() } }
    go(Math.PI, false, 1)
    expect(Math.cos(sim.beans[0].at)).toBeLessThan(-0.95)
    const x = sim.view().x
    go(Math.PI, true, 0.7)
    expect(sim.view().x).toBeGreaterThan(x + 0.8)
  })
  it('stays put on the tube when nobody touches the ring', () => {
    const sim = start(), was = at(sim, 0)
    for (let i = 0; i < 60; i++) { sim.setInput(0, { dir: 0, toot: false, mega: false }); sim.step() }
    expect(at(sim, 0)).toBeCloseTo(was, 1)
  })
  it('lets beans pass each other but not share a spot', () => {
    const sim = start()
    for (let i = 0; i < 120; i++) { for (const s of [0, 1]) sim.setInput(s, { dir: 0, run: true, toot: false, mega: false }); sim.step() }
    const gap = sim.beans[0].at - sim.beans[1].at
    expect(Math.abs(Math.atan2(Math.sin(gap), Math.cos(gap)))).toBeGreaterThan(0.5)
    const side = Math.sign(gap)
    for (let i = 0; i < 90; i++) { sim.setInput(0, { dir: side > 0 ? -2.4 : 2.4, run: true, toot: false, mega: false }); sim.setInput(1, { dir: 0, toot: false, mega: false }); sim.step() }
    expect(Math.cos(sim.beans[0].at)).toBeLessThan(0)
  })
  it('needs only one bean when playing alone', () => {
    const sim = start()
    sim.goSolo(1, 1)
    expect(sim.beans.map((b) => b.slot)).toEqual([1])
    expect(Number.isFinite(sim.beans[0].at)).toBe(true)
  })
  it('carries on from a snapshot when the host changes', () => {
    const { sim } = paddle(1, 2, 20)
    const was = along(sim.level, sim.view())
    const b = makeSim(RIVER_BASE + 1, sim.view().beans, false)
    b.restore(sim.view())
    for (let i = 0; i < 30; i++) b.step()
    expect(Math.abs(along(b.level, b.view()) - was)).toBeLessThan(4)
  })
})
