import { Chain, Circle, Vec2 } from 'planck'
import { CFG } from './config'
import { type Course, FLOAT_R, type Fix, START, edgeAt, heading, locate } from './course'
import { getLevel } from './levels'
import { type BeanSpec, Sim, type View } from './sim'

/** Tuning for the water. */
export const FLOW = {
  damping: 1.35, current: 2.2, thrust: [0, 10, 14, 15.5, 17], drain: 26, refill: 34, leverage: 0.28, spinDamping: 1.6, inertia: 1.6,
  forkKnock: 7, whirlPull: 7, whirlSwirl: 6,
}
/** Beans sit evenly round the doughnut. */
const ring = (n: number, turn: number): [number, number][] => Array.from({ length: n }, (_, i) => {
  const a = turn + (i / n) * Math.PI * 2
  return [Math.cos(a) * 1.3, Math.sin(a) * 1.3]
})
export const FLOAT_SEATS: Record<number, [number, number][]> = { 1: ring(1, -Math.PI / 2), 2: ring(2, Math.PI), 3: ring(3, Math.PI * 1.17), 4: ring(4, Math.PI * 0.75) }

/** The same beans, gas and rules as a climb, but floating down a river. */
export class RiverSim extends Sim {
  private fix: Fix = { s: START, d: 0, h: Math.PI / 2, w: 5 }
  private over = false
  private get course(): Course { return this.level.river! }

  protected buildWalls(): void {
    const c = this.course
    const body = this.world.createBody()
    const wall = (pts: Vec2[]) => { if (pts.length > 1) body.createFixture({ shape: new Chain(pts, false), friction: 0.05, restitution: 0.45 }) }
    for (const side of [-1, 1] as const) {
      let run: Vec2[] = []
      c.samples.forEach((p, i) => {
        if (i % 2) return
        if (edgeAt(c, i * 0.5, side)?.kind === 'open') { wall(run); run = []; return }
        run.push(new Vec2(p.x + Math.sin(p.h) * p.w * side, p.y - Math.cos(p.h) * p.w * side))
      })
      wall(run)
    }
    // Nobody drifts back out through the start.
    const a = c.samples[0]
    wall([new Vec2(a.x - a.w, a.y + 1), new Vec2(a.x + a.w, a.y + 1)])
    for (const b of c.bumpers) body.createFixture({ shape: new Circle(new Vec2(b.x, b.y), b.r), friction: 0.1, restitution: 1.1 })
  }

  protected buildHull(): void {
    this.pot.createFixture({ shape: new Circle(new Vec2(0, 0), FLOAT_R), density: 1, friction: 0.15, restitution: 0.4 })
    this.pot.setMassData({ mass: 1, center: new Vec2(0, 0), I: FLOW.inertia })
    this.pot.setLinearDamping(FLOW.damping)
    this.pot.setAngularDamping(FLOW.spinDamping)
  }

  protected feel(): ReturnType<Sim['feel']> {
    const n = this.beans.length
    return {
      thrust: this.over ? 0 : FLOW.thrust[n], drain: FLOW.drain, refill: FLOW.refill, leverage: FLOW.leverage,
      turn: heading(this.course, this.fix.s) - Math.PI / 2, seats: FLOAT_SEATS[n],
    }
  }

  protected forces(t: number): void {
    const { pot, course: c } = this, p = pot.getPosition()
    let f = locate(c, p.x, p.y, this.fix.s)
    if (!this.over && Math.abs(f.d) > f.w + 0.6) f = locate(c, p.x, p.y)
    this.fix = f
    const out = Math.abs(f.d) - f.w, side = Math.sign(f.d) as -1 | 1
    const right = new Vec2(Math.sin(f.h), -Math.cos(f.h))
    if (this.over) {
      // Over the edge: carry on outwards until the splash.
      pot.setLinearVelocity(new Vec2(right.x * side * 6, right.y * side * 6))
      if (out > 4.5) { this.falls++; this.fallsHere++; this.respawn() }
      return
    }
    const edge = edgeAt(c, f.s, side)
    if (edge?.kind === 'open' && out > 0.2) { this.over = true; return }
    // Squeezed through a bank by something heavy: nobody should be stranded out there.
    if (out > 0.6) { this.respawn(); return }
    const push = FLOW.damping * FLOW.current
    pot.applyForceToCenter(new Vec2(Math.cos(f.h) * push, Math.sin(f.h) * push), true)
    if (edge?.kind === 'fork' && out > -FLOAT_R - 0.45 && t >= this.hotUntil) {
      const v = pot.getLinearVelocity()
      pot.setLinearVelocity(new Vec2(v.x * 0.3 - right.x * side * FLOW.forkKnock, v.y * 0.3 - right.y * side * FLOW.forkKnock))
      pot.setAngularVelocity(side * 5)
      for (const b of this.beans) b.gas = Math.max(0, b.gas - CFG.hotGasLoss)
      this.hotUntil = t + CFG.hotCooldown
      this.hits++
    }
    for (const w of c.whirls) {
      const dx = w.x - p.x, dy = w.y - p.y, d = Math.hypot(dx, dy) || 1
      if (d > w.r + 1.2) continue
      const k = 1 - d / (w.r + 1.2)
      const pull = FLOW.whirlPull * Math.min(1, d) * (0.4 + k * 0.6), swirl = FLOW.whirlSwirl * Math.min(1, d) * k * w.spin
      pot.applyForceToCenter(new Vec2((dx * pull - dy * swirl) / d, (dy * pull + dx * swirl) / d), true)
      pot.applyTorque(-w.spin * 6 * k, true)
    }
  }

  protected checkTriggers(): void {
    const p = this.pot.getPosition()
    this.collect(p, FLOAT_R + 0.6)
    if (this.over) return
    const { s } = locate(this.course, p.x, p.y, this.fix.s)
    this.course.gates.forEach((g, i) => { if (i > this.checkpoint && s > g) { this.checkpoint = i; this.fallsHere = 0 } })
    if (s > this.level.exit) this.done = true
  }

  respawn(): void {
    super.respawn()
    const p = this.pot.getPosition()
    this.over = false
    this.fix = locate(this.course, p.x, p.y)
  }

  restore(v: View): void {
    super.restore(v)
    this.fix = locate(this.course, v.x, v.y)
  }
}

export function makeSim(n: number, beans: BeanSpec[], solo: boolean): Sim {
  const level = getLevel(n)!
  return level.river ? new RiverSim(level, beans, solo) : new Sim(level, beans, solo)
}
