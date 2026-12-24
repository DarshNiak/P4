import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Client } from '../src/net/client'
import type { Game, GameEvents } from '../src/net/game'
import { Host } from '../src/net/host'
import type { Handoff } from '../src/net/protocol'
import type { Transport } from '../src/net/transport'

/** An in-memory mesh standing in for WebRTC. */
class Mesh {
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

class Device {
  game!: Game
  log: string[] = []
  handoff?: Handoff
  constructor(mesh: Mesh, public id: string, host = false) {
    const net = mesh.open(id)
    const ev: GameEvents = {
      lobby: () => {}, start: () => { this.log.push('start') }, pause: () => {}, end: () => {}, emote: () => {},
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

const UP = [{ dir: Math.PI / 2, toot: true, mega: false }]
const tick = async (ds: Device[], secs: number) => {
  for (let i = 0; i < secs * 60; i++) {
    vi.advanceTimersByTime(1000 / 60)
    for (const d of ds) d.game.frame(1 / 60, UP)
  }
  await Promise.resolve()
}

describe('host takeover', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
    vi.stubGlobal('window', globalThis)
  })

  async function room() {
    const mesh = new Mesh()
    const a = new Device(mesh, 'a', true); await Promise.resolve()
    const b = new Device(mesh, 'b'); await Promise.resolve()
    const c = new Device(mesh, 'c'); await Promise.resolve()
    ;(a.game as Host).start()
    await tick([a, b, c], 1.2)
    return { mesh, a, b, c }
  }

  it('hands the climb to the next player and keeps going', async () => {
    const { mesh, a, b, c } = await room()
    expect(a.game.players.map((p) => p.hat)).toEqual([0, 2, 2])
    const before = b.game.frame(0, UP)!
    expect(before.y).toBeGreaterThan(2)
    mesh.drop('a')
    expect(b.log).toContain('promote')
    expect(c.log).toContain('handover')
    expect(c.game.isHost).toBe(false)
    await tick([b, c], 0.5)
    const [vb, vc] = [b.game.frame(0, UP)!, c.game.frame(0, UP)!]
    expect(vb.t).toBeGreaterThan(before.t)
    expect(Math.abs(vb.y - vc.y)).toBeLessThan(2)
    expect(c.game.players.find((p) => p.host)?.slot).toBe(1)
    // The missing bean goes after the grace period, and play continues for two.
    await tick([b, c], 21)
    expect(b.game.players.map((p) => p.slot)).toEqual([1, 2])
    expect(b.game.frame(0, UP)!.beans.map((x) => x.slot)).toEqual([1, 2])
  })

  it('survives the second host leaving too, and the last player flies two beans', async () => {
    const { mesh, b, c } = await room()
    mesh.drop('a'); await tick([b, c], 0.3)
    mesh.drop('b'); await tick([c], 21)
    expect(c.log).toContain('promote')
    expect(c.game.frame(0, UP)!.beans.map((x) => x.slot)).toEqual([2, 2])
  })

  it('tells an old host that comes back that it was replaced', async () => {
    const { mesh, a, b, c } = await room()
    mesh.drop('a'); await tick([b, c], 0.2)
    ;(a.game as unknown as { receive(m: unknown, f: string): void }).receive({ k: 'claim', epoch: 1 }, 'b')
    expect(a.log).toContain('replaced')
  })
})
