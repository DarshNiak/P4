import { describe, expect, it } from 'vitest'
import { LEVELS, getLevel } from '../src/sim/levels'
import { fly } from './bot'

/** One test file per level, so the slow flights run in parallel. */
export function checkLevel(index: number, sizes = [1, 2, 3, 4]): void {
  const level = LEVELS[index] ?? getLevel(index)!
  describe(level.id, () => {
    for (const players of sizes) {
      it(`can be finished by ${players}`, () => {
        const { time, sim } = fly(level, players)
        console.log(level.id, players, 'time', time.toFixed(0), 'falls', sim.falls, 'hits', sim.hits, 'cp', sim.checkpoint, 'y', sim.view().y.toFixed(1))
        expect(time).toBeLessThan(300)
      })
    }
    it('has checkpoints and peppers', () => {
      expect(level.checkpoints.length).toBeGreaterThanOrEqual(2)
      expect(level.peppers.length).toBe(5)
    })
  })
}
