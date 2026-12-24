import { vi } from 'vitest'
import { Client } from '../src/net/client'
import type { Game, GameEvents } from '../src/net/game'
import { Host } from '../src/net/host'
import type { Results } from '../src/net/protocol'
import type { Transport } from '../src/net/transport'

/** An in-memory mesh standing in for WebRTC. */
export class Mesh {
  peers = new Map<string, { msg: ((m: unknown, f: string) => void)[]; join: ((p: string) => void)[]; leave: ((p: string) => void)[] }>()
  open(self: string): Transport {
    const me = { msg: [], join: [], leave: [] } as ReturnType<Mesh['peers']['get']> & object
    const others = [...this.peers.keys()]
    this.peers.set(self, me)
    queueMicrotask(() => others.forEach((o) => { me.join.forEach((f) => f(o)); this.peers.get(o)?.join.forEach((f) => f(self)) }))
    return {
      self,
      send: (m, to) => { const copy = JSON.parse(JSON.stringify(m)); if (to && this.peers.has(self)) [...this.peers.get(to)?.msg ?? []].forEach((f) => f(copy, self)) },
      onMessage: (f) => { me.msg.push(f) }, onJoin: (f) => { me.join.push(f) }, onLeave: (f) => { me.leave.push(f) },
      onBlocked: () => {}, leave: () => this.drop(self),
    }
  }
  drop(id: string): void {
    if (this.peers.delete(id)) for (const p of this.peers.values()) [...p.leave].forEach((f) => f(id))
  }
}

export class Device {
  game!: Game
  log: string[] = []
  ends: Results[] = []
  constructor(mesh: Mesh, public id: string, host = false) {
    const net = mesh.open(id)
    const ev: GameEvents = {
      lobby: () => {}, start: () => { this.log.push('start') }, pause: () => {}, end: (r) => { this.ends.push(r) }, emote: () => {},
      handover: () => { this.log.push('handover') }, lost: (w) => { this.log.push(w) },
      promote: (h) => {
        this.log.push('promote')
        const g = new Host(net, ev, id, 0, 0, h)
        this.game = g
        if (h.view) g.resume(h.view)
      },
    }
    this.game = host ? new Host(net, ev, id, 0, 0) : new Client(net, ev, { pid: id, name: id, kind: 1, hat: 2 })
  }
}

export const UP = [{ dir: Math.PI / 2, toot: true, mega: false }]
export const tick = async (ds: Device[], secs: number) => {
  for (let i = 0; i < secs * 60; i++) {
    vi.advanceTimersByTime(1000 / 60)
    for (const d of ds) d.game.frame(1 / 60, UP)
  }
  await Promise.resolve()
}
