import { Body, Box, Circle, Polygon, Vec2, World } from 'planck'
import { CFG } from './config'
import { type Level, critterPose, moverPose, zoneOn } from './levels'

/** What one player is asking their bean to do. `dir` is the way the bean pushes (radians, 0 = right). */
export interface BeanInput {
  dir: number; toot: boolean; mega: boolean
  /** River Run only: run round the tube towards `dir`. */
  run?: boolean
}
export const idleInput = (): BeanInput => ({ dir: Math.PI / 2, toot: false, mega: false })

export interface BeanSpec { slot: number; kind: number }
export interface BeanView {
  slot: number; kind: number; gas: number; dir: number; toot: boolean; charge: number; burst: number
  /** River Run only: where on the tube the bean stands, in radians, turning with the raft. */
  at: number
}
export interface View {
  t: number; x: number; y: number; a: number
  beans: BeanView[]
  peppers: number; checkpoint: number; falls: number; boost: number
  votes: number; voters: number; hits: number; done: boolean
  /** River Run only: seconds since the raft burst, or 0 while it is whole. */
  pop: number
  /** In a race, the other team's pot. */
  rival?: View
}
export interface Stats { slot: number; kind: number; tootTime: number; megas: number }

export const SEATS: Record<number, [number, number][]> = {
  1: [[0, -0.75]],
  2: [[-1.05, 0.15], [1.05, 0.15]],
  3: [[-1.05, 0.15], [1.05, 0.15], [0, -0.78]],
  4: [[-1.0, 0.3], [1.0, 0.3], [-0.5, -0.7], [0.5, -0.7]],
}
export const BEAN_R = 0.38
export const POT_SHAPE: [number, number][] = [[-0.72, -0.5], [0.72, -0.5], [0.9, 0.5], [-0.9, 0.5]]

export interface Bean extends BeanSpec {
  gas: number; rest: number; charge: number; burst: number; tooting: boolean
  input: BeanInput; tootTime: number; megas: number; at: number
}

export class Sim {
  readonly world: World
  readonly pot: Body
  beans: Bean[] = []
  tick = 0
  peppers = 0
  checkpoint = -1
  falls = 0
  boost = 0
  hits = 0
  protected pop = 0
  done = false
  protected movers: Body[]
  protected solo: boolean
  protected votes = new Map<number, number>()
  protected hotUntil = 0
  protected peak = 0
  protected fallsHere = 0

  constructor(readonly level: Level, beans: BeanSpec[], solo: boolean) {
    this.solo = solo
    this.world = new World({ gravity: new Vec2(0, level.river ? 0 : -CFG.gravity) })
    this.buildWalls()
    this.movers = level.movers.map((m) => {
      const p = moverPose(m, 0)
      const body = this.world.createBody({ type: 'kinematic', position: new Vec2(p.x, p.y), angle: p.a })
      body.createFixture({ shape: new Box(m.w / 2, m.h / 2), friction: m.slip ? 0.02 : 0.7, restitution: 0.12 })
      return body
    })
    this.pot = this.world.createBody({
      type: 'dynamic', position: new Vec2(level.start[0], level.start[1]),
      linearDamping: CFG.linearDamping, angularDamping: CFG.angularDamping, allowSleep: false, bullet: true,
    })
    this.setBeans(beans)
    this.peak = level.start[1]
  }

  protected buildWalls(): void {
    const { level } = this
    const W = CFG.worldWidth
    const wall = this.world.createBody()
    const top = level.exit + 40
    wall.createFixture({ shape: new Box(0.5, top, new Vec2(-0.5, top - 5), 0), friction: 0.05 })
    wall.createFixture({ shape: new Box(0.5, top, new Vec2(W + 0.5, top - 5), 0), friction: 0.05 })
    wall.createFixture({ shape: new Box(W, 1, new Vec2(W / 2, -1), 0), friction: 0.7 })
    for (const b of level.blocks) {
      wall.createFixture({
        shape: new Box(b.w / 2, b.h / 2, new Vec2(b.x, b.y), b.a ?? 0),
        friction: b.slip ? 0.02 : 0.7, restitution: 0.12,
      })
    }
  }

  /** Rebuild the seats, for example after a player leaves. Existing beans keep their state. */
  setBeans(specs: BeanSpec[]): void {
    const old = [...this.beans]
    this.beans = specs.map((s) => {
      const i = old.findIndex((b) => b.slot === s.slot && b.kind === s.kind)
      if (i >= 0) return old.splice(i, 1)[0]
      return {
        ...s, gas: CFG.gasMax, rest: 1, charge: 0, burst: 0, tooting: false,
        input: idleInput(), tootTime: 0, megas: 0, at: NaN,
      }
    })
    for (let f = this.pot.getFixtureList(); f;) {
      const next = f.getNext()
      this.pot.destroyFixture(f)
      f = next
    }
    this.buildHull()
  }

