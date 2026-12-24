import type { View } from './sim/sim'

/** All sound is synthesised here: no samples, no downloads. */
export class Audio {
  volume = 0.7
  tootsOn = true
  musicOn = true
  private ctx: AudioContext | null = null
  private out!: GainNode
  private noise!: AudioBuffer
  private voices = new Map<number, { osc: OscillatorNode; lfo: OscillatorNode; gain: GainNode; on: boolean }>()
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
        q = { osc, lfo, gain, on: false }
        this.voices.set(i, q)
      }
      const low = 1 - b.gas / 100
      // The end of a toot is the funny part.
      if (q.on && !b.toot && this.tootsOn) this.tone(150 + low * 260, 330 + low * 420, 0.07 + Math.random() * 0.08, 0.1, 'sawtooth')
      q.on = b.toot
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
/** A soft, doughy landing. */
  clang(power: number): void { this.tone(190, 62, 0.2, 0.42 * power); this.tone(420, 240, 0.09, 0.1 * power, 'triangle'); this.hiss(500, 0.1, 0.12 * power) }
  tap(): void { this.tone(420, 560, 0.06, 0.14, 'triangle') }
  count(go: boolean): void { const f = go ? 880 : 440; this.tone(f, f, go ? 0.5 : 0.18, 0.25, 'triangle') }
  /** A deflating little sigh for the runners-up. */
  aww(): void {
    const t = this.ctx?.currentTime ?? 0
    ;[392, 349, 311].forEach((f, i) => this.tone(f, f * 0.93, 0.4, 0.2, 'triangle', t + i * 0.24))
  }
  win(): void {
    const t = this.ctx?.currentTime ?? 0
    ;[392, 523, 440, 659, 784].forEach((f, i) => this.tone(f, f, 0.35, 0.25, 'triangle', t + i * 0.13))
  }

  /** Each bubble in a run climbs a pentatonic scale, so any path sounds like a tune. */
  bubble(n: number): void {
    const f = SCALE[n % SCALE.length] * (n >= SCALE.length ? 2 : 1) * 2
    this.tone(f * 0.72, f, 0.05, 0.12)
    this.tone(f, f * 1.003, 0.5, 0.11, 'sine', (this.ctx?.currentTime ?? 0) + 0.03)
  }

  /** Slow, generative kitchen lullaby: warm chords, soft plucks, a few more notes as you climb. */
  music(height: number | null): void {
    const c = this.ctx
    if (!c || height === null || !this.musicOn) { this.nextBeat = 0; return }
    if (this.nextBeat < c.currentTime) this.nextBeat = c.currentTime + 0.1
    while (this.nextBeat < c.currentTime + 0.2) {
      const t = this.nextBeat, i = this.beat++
      const root = [131, 110, 87.3, 98][Math.floor(i / 16) % 4]
      if (i % 16 === 0) for (const m of [1, 1.5, 2.52]) this.pad(root * m, 6.2, 0.05, t)
      if (i % 8 === 0) this.tone(root, root * 0.995, 1.1, 0.14, 'sine', t)
      if (Math.random() < 0.3 + height * 0.3) {
        this.step = Math.max(0, Math.min(SCALE.length - 1, this.step + Math.floor(Math.random() * 5) - 2))
        const f = SCALE[this.step]
        this.tone(f, f * 0.999, 1.2, 0.085, 'sine', t)
        this.tone(f * 4, f * 3.98, 0.12, 0.018, 'sine', t)
      }
      if (i % 4 === 2) this.hiss(6500, 0.05, 0.018, t)
      this.nextBeat += 0.36
    }
  }

  private step = 3
  private pad(f: number, len: number, vol: number, t: number): void {
    const c = this.ctx!, o = c.createOscillator(), g = c.createGain()
    o.type = 'triangle'
    o.frequency.value = f
    g.gain.setValueAtTime(0.0001, t)
    g.gain.linearRampToValueAtTime(vol, t + len * 0.4)
    g.gain.linearRampToValueAtTime(0.0001, t + len)
    o.connect(g).connect(this.out)
    o.start(t)
    o.stop(t + len)
  }
}

const SCALE = [262, 294, 330, 392, 440, 523, 587, 659, 784, 880]
