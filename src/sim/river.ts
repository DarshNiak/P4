import { Chain, Circle, Vec2 } from 'planck'
import { CFG } from './config'
import { type Course, FLOAT_R, type Fix, START, edgeAt, heading, locate } from './course'
import { getLevel } from './levels'
import { type Bean, type BeanSpec, Sim, type View } from './sim'

/** Tuning for the water: a slippery raft that keeps gliding, unlike the pot in a climb. */
export const FLOW = {
  damping: 0.8, current: 2.4,
  /** Push from one bean, by how many are aboard. */
  thrust: [0, 9, 6.6, 5.2, 4.4],
  drain: 24, refill: 40, refillDelay: 0.25,
  /** Radians per second round the tube, and how close two beans can stand. */
  run: 5, elbow: 0.62,
  spinDamping: 1.8, inertia: 2.2, 
  /** How far the fork tips stick out over the soup, a touch less than they look, and how long a burst lasts. */
  forkReach: 1.15, popTime: 1.3,
  whirlPull: 5.5, whirlSwirl: 4.5,
}
export const RIM = 1.3
/** How high everyone is thrown, `t` seconds after the raft bursts. */
export const airborne = (t: number) => Math.max(0, t * (FLOW.popTime - t) * 7)
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
/** Everyone starts at the back of the raft, shoulder to shoulder, ready to push off. */
const behind = (i: number, n: number) => -Math.PI / 2 + (i - (n - 1) / 2) * 0.75

/** Beans run round the edge of a floating tube; each toot shoves the raft away from that bean's back. */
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
    this.line(false)
  }

  protected drive(dt: number): void {
    const { pot, beans } = this, n = beans.length
    const spin = pot.getAngle(), up = heading(this.course, this.fix.s) - Math.PI / 2
    // If a friend already stands there, settle for the free spot beside them.
    const free = (b: Bean, goal: number) => {
      for (const o of beans) {
        const d = wrap(goal - o.at)
        if (o === b || Math.abs(d) >= FLOW.elbow) continue
        goal = o.at + (Math.sign(Math.abs(d) < 0.25 ? wrap(b.at - o.at) : d) || 1) * FLOW.elbow
      }
      return goal
    }
    for (const b of beans) {
      if (b.input.run) {
        const left = wrap(free(b, b.input.dir + up - spin) - b.at)
        b.at = wrap(b.at + Math.max(-FLOW.run * dt, Math.min(FLOW.run * dt, left)))
      }
      b.tooting = b.input.toot && b.gas > 0 && !this.over && !this.pop
      if (b.tooting) {
        b.gas = Math.max(0, b.gas - FLOW.drain * (this.fallsHere >= CFG.helpAfter ? CFG.helpDrain : 1) * dt)
        b.rest = 0
        b.tootTime += dt
        const f = -FLOW.thrust[n] * (this.boost > 0 ? CFG.pepperBoost : 1), a = b.at + spin
        pot.applyForceToCenter(new Vec2(Math.cos(a) * f, Math.sin(a) * f), true)
      } else {
        b.rest += dt
        if (b.rest > FLOW.refillDelay) b.gas = Math.min(CFG.gasMax, b.gas + FLOW.refill * dt)
      }
    }
    // Anyone left overlapping shuffles apart; runners are only passing through.
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const gap = wrap(beans[j].at - beans[i].at)
      if (Math.abs(gap) > FLOW.elbow - 0.03 || beans[i].input.run || beans[j].input.run) continue
      const k = (gap < 0 ? -1 : 1) * 2.5 * dt
      beans[i].at = wrap(beans[i].at - k)
      beans[j].at = wrap(beans[j].at + k)
    }
  }

  /** One bean is enough to steer a raft, so nobody needs a stand-in here. */
  goSolo(slot: number, kind: number): void {
    this.solo = true
    this.setBeans([{ slot, kind }])
  }

  private line(fresh: boolean): void {
    const up = heading(this.course, this.fix?.s ?? START) - Math.PI / 2 - this.pot.getAngle()
    this.beans.forEach((b, i) => { if (fresh || Number.isNaN(b.at)) b.at = wrap(behind(i, this.beans.length) + up) })
  }

  protected forces(): void {
    const { pot, course: c } = this, p = pot.getPosition()
    let f = locate(c, p.x, p.y, this.fix.s)
    if (!this.over && Math.abs(f.d) > f.w + 0.6) f = locate(c, p.x, p.y)
    this.fix = f
    const out = Math.abs(f.d) - f.w, side = Math.sign(f.d) as -1 | 1
    const right = new Vec2(Math.sin(f.h), -Math.cos(f.h))
    if (this.pop) {
      // Nothing left to float on: hang here while the bits come down, then back to the ladle.
      pot.setLinearVelocity(new Vec2(0, 0))
      pot.setAngularVelocity(0)
      this.pop += CFG.step
      if (this.pop > FLOW.popTime) { this.falls++; this.fallsHere++; this.respawn() }
      return
    }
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
    if ([-1, 1].some((q) => edgeAt(c, f.s, q)?.kind === 'fork' && f.d * q - f.w > -FLOAT_R - FLOW.forkReach)) {
      this.pop = CFG.step
      this.hits++
      return
    }
    for (const w of c.whirls) {
      const dx = w.x - p.x, dy = w.y - p.y, d = Math.hypot(dx, dy) || 1
      if (d > w.r + 1.2) continue
      const k = 1 - d / (w.r + 1.2)
      const pull = FLOW.whirlPull * Math.min(1, d) * (0.4 + k * 0.6), swirl = FLOW.whirlSwirl * Math.min(1, d) * k * w.spin
      pot.applyForceToCenter(new Vec2((dx * pull - dy * swirl) / d, (dy * pull + dx * swirl) / d), true)
      pot.applyTorque(-w.spin * 5 * k, true)
    }
  }

  protected checkTriggers(): void {
    const p = this.pot.getPosition()
    if (this.pop) return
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
    this.line(true)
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
