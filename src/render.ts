import { CFG } from './sim/config'
import { type Block, type Level, critterPose, moverPose, zoneOn, zonePhase } from './sim/levels'
import { drawRiver } from './river2d'
import { BEAN_R, POT_SHAPE, SEATS, type View } from './sim/sim'

export const BEANS = [
  { name: 'Pinto', body: '#d98b5f', dark: '#8f4a2e', puff: '#f2b98f' },
  { name: 'Lima', body: '#a9c46c', dark: '#5d7a2f', puff: '#d3e6a0' },
  { name: 'Kidney', body: '#c2474f', dark: '#761f2c', puff: '#f09a9c' },
  { name: 'Fava', body: '#6f9fb5', dark: '#33586b', puff: '#b4d9e6' },
]
const CREAM = '#fff4dc'
const INK = '#3b2a26'
export const THEMES = {
  sink: { back: '#3f6b70', shape: '#4b7b80', deep: '#345b60', solid: '#c98a4b', edge: '#8a5628' },
  drawer: { back: '#8a5a3c', shape: '#99684a', deep: '#774a30', solid: '#c9ced6', edge: '#7d8594' },
  stove: { back: '#5b3a52', shape: '#6b4760', deep: '#4a2d43', solid: '#4a4f5c', edge: '#262a35' },
  fridge: { back: '#9cc7d4', shape: '#b2d7e1', deep: '#86b4c3', solid: '#e8f6fb', edge: '#6fa9c4' },
  chimney: { back: '#6d3a31', shape: '#7e463a', deep: '#582c26', solid: '#9b8f86', edge: '#5b514c' },
  roof: { back: '#e79a6b', shape: '#f0b184', deep: '#d98459', solid: '#fdf1e4', edge: '#c9a9b4' },
}
export interface Person { name: string; hat: number; team: number }
export type Quality = 'auto' | 'high' | 'medium' | 'low'

/** What the game needs from any renderer. The 3D one is the real thing; the flat one below is a safety net. */
export interface GameRenderer {
  reduced: boolean
  onPop: (n: number) => void
  setQuality(q: Quality): void
  begin(level: Level): void
  bump(amount: number): void
  land(power: number): void
  emote(slot: number, e: number): void
  burst(v: View, i: number, dir: number, count: number): void
  draw(level: Level, v: View, dt: number, mySlot: number, people: Map<number, Person>, title?: boolean): void
}
export const EMOTES = ['GO!', '← LEFT', 'RIGHT →', 'OOPS!']

interface Puff { x: number; y: number; vx: number; vy: number; r: number; life: number; max: number; c: string }
type Ctx = CanvasRenderingContext2D

function blob(c: Ctx, kind: number, r: number): void {
  c.beginPath()
  if (kind === 0) c.ellipse(0, 0, r * 1.02, r, 0, 0, 7)
  else if (kind === 1) c.ellipse(0, 0, r * 1.25, r * 0.8, 0, 0, 7)
  else if (kind === 2) {
    c.moveTo(-r * 0.2, -r)
    c.bezierCurveTo(r * 1.5, -r * 1.1, r * 1.5, r * 1.1, -r * 0.2, r)
    c.bezierCurveTo(-r * 1.1, r * 0.95, -r * 0.9, r * 0.25, -r * 0.45, 0)
    c.bezierCurveTo(-r * 0.9, -r * 0.25, -r * 1.1, -r * 0.95, -r * 0.2, -r)
  } else c.ellipse(0, -r * 0.12, r * 0.8, r * 1.25, 0, 0, 7)
}

