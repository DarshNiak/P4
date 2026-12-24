import type { BeanInput, View } from '../sim/sim'
import type { Player, Results } from './protocol'

export interface GameEvents {
  lobby(): void
  start(level: number): void
  pause(on: boolean): void
  end(r: Results): void
  emote(slot: number, e: number): void
  lost(why: 'host-left' | 'timeout' | 'blocked' | 'full' | 'version'): void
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
  setReady(on: boolean): void
  setKind(kind: number): void
  vote(): void
  emote(e: number): void
  frame(dt: number, inputs: BeanInput[]): View | null
  leave(): void
}
