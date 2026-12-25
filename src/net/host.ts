import { LEVELS, RACE_BASE, RIVER_BASE, getLevel, isDaily, isRace, isRiver } from '../sim/levels'
import { makeSim } from '../sim/river'
import { type BeanInput, type Sim, type View, idleInput } from '../sim/sim'
import { CFG } from '../sim/config'
import { type Handoff, type HostMsg, MAX_PLAYERS, type Mode, type Open, type Player, type Results, VERSION, WIN_AT, cleanName, lerpView, packView, parseClient, toJson } from './protocol'
import type { Transport } from './transport'
import type { Game, GameEvents } from './game'

const DROP_AFTER = 20_000
const COUNTDOWN = 3

/** One pot being simulated. A climb has one; a race has one per team. */
interface Run { team: number; sim: Sim; prev: View; cur: View }

interface Seat extends Omit<Player, 'peer'> { peer: string | null; pid: string; lastN: number; lostAt: number; budget: number }

/** Runs the only real simulation. Also used, with no transport, for solo play. */
export class Host implements Game {
  readonly isHost = true
  readonly mySlot: number
  level = 0
  players: Player[] = []
  playing = false
  paused = false
  ping = 0
  mode: Mode = 'climb'
  score = [0, 0]
  wait = 0
  private seats: Seat[] = []
  private runs: Run[] = []
  /** The climb and river to go back to when the host switches between modes. */
  private spot = { climb: 0, river: RIVER_BASE }
  open: Open = { climb: 1, river: 1 }
  /** Opened by the last finish; the lobby moves on to it. */
  private fresh: number | null = null
  private acc = 0
  private snapAcc = 0
  private n = 0
  private round = 0
  /** Goes up at every takeover, so a returning old host knows it has been replaced. */
  private epoch = 0
  private me: Seat

  constructor(private net: Transport | null, private ev: GameEvents, name: string, kind: number, hat: number, from?: Handoff) {
    this.mySlot = from?.mySlot ?? 0
    const extra = { pid: '', lastN: -1, lostAt: performance.now(), budget: 60 }
    if (from) {
      this.level = from.level
      this.round = from.round
      this.epoch = from.epoch + 1
      this.mode = from.mode
      this.score = [...from.score]
      this.open = { ...from.open }
      this.seats = from.players.map((p) => ({
        ...p, ...extra, host: p.slot === from.mySlot, ready: p.ready || p.slot === from.mySlot,
        peer: p.online && p.slot !== from.mySlot ? p.peer : null,
      }))
    } else {
      this.seats.push({ slot: 0, name: cleanName(name), kind, hat, ready: true, online: true, host: true, peer: null, team: 0, ...extra })
    }
    this.me = this.seats.find((s) => s.slot === this.mySlot)!
    this.publish()
    net?.onMessage((m, peer) => this.receive(m, peer))
    net?.onJoin((peer) => this.send({ k: 'claim', epoch: this.epoch }, peer))
    net?.onLeave((peer) => {
      const s = this.seats.find((x) => x.peer === peer)
      if (!s) return
      s.online = false
      s.peer = null
      s.lostAt = performance.now()
      this.setInput(s.slot, idleInput())
      this.sync()
    })
  }

  get solo(): boolean { return this.net === null }

  private send(m: HostMsg, to?: string): void { this.net?.send(toJson(m), to) }

  private broadcast(m: HostMsg): void {
    for (const s of this.seats) if (s.peer) this.send(m, s.peer)
  }

  private publish(): void {
    this.players = this.seats.map(({ slot, name, kind, hat, ready, online, host, peer, team }) => (
      { slot, name, kind, hat, ready, online, host, team, peer: (host ? this.net?.self : peer) ?? '' }))
  }

  private sync(): void {
    this.publish()
    for (const s of this.seats) {
      if (s.peer) this.send({ k: 'lobby', players: this.players, level: this.level, you: s.slot, playing: this.playing, epoch: this.epoch, mode: this.mode, score: this.score, open: this.open }, s.peer)
    }
    this.ev.lobby()
  }