/** Draws one bean at the origin. Shared by the game and the bean picker. */
export function drawBean(c: Ctx, kind: number, r: number, o: { gas?: number; toot?: boolean; charge?: number; lookX?: number; lookY?: number; blink?: boolean } = {}): void {
  const b = BEANS[kind]
  const { gas = 100, toot = false, charge = 0, lookX = 0, lookY = 0, blink = false } = o
  c.save()
  const swell = 1 + charge * 0.35
  c.scale(swell * (toot ? 1.08 : 1), swell * (toot ? 0.92 : 1))
  c.lineJoin = 'round'
  blob(c, kind, r)
  c.lineWidth = r * 0.36
  c.strokeStyle = CREAM
  c.stroke()
  c.fillStyle = charge > 0.9 ? '#ef6a4c' : b.body
  c.fill()
  c.save()
  c.clip()
  c.fillStyle = b.dark
  c.globalAlpha = 0.25
  c.fillRect(-r * 2, r * 0.35, r * 4, r * 2)
  c.restore()
  // Face: panicky when gas is low.
  const worry = gas < 25
  const ox = kind === 2 ? r * 0.3 : 0
  for (const s of [-1, 1]) {
    const ex = ox + s * r * 0.34, ey = -r * 0.18
    c.fillStyle = '#fff'
    c.beginPath()
    c.ellipse(ex, ey, r * 0.25, blink ? r * 0.04 : r * (worry ? 0.34 : 0.28), 0, 0, 7)
    c.fill()
    if (!blink) {
      c.fillStyle = INK
      c.beginPath()
      c.arc(ex + lookX * r * 0.1, ey + lookY * r * 0.1, r * (worry ? 0.09 : 0.13), 0, 7)
      c.fill()
    }
  }
  c.strokeStyle = c.fillStyle = INK
  c.lineWidth = r * 0.1
  c.lineCap = 'round'
  c.beginPath()
  if (toot || charge > 0) { c.ellipse(ox, r * 0.32, r * 0.13, r * 0.16, 0, 0, 7); c.fill() }
  else if (worry) { c.arc(ox, r * 0.5, r * 0.18, Math.PI * 1.15, Math.PI * 1.85); c.stroke() }
  else { c.arc(ox, r * 0.2, r * 0.22, 0.3, Math.PI - 0.3); c.stroke() }
  c.restore()
}

/** Hats sit on the crown of the bean; r is the bean radius, up is negative. */
export function drawHat(c: Ctx, hat: number, kind: number, r: number): void {
  if (!hat) return
  c.save()
  c.translate(kind === 2 ? r * 0.2 : 0, -r * [0.85, 0.66, 0.85, 1.2][kind])
  c.scale(r, r)
  c.lineJoin = c.lineCap = 'round'
  const shape = (fill: string, path: () => void) => {
    c.beginPath(); path()
    c.lineWidth = 0.26; c.strokeStyle = CREAM; c.stroke()
    c.fillStyle = fill; c.fill()
  }
  if (hat === 1) shape('#f6b13d', () => { c.moveTo(-0.55, 0.1); c.lineTo(-0.7, -0.6); c.lineTo(-0.28, -0.25); c.lineTo(0, -0.75); c.lineTo(0.28, -0.25); c.lineTo(0.7, -0.6); c.lineTo(0.55, 0.1); c.closePath() })
  else if (hat === 2) {
    c.beginPath(); c.arc(0.62, -0.3, 0.2, 0, 7); c.lineWidth = 0.14; c.strokeStyle = '#4f86a8'; c.stroke()
    shape('#8ec3dc', () => { c.moveTo(-0.4, -0.65); c.lineTo(0.4, -0.65); c.quadraticCurveTo(0.62, -0.1, 0.62, 0.1); c.lineTo(-0.62, 0.1); c.quadraticCurveTo(-0.62, -0.1, -0.4, -0.65) })
  } else if (hat === 3) {
    shape('#e2382f', () => { c.moveTo(-0.5, 0.1); c.quadraticCurveTo(-0.5, -0.75, 0.45, -1.05); c.quadraticCurveTo(0.2, -0.6, 0.5, 0.1); c.closePath() })
    c.strokeStyle = '#4f8a3a'; c.lineWidth = 0.2; c.beginPath(); c.moveTo(-0.5, 0.08); c.lineTo(0.5, 0.08); c.stroke()
  } else if (hat === 4) {
    shape('#c96a9b', () => { c.moveTo(-0.65, 0.15); c.bezierCurveTo(-0.7, -1, 0.7, -1, 0.65, 0.15); c.closePath() })
    c.fillStyle = CREAM; c.fillRect(-0.6, -0.15, 1.2, 0.14)
    c.beginPath(); c.arc(0, -0.78, 0.2, 0, 7); c.fill()
  } else if (hat === 5) {
    shape('#aab3c2', () => { c.arc(0, 0, 0.72, Math.PI, 0); c.closePath() })
    c.fillStyle = '#5c6575'
    for (const [x, y] of [[-0.35, -0.2], [0, -0.2], [0.35, -0.2], [-0.18, -0.45], [0.18, -0.45]]) { c.beginPath(); c.arc(x, y, 0.07, 0, 7); c.fill() }
  } else if (hat === 7) {
    shape('#7a4a3a', () => c.rect(-0.35, -0.1, 0.7, 0.18))
    shape('#f6b13d', () => c.ellipse(0, -0.7, 0.27, 0.55, 0.15, 0, 7))
    c.fillStyle = '#c98a1f'
    for (const [x, y] of [[-0.08, -1], [0.12, -0.8], [-0.1, -0.6], [0.08, -0.4]]) { c.beginPath(); c.arc(x, y, 0.05, 0, 7); c.fill() }
  } else if (hat === 8) {
    shape('#ff8fb4', () => c.ellipse(0, -0.15, 0.62, 0.3, 0, 0, 7))
    c.fillStyle = '#8f4a2e'; c.beginPath(); c.ellipse(0, -0.2, 0.2, 0.08, 0, 0, 7); c.fill()
  } else {
    c.strokeStyle = INK; c.lineWidth = 0.12
    c.beginPath(); c.moveTo(0, 0.1); c.lineTo(0, -0.5); c.moveTo(-0.6, -0.25); c.lineTo(0.6, -0.25); c.stroke()
    shape('#d98324', () => { c.moveTo(-0.65, -0.95); c.lineTo(-0.2, -0.65); c.lineTo(0.2, -1.05); c.lineTo(0.62, -0.8); c.lineTo(0.3, -0.72); c.quadraticCurveTo(0.1, -0.4, -0.3, -0.48); c.closePath() })
  }
  c.restore()
}

