import type { View } from './sim/sim'

/** Where the ghost thumb shows the move. */
export type Show = 'hold' | 'left' | 'right' | 'mega' | ''
interface Step { text: string; show: Show; done(v: View, p: Practice): boolean }

/**
 * Every test looks at something that stays true once it happens, so a player who
 * races ahead is never sent back to do a step again.
 */
export const STEPS: Step[] = [
  { text: 'Hold anywhere to toot. Up you go!', show: 'hold', done: (v, p) => v.y > 2.4 || p.top > 2.4 },
  { text: 'Tooting burns gas. Let go, land, and watch the rings fill up.', show: '', done: (_, p) => p.refilled || p.top > 7.9 },
  { text: 'Now hold and drag left. Land on the ledge.', show: 'left', done: (_, p) => p.top > 7.9 },
  { text: 'Rest until you’re full, then hold and drag right. Grab the pepper!', show: 'right', done: (v, p) => v.peppers > 0 || p.top > 14 },
  { text: 'Peppers fill your gas and add power. Fly up to the ladle.', show: 'hold', done: (v) => v.checkpoint >= 0 },
  { text: 'Ladles save your place. Now hold MEGA for a second and let go!', show: 'mega', done: (v) => v.beans.some((b) => b.burst > 0) },
  { text: 'What a blast. Fly to the top!', show: 'hold', done: (v) => v.done },
]
/** Long enough to read, even if the move was already done. */
const LEAST = 1.2

export class Practice {
  step = 0
  top = 0
  refilled = false
  private burnt = false
  private since = 0

  get now(): Step { return STEPS[this.step] }

  /** Returns true when a step has just been completed. */
  update(v: View): boolean {
    this.top = Math.max(this.top, v.y)
    const gas = Math.min(...v.beans.map((b) => b.gas))
    if (gas < 75) this.burnt = true
    else if (this.burnt && gas > 97) this.refilled = true
    if (this.step >= STEPS.length - 1 || v.t - this.since < LEAST || !this.now.done(v, this)) return false
    this.step++
    this.since = v.t
    return true
  }
}
