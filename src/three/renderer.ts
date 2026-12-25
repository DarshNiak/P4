import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { BEANS, EMOTES, type GameRenderer, type Person, type Quality } from '../render'
import { type Level, zoneOn } from '../sim/levels'
import { type Fix, drop, heading, locate } from '../sim/course'
import { RIM, airborne } from '../sim/river'
import { SEATS, type View } from '../sim/sim'
import { Bean, makeHat } from './beans'
import { Bubbles, Motes, Pool, Rings } from './fx'
import { LOOKS, seeded, studio } from './materials'
import { RIVER_LOOKS } from '../looks'
import { RiverWorld, doughnut } from './river'
import { Pot, World } from './world'

const FOV = 34
const TIERS = [
  { dpr: 1, shadow: 0, bloom: false },
  { dpr: 1.5, shadow: 1024, bloom: false },
  { dpr: 2, shadow: 2048, bloom: true },
]
/** Blueberry and Raspberry. */
const TEAM_POTS = ['#6f9bea', '#f07aa6']
const HAPPY = ['#ff7a59', '#ffd166', '#6cc5a1', '#7fb2f0', '#f28cb8']

/** Bubbles are the same for everyone on a level, and never overlap a ledge. */
function bubbleSpots(level: Level): { x: number; y: number; r: number }[] {
  const r = seeded(level.exit * 7 + level.blocks.length)
  const out: { x: number; y: number; r: number }[] = []
  for (let y = 3; y < level.exit - 1; y += 0.75) {
    const b = { x: 0.7 + r() * 8.6, y: y + r() * 0.6, r: 0.16 + r() ** 2 * 0.32 }
    const clear = level.blocks.every((k) => Math.abs(b.x - k.x) > k.w / 2 + 0.6 || Math.abs(b.y - k.y) > k.h / 2 + 0.75)
      && level.peppers.every(([px, py]) => Math.hypot(px - b.x, py - b.y) > 1.1)
    if (clear) out.push(b)
  }
  return out
}

/** Turns finished models see-through without touching materials other models share. */
function haunt(root: THREE.Object3D, own: Set<THREE.Material>): THREE.Material[] {
  const copies = new Map<THREE.Material, THREE.Material>()
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return
    o.castShadow = o.receiveShadow = false
    const m = o.material as THREE.Material
    let c = own.has(m) ? m : copies.get(m)
    if (!c) { c = m.clone(); copies.set(m, c) }
    c.transparent = true
    c.opacity = Math.min(c.opacity, 0.42)
    c.needsUpdate = true
    o.material = c
  })
  return [...copies.values()]
}

interface Ghost { rig: THREE.Group; pot: Pot; beans: Bean[]; extra: THREE.Material[]; key: string; x: number; y: number; vx: number; vy: number }

export class Renderer3D implements GameRenderer {
  reduced = false
  onPop: (n: number) => void = () => {}
  private gl: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private cam = new THREE.PerspectiveCamera(FOV, 0.5, 1, 90)
  private composer: EffectComposer | null = null
  private bloom: UnrealBloomPass | null = null
  private sun = new THREE.DirectionalLight('#fff', 2.6)
  private sky = new THREE.HemisphereLight('#fff', '#c98', 0.75)
  private world: World | RiverWorld | null = null
  private float = doughnut()
  private afloat = false
  private yaw = 0
  private wake = new Rings(18)
  private wakeAt = 0
  private runs: number[] = []
  private splash = ['#ff9d42', '#fff0d6']
  private pointer = arrow()
  /** Bubbles live on the game's flat plane, so on a river that plane is laid down. */
  private bubbleBox = new THREE.Group()
  private pot = new Pot()
  private rig = new THREE.Group()
  private beans: Bean[] = []
  private gauges: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>[] = []
  private labels = new Map<number, { sprite: THREE.Sprite; key: string }>()
  private puffs = new Pool(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshStandardMaterial({ roughness: 1, emissive: '#ffffff', emissiveIntensity: 0.1 }), 240, true)
  private crumbs = new Pool(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshStandardMaterial({ roughness: 0.35 }), 160, false)
  private paper = new Pool(new THREE.BoxGeometry(1, 0.6, 0.12), new THREE.MeshStandardMaterial({ roughness: 0.6 }), 200, false)
  private rings = new Rings()
  private ghost: Ghost | null = null
  private motes = new Motes()
  private bubbles = new Bubbles()
  private emotes: { slot: number; e: number; until: number }[] = []
  private clock = 0
  private camY = 6
  private camX = 5
  private zoom = 1
  private snap = true
  private shake = 0
  private last: View | null = null
  private vx = 0
  private vy = 0
  private still = 0
  private combo = 0
  private comboAt = 0
  private steamAcc = 0
  private quality: Quality = 'auto'
  private tier = 2
  private slow = 0
  private avg = 1 / 60
  private w = 0
  private h = 0

  constructor(private canvas: HTMLCanvasElement) {
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    this.gl.toneMapping = THREE.NeutralToneMapping
    this.gl.toneMappingExposure = 1.02
    this.gl.shadowMap.type = THREE.PCFShadowMap
    this.scene.environment = studio(this.gl)
    this.scene.environmentIntensity = 0.62
    this.sun.castShadow = true
    this.sun.shadow.bias = -0.0006
    this.sun.shadow.normalBias = 0.03
    this.sun.shadow.radius = 5
    Object.assign(this.sun.shadow.camera, { left: -9, right: 9, top: 15, bottom: -15, near: 1, far: 50 })
    this.rig.add(this.pot.root)
    this.scene.add(this.sun, this.sun.target, this.sky, this.rig, this.puffs.mesh, this.crumbs.mesh, this.paper.mesh, this.rings.root, this.motes.points, this.bubbleBox, this.wake.root, this.pointer)
    this.pointer.visible = false
    this.bubbleBox.add(this.bubbles.mesh)
    this.float.visible = false
    this.rig.add(this.float)
    new ResizeObserver(() => this.resize()).observe(canvas)
    this.setQuality('auto')
  }