/** Flat fallback for devices without WebGL 2. */
export class Renderer implements GameRenderer {
  reduced = false
  onPop = () => {}
  setQuality(): void {}
  land(): void {}
  private c: Ctx
  private puffs: Puff[] = []
  private camY = 6
  private shake = 0
  private w = 0
  private h = 0
  private scale = 1
  private emotes: { slot: number; e: number; until: number }[] = []
  private clock = 0
  private snapCam = true

  constructor(private canvas: HTMLCanvasElement) {
    this.c = canvas.getContext('2d', { alpha: false })!
    new ResizeObserver(() => this.resize()).observe(canvas)
    this.resize()
  }

  private resize(): void {
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    this.w = this.canvas.clientWidth
    this.h = this.canvas.clientHeight
    this.canvas.width = Math.round(this.w * dpr)
    this.canvas.height = Math.round(this.h * dpr)
    this.scale = this.canvas.width / CFG.worldWidth
  }

  begin(level: Level): void { this.puffs = []; this.emotes = []; this.camY = level.start[1] + 4; this.snapCam = true; this.shake = 0 }
  bump(amount: number): void { if (!this.reduced) this.shake = Math.min(1, this.shake + amount) }
  emote(slot: number, e: number): void {
    this.emotes = this.emotes.filter((q) => q.slot !== slot)
    this.emotes.push({ slot, e, until: this.clock + 1.8 })
  }

  private seat(v: View, i: number): [number, number] {
    const [sx, sy] = SEATS[v.beans.length][i]
    const ca = Math.cos(v.a), sa = Math.sin(v.a)
    return [v.x + sx * ca - sy * sa, v.y + sx * sa + sy * ca]
  }

