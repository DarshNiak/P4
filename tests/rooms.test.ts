import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Host } from '../src/net/host'
import { parseOpen } from '../src/net/protocol'
import { LEVELS, RIVER_BASE, getLevel, today } from '../src/sim/levels'
import { Device, Mesh, tick } from './mesh'

beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal('window', globalThis) })
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

/** Drops the pot on the finish line. */
function win(d: Device): void {
  const h = d.game as Host, l = getLevel(h.level)!
  const sim = (h as unknown as { runs: { sim: { pot: { setPosition(p: { x: number; y: number }): void } } }[] }).runs[0].sim
  const p = l.river ? l.river.samples[l.exit * 2 + 4] : { x: 5, y: l.exit + 1 }
  sim.pot.setPosition({ x: p.x, y: p.y })
}
async function room() {
  const mesh = new Mesh(), ds = [new Device(mesh, 'a', true), new Device(mesh, 'b'), new Device(mesh, 'c')]
  await tick(ds, 0.3)
  return { mesh, ds, host: ds[0].game as Host }
}

describe('opening levels in a room', () => {
  it('starts with only the first climb and river open', async () => {
    const { ds, host } = await room()
    for (const d of ds) expect(d.game.open).toEqual({ climb: 1, river: 1 })
    host.setLevel(1)
    expect(host.level).toBe(0)
    host.setMode('river')
    expect(host.level).toBe(RIVER_BASE)
    host.setLevel(RIVER_BASE + 1)
    expect(host.level).toBe(RIVER_BASE)
    host.setMode('climb')
    host.setLevel(today())
    expect(host.level).toBe(today())
  })
  it('opens the next level for everybody, once, and moves the lobby on to it', async () => {
    const { ds, host } = await room()
    host.setMode('river')
    host.start(); await tick(ds, 0.2); win(ds[0]); await tick(ds, 0.5)
    for (const d of ds) expect(d.game.open).toEqual({ climb: 1, river: 2 })
    expect(ds[1].ends[0].unlocked).toBe(RIVER_BASE + 1)
    host.start(); await tick(ds, 0.2); win(ds[0]); await tick(ds, 0.5)
    expect(ds[1].ends[1].unlocked).toBeUndefined()
    host.setLevel(RIVER_BASE + 1)
    host.start(); await tick(ds, 0.2); win(ds[0]); await tick(ds, 0.5)
    expect(ds[2].ends[2].unlocked).toBe(RIVER_BASE + 2)
    host.toLobby(); await tick(ds, 0.1)
    expect(ds.map((d) => d.game.level)).toEqual(Array(3).fill(RIVER_BASE + 2))
    host.setMode('climb'); host.setMode('race'); host.setMode('river')
    expect(host.level).toBe(RIVER_BASE + 2)
  })
  it('tells late joiners, and survives the host leaving', async () => {
    const { mesh, ds, host } = await room()
    host.start(); await tick(ds, 0.2); win(ds[0]); await tick(ds, 0.5)
    const late = new Device(mesh, 'd')
    await tick([...ds, late], 0.3)
    expect(late.game.open).toEqual({ climb: 2, river: 1 })
    mesh.drop('a'); await tick([ds[1], ds[2], late], 1)
    const next = ds[1].game as Host
    expect(next.isHost).toBe(true)
    expect(next.open).toEqual({ climb: 2, river: 1 })
    next.setLevel(1)
    expect(next.level).toBe(1)
  })
  it('stops at the last level, and leaves solo play open', async () => {
    const { ds, host } = await room()
    host.open = { climb: LEVELS.length, river: 1 }
    host.setLevel(LEVELS.length - 1)
    host.start(); await tick(ds, 0.2); win(ds[0]); await tick(ds, 0.5)
    expect(ds[1].ends[0].unlocked).toBeUndefined()
    const solo = new Host(null, { lobby() {}, end() {} } as never, 'x', 0, 0)
    solo.setLevel(RIVER_BASE + 7)
    expect(solo.level).toBe(RIVER_BASE + 7)
  })
  it('does not trust odd numbers from the network', () => {
    for (const v of [null, {}, { climb: -3, river: 'x' }, { climb: NaN, river: 0 }]) expect(parseOpen(v)).toEqual({ climb: 1, river: 1 })
  })
})
