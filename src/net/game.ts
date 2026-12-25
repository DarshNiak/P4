import type { BeanInput, View } from '../sim/sim'
import type { Handoff, Mode, Open, Player, Results } from './protocol'

export interface GameEvents {
  lobby(): void
  start(level: number): void
  pause(on: boolean): void
  end(r: Results): void
  emote(slot: number, e: number): void
  /** The host vanished and this device is next in line. */
  promote(h: Handoff): void
  /** Someone else is taking over; hold on. */
  handover(): void
  lost(why: 'host-left' | 'replaced' | 'timeout' | 'blocked' | 'full' | 'version'): void
}

/** The screens talk to this and never need to know who is hosting. */
export interface Game {
  readonly isHost: boolean
  readonly mySlot: number
  readonly level: number
  readonly players: Player[]
  readonly playing: boolean
  readonly paused: boolean
  readonly ping: number
  readonly mode: Mode
  readonly score: number[]
  /** How many climbs and rivers this room has opened. */
  readonly open: Open
  /** Seconds left before a race begins. */
  readonly wait: number
  setTeam(team: number): void
  setReady(on: boolean): void
  setLook(kind: number, hat: number): void
  vote(): void
  emote(e: number): void
  frame(dt: number, inputs: BeanInput[]): View | null
  leave(): void
}