  setQuality(q: Quality): void {
    this.quality = q
    this.setTier(q === 'low' ? 0 : q === 'medium' ? 1 : 2)
  }

  private setTier(t: number): void {
    this.tier = t
    this.slow = 0
    this.avg = 1 / 60
    const cfg = TIERS[t]
    this.gl.shadowMap.enabled = cfg.shadow > 0
    this.sun.castShadow = cfg.shadow > 0
    if (cfg.shadow) {
      this.sun.shadow.mapSize.set(cfg.shadow, cfg.shadow)
      this.sun.shadow.map?.dispose()
      this.sun.shadow.map = null
    }
    // Shaders are compiled for a given shadow setup, so ask for new ones.
    this.scene.traverse((o) => { if (o instanceof THREE.Mesh) for (const m of [o.material].flat()) m.needsUpdate = true })
    this.composer?.dispose()
    this.composer = null
    if (cfg.bloom) {
      const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 })
      this.composer = new EffectComposer(this.gl, target)
      this.composer.addPass(new RenderPass(this.scene, this.cam))
      this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.26, 0.6, 1.05)
      this.composer.addPass(this.bloom)
      this.tuneBloom()
      this.composer.addPass(new OutputPass())
    }
    this.w = 0
    this.resize()
  }

  private resize(): void {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight
    if (!w || !h || (w === this.w && h === this.h)) return
    this.w = w
    this.h = h
    const dpr = Math.min(TIERS[this.tier].dpr, window.devicePixelRatio || 1)
    this.gl.setPixelRatio(dpr)
    this.gl.setSize(w, h, false)
    this.composer?.setPixelRatio(dpr)
    this.composer?.setSize(w, h)
    this.cam.aspect = w / h
    this.cam.updateProjectionMatrix()
  }

  /** In automatic mode, steps down when a phone cannot keep up. It never steps back up mid-game. */
  /** Test builds read this to keep an eye on drawing cost. */
  get cost(): { calls: number; triangles: number } { return { ...this.gl.info.render } }

  private pace(dt: number): void {
    if (this.quality !== 'auto' || this.tier === 0 || dt > 0.2) return
    this.avg += (dt - this.avg) * 0.05
    this.slow = this.avg > 1 / 42 ? this.slow + dt : 0
    if (this.slow > 1.6) this.setTier(this.tier - 1)
  }

  begin(level: Level): void {
    if (this.world?.level !== level) {
      if (this.world) { this.scene.remove(this.world.root); this.world.dispose() }
      this.world = level.river ? new RiverWorld(level) : new World(level)
      this.scene.add(this.world.root)
      this.launch(level)
      const R = level.river ? RIVER_LOOKS[level.river.scene] : null, L = R ? { sky: R.sky, light: R.light, wall: R.ground } : LOOKS[level.theme]
      this.splash = R ? [R.soup, R.swirl] : ['#ff9d42', '#fff0d6']
      this.sun.intensity = 2.6 * (R?.sun ?? 1)
      this.sky.intensity = 0.75 * (R?.shade ?? 1)
      this.scene.environmentIntensity = 0.62 * (R?.shade ?? 1)
      this.scene.background = new THREE.Color(L.sky)
      this.scene.fog = new THREE.Fog(L.sky, R ? R.fog[0] : 34, R ? R.fog[1] : level.theme === 'roof' ? 95 : 70)
      this.sun.color.set(L.light)
      this.sky.color.set(L.light)
      this.sky.groundColor.set(L.wall)
    }
    this.bubbles.fill(level.river ? riverBubbles(level) : bubbleSpots(level))
    this.puffs.clear()
    this.crumbs.clear()
    this.emotes = []
    this.last = null
    this.snap = true
    this.shake = this.still = 0
  }

  /** Swaps between the side-on climbing set and the chase camera. */
  private launch(level: Level): void {
    const on = this.afloat = !!level.river
    this.float.visible = on
    this.pot.lean(!on)
    this.pot.root.scale.setScalar(on ? 0.98 : 1)
    this.pot.root.position.y = on ? 0.42 : 0
    this.rig.rotation.set(0, 0, 0)
    this.motes.points.visible = !on
    this.wake.root.visible = on
    this.pointer.visible = false
    this.bubbleBox.rotation.x = on ? -Math.PI / 2 : 0
    this.bubbleBox.position.y = on ? 0.7 : 0
    this.cam.fov = on ? 58 : FOV
    this.cam.far = on ? 170 : 90
    this.cam.up.set(0, 1, 0)
    this.cam.updateProjectionMatrix()
    const s = on ? 17 : 0
    Object.assign(this.sun.shadow.camera, on ? { left: -s, right: s, top: s * 1.5, bottom: -s, near: 1, far: 80 } : { left: -9, right: 9, top: 15, bottom: -15, near: 1, far: 50 })
    this.sun.shadow.camera.updateProjectionMatrix()
    // Beans and rings are mounted differently, so have them made afresh.
    this.clearBeans()
    this.tuneBloom()
  }

  /** The river is full of pale cream, so only true highlights may glow there. */
  private tuneBloom(): void {
    if (!this.bloom) return
    this.bloom.strength = this.afloat ? 0.1 : 0.26
    this.bloom.threshold = this.afloat ? 1.6 : 1.05
  }

  private clearBeans(): void {
    for (const b of this.beans) { this.rig.remove(b.root); b.dispose() }
    for (const g of this.gauges) { g.removeFromParent(); g.material.dispose() }
    this.beans = []
    this.gauges = []
  }

  bump(a: number): void { if (!this.reduced) this.shake = Math.min(0.7, this.shake + a * 0.6) }

  land(power: number): void {
    const v = this.last
    if (!v || !this.world) return
    this.world.land(v.x, v.y, power)
    for (const b of this.beans) b.poke(power * 2.6)
    if (this.afloat) {
      for (let i = 0; i < 6 + power * 12; i++) {
        const a = Math.random() * 6.283
        this.crumbs.add({ x: v.x + Math.cos(a) * 1.7, y: 0.2, z: -v.y + Math.sin(a) * 1.7, vx: Math.cos(a) * 3, vy: 3 + Math.random() * 3, vz: Math.sin(a) * 3, r: 0.06 + Math.random() * 0.07, life: 0.9 }, this.splash[i % 3 ? 0 : 1])
      }
      return
    }
    if (power < 0.35) return
    this.rings.add(v.x, v.y - 0.75, 0.2, 0.9 + power, '#fff6e4', true, 0.55)
    for (let i = 0; i < 6 + power * 6; i++) {
      const a = Math.random() * Math.PI * 2
      this.puffs.add({ x: v.x + Math.cos(a) * 0.6, y: v.y - 0.75, z: Math.sin(a) * 0.6, vx: Math.cos(a) * 3.4, vy: 0.5, vz: Math.sin(a) * 2, r: 0.09 + Math.random() * 0.07, life: 0.7 }, '#fff4e0')
    }
    for (let i = 0; i < power * 9; i++) {
      this.crumbs.add({ x: v.x + (Math.random() - 0.5) * 1.1, y: v.y + 0.5, z: 0.3 + Math.random() * 0.4, vx: this.vx * 0.3 + (Math.random() - 0.5) * 3, vy: 2.4 + Math.random() * 2.4, vz: Math.random() * 1.5, r: 0.04 + Math.random() * 0.05, life: 0.9 }, '#ff9a3d')
    }
  }

  emote(slot: number, e: number): void {
    this.emotes = this.emotes.filter((q) => q.slot !== slot)
    this.emotes.push({ slot, e, until: this.clock + 1.8 })
  }

  private seat(v: View, i: number): [number, number] {
    const [sx, sy] = SEATS[v.beans.length][i], c = Math.cos(v.a), s = Math.sin(v.a)
    return [v.x + sx * c - sy * s, v.y + sx * s + sy * c]
  }

  private puff(v: View, i: number, dir: number, power: number, z = -0.05): void {
    const [x, y] = this.seat(v, i), a = dir + Math.PI + (Math.random() - 0.5) * 0.55
    const sp = (3 + Math.random() * 3.5) * power, c = Math.cos(a), s = Math.sin(a)
    this.puffs.add({
      x: x + c * 0.42, y: y + s * 0.42, z: z + (Math.random() - 0.5) * 0.3, vx: c * sp + this.vx * 0.35, vy: s * sp + this.vy * 0.35, vz: (Math.random() - 0.5) * 2,
      r: (0.09 + Math.random() * 0.08) * (0.7 + power * 0.4), life: 0.75 + Math.random() * 0.55,
    }, BEANS[v.beans[i].kind].puff)
  }

  burst(v: View, i: number, dir: number, count: number): void {
    if (this.afloat) {
      for (let k = 0; k < count; k++) this.riverPuff(v, i, 1.8)
      const [x, z] = this.riverSeat(v, i)
      this.rings.add(x, 0.5, z, 3, BEANS[v.beans[i].kind].puff, true)
      this.beans[i]?.poke(6)
      return
    }
    for (let k = 0; k < count; k++) this.puff(v, i, dir, 1.7)
    const [x, y] = this.seat(v, i)
    this.rings.add(x - Math.cos(dir) * 0.5, y - Math.sin(dir) * 0.5, 0.3, 2.3, BEANS[v.beans[i].kind].puff)
    this.beans[i]?.poke(6)
  }

  private confetti(x: number, y: number, n: number, force: number): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = force * (0.4 + Math.random() * 0.6)
      this.paper.add({ x, y, z: 0.6, vx: Math.cos(a) * s, vy: Math.sin(a) * s + force * 0.7, vz: (Math.random() - 0.3) * s * 0.5, r: 0.09 + Math.random() * 0.07, life: 1.6 + Math.random() }, HAPPY[i % HAPPY.length])
    }
  }

  /** Notice what changed since the last frame and celebrate it. */
  private celebrate(level: Level, v: View): void {
    const p = this.last
    if (!p) return
    const got = v.peppers & ~p.peppers
    level.peppers.forEach(([x, y], i) => {
      if (!(got & (1 << i))) return
      this.rings.add(x, y, 0.3, 2, '#ffd166')
      for (let k = 0; k < 16; k++) { const a = (k / 16) * 6.283; this.crumbs.add({ x, y, z: 0.3, vx: Math.cos(a) * 5, vy: Math.sin(a) * 5 + 1.5, vz: 1, r: 0.05 + Math.random() * 0.05, life: 0.9 }, k & 1 ? '#ff4b3a' : '#ffd166') }
    })
    if (v.checkpoint > p.checkpoint) {
      const [x, y] = level.checkpoints[v.checkpoint]
      for (let k = 0; k < 3; k++) this.rings.add(x, y, -0.4 + k * 0.2, 2 + k * 1.6, '#ffe08a', false, 0.9 + k * 0.35)
      this.confetti(x, y, 24, 4.5)
    }
    if (v.done && !p.done) { this.confetti(v.x, v.y, 110, 9); this.confetti(2, v.y - 2, 40, 7); this.confetti(8, v.y - 2, 40, 7) }
  }

  draw(level: Level, v: View, dt: number, mySlot: number, people: Map<number, Person>, title = false): void {
    if (this.world?.level !== level) this.begin(level)
    this.resize()
    this.pace(dt)
    this.clock += dt
    if (level.river) return this.drawRiver(level, v, dt, mySlot, people)
    const calm = this.reduced, p = this.last
    const live = !!p && dt > 0 && Math.hypot(v.x - p.x, v.y - p.y) < 3
    const k = Math.min(1, dt * 14)
    const nx = live ? (v.x - p!.x) / dt : 0, ny = live ? (v.y - p!.y) / dt : 0
    const ax = nx - this.vx, ay = ny - this.vy
    this.vx += ax * k
    this.vy += ay * k
    if (live) this.celebrate(level, v)
    this.still = Math.hypot(this.vx, this.vy) < 0.3 && !v.beans.some((b) => b.toot || b.charge > 0) ? this.still + dt : 0

    // --- pot and beans
    this.rig.position.set(v.x, v.y, 0)
    this.rig.rotation.z = v.a
    this.pot.update(dt, this.clock, ax * k, Math.hypot(ax, ay) * k, v.a, v.boost > 0)
    if (this.beans.length !== v.beans.length || this.beans.some((b, i) => b.kind !== v.beans[i].kind)) {
      this.clearBeans()
      this.beans = v.beans.map((b) => new Bean(b.kind))
      this.gauges = v.beans.map(() => gauge())
      for (const b of this.beans) this.rig.add(b.root)
      for (const g of this.gauges) this.rig.add(g)
    }
    const seats = SEATS[v.beans.length]
    v.beans.forEach((b, i) => {
      const [sx, sy] = seats[i]
      this.beans[i].root.position.set(sx, sy, 0.34)
      this.beans[i].update(dt, {
        gas: b.gas, toot: b.toot, charge: b.charge, dir: b.dir, tilt: v.a, vx: this.vx, vy: this.vy,
        asleep: this.still > 5 + i * 0.8, clock: this.clock + i * 0.37, hat: people.get(b.slot)?.hat ?? 0,
      })
      const g = this.gauges[i], u = g.material.uniforms
      g.position.set(sx, sy, 1)
      g.rotation.z = -v.a
      u.gas.value += (b.gas / 100 - u.gas.value) * Math.min(1, dt * 16)
      const show = title ? 0 : b.slot === mySlot ? 1 : b.gas > 99 ? 0 : 0.75
      u.show.value += (show - u.show.value) * Math.min(1, dt * 8)
      if (b.toot && Math.random() < dt * 48) this.puff(v, i, b.dir, 1)
    })

    this.pot.tint(TEAM_POTS[people.get(mySlot)?.team ?? 0])
    this.haunting(v.rival ?? null, dt, people)

    // --- surroundings
    const viewH = 10.4 / this.cam.aspect
    this.ambience(level, v.t, dt, viewH)
    this.world!.update(v.t, dt, this.clock, v.checkpoint, v.peppers, calm)
    this.bubbles.update(dt, calm ? 0 : this.clock, title || !live ? null : { x: v.x, y: v.y, r: 1.05 }, (b) => {
      this.combo = this.clock - this.comboAt < 1.6 ? this.combo + 1 : 0
      this.comboAt = this.clock
      this.onPop(this.combo)
      this.rings.add(b.x, b.y, b.z, b.r * 2.6, '#ffffff', false, 0.4)
      for (let q = 0; q < 7; q++) { const a = (q / 7) * 6.283; this.crumbs.add({ x: b.x + Math.cos(a) * b.r, y: b.y + Math.sin(a) * b.r, z: b.z, vx: Math.cos(a) * 2.4, vy: Math.sin(a) * 2.4 + 1, vz: 0.6, r: 0.028, life: 0.6 }, '#e4fbff') }
    })
    this.puffs.update(dt)
    this.crumbs.update(dt)
    this.paper.update(dt)
    this.rings.update(dt)

    // --- camera
    this.shake = Math.max(0, this.shake - dt * 2.2)
    const zoom = title ? 0.62 : 1
    this.zoom += (zoom - this.zoom) * (this.snap ? 1 : Math.min(1, dt * 3))
    const wantY = title ? v.y - viewH * 0.62 * 0.27 : Math.max(viewH * 0.36, v.y + viewH * 0.1)
    this.camY += (wantY - this.camY) * (this.snap || Math.abs(wantY - this.camY) > 25 ? 1 : 1 - Math.exp(-dt * 6.5))
    this.camX += ((title ? v.x * 0.6 + 2 : 5) - this.camX) * (this.snap ? 1 : Math.min(1, dt * 3))
    this.snap = false
    const dist = (viewH * this.zoom) / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2))
    const sway = calm ? 0 : (v.x - 5) * 0.32 + Math.sin(this.clock * 0.35) * 0.35
    const j = () => (Math.random() - 0.5) * this.shake * 0.35
    this.cam.position.set(this.camX + sway + j(), this.camY + 1.7 + j(), dist)
    this.cam.lookAt(this.camX + j() * 0.4, this.camY, 0)
    this.sun.position.set(this.camX - 6, this.camY + 15, 15)
    this.sun.target.position.set(this.camX, this.camY - 1, -1)
    this.motes.update(calm ? 0 : this.clock, this.camY, this.gl.domElement.height / (2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2))), LOOKS[level.theme].glow)
    this.tags(v, mySlot, people, title)

    if (this.composer) this.composer.render(dt)
    else this.gl.render(this.scene, this.cam)
    this.last = v
  }

  // ---------- River Run ----------
  private riverSeat(v: View, i: number): [number, number] {
    const a = v.a + v.beans[i].at
    return [v.x + Math.cos(a) * RIM, -(v.y + Math.sin(a) * RIM)]
  }

  /** Toots leave outwards, from the bean's back. */
  private riverPuff(v: View, i: number, power: number): void {
    const [x, z] = this.riverSeat(v, i), a = v.a + v.beans[i].at + (Math.random() - 0.5) * 0.6
    const sp = (3.5 + Math.random() * 3.5) * power, c = Math.cos(a), s = -Math.sin(a)
    this.puffs.add({ x: x + c * 0.5, y: 0.85 + Math.random() * 0.2, z: z + s * 0.5, vx: c * sp + this.vx * 0.4, vy: 0.6 + Math.random(), vz: s * sp - this.vy * 0.4,
      r: (0.13 + Math.random() * 0.12) * (0.7 + power * 0.4), life: 0.75 + Math.random() * 0.5 }, BEANS[v.beans[i].kind].puff)
  }

  /** Chase view: the river runs up the screen and the pot sits in the lower half. */
  private drawRiver(level: Level, v: View, dt: number, mySlot: number, people: Map<number, Person>): void {
    const c = level.river!, calm = this.reduced, p = this.last
    const fix: Fix = locate(c, v.x, v.y), sink = drop(c, fix)
    const live = !!p && dt > 0 && !(p.pop && !v.pop) && Math.hypot(v.x - p.x, v.y - p.y) < 3, k = Math.min(1, dt * 14)
    const nx = live ? (v.x - p!.x) / dt : 0, ny = live ? (v.y - p!.y) / dt : 0
    const ax = nx - this.vx, ay = ny - this.vy
    this.vx += ax * k
    this.vy += ay * k
    const want = heading(c, fix.s)
    this.yaw = this.snap || !live ? want : this.yaw + (want - this.yaw) * (1 - Math.exp(-dt * 7))
    const fx = Math.cos(this.yaw), fy = Math.sin(this.yaw)
    const speed = this.vx * fx + this.vy * fy, slide = this.vx * fy - this.vy * fx
    const pull = ax * fy - ay * fx
    if (live) this.riverCheer(level, v, p!)
    if (p && v.pop && !p.pop) this.popFloat(v)
    const air = airborne(v.pop) * (calm ? 0.4 : 1), fling = v.pop * (calm ? 0 : 1)
    this.float.visible = !v.pop
    this.still = Math.hypot(this.vx, this.vy) < 0.3 ? this.still + dt : 0

    this.rig.position.set(v.x, 0.16 - sink + air + (calm ? 0 : Math.sin(this.clock * 2.3) * 0.05), -v.y)
    // Rock with the push, then turn; the order keeps the rocking level with the camera.
    const roll = calm ? 0 : THREE.MathUtils.clamp(-slide * 0.018 + Math.sin(this.clock * 1.7) * 0.02, -0.2, 0.2) - Math.sign(fix.d) * Math.min(1.2, sink * 0.14)
    const pitch = calm ? 0 : THREE.MathUtils.clamp(speed * 0.008, -0.1, 0.14)
    const q = this.rig.quaternion.setFromAxisAngle(tmpV.set(fx, 0, -fy), roll)
    q.multiply(tmpQ.setFromAxisAngle(tmpV.set(fy, 0, fx), pitch)).multiply(tmpQ.setFromAxisAngle(tmpV.set(0, 1, 0), v.a))
    this.pot.update(dt, this.clock, pull * k, Math.hypot(ax, ay) * k, 0, v.boost > 0)
    if (this.beans.length !== v.beans.length || this.beans.some((b, i) => b.kind !== v.beans[i].kind)) {
      this.clearBeans()
      this.beans = v.beans.map((b) => new Bean(b.kind))
      this.gauges = v.beans.map(() => gauge())
      for (const b of this.beans) { b.root.scale.setScalar(1.35); this.rig.add(b.root) }
      this.scene.add(...this.gauges)
    }
    v.beans.forEach((b, i) => {
      const bean = this.beans[i], was = p?.beans[i]?.at ?? b.at
      const pace = live ? Math.atan2(Math.sin(b.at - was), Math.cos(b.at - was)) / dt : 0
      const run = this.runs[i] = (this.runs[i] ?? 0) + ((Math.abs(pace) > 0.6 ? Math.sign(pace) : 0) - (this.runs[i] ?? 0)) * Math.min(1, dt * 12)
      // Little hops while running; a bigger one over anybody in the way.
      const over = v.beans.reduce((h, o, j) => j === i ? h : Math.max(h, 1 - Math.abs(Math.atan2(Math.sin(o.at - b.at), Math.cos(o.at - b.at))) / 0.6), 0)
      const hop = Math.abs(run) * (Math.abs(Math.sin(this.clock * 13 + i)) * 0.22 + over * 0.8)
      const far = RIM + fling * 0.9
      bean.root.position.set(Math.cos(b.at) * far, 1 + hop + fling * (i % 2) * 0.5, -Math.sin(b.at) * far)
      // Faces the middle, back to the water, and turns to look where it is running.
      bean.root.rotation.y = Math.atan2(-Math.cos(b.at), Math.sin(b.at)) + run * 1.1 + fling * 7
      bean.update(dt, {
        gas: b.gas, toot: b.toot, charge: b.charge, dir: Math.PI / 2, tilt: 0, vx: slide, vy: sink > 0.1 || v.pop ? -9 : speed * 0.35,
        asleep: false, clock: this.clock + i * 0.37, hat: people.get(b.slot)?.hat ?? 0,
      })
      const g = this.gauges[i], u = g.material.uniforms, [x, z] = this.riverSeat(v, i)
      g.position.set(x, 1.18 - sink, z)
      g.visible = !v.pop
      g.scale.setScalar(1.35)
      g.quaternion.copy(this.cam.quaternion)
      u.gas.value += (b.gas / 100 - u.gas.value) * Math.min(1, dt * 16)
      u.show.value += ((b.slot === mySlot ? 1 : b.gas > 99 ? 0 : 0.75) - u.show.value) * Math.min(1, dt * 8)
      if (b.toot && Math.random() < dt * 48) this.riverPuff(v, i, 1)
    })
    const mine = v.beans.find((b) => b.slot === mySlot)
    this.pointer.visible = !!mine && sink === 0 && !v.pop && !v.done
    if (mine) {
      // On the soup ahead: where a toot would send the raft right now.
      const a = v.a + mine.at + Math.PI, far = 2.7 + (mine.toot ? 0.35 : 0) + (calm ? 0 : Math.sin(this.clock * 5) * 0.08)
      this.pointer.position.set(v.x + Math.cos(a) * far, 0.14, -(v.y + Math.sin(a) * far))
      this.pointer.rotation.y = a
      this.pointer.scale.setScalar(mine.toot ? 1.25 : 1)
    }
    this.pot.tint(TEAM_POTS[0])
    this.haunting(null, dt, people)

    this.world!.update(v.t, dt, this.clock, v.checkpoint, v.peppers, calm)
    if (live && sink === 0 && !v.pop && Math.hypot(this.vx, this.vy) > 1.5 && this.clock - this.wakeAt > 0.13) {
      this.wakeAt = this.clock
      this.wake.add(v.x - fx * 1.2, 0.06, -(v.y - fy * 1.2), 2.5, this.splash[1], true, 1.5)
    }
    this.bubbles.update(dt, calm ? 0 : this.clock, live ? { x: v.x, y: v.y, r: 1.9 } : null, (b) => {
      this.combo = this.clock - this.comboAt < 1.6 ? this.combo + 1 : 0
      this.comboAt = this.clock
      this.onPop(this.combo)
      this.rings.add(b.x, 0.9, -b.y, b.r * 2.6, '#ffffff', true, 0.4)
      for (let n = 0; n < 7; n++) { const a = (n / 7) * 6.283; this.crumbs.add({ x: b.x + Math.cos(a) * b.r, y: 0.9, z: -b.y + Math.sin(a) * b.r, vx: Math.cos(a) * 2.4, vy: 2.4, vz: Math.sin(a) * 2.4, r: 0.04, life: 0.6 }, '#e4fbff') }
    })
    this.puffs.update(dt)
    this.crumbs.update(dt)
    this.paper.update(dt)
    this.rings.update(dt)
    this.wake.update(dt)

    // --- camera
    this.shake = Math.max(0, this.shake - dt * 2.2)
    const ease = this.snap ? 1 : 1 - Math.exp(-dt * 9)
    // Stay partly on the middle of the river so weaving left and right is easy to read.
    const mid = fix.d * 0.4, tx = v.x - Math.sin(fix.h) * mid, ty = v.y + Math.cos(fix.h) * mid
    if (this.snap || Math.hypot(tx - this.camX, ty - this.camY) > 12) { this.camX = tx; this.camY = ty }
    this.camX += (tx - this.camX) * ease
    this.camY += (ty - this.camY) * ease
    const pace = calm ? 0 : THREE.MathUtils.clamp(speed, 0, 12) / 12
    this.zoom += (pace - this.zoom) * (this.snap ? 1 : Math.min(1, dt * 2))
    this.snap = false
    const back = 9.5 + this.zoom * 2, up = 10.5 + this.zoom, j = () => (Math.random() - 0.5) * this.shake * 0.4
    this.cam.position.set(this.camX - fx * back + j(), up + j(), -(this.camY - fy * back))
    this.cam.lookAt(this.camX + fx * 5, 0.3, -(this.camY + fy * 5))
    this.sun.position.set(this.camX - 14, 30, -this.camY + 12)
    this.sun.target.position.set(this.camX + fx * 6, 0, -(this.camY + fy * 6))
    this.tags(v, mySlot, people, false)
    if (this.composer) this.composer.render(dt)
    else this.gl.render(this.scene, this.cam)
    this.last = v
  }

  /** Bang: torn icing, dough and sprinkles everywhere. */
  private popFloat(v: View): void {
    const hues = ['#ff8fb4', '#ff8fb4', '#e3a45c', '#fff4dc', '#ffd166', '#6cc5a1']
    for (let i = 0; i < 46; i++) {
      const a = i * 2.39996, s = 2 + Math.random() * 6, big = i < 20
      this.crumbs.add({ x: v.x + Math.cos(a) * 1.3, y: 0.7, z: -v.y - Math.sin(a) * 1.3, vx: Math.cos(a) * s, vy: 4 + Math.random() * 6, vz: -Math.sin(a) * s,
        r: big ? 0.22 + Math.random() * 0.2 : 0.06 + Math.random() * 0.06, life: 1.1 + Math.random() * 0.4 }, hues[i % (big ? 3 : 6)])
    }
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * 6.283
      this.puffs.add({ x: v.x + Math.cos(a), y: 0.7, z: -v.y + Math.sin(a), vx: Math.cos(a) * 7, vy: 1, vz: Math.sin(a) * 7, r: 0.3, life: 0.6 }, '#fff4e0')
    }
    this.rings.add(v.x, 0.5, -v.y, 6, '#ffffff', true, 0.45)
  }

  private riverCheer(level: Level, v: View, p: View): void {
    const got = v.peppers & ~p.peppers
    level.peppers.forEach(([x, y], i) => {
      if (!(got & (1 << i))) return
      this.rings.add(x, 1, -y, 3, '#ffd166', true)
      for (let k = 0; k < 18; k++) { const a = (k / 18) * 6.283; this.crumbs.add({ x, y: 1, z: -y, vx: Math.cos(a) * 5, vy: 4, vz: Math.sin(a) * 5, r: 0.07 + Math.random() * 0.06, life: 1 }, k & 1 ? '#ff4b3a' : '#ffd166') }
    })
    const party = (n: number, spread: number) => {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.283, s = spread * Math.random()
        this.paper.add({ x: v.x + Math.cos(a) * 2, y: 1.5, z: -v.y + Math.sin(a) * 2, vx: Math.cos(a) * s + this.vx * 0.6, vy: 5 + Math.random() * 6, vz: Math.sin(a) * s - this.vy * 0.6, r: 0.13 + Math.random() * 0.1, life: 1.8 + Math.random() }, HAPPY[i % HAPPY.length])
      }
    }
    if (v.checkpoint > p.checkpoint) { party(30, 5); this.rings.add(v.x, 0.4, -v.y, 5, '#ffe08a', true, 1) }
    if (v.done && !p.done) party(160, 9)
  }

  /** The rival pot: same models, see-through, a step behind the action so it never hides yours. */
  private haunting(v: View | null, dt: number, people: Map<number, Person>): void {
    const key = v ? v.beans.map((b) => `${b.slot}.${b.kind}`).join() : ''
    if (this.ghost && this.ghost.key !== key) {
      const g = this.ghost
      this.scene.remove(g.rig)
      g.beans.forEach((b) => b.dispose())
      g.extra.forEach((m) => m.dispose())
      g.pot.dispose()
      this.ghost = null
    }
    if (!v) return
    const k = Math.min(1, dt * 14)
    let g = this.ghost
    const fresh = !g
    if (!g) {
      g = this.ghost = { rig: new THREE.Group(), pot: new Pot(), beans: v.beans.map((b) => new Bean(b.kind)), extra: [], key, x: v.x, y: v.y, vx: 0, vy: 0 }
      g.pot.tint(TEAM_POTS[people.get(v.beans[0]?.slot)?.team ?? 1])
      g.rig.add(g.pot.root, ...g.beans.map((b) => b.root))
      this.scene.add(g.rig)
    }
    const jump = Math.hypot(v.x - g.x, v.y - g.y) > 3 || dt <= 0
    const ax = jump ? 0 : (v.x - g.x) / dt - g.vx, ay = jump ? 0 : (v.y - g.y) / dt - g.vy
    g.vx += ax * k
    g.vy += ay * k
    g.x = v.x
    g.y = v.y
    g.rig.position.set(v.x, v.y, -1.1)
    g.rig.rotation.z = v.a
    g.pot.update(dt, this.clock, ax * k, Math.hypot(ax, ay) * k, v.a, v.boost > 0)
    v.beans.forEach((b, i) => {
      const [sx, sy] = SEATS[v.beans.length][i]
      g.beans[i].root.position.set(sx, sy, 0.34)
      g.beans[i].update(dt, {
        gas: b.gas, toot: b.toot, charge: b.charge, dir: b.dir, tilt: v.a, vx: g.vx, vy: g.vy,
        asleep: false, clock: this.clock + 2 + i * 0.37, hat: people.get(b.slot)?.hat ?? 0,
      })
      if (b.toot && Math.random() < dt * 16) this.puff(v, i, b.dir, 0.7, -1.2)
    })
    if (fresh) g.extra = haunt(g.rig, new Set([...g.pot.materials, ...g.beans.map((b) => b.skin)]))
  }

  /** Steam vents, embers and frost near the camera. */
  private ambience(level: Level, t: number, dt: number, viewH: number): void {
    this.steamAcc += dt
    if (this.steamAcc < 0.045) return
    this.steamAcc = 0
    const near = (y: number) => Math.abs(y - this.camY) < viewH / 2 + 5
    for (const s of level.steam) {
      if (s.fx || !near(s.y + s.h / 2) || (!zoneOn(s, t) && Math.random() > 0.08)) continue
      const up = s.fy > 0
      this.puffs.add({ x: s.x + (Math.random() - 0.5) * s.w * 0.75, y: up ? s.y : s.y + s.h, z: -0.7 - Math.random() * 0.8, vx: 0, vy: up ? 15 : -13, vz: 0, r: 0.13 + Math.random() * 0.12, life: 1.3 }, up ? '#ffffff' : '#d3f3ff')
    }
    if (level.theme === 'stove' || level.theme === 'chimney') {
      if (Math.random() < 0.3) this.crumbs.add({ x: Math.random() * 10, y: this.camY - viewH / 2, z: -2 - Math.random() * 2, vx: 0, vy: 13, vz: 0, r: 0.03, life: 2.2 }, '#ffb056')
    }
  }

  private tags(v: View, mySlot: number, people: Map<number, Person>, title: boolean): void {
    this.emotes = this.emotes.filter((e) => e.until > this.clock)
    const used = new Set<number>()
    if (!title) for (const [i, b] of v.beans.entries()) {
      if (used.has(b.slot)) continue
      const e = this.emotes.find((q) => q.slot === b.slot)
      const text = e ? EMOTES[e.e] : people.size > 1 ? (b.slot === mySlot ? 'YOU' : people.get(b.slot)?.name ?? '') : ''
      if (!text) continue
      used.add(b.slot)
      const key = `${e ? 1 : 0}${text}`
      let l = this.labels.get(b.slot)
      if (l?.key !== key) {
        if (l) this.dropLabel(b.slot)
        l = { sprite: label(text, !!e), key }
        this.labels.set(b.slot, l)
        this.scene.add(l.sprite)
      }
      if (this.afloat) {
        const [x, z] = this.riverSeat(v, i)
        l.sprite.position.set(x, 2.3 + (people.get(b.slot)?.hat ? 0.4 : 0) + (e ? 0.4 : 0), z)
        l.sprite.scale.y = e ? 1 : 0.62
        l.sprite.scale.x = l.sprite.scale.y * ((l.sprite.material.map!.image as HTMLCanvasElement).width / 88)
        continue
      }
      const [x, y] = this.seat(v, i)
      l.sprite.position.set(Math.min(8.6, Math.max(1.4, x)), y + (people.get(b.slot)?.hat ? 1.35 : 1.05) + (e ? 0.25 : 0), 1.3)
    }
    for (const slot of [...this.labels.keys()]) if (!used.has(slot)) this.dropLabel(slot)
  }

  private dropLabel(slot: number): void {
    const l = this.labels.get(slot)!
    this.scene.remove(l.sprite)
    l.sprite.material.map?.dispose()
    l.sprite.material.dispose()
    this.labels.delete(slot)
  }
}

