import type { View } from './sim/sim'

/** All sound is synthesised here: no samples, no downloads. */
export class Audio {
  volume = 0.7
  tootsOn = true
  musicOn = true
  private ctx: AudioContext | null = null
  private out!: GainNode
  private noise!: AudioBuffer
  private voices = new Map<number, { osc: OscillatorNode; lfo: OscillatorNode; gain: GainNode }>()
  private nextBeat = 0
  private beat = 0

  /** Must be called from a tap; browsers block audio before that. */
  unlock(): void {
    if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {}); return }
    try { this.ctx = new AudioContext() } catch { return }
    this.out = this.ctx.createGain()
    const comp = this.ctx.createDynamicsCompressor()
    this.out.connect(comp).connect(this.ctx.destination)
    this.noise = this.ctx.createBuffer(1, this.ctx.sampleRate / 2, this.ctx.sampleRate)
    const d = this.noise.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    this.setVolume(this.volume)
  }

  setVolume(v: number): void {
    this.volume = v
    if (this.ctx) this.out.gain.value = v * 0.6
  }

  /** Continuous raspberry per bean; the pitch climbs as the gas runs low. */
  toots(v: View | null): void {
    const c = this.ctx
    if (!c) return
    v?.beans.forEach((b, i) => {
      let q = this.voices.get(i)
      if (!q) {
        const osc = c.createOscillator(), lfo = c.createOscillator()
        const depth = c.createGain(), trem = c.createGain(), lp = c.createBiquadFilter(), gain = c.createGain()
        osc.type = 'sawtooth'
        lfo.type = 'square'
        depth.gain.value = 0.45
        trem.gain.value = 0.55
        lp.type = 'lowpass'
        lp.frequency.value = 520
        gain.gain.value = 0
        lfo.connect(depth).connect(trem.gain)
        osc.connect(trem).connect(lp).connect(gain).connect(this.out)
        osc.start()
        lfo.start()
        q = { osc, lfo, gain }
        this.voices.set(i, q)
      }
      const low = 1 - b.gas / 100
      const base = [78, 62, 92, 70][b.kind]
      q.osc.frequency.setTargetAtTime(base + low * 75 + Math.random() * 9, c.currentTime, 0.03)
      q.lfo.frequency.setTargetAtTime(19 + low * 17 + Math.random() * 5, c.currentTime, 0.04)
      q.gain.gain.setTargetAtTime(b.toot && this.tootsOn ? 0.3 : 0, c.currentTime, 0.025)
    })
    for (const [i, q] of this.voices) if (!v || i >= v.beans.length) q.gain.gain.setTargetAtTime(0, c.currentTime, 0.02)
  }

  private tone(f0: number, f1: number, len: number, vol: number, type: OscillatorType = 'sine', at = 0): void {
    const c = this.ctx
    if (!c) return
    const t = Math.max(c.currentTime, at)
    const o = c.createOscillator(), g = c.createGain()
    o.type = type
    o.frequency.setValueAtTime(f0, t)
    o.frequency.exponentialRampToValueAtTime(f1, t + len)
    g.gain.setValueAtTime(vol, t)
    g.gain.exponentialRampToValueAtTime(0.001, t + len)
    o.connect(g).connect(this.out)
    o.start(t)
    o.stop(t + len)
  }

  private hiss(freq: number, len: number, vol: number, at = 0): void {
    const c = this.ctx
    if (!c) return
    const t = Math.max(c.currentTime, at)
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain()
    s.buffer = this.noise
    f.type = 'bandpass'
    f.frequency.value = freq
    g.gain.setValueAtTime(vol, t)
    g.gain.exponentialRampToValueAtTime(0.001, t + len)
    s.connect(f).connect(g).connect(this.out)
    s.start(t, Math.random() * 0.2)
    s.stop(t + len)
  }

  mega(): void { if (this.tootsOn) { this.tone(170, 38, 0.6, 0.6, 'sawtooth'); this.hiss(400, 0.4, 0.5) } }
  pepper(): void { this.tone(500, 1100, 0.16, 0.3, 'triangle'); this.tone(800, 1700, 0.2, 0.2, 'triangle', (this.ctx?.currentTime ?? 0) + 0.09) }
  ladle(): void { for (const f of [660, 990, 1485]) this.tone(f, f * 0.99, 1.1, 0.16) }
  hot(): void { this.hiss(2600, 0.5, 0.5); this.tone(900, 240, 0.25, 0.25, 'square') }
  clang(power: number): void { this.tone(310, 290, 0.25, 0.2 * power, 'triangle'); this.hiss(1500, 0.06, 0.3 * power) }
  tap(): void { this.tone(420, 560, 0.06, 0.14, 'triangle') }
  win(): void {
    const t = this.ctx?.currentTime ?? 0
    ;[392, 523, 440, 659, 784].forEach((f, i) => this.tone(f, f, 0.35, 0.25, 'triangle', t + i * 0.13))
  }

  /** Kitchen percussion that adds a layer for each third of the climb. */
  music(height: number | null): void {
    const c = this.ctx
    if (!c || height === null || !this.musicOn) { this.nextBeat = 0; return }
    if (this.nextBeat < c.currentTime) this.nextBeat = c.currentTime + 0.05
    while (this.nextBeat < c.currentTime + 0.15) {
      const t = this.nextBeat, i = this.beat++ % 16
      if (i % 8 === 0 || i === 11) this.tone(120, 50, 0.16, 0.26, 'sine', t)
      if (i % 4 === 2) this.hiss(5200, 0.05, 0.1, t)
      if (height > 0.33 && [0, 3, 6, 10, 13].includes(i)) this.tone([196, 233, 196, 262, 175][[0, 3, 6, 10, 13].indexOf(i)], 170, 0.14, 0.13, 'triangle', t)
      if (height > 0.66 && i % 2 === 1) this.tone([784, 932, 1047, 698][(this.beat >> 1) % 4], 690, 0.08, 0.05, 'triangle', t)
      this.nextBeat += 0.145
    }
  }
}
