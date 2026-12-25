import type { JsonValue } from '@trystero-p2p/core/types'
import type { BeanInput, Stats, View } from '../sim/sim'

export const VERSION = 7
export const HAT_COUNT = 9
export const MAX_PLAYERS = 4

export interface Player { slot: number; name: string; kind: number; hat: number; ready: boolean; online: boolean; host: boolean; peer: string; team: number }
export type Mode = 'climb' | 'river' | 'race'
export const TEAMS = ['Blueberry', 'Raspberry'] as const
/** Rounds needed to take the match. */
export const WIN_AT = 2

/** How many climbs and rivers a room has opened so far. Every room starts with one of each. */
export interface Open { climb: number; river: number }
export const parseOpen = (v: unknown): Open => {
  const o = v as Partial<Open> | null, n = (x: unknown) => Math.min(50, Math.max(1, Math.floor(Number(x)) || 1))
  return { climb: n(o?.climb), river: n(o?.river) }
}

/** What a guest needs to carry on as host. */
export interface Handoff { mySlot: number; players: Player[]; level: number; round: number; epoch: number; mode: Mode; score: number[]; open: Open; view: View | null }
export interface Results { time: number; falls: number; peppers: number; hits: number; stats: Stats[]; race?: { winner: number; score: number[]; over: boolean; forfeit: boolean }
  /** Rooms only: what is open now, and the level this finish has just unlocked. */
  open?: Open; unlocked?: number }

export type HostMsg =
  | { k: 'lobby'; players: Player[]; level: number; you: number; playing: boolean; epoch: number; mode: Mode; score: number[]; open: Open }
  | { k: 'start'; level: number; round: number; wait: number }
  | { k: 'snap'; n: number; r: number; v: number[]; g?: number[] }
  | { k: 'pause'; on: boolean }
  | { k: 'end'; results: Results }
  | { k: 'emote'; slot: number; e: number }
  | { k: 'no'; why: 'full' | 'version' }
  | { k: 'pong'; at: number }
  | { k: 'claim'; epoch: number }
  | { k: 'bye' }

export type ClientMsg =
  | { k: 'hello'; v: number; pid: string; name: string; kind: number; hat: number }
  | { k: 'input'; n: number; dir: number; toot: boolean; mega: boolean; run: boolean }
  | { k: 'ready'; on: boolean }
  | { k: 'look'; kind: number; hat: number }
  | { k: 'team'; team: number }
  | { k: 'vote' }
  | { k: 'emote'; e: number }
  | { k: 'ping'; at: number }

export const parseMode = (v: unknown): Mode => v === 'race' || v === 'river' ? v : 'climb'
export const toJson = (m: HostMsg | ClientMsg) => m as unknown as JsonValue

const num = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi
const int = (v: unknown, lo: number, hi: number): v is number => num(v, lo, hi) && Number.isInteger(v)

export function cleanName(v: unknown): string {
  return (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 12) : '') || 'Bean'
}

/** Anything a stranger could send us goes through here before the host acts on it. */
export function parseClient(raw: unknown): ClientMsg | null {
  if (typeof raw !== 'object' || raw === null) return null
  const m = raw as Record<string, unknown>
  switch (m.k) {
    case 'hello':
      return typeof m.pid === 'string' && m.pid.length <= 40 && num(m.v, 0, 1e6)
        ? { k: 'hello', v: m.v, pid: m.pid, name: cleanName(m.name), kind: int(m.kind, 0, 3) ? m.kind : 0, hat: int(m.hat, 0, HAT_COUNT - 1) ? m.hat : 0 } : null
    case 'input':
      return int(m.n, 0, 1e9) && num(m.dir, -7, 7) && typeof m.toot === 'boolean' && typeof m.mega === 'boolean'
        ? { k: 'input', n: m.n, dir: m.dir, toot: m.toot, mega: m.mega, run: m.run === true } : null
    case 'ready': return typeof m.on === 'boolean' ? { k: 'ready', on: m.on } : null
    case 'look': return int(m.kind, 0, 3) && int(m.hat, 0, HAT_COUNT - 1) ? { k: 'look', kind: m.kind, hat: m.hat } : null
    case 'emote': return int(m.e, 0, 3) ? { k: 'emote', e: m.e } : null
    case 'team': return int(m.team, 0, 1) ? { k: 'team', team: m.team } : null
    case 'vote': return { k: 'vote' }
    case 'ping': return num(m.at, 0, 1e15) ? { k: 'ping', at: m.at } : null
    default: return null
  }
}