function arrow(): THREE.Mesh {
  const s = new THREE.Shape()
  s.moveTo(-0.3, 0.62); s.lineTo(0.55, 0); s.lineTo(-0.3, -0.62); s.lineTo(-0.02, 0); s.closePath()
  const m = new THREE.Mesh(new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#fffbe8', transparent: true, opacity: 0.92, depthWrite: false, toneMapped: false }))
  m.renderOrder = 2
  return m
}

const tmpV = new THREE.Vector3(), tmpQ = new THREE.Quaternion()
/** Strings of bubbles that mark a pleasing line down the river. */
function riverBubbles(level: Level): { x: number; y: number; r: number }[] {
  const c = level.river!, out: { x: number; y: number; r: number }[] = []
  for (let s = 14; s < level.exit; s += 2.3) {
    if (Math.floor(s / 14) % 3 === 2) continue
    const p = c.samples[Math.round(s * 2)], d = Math.sin(s * 0.21) * p.w * 0.55
    const x = p.x + Math.sin(p.h) * d, y = p.y - Math.cos(p.h) * d
    if (c.bumpers.every((b) => Math.hypot(b.x - x, b.y - y) > b.r + 0.8) && level.peppers.every(([a, b]) => Math.hypot(a - x, b - y) > 1.6)) out.push({ x, y, r: 0.3 + (out.length % 3) * 0.07 })
  }
  return out
}

function gauge(): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.6), new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, uniforms: { gas: { value: 1 }, show: { value: 0 } },
    vertexShader: 'varying vec2 u; void main(){u=(uv-.5)*2.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec2 u; uniform float gas,show; void main(){ float r=length(u), w=fwidth(r);
      float ring=smoothstep(.055+w,.055,abs(r-.86)); float a=fract(atan(u.x,u.y)/6.28318+1.);
      vec3 full=mix(vec3(1.,.33,.22),vec3(.72,1.,.45),smoothstep(.12,.4,gas));
      float lit=step(a,gas); gl_FragColor=vec4(mix(vec3(.2,.1,.15),full,lit), ring*show*mix(.35,.95,lit));
      #include <colorspace_fragment>
    }`,
  }))
  m.renderOrder = 9
  return m
}

function label(text: string, loud: boolean): THREE.Sprite {
  const cv = document.createElement('canvas'), c = cv.getContext('2d')!
  const font = '800 52px ui-rounded, "Trebuchet MS", system-ui, sans-serif'
  c.font = font
  cv.width = Math.ceil(c.measureText(text).width) + 56
  cv.height = 88
  c.font = font
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  if (loud) { c.fillStyle = '#fff4dc'; c.beginPath(); c.roundRect(2, 2, cv.width - 4, 84, 40); c.fill() }
  else { c.lineWidth = 12; c.lineJoin = 'round'; c.strokeStyle = 'rgba(60,30,40,.75)'; c.strokeText(text, cv.width / 2, 46) }
  c.fillStyle = loud ? '#3b2a26' : '#fff4dc'
  c.fillText(text, cv.width / 2, 46)
  const map = new THREE.CanvasTexture(cv)
  map.colorSpace = THREE.SRGBColorSpace
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthTest: false, toneMapped: false }))
  const h = loud ? 0.85 : 0.5
  s.scale.set((h * cv.width) / cv.height, h, 1)
  s.renderOrder = 10
  return s
}

// ---------- still portraits for the menus ----------
let studioGl: { gl: THREE.WebGLRenderer; scene: THREE.Scene; cam: THREE.PerspectiveCamera } | null = null
function portrait(target: HTMLCanvasElement, subject: THREE.Object3D, size: number, y: number): void {
  if (!studioGl) {
    const gl = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true })
    gl.toneMapping = THREE.NeutralToneMapping
    const scene = new THREE.Scene()
    scene.environment = studio(gl)
    scene.environmentIntensity = 0.75
    const key = new THREE.DirectionalLight('#fff3de', 2.4)
    key.position.set(-3, 5, 6)
    scene.add(key)
    studioGl = { gl, scene, cam: new THREE.PerspectiveCamera(20, 1, 0.1, 30) }
  }
  const { gl, scene, cam } = studioGl
  gl.setSize(target.width, target.height, false)
  cam.aspect = target.width / target.height
  cam.position.set(0.25, y + 0.35, size / 2 / Math.tan(THREE.MathUtils.degToRad(10)))
  cam.lookAt(0, y, 0)
  cam.updateProjectionMatrix()
  scene.add(subject)
  gl.render(scene, cam)
  scene.remove(subject)
  const c = target.getContext('2d')!
  c.clearRect(0, 0, target.width, target.height)
  c.drawImage(gl.domElement, 0, 0)
}

/** Menus redraw often, so each portrait is rendered once and then copied. */
const shots = new Map<string, HTMLCanvasElement>()
function cached(key: string, cv: HTMLCanvasElement, render: (c: HTMLCanvasElement) => void): void {
  let shot = shots.get(key)
  if (!shot) {
    shot = document.createElement('canvas')
    shot.width = cv.width
    shot.height = cv.height
    render(shot)
    shots.set(key, shot)
  }
  cv.getContext('2d')!.drawImage(shot, 0, 0)
}
export const beanPortrait = (cv: HTMLCanvasElement, kind: number, hat: number) => cached(`b${kind}.${hat}`, cv, (c) => drawBeanPortrait(c, kind, hat))
export const hatPortrait = (cv: HTMLCanvasElement, hat: number) => cached(`h${hat}`, cv, (c) => drawHatPortrait(c, hat))

export const trophy = (cv: HTMLCanvasElement) => cached('trophy', cv, (c) => { const h = makeHat(7); if (h) portrait(c, h, 0.68, 0.27) })

function drawBeanPortrait(cv: HTMLCanvasElement, kind: number, hat: number): void {
  const b = new Bean(kind)
  b.update(0.001, { gas: 100, toot: false, charge: 0, dir: Math.PI / 2, tilt: 0, vx: 0, vy: 0, asleep: false, clock: 1.2, hat })
  portrait(cv, b.root, hat ? 1.75 : 1.45, hat ? 0.18 : 0)
  b.dispose()
}
function drawHatPortrait(cv: HTMLCanvasElement, hat: number): void {
  const h = makeHat(hat)
  if (h) portrait(cv, h, 0.82, 0.2)
}
