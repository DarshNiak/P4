import { CFG } from './sim/config'
import { type Block, type Level, moverPose, zoneOn, zonePhase } from './sim/levels'
import { BEAN_R, POT_SHAPE, SEATS, type View } from './sim/sim'

export const BEANS = [
  { name: 'Pinto', body: '#d98b5f', dark: '#8f4a2e', puff: '#f2b98f' },
  { name: 'Lima', body: '#a9c46c', dark: '#5d7a2f', puff: '#d3e6a0' },
  { name: 'Kidney', body: '#c2474f', dark: '#761f2c', puff: '#f09a9c' },
  { name: 'Fava', body: '#6f9fb5', dark: '#33586b', puff: '#b4d9e6' },
]
const CREAM = '#fff4dc'
const INK = '#3b2a26'
const THEMES = {
  sink: { back: '#3f6b70', shape: '#4b7b80', deep: '#345b60', solid: '#c98a4b', edge: '#8a5628' },
  drawer: { back: '#8a5a3c', shape: '#99684a', deep: '#774a30', solid: '#c9ced6', edge: '#7d8594' },
  stove: { back: '#5b3a52', shape: '#6b4760', deep: '#4a2d43', solid: '#4a4f5c', edge: '#262a35' },
}
export const EMOTES = ['UP!', '← LEFT', 'RIGHT →', 'OOPS!']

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

export class Renderer {
  reduced = false
  private c: Ctx
  private puffs: Puff[] = []
  private camY = 6
  private shake = 0
  private w = 0
  private h = 0
  private scale = 1
  private emotes: { slot: number; e: number; until: number }[] = []
  private clock = 0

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

  begin(level: Level): void { this.puffs = []; this.emotes = []; this.camY = level.start[1] + 4; this.shake = 0 }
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

  draw(level: Level, v: View, dt: number, mySlot: number, names: Map<number, string>, title = false): void {
    this.clock += dt
    const c = this.c, S = this.scale
    const viewH = this.canvas.height / S
    // The pot rides at 60% down the screen: more view of what is coming, clear of thumbs.
    const target = title ? v.y - viewH * 0.36 : Math.max(viewH * 0.36, v.y + viewH * 0.1)
    this.camY += (target - this.camY) * (Math.abs(target - this.camY) > 25 ? 1 : 1 - Math.exp(-dt * 7))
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
      if (!seen(m.y, m.w)) continue
      const p = moverPose(m, v.t)
      this.block(m, p.x, p.y, p.a, level.theme, true)
    }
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

    this.pot(v)
    v.beans.forEach((b, i) => {
      const [x, y] = this.seat(v, i)
      c.save()
      c.translate(x, y)
      c.rotate(v.a)
      c.scale(1, -1)
      drawBean(c, b.kind, BEAN_R, {
        ...b, lookX: Math.cos(b.dir + -v.a), lookY: -Math.sin(b.dir - v.a), blink: (this.clock + b.kind * 0.7) % 3.4 < 0.12,
      })
      c.restore()
      this.gauge(x, y, b.gas, b.slot === mySlot)
    })
    this.labels(v, mySlot, names)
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
    for (let i = 0; i < 9; i++) {
      const k = (t * (on ? 0.7 : 0.15) + i / 9) % 1
      c.globalAlpha = (on ? 0.32 : 0.07) * (1 - k)
      c.beginPath()
      c.arc(s.x + Math.sin(i * 2.4 + t) * s.w * 0.3, s.y + k * s.h, 0.35 + k * 0.7, 0, 7)
      c.fill()
    }
    c.globalAlpha = 1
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

  private pot(v: View): void {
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
    c.strokeStyle = c.fillStyle = v.boost > 0 ? '#ef6a4c' : '#5a6fa8'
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

  private labels(v: View, mySlot: number, names: Map<number, string>): void {
    this.emotes = this.emotes.filter((e) => e.until > this.clock)
    const done = new Set<number>()
    v.beans.forEach((b, i) => {
      if (done.has(b.slot)) return
      done.add(b.slot)
      const [x, y] = this.seat(v, i)
      const e = this.emotes.find((q) => q.slot === b.slot)
      const cx = Math.min(8.6, Math.max(1.4, x))
      if (e) this.text(EMOTES[e.e], cx, y + 1.3, 0.5, INK, CREAM)
      else if (names.size > 1) this.text(b.slot === mySlot ? 'YOU' : names.get(b.slot) ?? '', cx, y + 1, 0.32, CREAM)
    })
  }
}