  private freeKind(want: number, except?: Seat): number {
    const used = new Set(this.seats.filter((s) => s !== except).map((s) => s.kind))
    return [want, 0, 1, 2, 3].find((k) => !used.has(k)) ?? want
  }

  private receive(raw: unknown, from: string): void {
    const claim = raw as { k?: unknown; epoch?: unknown } | null
    if (claim && claim.k === 'claim' && typeof claim.epoch === 'number') {
      if (claim.epoch > this.epoch) this.ev.lost('replaced')
      return
    }
    const m = parseClient(raw)
    if (!m) return
    let s = this.seats.find((x) => x.peer === from)
    if (m.k === 'hello') {
      if (m.v !== VERSION) return this.send({ k: 'no', why: 'version' }, from)
      if (!s) {
        // The same browser coming back takes its old seat.
        s = this.seats.find((x) => x.peer === null && x.pid === m.pid && x !== this.me)
        if (s) { s.peer = from; s.online = true; s.lastN = -1; s.name = m.name }
        else {
          if (this.seats.length >= MAX_PLAYERS) return this.send({ k: 'no', why: 'full' }, from)
          const slot = [0, 1, 2, 3].find((i) => !this.seats.some((x) => x.slot === i))!
          s = {
            slot, name: m.name, kind: this.freeKind(m.kind), hat: m.hat, host: false, ready: false, online: true,
            peer: from, pid: m.pid, lastN: -1, lostAt: 0, budget: 0, team: this.smallerTeam(),
          }
          this.seats.push(s)
          this.seats.sort((a, b) => a.slot - b.slot)
        }
      }
      s.pid = m.pid
      this.sync()
      if (this.playing) {
        this.send({ k: 'start', level: this.level, round: this.round, wait: this.wait }, from)
        if (this.paused) this.send({ k: 'pause', on: true }, from)
      }
      return
    }
    if (!s || --s.budget < 0) return
    switch (m.k) {
      case 'input':
        if (m.n > s.lastN) { s.lastN = m.n; this.setInput(s.slot, { dir: m.dir, toot: m.toot, mega: m.mega, run: m.run }) }
        break
      case 'ready': s.ready = m.on; this.sync(); break
      case 'look':
        if (!this.playing) { s.kind = this.freeKind(m.kind, s); s.hat = m.hat; this.sync() }
        break
      case 'team': if (!this.playing) { s.team = m.team; this.sync() } break
      case 'vote': this.runs.forEach((q) => q.sim.voteRespawn(s.slot)); break
      case 'emote': this.showEmote(s.slot, m.e); break
      case 'ping': this.send({ k: 'pong', at: m.at }, from); break
    }
  }

  private showEmote(slot: number, e: number): void {
    this.broadcast({ k: 'emote', slot, e })
    this.ev.emote(slot, e)
  }

  setReady(): void {}
  setLook(kind: number, hat: number): void { this.me.kind = this.freeKind(kind, this.me); this.me.hat = hat; this.sync() }
  setLevel(level: number): void {
    if (this.playing || !getLevel(level) || this.locked(level)) return
    this.fresh = null
    this.level = level
    this.sync()
  }
  /** Rooms open one level at a time. Playing alone, and the Daily Pot, are always open. */
  locked(level: number): boolean {
    if (this.solo || isDaily(level) || isRace(level)) return false
    return isRiver(level) ? level - RIVER_BASE >= this.open.river : level >= this.open.climb
  }
  /** Finishing the newest level opens the one after it. */
  private unlock(): number | undefined {
    const kind = isRiver(this.level) ? 'river' : 'climb', next = this.level + 1
    if (this.solo || this.mode === 'race' || !(isRiver(next) || LEVELS[next]) || !this.locked(next)) return
    this.open = { ...this.open, [kind]: this.open[kind] + 1 }
    this.fresh = next
    return next
  }
  setTeam(team: number): void { if (!this.playing) { this.me.team = team; this.sync() } }
  setMode(mode: Mode): void {
    if (mode === this.mode) return
    if (this.mode !== 'race') this.spot[this.mode] = this.level
    this.fresh = null
    this.mode = mode
    this.score = [0, 0]
    if (mode === 'race') {
      // Deal everyone out evenly; players can still swap.
      this.seats.forEach((s, i) => { s.team = i % 2 })
    }
    if (mode !== 'race') this.level = this.spot[mode]
    this.sync()
  }
  vote(): void { this.runs.forEach((q) => q.sim.voteRespawn(this.mySlot)) }
  emote(e: number): void { this.showEmote(this.mySlot, e) }