  burst(v: View, i: number, dir: number, count: number): void {
    const b = v.beans[i]
    const [x, y] = this.seat(v, i)
    for (let k = 0; k < count && this.puffs.length < 160; k++) {
      const a = dir + Math.PI + (Math.random() - 0.5) * 0.7
      const sp = 3 + Math.random() * 5
      const max = 0.45 + Math.random() * 0.4
      this.puffs.push({
        x: x + Math.cos(a) * BEAN_R, y: y + Math.sin(a) * BEAN_R, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        r: 0.1 + Math.random() * 0.12, life: max, max, c: BEANS[b.kind].puff,
      })
    }
  }

  draw(level: Level, v: View, dt: number, mySlot: number, people: Map<number, Person>, title = false): void {
    this.clock += dt
    if (level.river) {
      this.emotes = this.emotes.filter((e) => e.until > this.clock)
      return drawRiver(this.c, level, v, this.clock, mySlot, people, this.emotes)
    }
    const c = this.c, S = this.scale
    const viewH = this.canvas.height / S
    // The pot rides at 60% down the screen: more view of what is coming, clear of thumbs.
    const target = title ? v.y - viewH * 0.36 : Math.max(viewH * 0.36, v.y + viewH * 0.1)
    this.camY += (target - this.camY) * (this.snapCam || Math.abs(target - this.camY) > 25 ? 1 : 1 - Math.exp(-dt * 7))
    this.snapCam = false
    this.shake = Math.max(0, this.shake - dt * 2.5)
    const jx = (Math.random() - 0.5) * this.shake * 0.35, jy = (Math.random() - 0.5) * this.shake * 0.35

    v.beans.forEach((b, i) => { if (b.toot && Math.random() < dt * 45) this.burst(v, i, b.dir, 1) })

    this.backdrop(level, viewH)
    c.save()
    c.setTransform(S, 0, 0, -S, jx * S, this.canvas.height / 2 + (this.camY + jy) * S)
    const lo = this.camY - viewH / 2 - 3, hi = this.camY + viewH / 2 + 3
    const seen = (y: number, r = 0) => y + r > lo && y - r < hi

    this.exit(level)
    for (const s of level.steam) if (seen(s.y, s.h)) this.steam(s, v.t)
    for (const f of level.flames) if (seen(f.y, f.h)) this.flame(f, v.t)
    for (const b of level.blocks) if (seen(b.y, b.h + b.w * 0.3)) this.block(b, b.x, b.y, b.a ?? 0, level.theme, false)
    for (const m of level.movers) {
      if (!seen(m.y, m.w * 1.5)) continue
      const p = moverPose(m, v.t)
      this.block(m, p.x, p.y, p.a, level.theme, true)
    }
    for (const q of level.critters ?? []) if (seen(q.y, Math.abs(q.dy ?? 0) + 1)) this.critter(q, v.t)
    c.fillStyle = THEMES[level.theme].edge
    c.fillRect(-1, -3, 12, 3)
    c.fillStyle = CREAM
    c.fillRect(-1, -0.12, 12, 0.12)
    level.checkpoints.forEach(([x, y], i) => { if (seen(y)) this.ladle(x, y, v.checkpoint >= i) })
    level.peppers.forEach(([x, y], i) => { if (!(v.peppers & (1 << i)) && seen(y)) this.pepper(x, y, i) })

    for (const p of this.puffs) {
      p.life -= dt
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.vx *= 1 - 3 * dt
      p.vy *= 1 - 3 * dt
      const k = Math.max(0, p.life / p.max)
      c.globalAlpha = k * 0.85
      c.fillStyle = p.c
      c.beginPath()
      c.arc(p.x, p.y, p.r * (2.6 - k * 1.6), 0, 7)
      c.fill()
    }
    c.globalAlpha = 1
    this.puffs = this.puffs.filter((p) => p.life > 0)

    if (v.rival) {
      const q = v.rival
      c.globalAlpha = 0.4
      this.pot(q, people.get(q.beans[0]?.slot)?.team ?? 1)
      q.beans.forEach((b, i) => {
        const [x, y] = this.seat(q, i)
        c.save()
        c.translate(x, y)
        c.rotate(q.a)
        c.scale(1, -1)
        drawBean(c, b.kind, BEAN_R, b)
        c.restore()
      })
      c.globalAlpha = 1
    }
    this.pot(v, people.get(mySlot)?.team ?? 0)
    v.beans.forEach((b, i) => {
      const [x, y] = this.seat(v, i)
      c.save()
      c.translate(x, y)
      c.rotate(v.a)
      c.scale(1, -1)
      drawBean(c, b.kind, BEAN_R, {
        ...b, lookX: Math.cos(b.dir + -v.a), lookY: -Math.sin(b.dir - v.a), blink: (this.clock + b.kind * 0.7) % 3.4 < 0.12,
      })
      drawHat(c, people.get(b.slot)?.hat ?? 0, b.kind, BEAN_R)
      c.restore()
      this.gauge(x, y, b.gas, b.slot === mySlot)
    })
    this.labels(v, mySlot, people)
    c.restore()
  }

