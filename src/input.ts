import type { BeanInput } from './sim/sim'

const UP = Math.PI / 2
const DEAD = 14

interface Touch { id: number; x0: number; y0: number; x: number; y: number }

/**
 * Touch: hold anywhere to toot, drag to aim. One thumb drives every bean you own;
 * in solo, a second thumb splits control so each side drives its own bean.
 */
export class Input {
  enabled = false
  touches: Touch[] = []
  private mega = false
  private keys = new Set<string>()
  private lastDir = [UP, UP]

  constructor(private el: HTMLElement, megaBtn: HTMLElement, onEmote: (e: number) => void) {
    el.addEventListener('pointerdown', (e) => {
      if (!this.enabled || (e.pointerType === 'mouse' && e.button !== 0)) return
      this.touches.push({ id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY })
    })
    window.addEventListener('pointermove', (e) => {
      const t = this.touches.find((q) => q.id === e.pointerId)
      if (!t) return
      t.x = e.clientX
      t.y = e.clientY
      // Let the anchor trail the thumb so changing direction is always a short move.
      const d = Math.hypot(t.x - t.x0, t.y - t.y0)
      if (d > 60) { t.x0 += (t.x - t.x0) * (1 - 60 / d); t.y0 += (t.y - t.y0) * (1 - 60 / d) }
    })
    const up = (e: PointerEvent) => { this.touches = this.touches.filter((q) => q.id !== e.pointerId) }
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    megaBtn.addEventListener('pointerdown', (e) => { megaBtn.setPointerCapture(e.pointerId); this.mega = true })
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) megaBtn.addEventListener(n, () => { this.mega = false })
    window.addEventListener('keydown', (e) => {
      if (!this.enabled || e.target instanceof HTMLInputElement) return
      if (/^(Arrow|Space)/.test(e.code)) e.preventDefault()
      if (!e.repeat && /^Digit[1-4]$/.test(e.code)) onEmote(Number(e.code[5]) - 1)
      this.keys.add(e.code)
    })
    window.addEventListener('keyup', (e) => this.keys.delete(e.code))
    window.addEventListener('blur', () => this.reset())
  }

  reset(): void { this.touches = []; this.keys.clear(); this.mega = false }

  private aim(t: Touch): number {
    const dx = t.x - t.x0, dy = t.y0 - t.y
    return Math.hypot(dx, dy) < DEAD ? UP : Math.atan2(dy, dx)
  }

  /** One entry per bean the player may own: left, then right. */
  read(solo: boolean): BeanInput[] {
    if (!this.enabled) return [0, 1].map(() => ({ dir: UP, toot: false, mega: false }))
    const mega = this.mega || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')
    const k = (...c: string[]) => c.some((q) => this.keys.has(q)) ? 1 : 0
    const kx = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft')
    const ky = k('KeyW', 'ArrowUp', 'Space') - k('KeyS', 'ArrowDown')
    let per: (number | null)[]
    if (this.touches.length >= 2 && solo) {
      const r = this.el.getBoundingClientRect()
      const [a, b] = [...this.touches].sort((p, q) => p.x0 - q.x0)
      const mid = r.left + r.width / 2
      per = a.x0 < mid && b.x0 >= mid ? [this.aim(a), this.aim(b)] : [this.aim(a), this.aim(a)]
    } else if (this.touches.length) {
      const d = this.aim(this.touches[this.touches.length - 1])
      per = [d, d]
    } else if (kx || ky) {
      // Sideways keys lean the push; gravity still has to be beaten.
      const d = Math.atan2(ky || (kx ? 0.9 : 0), kx * 0.8)
      per = [d, d]
    } else per = [null, null]
    return per.map((d, i) => {
      if (d !== null) this.lastDir[i] = d
      else if (!mega) this.lastDir[i] = UP
      return { dir: this.lastDir[i], toot: d !== null, mega }
    })
  }
}
