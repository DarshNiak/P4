import { LEVELS } from '../sim/levels'
import { type BeanInput, Sim, type View, idleInput } from '../sim/sim'
import { CFG } from '../sim/config'
import { type HostMsg, MAX_PLAYERS, type Player, type Results, VERSION, cleanName, lerpView, packView, parseClient, toJson } from './protocol'
import type { Transport } from './transport'
import type { Game, GameEvents } from './game'

const DROP_AFTER = 20_000

interface Seat extends Player { peer: string | null; pid: string; lastN: number; lostAt: number; inRound: boolean; budget: number }

/** Runs the only real simulation. Also used, with no transport, for solo play. */
export class Host implements Game {
  readonly isHost = true
  mySlot = 0
  level = 0
  players: Player[] = []
  playing = false
  paused = false
  ping = 0
  private seats: Seat[] = []
  private sim: Sim | null = null
  private prev: View | null = null
  private cur: View | null = null
  private acc = 0
  private snapAcc = 0
  private n = 0
  private round = 0

  constructor(private net: Transport | null, private ev: GameEvents, name: string, kind: number) {
    this.seats.push({
      slot: 0, name: cleanName(name), kind, ready: true, online: true,
      peer: null, pid: 'host', lastN: 0, lostAt: 0, inRound: false, budget: 0,
    })
    this.publish()
    net?.onMessage((m, from) => this.receive(m, from))
    net?.onLeave((peer) => {
      const s = this.seats.find((x) => x.peer === peer)
      if (!s) return
      s.online = false
      s.peer = null
      s.lostAt = performance.now()
      this.sim?.setInput(s.slot, idleInput())
      this.sync()
    })
  }

  get solo(): boolean { return this.net === null }

  private send(m: HostMsg, to?: string): void { this.net?.send(toJson(m), to) }

  private broadcast(m: HostMsg): void {
    for (const s of this.seats) if (s.peer) this.send(m, s.peer)
  }

  private publish(): void {
    this.players = this.seats.map(({ slot, name, kind, ready, online }) => ({ slot, name, kind, ready, online }))
  }

  private sync(): void {
    this.publish()
    for (const s of this.seats) {
      if (s.peer) this.send({ k: 'lobby', players: this.players, level: this.level, you: s.slot, playing: this.playing }, s.peer)
    }
    this.ev.lobby()
  }

  private freeKind(want: number, except?: Seat): number {
    const used = new Set(this.seats.filter((s) => s !== except).map((s) => s.kind))
    return [want, 0, 1, 2, 3].find((k) => !used.has(k)) ?? want
  }

  private receive(raw: unknown, from: string): void {
    const m = parseClient(raw)
    if (!m) return
    let s = this.seats.find((x) => x.peer === from)
    if (m.k === 'hello') {
      if (m.v !== VERSION) return this.send({ k: 'no', why: 'version' }, from)
      if (!s) {
        // The same browser coming back takes its old seat.
        s = this.seats.find((x) => x.peer === null && x.pid === m.pid && x.slot !== 0)
        if (s) { s.peer = from; s.online = true; s.lastN = -1 }
        else {
          if (this.seats.length >= MAX_PLAYERS) return this.send({ k: 'no', why: 'full' }, from)
          const slot = [1, 2, 3].find((i) => !this.seats.some((x) => x.slot === i))!
          s = {
            slot, name: m.name, kind: this.freeKind(m.kind), ready: false, online: true,
            peer: from, pid: m.pid, lastN: -1, lostAt: 0, inRound: false, budget: 0,
          }
          this.seats.push(s)
          this.seats.sort((a, b) => a.slot - b.slot)
        }
      }
      this.sync()
      if (this.playing) {
        this.send({ k: 'start', level: this.level, round: this.round }, from)
        if (this.paused) this.send({ k: 'pause', on: true }, from)
      }
      return
    }
    if (!s || --s.budget < 0) return
    switch (m.k) {
      case 'input':
        if (m.n > s.lastN) { s.lastN = m.n; this.sim?.setInput(s.slot, { dir: m.dir, toot: m.toot, mega: m.mega }) }
        break
      case 'ready': s.ready = m.on; this.sync(); break
      case 'kind': if (!this.playing) { s.kind = this.freeKind(m.kind, s); this.sync() } break
      case 'vote': this.sim?.voteRespawn(s.slot); break
      case 'emote': this.showEmote(s.slot, m.e); break
      case 'ping': this.send({ k: 'pong', at: m.at }, from); break
    }
  }