  private setInput(slot: number, input: BeanInput): void { for (const q of this.runs) q.sim.setInput(slot, input) }

  private smallerTeam(): number {
    const n = [0, 1].map((t) => this.seats.filter((s) => s.team === t).length)
    return n[1] < n[0] ? 1 : 0
  }

  /** A race needs somebody on each side. */
  get canStart(): boolean {
    return this.mode !== 'race' || [0, 1].every((t) => this.seats.some((s) => s.online && s.team === t))
  }

  start(): void {
    if (!this.canStart) return
    const crews = this.mode === 'race' ? [0, 1] : [-1]
    if (this.mode === 'race') {
      if (Math.max(...this.score) >= WIN_AT) this.score = [0, 0]
      this.level = RACE_BASE + Math.floor(Math.random() * 1_000_000)
    }
    this.begin(crews.map((team) => {
      const beans = this.seats.filter((s) => s.online && (team < 0 || s.team === team)).map((s) => ({ slot: s.slot, kind: s.kind }))
      // One player always flies two beans in a climb, even in an online room. A raft needs only one.
      const alone = beans.length === 1
      if (alone && !isRiver(this.level)) beans.push({ slot: beans[0].slot, kind: (beans[0].kind + 1) % 4 })
      return { team, sim: makeSim(this.level, beans, alone) }
    }), this.mode === 'race' ? COUNTDOWN : 0)
  }

  /** Pick up the climb or race exactly where the last snapshot left it. */
  resume(v: View): void {
    const race = this.mode === 'race'
    const views = race && v.rival ? [v, v.rival] : [v]
    this.begin(views.map((q, i) => {
      const sim = makeSim(this.level, q.beans, new Set(q.beans.map((b) => b.slot)).size === 1)
      sim.restore(q)
      return { team: race ? (i ? 1 - this.me.team : this.me.team) : -1, sim }
    }), race && v.t < 0.05 ? COUNTDOWN : 0)
  }

  private begin(crews: { team: number; sim: Sim }[], wait: number): void {
    this.fresh = null
    this.runs = crews.map(({ team, sim }) => ({ team, sim, prev: sim.view(), cur: sim.view() }))
    this.acc = this.snapAcc = 0
    this.wait = wait
    this.playing = true
    this.paused = false
    this.round++
    this.broadcast({ k: 'start', level: this.level, round: this.round, wait })
    // One picture to look at during the countdown.
    this.sendSnaps()
    this.ev.start(this.level)
  }

  private runOf(team: number): Run { return this.runs.find((q) => q.team === team) ?? this.runs[0] }

  /** Each player gets their own pot first and the rival second. */
  private sendSnaps(): void {
    const packed = this.runs.map((q) => packView(q.cur))
    const n = this.n++
    for (const s of this.seats) {
      if (!s.peer) continue
      const own = this.runs.indexOf(this.runOf(s.team))
      const m: HostMsg = { k: 'snap', n, r: this.round, v: packed[own] }
      if (packed.length > 1) m.g = packed[1 - own]
      this.send(m, s.peer)
    }
  }

  setPaused(on: boolean): void {
    if (!this.playing || this.paused === on) return
    this.paused = on
    this.broadcast({ k: 'pause', on })
    this.ev.pause(on)
  }

