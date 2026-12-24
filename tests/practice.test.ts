import { expect, it } from 'vitest'
import { Practice, STEPS } from '../src/practice'
import { PRACTICE, getLevel } from '../src/sim/levels'
import { Sim } from '../src/sim/sim'
import { fly } from './bot'

const start = () => new Sim(getLevel(PRACTICE)!, [{ slot: 0, kind: 0 }, { slot: 0, kind: 1 }], true)

it('the practice flight can be finished', () => {
  expect(fly(getLevel(PRACTICE)!, 1).time).toBeLessThan(60)
})

it('teaches one thing at a time and waits for each', () => {
  const sim = start(), p = new Practice()
  const run = (secs: number, input = {}) => {
    for (let i = 0; i < secs * 60; i++) {
      sim.setInput(0, { dir: Math.PI / 2, toot: false, mega: false, ...input })
      sim.step()
      p.update(sim.view())
    }
  }
  run(5)
  expect(p.step).toBe(0)
  run(1.4, { toot: true })
  expect(p.step).toBe(1)
  run(5)
  expect(p.step).toBe(2)
  const go = (x: number, y: number) => { sim.pot.setPosition({ x, y }); run(1.5) }
  go(2.4, 8.4)
  expect(p.step).toBe(3)
  go(7.6, 10.4)
  expect(p.step).toBe(4)
  go(7.6, 15.4)
  expect(p.step).toBe(5)
  run(1.1, { mega: true })
  run(0.2)
  expect(p.step).toBe(STEPS.length - 1)
})

it('never blocks someone who flies straight past the lessons', () => {
  const sim = start(), p = new Practice()
  sim.pot.setPosition({ x: 7.6, y: 16 })
  for (let i = 0; i < 60 * 8; i++) { sim.step(); p.update(sim.view()) }
  expect(p.step).toBe(5)
})