  private backdrop(level: Level, viewH: number): void {
    const c = this.c, S = this.scale, th = THEMES[level.theme]
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.fillStyle = th.back
    c.fillRect(0, 0, this.canvas.width, this.canvas.height)
    // Far layer scrolls at a third of the speed.
    const y0 = this.camY * 0.35
    c.setTransform(S, 0, 0, -S, 0, this.canvas.height / 2 + y0 * S)
    const first = Math.floor((y0 - viewH / 2) / 6) - 1, last = Math.ceil((y0 + viewH / 2) / 6) + 1
    for (let i = first; i <= last; i++) {
      const y = i * 6, odd = i & 1
      if (level.theme === 'sink') {
        c.strokeStyle = th.shape
        c.lineWidth = 1.1
        c.beginPath()
        c.moveTo(odd ? 1.5 : 8, y)
        c.lineTo(odd ? 1.5 : 8, y + 4)
        c.quadraticCurveTo(odd ? 1.5 : 8, y + 6, 5, y + 6)
        c.lineTo(odd ? 8 : 1.5, y + 6)
        c.stroke()
        c.fillStyle = th.deep
        c.beginPath()
        c.arc(odd ? 7.5 : 2.5, y + 2, 0.5, 0, 7)
        c.fill()
      } else if (level.theme === 'drawer') {
        c.fillStyle = odd ? th.shape : th.deep
        c.fillRect(0, y, 10, 5.8)
        c.strokeStyle = odd ? th.deep : th.shape
        c.lineWidth = 0.12
        for (let k = 0; k < 3; k++) {
          c.beginPath()
          c.ellipse(odd ? 3 : 7, y + 3, 1 + k * 0.8, 0.4 + k * 0.45, 0, 0, 7)
          c.stroke()
        }
      } else if (level.theme === 'fridge') {
        c.strokeStyle = th.shape
        c.lineWidth = 0.18
        for (let k = 0; k < 6; k++) { c.beginPath(); c.moveTo(0, y + k); c.lineTo(10, y + k); c.stroke() }
        c.fillStyle = th.deep
        c.beginPath()
        if (odd) c.roundRect(1.2, y + 0.2, 1.8, 3.4, 0.5)
        else { c.ellipse(7.4, y + 1.1, 1.7, 0.9, 0, 0, 7) }
        c.fill()
      } else if (level.theme === 'chimney') {
        for (let row = 0; row < 6; row++) for (let k = -1; k < 5; k++) {
          c.fillStyle = (k * 3 + row * 5 + i) % 4 ? th.shape : th.deep
          c.fillRect(k * 2.5 + (row & 1 ? 1.25 : 0), y + row, 2.36, 0.86)
        }
      } else if (level.theme === 'roof') {
        c.fillStyle = odd ? th.shape : th.deep
        const cx = odd ? 2.5 : 7.5
        c.beginPath()
        c.arc(cx - 1.4, y + 2, 0.8, 0, 7); c.arc(cx, y + 2.4, 1.25, 0, 7); c.arc(cx + 1.5, y + 2, 0.7, 0, 7)
        c.fill()
        c.fillRect(cx - 1.4, y + 1.2, 2.9, 1)
      } else {
        for (let k = 0; k < 4; k++) {
          c.fillStyle = (k + i) & 1 ? th.shape : th.deep
          c.fillRect(k * 2.6 + (odd ? -1.2 : 0), y, 2.4, 2.8)
          c.fillRect(k * 2.6 + (odd ? 0 : -1.2), y + 3, 2.4, 2.8)
        }
      }
    }
  }

