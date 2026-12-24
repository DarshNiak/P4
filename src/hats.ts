import type { Results } from './net/protocol'
import type { Level } from './sim/levels'

/** Index 0 is always "no hat". Order matters: the index is what travels over the network. */
export const HATS = [
  { name: 'No hat', how: '' },
  { name: 'Napkin crown', how: 'Finish any climb' },
  { name: 'Teacup', how: 'Finish with no big falls' },
  { name: 'Pepper top', how: 'Get all five peppers in one climb' },
  { name: 'Egg cosy', how: 'Finish The Fridge' },
  { name: 'Colander', how: 'Finish a Daily Pot' },
  { name: 'Weathercock', how: 'Finish Above the Roof' },
  { name: 'Golden Gherkin', how: 'Win a Pot Race match' },
  { name: 'Doughnut', how: 'Finish a River Run' },
] as const

export function earned(level: Level, r: Results, team = 0): number[] {
  if (r.race) return r.race.over && !r.race.forfeit && r.race.winner === team ? [7] : []
  const got = [1]
  if (r.falls === 0) got.push(2)
  if (r.peppers === level.peppers.length) got.push(3)
  if (level.river) got.push(8)
  if (level.id === 'fridge') got.push(4)
  if (level.id.startsWith('daily-')) got.push(5)
  if (level.id === 'roof') got.push(6)
  return got
}