  protected buildHull(): void {
    this.pot.createFixture({
      shape: new Polygon(POT_SHAPE.map(([x, y]) => new Vec2(x, y))), density: 1, friction: 0.5, restitution: 0.15,
    })
    for (const [x, y] of SEATS[this.beans.length] ?? []) {
      this.pot.createFixture({ shape: new Circle(new Vec2(x, y), BEAN_R), density: 0.1, friction: 0.4, restitution: 0.3 })
    }
    this.pot.setMassData({ mass: 1, center: new Vec2(0, 0), I: CFG.inertia })
  }

  /** Take over a climb from a snapshot when the previous host has gone. */
  restore(v: View): void {
    this.tick = Math.round(v.t / CFG.step)
    this.peppers = v.peppers
    this.checkpoint = v.checkpoint
    this.falls = v.falls
    this.hits = v.hits
    this.pop = v.pop
    this.boost = v.boost
    this.pot.setTransform(new Vec2(v.x, v.y), v.a)
    this.peak = v.y
    this.level.movers.forEach((m, i) => {
      const p = moverPose(m, this.t)
      this.movers[i].setTransform(new Vec2(p.x, p.y), p.a)
    })
    for (const b of this.beans) {
      const o = v.beans.find((q) => q.slot === b.slot && q.kind === b.kind)
      if (o) { b.gas = o.gas; b.burst = o.burst; b.at = o.at }
    }
  }

  /** One player cannot fly one bean, so the last one left gets a second and the levelling help. */
  goSolo(slot: number, kind: number): void {
    this.solo = true
    this.setBeans([{ slot, kind }, { slot, kind: (kind + 1) % 4 }])
  }

  setInput(slot: number, input: BeanInput, kind?: number): void {
    for (const b of this.beans) {
      if (b.slot === slot && (kind === undefined || b.kind === kind)) b.input = input
    }
  }

  get voters(): number { return new Set(this.beans.map((b) => b.slot)).size }

  voteRespawn(slot: number): void {
    if (this.done || !this.beans.some((b) => b.slot === slot)) return
    this.votes.set(slot, this.t + CFG.voteTime)
    if (this.votes.size > this.voters / 2) this.respawn()
  }

  get t(): number { return this.tick * CFG.step }

  respawn(): void {
    const [x, y] = this.checkpoint < 0 ? this.level.start : this.level.checkpoints[this.checkpoint]
    this.pot.setTransform(new Vec2(x, y + 0.3), 0)
    this.pot.setLinearVelocity(new Vec2(0, 0))
    this.pot.setAngularVelocity(0)
    for (const b of this.beans) { b.gas = CFG.gasMax; b.charge = 0 }
    this.votes.clear()
    this.peak = y
    this.pop = 0
  }

  step(): void {
    if (this.done) return
    const dt = CFG.step
    const t = this.t

    this.level.movers.forEach((m, i) => {
      const p = moverPose(m, t + dt)
      const body = this.movers[i]
      const at = body.getPosition()
      body.setLinearVelocity(new Vec2((p.x - at.x) / dt, (p.y - at.y) / dt))
      body.setAngularVelocity((p.a - body.getAngle()) / dt)
    })

    this.drive(dt)
    this.forces(t)
    this.world.step(dt, 8, 3)
    this.tick++
    this.boost = Math.max(0, this.boost - dt)
    for (const [slot, until] of this.votes) if (until < t) this.votes.delete(slot)
    this.checkTriggers()
  }

  /** What the beans do with this moment's input. */
  protected drive(dt: number): void {
    const { pot } = this, n = this.beans.length
    const refill = this.isResting() ? CFG.gasRefillResting : CFG.gasRefill
    const force = (CFG.totalThrust[n] / n) * (this.boost > 0 ? CFG.pepperBoost : 1)
    this.beans.forEach((b, i) => {
      const inp = b.input
      const dx = Math.cos(inp.dir), dy = Math.sin(inp.dir)
      const seat = SEATS[n][i]
      const arm = pot.getWorldVector(new Vec2(seat[0], seat[1])).mul(CFG.leverage)

      if (inp.mega && b.gas > 5) b.charge = Math.min(1, b.charge + dt / CFG.megaCharge)
      else if (b.charge > 0) {
        const power = Math.min(b.charge, b.gas / CFG.megaGas)
        if (power > 0.15) {
          const j = (CFG.megaImpulse * power * 2) / Math.max(2, n)
          pot.applyLinearImpulse(new Vec2(dx * j, dy * j), pot.getWorldCenter().clone().add(arm), true)
          b.gas -= power * CFG.megaGas
          b.rest = 0
          b.burst++
          b.megas++
        }
        b.charge = 0
      }

      b.tooting = inp.toot && b.gas > 0 && b.charge === 0
      if (b.tooting) {
        b.gas = Math.max(0, b.gas - CFG.gasDrain * (this.fallsHere >= CFG.helpAfter ? CFG.helpDrain : 1) * dt)
        b.rest = 0
        b.tootTime += dt
        pot.applyForce(new Vec2(dx * force, dy * force), pot.getWorldCenter().clone().add(arm), true)
      } else {
        b.rest += dt
        if (b.rest > CFG.gasDelay) {
          b.gas = Math.min(CFG.gasMax, b.gas + refill * dt)
        }
      }
    })
  }