  private showEmote(slot: number, e: number): void {
    this.broadcast({ k: 'emote', slot, e })
    this.ev.emote(slot, e)
  }

  setReady(): void {}
  setKind(kind: number): void { this.seats[0].kind = this.freeKind(kind, this.seats[0]); this.sync() }
  setLevel(level: number): void { this.level = level; this.sync() }
  vote(): void { this.sim?.voteRespawn(0) }
  emote(e: number): void { this.showEmote(0, e) }

  start(): void {
    const seats = this.seats.filter((s) => s.online)
    for (const s of this.seats) s.inRound = s.online
    const beans = this.solo
      ? [{ slot: 0, kind: this.seats[0].kind }, { slot: 0, kind: (this.seats[0].kind + 1) % 4 }]
      : seats.map((s) => ({ slot: s.slot, kind: s.kind }))
    // One player always flies two beans, even in an online room.
    if (beans.length === 1) beans.push({ slot: 0, kind: (beans[0].kind + 1) % 4 })
    this.sim = new Sim(LEVELS[this.level], beans, seats.length === 1)
    this.prev = this.cur = this.sim.view()
    this.acc = this.snapAcc = 0
    this.playing = true
    this.paused = false
    this.round++
    this.broadcast({ k: 'start', level: this.level, round: this.round })
    this.ev.start(this.level)
  }

  setPaused(on: boolean): void {
    if (!this.playing || this.paused === on) return
    this.paused = on
    this.broadcast({ k: 'pause', on })
    this.ev.pause(on)
  }

  toLobby(): void {
    this.playing = false
    this.sim = null
    for (const s of this.seats) if (s.slot !== 0) s.ready = false
    this.sync()
  }

  frame(dt: number, inputs: BeanInput[]): View | null {
    for (const s of this.seats) s.budget = Math.min(120, s.budget + dt * 90)
    this.expire()
    const sim = this.sim
    if (!sim || !this.playing || !this.prev || !this.cur) return this.cur
    if (this.paused) return this.cur
    const mine = sim.beans.filter((b) => b.slot === 0)
    mine.forEach((b, i) => { b.input = inputs[Math.min(i, inputs.length - 1)] })

    this.acc += Math.min(dt, 0.1)
    while (this.acc >= CFG.step) {
      this.acc -= CFG.step
      sim.step()
      this.prev = this.cur
      this.cur = sim.view()
    }
    this.snapAcc += dt
    if (this.snapAcc >= 0.05 || sim.done) {
      this.snapAcc = 0
      this.broadcast({ k: 'snap', n: this.n++, r: this.round, v: packView(this.cur) })
    }
    if (sim.done) {
      this.playing = false
      const results: Results = {
        time: sim.t, falls: sim.falls, hits: sim.hits, stats: sim.stats(),
        peppers: this.cur.peppers.toString(2).replace(/0/g, '').length,
      }
      this.broadcast({ k: 'end', results })
      this.ev.end(results)
    }
    return lerpView(this.prev, this.cur, this.acc / CFG.step)
  }

  private expire(): void {
    const now = performance.now()
    const gone = this.seats.filter((s) => !s.online && now - s.lostAt > DROP_AFTER)
    if (!gone.length) return
    this.seats = this.seats.filter((s) => !gone.includes(s))
    if (this.sim) {
      const left = this.sim.beans.filter((b) => !gone.some((g) => g.slot === b.slot))
      if (left.length !== this.sim.beans.length && left.length) this.sim.setBeans(left)
    }
    this.sync()
  }

  leave(): void {
    this.broadcast({ k: 'bye' })
    // Give the goodbye a moment to go out before closing the channels.
    const net = this.net
    setTimeout(() => net?.leave(), 300)
  }
}