const r = (v: number, p = 1000) => Math.round(v * p) / p

/** Snapshots are flat number arrays: small on the wire and cheap to check. */
export function packView(v: View): number[] {
  const out = [r(v.t), r(v.x), r(v.y), r(v.a), v.peppers, v.checkpoint, v.falls, r(v.boost, 10), v.votes, v.voters, v.hits, v.done ? 1 : 0, r(v.pop, 100)]
  for (const b of v.beans) out.push(b.slot, b.kind, Math.round(b.gas), r(b.dir, 100), b.toot ? 1 : 0, r(b.charge, 100), b.burst, r(b.at, 100))
  return out
}

export function unpackView(a: unknown): View | null {
  if (!Array.isArray(a) || a.length < 13 || a.length > 13 + 32 || (a.length - 13) % 8 || !a.every((n) => Number.isFinite(n))) return null
  const beans = []
  for (let i = 13; i < a.length; i += 8) {
    beans.push({
      slot: a[i], kind: a[i + 1] & 3, gas: a[i + 2], dir: a[i + 3], toot: a[i + 4] === 1, charge: a[i + 5], burst: a[i + 6], at: a[i + 7],
    })
  }
  return {
    t: a[0], x: a[1], y: a[2], a: a[3], peppers: a[4], checkpoint: a[5], falls: a[6], boost: a[7],
    votes: a[8], voters: a[9], hits: a[10], done: a[11] === 1, pop: a[12], beans,
  }
}

const mix = (a: number, b: number, k: number) => a + (b - a) * k

export function lerpView(a: View, b: View, k: number): View {
  // A jump this large is a respawn, not motion.
  if (Math.hypot(a.x - b.x, a.y - b.y) > 4 || a.pop && !b.pop) return b
  const rival = b.rival && (a.rival ? lerpView(a.rival, b.rival, k) : b.rival)
  // Beans on a raft run round it, so ease them along the shorter way.
  const beans = b.beans.map((q, i) => {
    const p = a.beans[i]
    if (!p || p.slot !== q.slot || p.at === q.at) return q
    return { ...q, at: p.at + Math.atan2(Math.sin(q.at - p.at), Math.cos(q.at - p.at)) * Math.min(1, k) }
  })
  return { ...b, beans, rival, t: mix(a.t, b.t, k), x: mix(a.x, b.x, k), y: mix(a.y, b.y, k), a: mix(a.a, b.a, k), pop: a.pop && b.pop ? mix(a.pop, b.pop, k) : b.pop }
}

/**
 * Plays snapshots back slightly in the past so uneven arrival never shows.
 * The delay widens on a jittery network and shrinks again when it calms down;
 * if data still runs late, the pot coasts briefly rather than freezing.
 */
export class SnapBuffer {
  static readonly COAST = 0.15
  delay: number
  private snaps: View[] = []
  private lastN = -1
  private offset: number | null = null
  constructor(private minDelay = 0.1, private maxDelay = 0.28) { this.delay = minDelay }

  push(n: number, v: View, now: number): void {
    if (n <= this.lastN) return
    this.lastN = n
    const off = now - v.t
    // Follow the fastest arrivals quickly and drift back slowly; jump after a pause.
    if (this.offset === null || Math.abs(off - this.offset) > 1) { this.offset = off; this.snaps = [] }
    else {
      const late = off - this.offset
      const want = Math.min(this.maxDelay, Math.max(this.minDelay, late + 0.06))
      this.delay += (want - this.delay) * (want > this.delay ? 0.25 : 0.01)
      this.offset += late * (late < 0 ? 0.3 : 0.005)
    }
    this.snaps.push(v)
    if (this.snaps.length > 30) this.snaps.shift()
  }

  latest(): View | null { return this.snaps[this.snaps.length - 1] ?? null }

  sample(now: number): View | null {
    if (!this.snaps.length || this.offset === null) return null
    const t = now - this.offset - this.delay
    for (let i = this.snaps.length - 1; i > 0; i--) {
      const a = this.snaps[i - 1], b = this.snaps[i]
      if (t >= b.t) {
        const span = b.t - a.t
        if (span <= 0 || b.done) return b
        return lerpView(a, b, 1 + Math.min(t - b.t, SnapBuffer.COAST) / span)
      }
      if (t >= a.t) return lerpView(a, b, (t - a.t) / Math.max(1e-6, b.t - a.t))
    }
    return this.snaps[0]
  }
}

export type { BeanInput }
