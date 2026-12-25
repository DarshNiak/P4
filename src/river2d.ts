import { EMOTES, type Person, drawBean, drawHat } from './render'
import { RIVER_LOOKS } from './looks'
import { FLOAT_R, GAP, drop, heading, locate } from './sim/course'
import { type Level, moverPose } from './sim/levels'
import { RIM, airborne } from './sim/river'
import type { View } from './sim/sim'

/** River Run without WebGL: the same course seen from straight above, always flowing up the screen. */
export function drawRiver(c: CanvasRenderingContext2D, level: Level, v: View, clock: number, mySlot: number, people: Map<number, Person>, emotes: { slot: number; e: number }[]): void {
  const { width: W, height: H } = c.canvas, course = level.river!, L = RIVER_LOOKS[course.scene], S = W / 13
  const f = locate(course, v.x, v.y), turn = Math.PI / 2 - heading(course, f.s)
  c.setTransform(1, 0, 0, 1, 0, 0)
  c.fillStyle = L.sky
  c.fillRect(0, 0, W, H)
  c.save()
  c.translate(W / 2, H * 0.64)
  c.scale(S, -S)
  c.rotate(turn)
  c.translate(-v.x, -v.y)
  c.lineJoin = c.lineCap = 'round'
  const from = Math.max(0, Math.round((f.s - 14) / GAP)), to = Math.min(course.samples.length, Math.round((f.s + 26) / GAP))
  const list = course.samples.slice(from, to)
  const edge = (p: (typeof list)[number], d: number): [number, number] => [p.x + Math.sin(p.h) * d, p.y - Math.cos(p.h) * d]
  const band = (extra: number, color: string) => {
    c.beginPath()
    for (const p of list) c.lineTo(...edge(p, p.w + extra))
    for (const p of [...list].reverse()) c.lineTo(...edge(p, -p.w - extra))
    c.closePath()
    c.fillStyle = color
    c.fill()
  }
  band(1.3, L.cream)
  band(0.9, L.crust)
  band(0, L.soup)
  c.strokeStyle = L.swirl
  c.globalAlpha = 0.5
  c.lineWidth = 0.12
  for (let k = -3; k <= 3; k++) list.forEach((p, i) => {
    if ((i + from + k * 5 - Math.floor(clock * 6) + 6000) % 14) return
    const q = list[i + 3]
    if (q) { c.beginPath(); c.moveTo(...edge(p, k * p.w * 0.26)); c.lineTo(...edge(q, k * q.w * 0.26)); c.stroke() }
  })
  c.globalAlpha = 1
  for (const e of course.edges) for (let s = e.from; s < e.to; s += e.kind === 'fork' ? 0.7 : GAP) {
    const i = Math.round(s / GAP)
    if (i < from || i >= to) continue
    const p = course.samples[i]
    c.strokeStyle = e.kind === 'fork' ? '#8f9bb0' : L.soup
    c.lineWidth = e.kind === 'fork' ? 0.16 : 0.7
    c.beginPath(); c.moveTo(...edge(p, e.side * (p.w + (e.kind === 'fork' ? 0.5 : 0.1)))); c.lineTo(...edge(p, e.side * (p.w + (e.kind === 'fork' ? -1.35 : 1.3)))); c.stroke()
  }
  const disc = (x: number, y: number, r: number, fill: string) => { c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = fill; c.fill() }
  for (const w of course.whirls) {
    disc(w.x, w.y, w.r, 'rgba(40,15,20,.45)')
    c.strokeStyle = L.swirl
    c.lineWidth = 0.14
    for (let k = 1; k < 4; k++) { const a = clock * 3 * w.spin + k * 2; c.beginPath(); c.arc(w.x, w.y, (w.r * k) / 4, a, a + 3.6); c.stroke() }
  }
  course.bumpers.forEach((b, i) => { disc(b.x, b.y, b.r + 0.12, '#fff4dc'); disc(b.x, b.y, b.r, L.jelly[i % 3]); disc(b.x, b.y, 0.3, '#fff6e4') })
  for (const m of level.movers) {
    const p = moverPose(m, v.t)
    c.save()
    c.translate(p.x, p.y)
    c.rotate(p.a)
    c.beginPath()
    c.roundRect(-m.w / 2, -m.h / 2, m.w, m.h, 0.3)
    c.lineWidth = 0.24; c.strokeStyle = '#fff4dc'; c.stroke()
    c.fillStyle = m.spin ? '#d99a5b' : '#c98a4a'
    c.fill()
    c.restore()
  }
  const line = (s: number, color: string) => {
    const p = course.samples[Math.min(course.samples.length - 1, Math.round(s / GAP))]
    c.strokeStyle = color; c.lineWidth = 0.35
    c.beginPath(); c.moveTo(...edge(p, -p.w)); c.lineTo(...edge(p, p.w)); c.stroke()
  }
  course.gates.forEach((s, i) => line(s, v.checkpoint >= i ? '#ffd166' : '#b9c3d3'))
  line(level.exit, '#ffffff')
  level.peppers.forEach(([x, y], i) => { if (!(v.peppers & (1 << i))) { disc(x, y, 0.62, '#fff4dc'); disc(x, y, 0.46, '#e2382f') } })

  c.translate(v.x, v.y)
  if (v.pop) for (let i = 0; i < 18; i++) {
    const a = i * 2.4, d = 1 + v.pop * (2.5 + (i % 5))
    disc(Math.cos(a) * d, Math.sin(a) * d, 0.45 * Math.max(0, 1 - v.pop / 1.3), i % 3 ? '#ff8fb4' : '#e3a45c')
  }
  const size = Math.max(0.2, 1 - drop(course, f) * 0.06) * (1 + airborne(v.pop) * 0.12)
  c.scale(size, size)
  if (!v.pop) {
    disc(0, 0, FLOAT_R, '#ff8fb4')
    c.lineWidth = 0.16; c.strokeStyle = '#fff4dc'; c.stroke()
  }
  disc(0, 0, 0.95, v.boost > 0 ? '#ef6a4c' : '#5a6fa8')
  disc(0, 0, 0.75, '#f0a04b')
  const said = new Set<number>()
  v.beans.forEach((b) => {
    const out = v.a + b.at, seen = out + turn
    if (b.slot === mySlot && !v.pop) {
      c.fillStyle = '#fffbe8'
      c.beginPath()
      for (const [far, off] of [[3.1, 0], [2.35, 0.5], [2.6, 0], [2.35, -0.5]]) c.lineTo(-Math.cos(out) * far - Math.sin(out) * off, -Math.sin(out) * far + Math.cos(out) * off)
      c.fill()
    }
    c.save()
    c.translate(Math.cos(out) * RIM, Math.sin(out) * RIM)
    c.rotate(-turn)
    if (b.toot) for (let k = 0; k < 4; k++) {
      const q = (clock * 2.4 + k / 4) % 1, a = seen
      c.globalAlpha = 0.6 * (1 - q)
      disc(Math.cos(a) * (0.5 + q * 2.2), Math.sin(a) * (0.5 + q * 2.2), 0.2 + q * 0.4, '#fff0d6')
    }
    c.globalAlpha = 1
    c.lineWidth = 0.13
    c.strokeStyle = b.gas < 25 ? '#ff5b45' : '#b8f28a'
    if (b.slot === mySlot || b.gas < 99) { c.beginPath(); c.arc(0, 0, 0.76, Math.PI / 2, Math.PI / 2 + (b.gas / 100) * Math.PI * 2); c.stroke() }
    c.scale(1, -1)
    drawBean(c, b.kind, 0.48, { ...b, lookX: -Math.cos(seen), lookY: Math.sin(seen) })
    drawHat(c, people.get(b.slot)?.hat ?? 0, b.kind, 0.48)
    const e = emotes.find((q) => q.slot === b.slot)
    const text = said.has(b.slot) ? '' : e ? EMOTES[e.e] : people.size > 1 ? (b.slot === mySlot ? 'YOU' : people.get(b.slot)?.name ?? '') : ''
    said.add(b.slot)
    if (text) {
      c.font = `800 ${e ? 0.6 : 0.42}px ui-rounded, "Trebuchet MS", system-ui, sans-serif`
      c.textAlign = 'center'
      c.lineWidth = 0.14; c.strokeStyle = 'rgba(60,30,40,.8)'; c.strokeText(text, 0, -1)
      c.fillStyle = '#fff4dc'; c.fillText(text, 0, -1)
    }
    c.restore()
  })
  c.restore()
}
