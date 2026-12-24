import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Host } from '../src/net/host'
import { Device, Mesh, UP, tick } from './mesh'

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