  private block(b: Block, x: number, y: number, a: number, theme: Level['theme'], moving: boolean): void {
    const c = this.c, th = THEMES[theme]
    c.save()
    c.translate(x, y)
    c.rotate(a)
    const r = Math.min(0.28, b.h / 2, b.w / 2)
    c.beginPath()
    c.roundRect(-b.w / 2, -b.h / 2, b.w, b.h, r)
    c.lineWidth = 0.22
    c.strokeStyle = CREAM
    c.stroke()
    c.fillStyle = moving ? '#e0a63a' : th.solid
    c.fill()
    c.save()
    c.clip()
    c.fillStyle = th.edge
    c.globalAlpha = 0.45
    c.fillRect(-b.w / 2, -b.h / 2, b.w, b.h * 0.35)
    if (moving) {
      c.globalAlpha = 0.35
      for (let k = -b.w; k < b.w; k += 0.9) {
        c.beginPath()
        c.moveTo(k, -b.h / 2); c.lineTo(k + 0.4, -b.h / 2); c.lineTo(k + 0.4 + b.h, b.h / 2); c.lineTo(k + b.h, b.h / 2)
        c.fill()
      }
    }
    c.restore()
    if (b.spin) {
      c.fillStyle = INK
      c.beginPath()
      c.arc(0, 0, 0.16, 0, 7)
      c.fill()
    }
    c.restore()
  }

  private flame(f: Level['flames'][number], t: number): void {
    const c = this.c
    const ph = zonePhase(f, t)
    const on = zoneOn(f, t), warn = ph > 0.8
    c.fillStyle = INK
    c.beginPath()
    c.roundRect(f.x - f.w / 2 - 0.15, f.y, f.w + 0.3, 0.2, 0.1)
    c.fill()
    if (!on && !warn) return
    const h = on ? f.h : 0.5 + Math.random() * 0.25
    for (const [col, k] of [['#ef6a4c', 1], ['#f6b13d', 0.7], ['#fff0a8', 0.38]] as const) {
      c.fillStyle = col
      c.beginPath()
      c.moveTo(f.x - (f.w / 2) * k, f.y + 0.2)
      const wob = Math.sin(t * 17 + k * 4) * 0.18
      c.quadraticCurveTo(f.x - f.w * 0.6 * k, f.y + h * 0.5 * k, f.x + wob, f.y + h * k)
      c.quadraticCurveTo(f.x + f.w * 0.6 * k, f.y + h * 0.5 * k, f.x + (f.w / 2) * k, f.y + 0.2)
      c.fill()
    }
  }

  private steam(s: Level['steam'][number], t: number): void {
    const c = this.c, on = zoneOn(s, t)
    c.fillStyle = CREAM
    if (s.fx) {
      // Wind: streaks that run the way it pushes.
      const way = Math.sign(s.fx)
      c.strokeStyle = CREAM
      c.lineWidth = 0.12
      c.lineCap = 'round'
      for (let i = 0; i < 8; i++) {
        const k = (t * (on ? 0.9 : 0.12) + i * 0.37) % 1
        const x = s.x + way * (k - 0.5) * s.w, y = s.y + ((i + 0.5) / 8) * s.h
        c.globalAlpha = (on ? 0.6 : 0.12) * Math.sin(k * Math.PI)
        c.beginPath()
        c.moveTo(x - way * (on ? 1.3 : 0.5), y)
        c.quadraticCurveTo(x - way * 0.4, y + 0.25, x, y)
        c.stroke()
      }
      c.globalAlpha = 1
      return
    }
    for (let i = 0; i < 9; i++) {
      const age = (t * (on ? 0.7 : 0.15) + i / 9) % 1
      const k = s.fy < 0 ? 1 - age : age
      c.globalAlpha = (on ? 0.32 : 0.07) * (1 - age)
      c.beginPath()
      c.arc(s.x + Math.sin(i * 2.4 + t) * s.w * 0.3, s.y + k * s.h, 0.35 + k * 0.7, 0, 7)
      c.fill()
    }
    c.globalAlpha = 1
  }