  /** Everything besides the beans that pushes the pot around. */
  protected forces(t: number): void {
    const pot = this.pot
    const k = this.solo ? CFG.righting.solo : CFG.righting.team
    pot.applyTorque(-Math.sin(pot.getAngle()) * k * CFG.inertia, true)

    const p = pot.getPosition()
    for (const s of this.level.steam) {
      if (zoneOn(s, t) && inZone(p, s)) pot.applyForceToCenter(new Vec2(s.fx, s.fy), true)
    }
    for (const f of this.level.flames) {
      if (t >= this.hotUntil && zoneOn(f, t) && inZone(p, f, 0.6)) {
        const side = p.x < f.x ? -1 : 1
        pot.setLinearVelocity(new Vec2(side * CFG.hotKnock * 0.7, CFG.hotKnock * 0.8))
        pot.setAngularVelocity(-side * 5)
        for (const b of this.beans) b.gas = Math.max(0, b.gas - CFG.hotGasLoss)
        this.hotUntil = t + CFG.hotCooldown
        this.hits++
      }
    }

    for (const c of this.level.critters ?? []) {
      const q = critterPose(c, t)
      const dx = p.x - q.x, dy = p.y - q.y, d = Math.hypot(dx, dy)
      if (t >= this.hotUntil && d < c.r + 1) {
        pot.setLinearVelocity(new Vec2((dx / (d || 1)) * CFG.shove, (dy / (d || 1)) * CFG.shove * 0.6))
        pot.setAngularVelocity(dx > 0 ? -4 : 4)
        this.hotUntil = t + CFG.hotCooldown
        this.hits++
      }
    }
  }

  protected checkTriggers(): void {
    const p = this.pot.getPosition()
    this.collect(p, CFG.pickupRadius)
    // Reaching a ladle's height is enough; flying past one should never cost progress.
    this.level.checkpoints.forEach(([, y], i) => {
      if (i > this.checkpoint && p.y > y - 0.4) { this.checkpoint = i; this.fallsHere = 0 }
    })
    if (p.y > this.peak) this.peak = p.y
    else if (this.peak - p.y > CFG.fallDistance) { this.falls++; this.fallsHere++; this.peak = p.y }
    if (p.y > this.level.exit) this.done = true
  }

  protected collect(p: { x: number; y: number }, reach: number): void {
    this.level.peppers.forEach(([x, y], i) => {
      if (!(this.peppers & (1 << i)) && Math.hypot(p.x - x, p.y - y) < reach) {
        this.peppers |= 1 << i
        this.boost = CFG.pepperTime
        for (const b of this.beans) b.gas = CFG.gasMax
      }
    })
  }

  protected isResting(): boolean {
    for (let c = this.pot.getContactList(); c; c = c.next) {
      if (c.contact.isTouching()) return true
    }
    return false
  }

  view(): View {
    const p = this.pot.getPosition()
    return {
      t: this.t, x: p.x, y: p.y, a: this.pot.getAngle(),
      beans: this.beans.map((b) => ({
        slot: b.slot, kind: b.kind, gas: b.gas, dir: b.input.dir, toot: b.tooting, charge: b.charge, burst: b.burst, at: b.at || 0,
      })),
      peppers: this.peppers, checkpoint: this.checkpoint, falls: this.falls, boost: this.boost,
      votes: this.votes.size, voters: this.voters, hits: this.hits, done: this.done, pop: this.pop,
    }
  }

  stats(): Stats[] {
    return this.beans.map(({ slot, kind, tootTime, megas }) => ({ slot, kind, tootTime, megas }))
  }
}

function inZone(p: { x: number; y: number }, z: { x: number; y: number; w: number; h: number }, pad = 0): boolean {
  return Math.abs(p.x - z.x) < z.w / 2 + pad && p.y > z.y - pad && p.y < z.y + z.h + pad
}