  toLobby(): void {
    if (this.fresh !== null) { this.level = this.fresh; this.fresh = null }
    this.playing = false
    this.runs = []
    this.paused = false
    this.wait = 0
    this.score = [0, 0]
    for (const s of this.seats) if (s !== this.me) s.ready = false
    this.sync()
  }

  frame(dt: number, inputs: BeanInput[]): View | null {
    for (const s of this.seats) s.budget = Math.min(120, s.budget + dt * 90)
    this.expire()
    if (!this.runs.length) return null
    if (!this.playing || this.paused) return this.look(1)
    if (this.wait > 0) { this.wait = Math.max(0, this.wait - dt); return this.look(1) }
    for (const { sim } of this.runs) {
      sim.beans.filter((b) => b.slot === this.mySlot).forEach((b, i) => { b.input = inputs[Math.min(i, inputs.length - 1)] })
    }
    this.acc += Math.min(dt, 0.1)
    let done = false
    while (this.acc >= CFG.step && !done) {
      this.acc -= CFG.step
      for (const q of this.runs) {
        q.sim.step()
        q.prev = q.cur
        q.cur = q.sim.view()
        done ||= q.sim.done
      }
    }
    this.snapAcc += dt
    if (this.snapAcc >= 0.05 || done) {
      this.snapAcc = 0
      this.sendSnaps()
    }
    if (done) {
      // If both arrive in the same instant, the pot that is further through wins.
      const first = [...this.runs].sort((a, b) => Number(b.sim.done) - Number(a.sim.done) || b.cur.y - a.cur.y)[0]
      this.finish(first, false)
    }
    return this.look(Math.min(1, this.acc / CFG.step))
  }

  private look(k: number): View {
    const own = this.runOf(this.me.team), other = this.runs.find((q) => q !== own)
    const v = lerpView(own.prev, own.cur, k)
    return other ? { ...v, rival: lerpView(other.prev, other.cur, k) } : v
  }

  private finish(best: Run, forfeit: boolean): void {
    this.playing = false
    const { sim, cur } = best
    const results: Results = {
      time: sim.t, falls: sim.falls, hits: sim.hits, stats: this.runs.flatMap((q) => q.sim.stats()),
      peppers: cur.peppers.toString(2).replace(/0/g, '').length,
    }
    if (this.mode === 'race') {
      this.score = this.score.map((n, t) => n + (t === best.team ? 1 : 0))
      results.race = { winner: best.team, score: this.score, over: forfeit || this.score[best.team] >= WIN_AT, forfeit }
      if (forfeit) this.score = [0, 0]
    }
    results.unlocked = this.unlock()
    if (!this.solo) results.open = this.open
    this.broadcast({ k: 'end', results })
    this.ev.end(results)
  }

  private expire(): void {
    const now = performance.now()
    const gone = this.seats.filter((s) => !s.online && now - s.lostAt > DROP_AFTER)
    if (!gone.length) return
    this.seats = this.seats.filter((s) => !gone.includes(s))
    for (const q of this.runs) {
      const left = q.sim.beans.filter((b) => !gone.some((g) => g.slot === b.slot))
      if (left.length === q.sim.beans.length) continue
      if (left.length === 1) q.sim.goSolo(left[0].slot, left[0].kind)
      else if (left.length) q.sim.setBeans(left)
      else if (this.playing && this.mode === 'race') { this.finish(this.runs.find((o) => o !== q)!, true); break }
    }
    this.sync()
  }

  /** Test builds only: lets a browser test skip to an interesting height. */
  warp(x: number, y: number): void {
    if (import.meta.env.VITE_TEST) this.runOf(this.me.team).sim.pot.setTransform({ x, y }, 0)
  }

  leave(): void {
    this.broadcast({ k: 'bye' })
    // Give the goodbye a moment to go out before closing the channels.
    const net = this.net
    setTimeout(() => net?.leave(), 300)
  }
}