  private critter(q: NonNullable<Level['critters']>[number], t: number): void {
    const c = this.c, p = critterPose(q, t)
    c.save()
    c.translate(p.x, p.y)
    c.lineJoin = 'round'
    c.lineWidth = 0.2
    c.strokeStyle = CREAM
    if (q.kind === 'soot') {
      c.rotate(t * 2)
      c.beginPath()
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2, r = q.r * (i & 1 ? 0.9 : 1.2)
        c.lineTo(Math.cos(a) * r, Math.sin(a) * r)
      }
      c.closePath()
      c.stroke()
      c.fillStyle = '#2d2628'
      c.fill()
    } else {
      c.scale(p.vx < 0 ? -1 : 1, 1)
      const flap = Math.sin(t * 9) * 0.45
      c.beginPath()
      c.ellipse(0, 0, 0.5, 0.33, 0.15, 0, 7)
      c.moveTo(-0.4, 0); c.lineTo(-0.85, 0.2); c.lineTo(-0.8, -0.12); c.closePath()
      c.stroke()
      c.fillStyle = '#4d6f8f'
      c.fill()
      c.fillStyle = '#34506b'
      c.beginPath()
      c.moveTo(-0.25, 0.05); c.lineTo(0.2, 0.05); c.lineTo(-0.15, 0.1 + flap)
      c.fill()
      c.fillStyle = '#f6b13d'
      c.beginPath()
      c.moveTo(0.46, 0.14); c.lineTo(0.8, 0.02); c.lineTo(0.44, -0.08)
      c.fill()
      c.fillStyle = '#fff'
      c.beginPath(); c.arc(0.25, 0.13, 0.11, 0, 7); c.fill()
      c.fillStyle = INK
      c.beginPath(); c.arc(0.28, 0.13, 0.055, 0, 7); c.fill()
    }
    c.restore()
  }

  private ladle(x: number, y: number, lit: boolean): void {
    const c = this.c
    c.save()
    c.translate(x, y)
    if (!this.reduced && lit) c.rotate(Math.sin(this.clock * 2) * 0.06)
    c.lineCap = 'round'
    for (const [w, col] of [[0.42, CREAM], [0.2, lit ? '#f6b13d' : '#7d8594']] as const) {
      c.strokeStyle = col
      c.lineWidth = w
      c.beginPath()
      c.moveTo(0.3, 1.3)
      c.lineTo(0.3, -0.3)
      c.stroke()
      c.beginPath()
      c.arc(-0.1, -0.3, 0.4, Math.PI, 0)
      c.fillStyle = col
      c.fill()
      c.stroke()
    }
    c.restore()
  }

  private pepper(x: number, y: number, i: number): void {
    const c = this.c
    c.save()
    c.translate(x, y + (this.reduced ? 0 : Math.sin(this.clock * 3 + i) * 0.12))
    c.rotate(0.4)
    c.beginPath()
    c.moveTo(-0.28, 0.35)
    c.bezierCurveTo(-0.45, -0.2, -0.1, -0.6, 0.35, -0.75)
    c.bezierCurveTo(0.15, -0.4, 0.4, 0, 0.28, 0.35)
    c.closePath()
    c.lineWidth = 0.2
    c.lineJoin = 'round'
    c.strokeStyle = CREAM
    c.stroke()
    c.fillStyle = '#e2382f'
    c.fill()
    c.strokeStyle = '#4f8a3a'
    c.lineWidth = 0.15
    c.beginPath()
    c.moveTo(-0.22, 0.38); c.lineTo(0.22, 0.38); c.moveTo(0, 0.38); c.lineTo(0.06, 0.68)
    c.stroke()
    c.restore()
  }

  private exit(level: Level): void {
    const c = this.c
    c.fillStyle = '#ffd877'
    c.globalAlpha = 0.5
    c.fillRect(0, level.exit - 0.4, 10, 40)
    c.globalAlpha = 1
    for (let i = 0; i < 10; i++) {
      c.fillStyle = i & 1 ? CREAM : '#ef6a4c'
      c.beginPath()
      c.moveTo(i, level.exit); c.lineTo(i + 1, level.exit); c.lineTo(i + 0.5, level.exit - 0.7)
      c.fill()
    }
    c.fillStyle = CREAM
    c.fillRect(0, level.exit - 0.05, 10, 0.14)
  }

  private pot(v: View, team: number): void {
    const c = this.c
    c.save()
    c.translate(v.x, v.y)
    c.rotate(v.a)
    c.lineJoin = 'round'
    c.beginPath()
    POT_SHAPE.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y))
    c.closePath()
    c.lineWidth = 0.34
    c.strokeStyle = CREAM
    c.stroke()
    c.lineWidth = 0.12
    c.strokeStyle = c.fillStyle = v.boost > 0 ? '#ef6a4c' : team ? '#c9527f' : '#5a6fa8'
    c.fill()
    c.stroke()
    c.fillStyle = 'rgba(255,255,255,.22)'
    c.beginPath()
    c.roundRect(-0.6, -0.3, 0.18, 0.62, 0.09)
    c.fill()
    // Soup sloshes level while the pot tilts.
    c.fillStyle = '#f0a04b'
    c.beginPath()
    c.ellipse(0, 0.5, 0.86, 0.15, -v.a * 0.18, 0, 7)
    c.fill()
    c.restore()
  }

  private gauge(x: number, y: number, gas: number, mine: boolean): void {
    const c = this.c, r = BEAN_R + 0.3
    if (gas > 99 && !mine) return
    c.lineCap = 'round'
    c.lineWidth = mine ? 0.13 : 0.08
    c.strokeStyle = 'rgba(30,20,20,.35)'
    c.beginPath()
    c.arc(x, y, r, 0, 7)
    c.stroke()
    c.strokeStyle = gas < 25 ? '#ff5b45' : '#b8f28a'
    c.beginPath()
    c.arc(x, y, r, Math.PI / 2, Math.PI / 2 + (gas / 100) * Math.PI * 2)
    c.stroke()
  }

  private text(s: string, x: number, y: number, size: number, fill: string, back?: string): void {
    const c = this.c
    c.save()
    c.translate(x, y)
    c.scale(1, -1)
    c.font = `800 ${size}px ui-rounded, "Trebuchet MS", system-ui, sans-serif`
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    if (back) {
      const w = c.measureText(s).width + size
      c.fillStyle = back
      c.beginPath()
      c.roundRect(-w / 2, -size * 0.8, w, size * 1.6, size * 0.5)
      c.fill()
    } else {
      c.lineWidth = size * 0.25
      c.lineJoin = 'round'
      c.strokeStyle = 'rgba(40,25,25,.7)'
      c.strokeText(s, 0, 0)
    }
    c.fillStyle = fill
    c.fillText(s, 0, 0)
    c.restore()
  }

  private labels(v: View, mySlot: number, people: Map<number, Person>): void {
    this.emotes = this.emotes.filter((e) => e.until > this.clock)
    const done = new Set<number>()
    v.beans.forEach((b, i) => {
      if (done.has(b.slot)) return
      done.add(b.slot)
      const [x, y] = this.seat(v, i)
      const e = this.emotes.find((q) => q.slot === b.slot)
      const cx = Math.min(8.6, Math.max(1.4, x))
      if (e) this.text(EMOTES[e.e], cx, y + 1.3, 0.5, INK, CREAM)
      else if (people.size > 1) this.text(b.slot === mySlot ? 'YOU' : people.get(b.slot)?.name ?? '', cx, y + (people.get(b.slot)?.hat ? 1.3 : 1.05), 0.32, CREAM)
    })
  }
}
