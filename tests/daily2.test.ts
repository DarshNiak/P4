import { expect, it } from 'vitest'
import { makeDaily } from '../src/sim/daily'
import { today } from '../src/sim/levels'
import { checkLevel } from './checkLevel'

// A spread of dates, each flown by one team size.
for (let i = 10; i < 20; i++) checkLevel(today(new Date(Date.UTC(2026, 11, 24 + i * 3))), [(i % 4) + 1])

it('gives everyone the same pot', () => expect(makeDaily(20261224)).toEqual(makeDaily(20261224)))
