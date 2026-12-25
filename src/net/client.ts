import { getLevel } from '../sim/levels'
import { type BeanInput, type View, idleInput } from '../sim/sim'
import type { Game, GameEvents } from './game'
import { HAT_COUNT, parseMode, parseOpen, type Open, type ClientMsg, type HostMsg, type Mode, type Player, SnapBuffer, VERSION, toJson, unpackView } from './protocol'
import type { Transport } from './transport'

const JOIN_TIMEOUT = 15_000
const TAKEOVER_TIMEOUT = 8_000

/** Sends input to the host and plays back what the host says happened. */
export class Client implements Game {
  readonly isHost = false
  mySlot = -1
  level = 0
  players: Player[] = []
  playing = false
  paused = false
  ping = 0
  mode: Mode = 'climb'
  score = [0, 0]
  open: Open = { climb: 1, river: 1 }
  wait = 0
  private host: string | null = null
  /** While a takeover is under way, the only device allowed to become our host. */
  private heir: string | null = null
  private epoch = 0
  private buffer = new SnapBuffer()
  private round = -1
  private n = 0
  private sinceSend = 0
  private last: BeanInput = idleInput()
  private timer: number
  private pinger: number
  private blocked = false
  private over = false

  constructor(private net: Transport, private ev: GameEvents, private me: { pid: string; name: string; kind: number; hat: number }) {
    net.onMessage((m, from) => this.receive(m as HostMsg, from))
    net.onJoin((peer) => this.hello(peer))
    net.onLeave((peer) => { this.gone(peer) })
    net.onBlocked(() => { this.blocked = true })
    this.timer = window.setTimeout(() => this.fail(this.blocked ? 'blocked' : 'timeout'), JOIN_TIMEOUT)
    this.pinger = window.setInterval(() => this.send({ k: 'ping', at: Math.round(performance.now()) }), 1000)
  }

  private hello(peer: string): void {
    // Only the host answers a hello; other guests ignore it.
    if (!this.host) this.net.send(toJson({ k: 'hello', v: VERSION, ...this.me }), peer)
  }

  private gone(peer: string): void {
    if (this.over || !this.host && !this.heir) return
    this.players = this.players.map((p) => p.peer === peer ? { ...p, online: false } : p)
    if (peer === this.host || peer === this.heir) this.takeover()
  }

  /** Every guest knows the same player list, so all agree on who is next without a vote. */
  private takeover(): void {
    clearTimeout(this.timer)
    this.host = null
    const next = this.players.find((p) => p.online && !p.host)
    if (!next) return this.fail('host-left')
    if (next.slot === this.mySlot) {
      const view = this.playing ? this.buffer.latest() : null
      this.stop()
      this.ev.promote({ mySlot: this.mySlot, players: this.players, level: this.level, round: this.round, epoch: this.epoch, mode: this.mode, score: this.score, open: this.open, view })
      return
    }
    this.heir = next.peer
    this.net.send(toJson({ k: 'hello', v: VERSION, ...this.me }), next.peer)
    this.timer = window.setTimeout(() => this.gone(this.heir!), TAKEOVER_TIMEOUT)
    this.ev.handover()
  }

  private send(m: ClientMsg): void { if (this.host) this.net.send(toJson(m), this.host) }

  private fail(why: Parameters<GameEvents['lost']>[0]): void {
    if (this.over) return
    this.leave()
    this.ev.lost(why)
  }

  private receive(m: HostMsg, from: string): void {
    if (this.over || typeof m !== 'object' || m === null) return
    const boss = this.host ?? this.heir
    if (boss && from !== boss) return
    if (m.k === 'no') return this.fail(m.why === 'full' ? 'full' : 'version')
    if (m.k === 'lobby') {
      if (!Array.isArray(m.players) || m.players.length > 4 || !getLevel(m.level)) return
      // A former host that wakes up late must not win back its guests.
      if (this.heir && !(m.epoch > this.epoch)) return
      this.host = from
      this.heir = null
      this.epoch = Number(m.epoch) || 0
      clearTimeout(this.timer)
      this.players = m.players.map((p) => ({ ...p, name: String(p.name).slice(0, 12), kind: Number(p.kind) & 3, hat: Math.min(HAT_COUNT - 1, Math.max(0, Math.floor(Number(p.hat)) || 0)), peer: String(p.peer), team: Number(p.team) & 1 }))
      this.mode = parseMode(m.mode)
      this.score = [0, 1].map((i) => Number(m.score?.[i]) || 0)
      this.open = parseOpen(m.open)
      this.level = m.level
      this.mySlot = m.you
      this.playing = m.playing
      this.ev.lobby()
      return
    }
    if (!this.host) return
    switch (m.k) {
      case 'start':
        if (!getLevel(m.level)) return
        this.level = m.level
        this.round = m.round
        this.wait = Math.min(5, Number(m.wait) || 0)
        this.buffer = new SnapBuffer()
        this.playing = true
        this.paused = false
        this.ev.start(m.level)
        break
      case 'snap': {
        const v = m.r === this.round ? unpackView(m.v) : null
        const rival = v && m.g ? unpackView(m.g) : null
        if (v && rival) v.rival = rival
        if (v) this.buffer.push(m.n, v, performance.now() / 1000)
        break
      }
      case 'pause': this.paused = !!m.on; this.ev.pause(this.paused); break
      case 'end':
        this.playing = false
        if (m.results.open) this.open = parseOpen(m.results.open)
        if (m.results.unlocked !== undefined && !getLevel(Number(m.results.unlocked))) delete m.results.unlocked
        if (m.results.race) this.score = m.results.race.score
        this.ev.end(m.results)
        break
      case 'emote': this.ev.emote(m.slot, m.e & 3); break
      case 'pong': this.ping = Math.round(performance.now() - m.at); break
      case 'bye': this.gone(from); break
    }
  }

  setReady(on: boolean): void { this.send({ k: 'ready', on }) }
  setLook(kind: number, hat: number): void { this.me.kind = kind; this.me.hat = hat; this.send({ k: 'look', kind, hat }) }
  setTeam(team: number): void { this.send({ k: 'team', team }) }
  vote(): void { this.send({ k: 'vote' }) }
  emote(e: number): void { this.send({ k: 'emote', e }) }

  frame(dt: number, inputs: BeanInput[]): View | null {
    const i = inputs[0]
    if (!this.paused) this.wait = Math.max(0, this.wait - dt)
    this.sinceSend += dt
    const pressed = i.toot !== this.last.toot || i.mega !== this.last.mega || i.run !== this.last.run
    if (this.playing && (pressed || this.sinceSend > 1 / 30)) {
      this.sinceSend = 0
      this.last = { ...i }
      this.send({ k: 'input', n: this.n++, dir: Math.round(i.dir * 100) / 100, toot: i.toot, mega: i.mega, run: !!i.run })
    }
    const v = this.buffer.sample(performance.now() / 1000)
    if (!v) return null
    if (this.wait > 0) return v
    // Show our own bean reacting at once instead of a round trip later.
    return {
      ...v,
      beans: v.beans.map((b) => b.slot === this.mySlot ? { ...b, dir: i.dir, toot: i.toot && b.gas > 1 && b.charge === 0 } : b),
    }
  }

  private stop(): void {
    this.over = true
    clearTimeout(this.timer)
    clearInterval(this.pinger)
  }

  leave(): void {
    this.stop()
    this.net.leave()
  }
}
