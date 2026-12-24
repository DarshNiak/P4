import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Host } from '../src/net/host'
import { RACE_BASE, getLevel } from '../src/sim/levels'
import { fly } from './bot'
import { Device, Mesh, UP, tick } from './mesh'

describe('race courses', () => {
  for (let i = 0; i < 24; i++) {
    it(`course ${i} can be finished`, () => {
      const level = getLevel(RACE_BASE + i * 7919)!
      expect(level.exit).toBeLessThan(60)
      expect(fly(level, (i % 3) + 1).time).toBeLessThan(200)
    })
  }
})

describe('Pot Race', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
    vi.stubGlobal('window', globalThis)
  })
  async function race(n: number) {
    const mesh = new Mesh(), ds: Device[] = []
    for (let i = 0; i < n; i++) { ds.push(new Device(mesh, 'abcd'[i], i === 0)); await Promise.resolve() }
    const host = ds[0].game as Host
    host.setMode('race')
    host.start()
    return { mesh, ds, host }
  }
  const lift = (h: Host, team: number, y: number) =>
    (h as unknown as { runs: { team: number; sim: { pot: { setPosition(p: object): void } } }[] }).runs.find((q) => q.team === team)!.sim.pot.setPosition({ x: 5, y })

  it('counts down, then shows each side its own pot and the rival', async () => {
    const { ds, host } = await race(4)
    expect(host.players.map((p) => p.team)).toEqual([0, 1, 0, 1])
    await tick(ds, 2.5)
    expect(ds.map((d) => Math.ceil(d.game.wait))).toEqual([1, 1, 1, 1])
    expect(ds[1].game.frame(0, UP)!.t).toBe(0)
    await tick(ds, 1.6)
    const [a, b] = [ds[0].game.frame(0, UP)!, ds[1].game.frame(0, UP)!]
    expect(a.t).toBeGreaterThan(0.8)
    expect(a.beans.map((x) => x.slot)).toEqual([0, 2])
    expect(a.rival!.beans.map((x) => x.slot)).toEqual([1, 3])
    expect(b.beans.map((x) => x.slot)).toEqual([1, 3])
    expect(b.rival!.beans.map((x) => x.slot)).toEqual([0, 2])
    // The guest must not still be lagging because of the countdown.
    expect(a.t - b.t).toBeLessThan(0.3)
  })

  it('plays best of three on a fresh course each round, then starts over', async () => {
    const { ds, host } = await race(2)
    const levels = [host.level]
    for (const winner of [1, 0, 1]) {
      await tick(ds, 3.2)
      lift(host, winner, getLevel(host.level)!.exit + 1)
      await tick(ds, 0.1)
      expect(host.playing).toBe(false)
      expect(ds[1].ends.at(-1)!.race!.winner).toBe(winner)
      if (ds[1].ends.length < 3) { host.start(); levels.push(host.level) }
    }
    expect(new Set(levels).size).toBe(3)
    expect(ds[1].ends.map((e) => e.race!.over)).toEqual([false, false, true])
    expect(ds[1].game.score).toEqual([1, 2])
    host.start()
    expect(host.score).toEqual([0, 0])
  })

  it('will not start with an empty side', async () => {
    const { host } = await race(2)
    host.toLobby()
    host.setTeam(1)
    expect(host.canStart).toBe(false)
    host.start()
    expect(host.playing).toBe(false)
  })

  it('gives the win to whoever stays when a side leaves for good', async () => {
    const { mesh, ds } = await race(2)
    await tick(ds, 4)
    mesh.drop('b')
    await tick([ds[0]], 21)
    expect(ds[0].ends.at(-1)!.race).toMatchObject({ winner: 0, over: true, forfeit: true })
  })

  it('carries on racing when the host leaves', async () => {
    const { mesh, ds } = await race(4)
    await tick(ds, 4.5)
    mesh.drop('a')
    const rest = ds.slice(1)
    await tick(rest, 1)
    expect(ds[1].log).toContain('promote')
    const c = ds[2].game.frame(0, UP)!
    expect(c.beans.map((x) => x.slot)).toEqual([0, 2])
    expect(c.rival!.beans.map((x) => x.slot)).toEqual([1, 3])
    expect(c.t).toBeGreaterThan(1.5)
    expect(ds[1].game.mode).toBe('race')
  })
})
