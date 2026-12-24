import * as THREE from 'three'
import { BEANS } from '../render'
import { clay, glaze } from './materials'

const R = 0.43
/** Half-width, half-height, half-depth of each bean. */
const SIZE: [number, number, number][] = [[1.02, 1, 0.98], [1.26, 0.84, 0.86], [0.95, 1.12, 0.88], [0.82, 1.26, 0.82]]

const bodies: THREE.BufferGeometry[] = []
function bodyGeometry(kind: number): THREE.BufferGeometry {
  if (bodies[kind]) return bodies[kind]
  const g = new THREE.SphereGeometry(R, 40, 28)
  const p = g.attributes.position as THREE.BufferAttribute
  const [sx, sy, sz] = SIZE[kind]
  const colors = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i)
    const z = p.getZ(i)
    // Speckles and a warmer belly come from vertex colour, so no texture is needed.
    const n = Math.sin(x * 31 + 1) * Math.sin(y * 27 + 2) * Math.sin(z * 29)
    const spot = kind === 0 && n > 0.42 ? 0.62 : 1
    const belly = 0.86 + 0.14 * THREE.MathUtils.smoothstep(y / R, -1, 0.2)
    colors.set([spot * belly, spot * belly, spot * belly], i * 3)
    x *= sx
    y *= sy
    if (kind === 2) x += 0.2 * R * (1 - 2 * (y / (R * sy)) ** 2)
    p.setXYZ(i, x, y, z * sz)
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  g.computeVertexNormals()
  return (bodies[kind] = g)
}

const ball = new THREE.SphereGeometry(1, 20, 14)
const smile = new THREE.TorusGeometry(0.07, 0.014, 8, 16, Math.PI)
const arm = new THREE.CapsuleGeometry(0.042, 0.2, 4, 10)
arm.translate(0, -0.13, 0)
const INK = '#35222a'

export interface BeanMood {
  gas: number; toot: boolean; charge: number; dir: number; tilt: number
  vx: number; vy: number; asleep: boolean; clock: number; hat: number
}

const mesh = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, s: number | [number, number, number] = 1) => {
  const o = new THREE.Mesh(g, m)
  o.position.set(x, y, z)
  if (typeof s === 'number') o.scale.setScalar(s); else o.scale.set(...s)
  o.castShadow = true
  return o
}

/** A bean with a face, noodly arms and springy flesh. */
export class Bean {
  readonly root = new THREE.Group()
  private flesh = new THREE.Group()
  private eyes: THREE.Group[] = []
  private pupils: THREE.Mesh[] = []
  private cheeks: THREE.Mesh[] = []
  private arms: THREE.Mesh[] = []
  private grin: THREE.Mesh
  private oh: THREE.Mesh
  private snore: THREE.Mesh
  readonly skin: THREE.MeshPhysicalMaterial
  private base: THREE.Color
  private hat: THREE.Object3D | null = null
  private hatId = -1
  private squash = 0
  private squashV = 0
  private lean = 0
  private leanV = 0
  private pvx = 0
  private pvy = 0

  constructor(readonly kind: number) {
    const [sx, sy, sz] = SIZE[kind]
    this.skin = glaze(BEANS[kind].body).clone()
    this.skin.vertexColors = true
    this.base = this.skin.color.clone()
    const body = mesh(bodyGeometry(kind), this.skin)
    body.receiveShadow = true
    this.flesh.add(body)
    const front = (x: number, y: number) => R * sz * Math.sqrt(Math.max(0.05, 1 - (x / (R * sx)) ** 2 - (y / (R * sy)) ** 2))
    const ox = kind === 2 ? 0.07 : 0
    const eyeY = 0.09
    for (const s of [-1, 1]) {
      const e = new THREE.Group()
      const x = s * 0.145
      e.position.set(x + ox, eyeY, front(x, eyeY) - 0.035)
      e.add(mesh(ball, glaze('#ffffff'), 0, 0, 0, [0.115, 0.125, 0.08]))
      const pupil = mesh(ball, glaze(INK), 0, 0, 0.055, 0.058)
      pupil.add(mesh(ball, clay('#ffffff', { emissive: '#ffffff' }), 0.3, 0.4, 0.72, 0.3))
      e.add(pupil)
      this.eyes.push(e)
      this.pupils.push(pupil)
      const cx = s * 0.25
      const cheek = mesh(ball, clay('#ff8e8e', { rough: 0.8 }), cx + ox, -0.07, front(cx, -0.07) - 0.03, [0.065, 0.045, 0.04])
      cheek.castShadow = false
      this.cheeks.push(cheek)
      const a = mesh(arm, this.skin, s * R * sx * 0.82 + ox, -0.04, 0.1)
      this.arms.push(a)
      this.flesh.add(e, cheek, a)
    }
    this.grin = mesh(smile, clay(INK), ox, -0.06, front(0, -0.12) + 0.005)
    this.grin.rotation.z = Math.PI
    this.oh = mesh(ball, clay('#6b2230'), ox, -0.12, front(0, -0.12) - 0.012, [0.05, 0.065, 0.03])
    this.snore = mesh(ball, new THREE.MeshStandardMaterial({ color: '#dff6ff', transparent: true, opacity: 0.55, roughness: 0.05 }), ox + 0.09, -0.03, front(0, 0) + 0.06, 0.1)
    this.snore.castShadow = false
    this.flesh.add(this.grin, this.oh, this.snore)
    this.root.add(this.flesh)
  }

  poke(v: number): void { this.squashV -= v }

  update(dt: number, m: BeanMood): void {
    // Two damped springs: one for squash, one for lean. Everything jiggly follows from these.
    const h = Math.min(dt, 1 / 30)
    const ax = (m.vx - this.pvx), ay = (m.vy - this.pvy)
    this.pvx = m.vx
    this.pvy = m.vy
    this.squashV += THREE.MathUtils.clamp(-ay * 0.55, -5, 5)
    this.leanV += THREE.MathUtils.clamp(-ax * 0.5, -4, 4)
    this.squashV += (-this.squash * 260 - this.squashV * 9) * h
    this.leanV += (-this.lean * 190 - this.leanV * 8) * h
    this.squash = THREE.MathUtils.clamp(this.squash + this.squashV * h, -0.32, 0.38)
    this.lean = THREE.MathUtils.clamp(this.lean + this.leanV * h, -0.5, 0.5)
    const buzz = m.toot ? Math.sin(m.clock * 62) * 0.018 : 0
    const breathe = Math.sin(m.clock * (m.asleep ? 1.6 : 2.4) + this.kind) * (m.asleep ? 0.045 : 0.018)
    const swell = 1 + m.charge * 0.42 + (m.charge > 0.9 ? Math.sin(m.clock * 40) * 0.02 : 0)
    const sy = 1 + this.squash + breathe + buzz
    const sx = 1 / Math.sqrt(Math.max(0.4, sy))
    this.flesh.scale.set(sx * swell, sy * swell, sx * swell)
    this.flesh.rotation.z = this.lean * 0.7 + (m.asleep ? 0.12 : 0)
    this.flesh.rotation.y = Math.cos(m.dir - m.tilt) * 0.3 * (m.toot ? 1 : 0.4)
    this.skin.color.copy(this.base).lerp(RED, m.charge * 0.75)

    const worry = m.gas < 25
    const blink = m.asleep || (m.clock * 0.9 + this.kind * 0.8) % 3.6 < 0.13
    this.eyes.forEach((e, i) => {
      const wide = m.vy < -7 ? 1.4 : worry ? 1.22 : m.toot ? 1.08 : 1
      e.scale.set(wide, blink ? 0.12 : wide * (m.charge > 0.2 ? 0.6 : 1), 1)
      const p = this.pupils[i]
      p.scale.setScalar(0.058 * (worry || m.vy < -7 ? 0.68 : 1))
      p.position.x = Math.cos(m.dir - m.tilt) * 0.035
      p.position.y = Math.sin(m.dir - m.tilt) * 0.035
      this.cheeks[i].scale.set(0.065, 0.045, 0.04).multiplyScalar(m.toot || m.charge > 0 ? 1.75 : 1)
      // Arms hang on calmly, wave when falling and strain when tooting.
      const s = i ? 1 : -1
      const fall = THREE.MathUtils.clamp(-m.vy / 7, 0, 1)
      this.arms[i].rotation.z = s * (0.5 + fall * 2.1 + Math.sin(m.clock * (6 + fall * 22) + i * 2) * (0.08 + fall * 0.4) + (m.toot ? 0.5 : 0))
    })
    const open = !m.asleep && (m.toot || m.charge > 0 || m.vy < -7)
    this.oh.visible = open
    this.grin.visible = !open
    this.grin.rotation.z = worry && !m.asleep ? 0 : Math.PI
    this.grin.position.y = worry && !m.asleep ? -0.16 : -0.06
    if (open) this.oh.scale.set(0.05, 0.065, 0.03).multiplyScalar(m.vy < -7 ? 1.5 : 1 + buzz * 8)
    this.snore.visible = m.asleep
    if (m.asleep) this.snore.scale.setScalar(0.03 + 0.09 * (0.5 + 0.5 * Math.sin(m.clock * 1.6 + this.kind)))

    if (m.hat !== this.hatId) {
      if (this.hat) this.flesh.remove(this.hat)
      this.hatId = m.hat
      this.hat = makeHat(m.hat)
      if (this.hat) {
        this.hat.position.set(this.kind === 2 ? -0.02 : 0, R * SIZE[this.kind][1] * 0.86, 0)
        this.flesh.add(this.hat)
      }
    }
    if (this.hat) this.hat.rotation.z = -this.lean * 0.5
  }

  dispose(): void { this.skin.dispose(); (this.snore.material as THREE.Material).dispose() }
}
const RED = new THREE.Color('#ff5a3c')

const hatCache = new Map<number, THREE.Group>()
export function makeHat(id: number): THREE.Object3D | null {
  if (id < 1 || id > 8) return null
  if (!hatCache.has(id)) hatCache.set(id, buildHat(id))
  return hatCache.get(id)!.clone()
}
const lathe = (pts: [number, number][], n = 28) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), n)

function put7(g: THREE.Group, gold: THREE.Material): void {
  g.add(mesh(lathe([[0, 0], [0.19, 0], [0.17, 0.06], [0.1, 0.08], [0, 0.08]]), glaze('#7a4a3a')))
  const pickle = mesh(new THREE.CapsuleGeometry(0.115, 0.26, 8, 20), gold, 0, 0.32)
  pickle.rotation.z = 0.16
  for (let i = 0; i < 16; i++) {
    const a = i * 2.4, y = -0.17 + (i / 15) * 0.34
    pickle.add(mesh(ball, gold, Math.cos(a) * 0.112, y, Math.sin(a) * 0.112, 0.024))
  }
  g.add(pickle)
}

function buildHat(id: number): THREE.Group {
  const g = new THREE.Group()
  const cyl = (r: number, h: number) => new THREE.CylinderGeometry(r, r, h, 14)
  if (id === 1) {
    const m = clay('#ffc94d', { rough: 0.55 })
    g.add(mesh(new THREE.TorusGeometry(0.21, 0.045, 10, 28).rotateX(Math.PI / 2), m, 0, 0.02))
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2
      g.add(mesh(new THREE.ConeGeometry(0.085, 0.24, 12), m, Math.cos(a) * 0.21, 0.13, Math.sin(a) * 0.21))
      g.add(mesh(ball, glaze(i & 1 ? '#ff7f7f' : '#7fd0ff'), Math.cos(a) * 0.21, 0.27, Math.sin(a) * 0.21, 0.035))
    }
  } else if (id === 2) {
    const m = glaze('#a7dcef')
    m.side = THREE.DoubleSide
    g.add(mesh(lathe([[0.25, 0], [0.24, 0.08], [0.15, 0.27], [0.12, 0.28], [0, 0.28]]), m))
    g.add(mesh(new THREE.TorusGeometry(0.25, 0.018, 8, 30).rotateX(Math.PI / 2), clay('#ffc94d', { rough: 0.25, metal: 0.8 })))
    g.add(mesh(new THREE.TorusGeometry(0.075, 0.02, 8, 18), m, 0.27, 0.15))
  } else if (id === 3) {
    const cone = lathe([[0.26, 0], [0.24, 0.12], [0.16, 0.3], [0.07, 0.46], [0, 0.53]])
    const p = cone.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + p.getY(i) ** 2 * 0.9)
    cone.computeVertexNormals()
    g.add(mesh(cone, glaze('#f0433a')))
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2
      g.add(mesh(ball, clay('#5fae4c'), Math.cos(a) * 0.23, 0, Math.sin(a) * 0.23, [0.08, 0.035, 0.08]))
    }
  } else if (id === 4) {
    const m = clay('#f28cb8', { rough: 0.95 })
    for (let i = 0; i < 5; i++) g.add(mesh(new THREE.TorusGeometry(0.255 * Math.cos(i * 0.29), 0.05, 8, 26).rotateX(Math.PI / 2), i === 1 ? clay('#fff4dc', { rough: 0.95 }) : m, 0, i * 0.07))
    g.add(mesh(ball, clay('#fff4dc', { rough: 1 }), 0, 0.37, 0, 0.09))
  } else if (id === 5) {
    const steel = clay('#dfe5ee', { rough: 0.22, metal: 0.85 })
    g.add(mesh(new THREE.SphereGeometry(0.27, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), steel))
    g.add(mesh(new THREE.TorusGeometry(0.28, 0.028, 8, 30).rotateX(Math.PI / 2), steel))
    for (let row = 0; row < 2; row++) for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + row * 0.3, e = 0.4 + row * 0.45
      g.add(mesh(ball, clay('#4e5666'), Math.cos(a) * Math.cos(e) * 0.265, Math.sin(e) * 0.265, Math.sin(a) * Math.cos(e) * 0.265, 0.02))
    }
  } else if (id === 8) {
    g.add(mesh(new THREE.TorusGeometry(0.2, 0.09, 14, 32).rotateX(Math.PI / 2), clay('#e3a45c'), 0, 0.08))
    g.add(mesh(new THREE.TorusGeometry(0.2, 0.093, 14, 32).rotateX(Math.PI / 2), glaze('#ff8fb4'), 0, 0.1, 0, [1, 0.9, 1]))
    for (let i = 0; i < 12; i++) { const a = i * 2.4; g.add(mesh(ball, glaze(['#fff4dc', '#ffd166', '#6cc5a1'][i % 3]), Math.cos(a) * 0.21, 0.19, Math.sin(a) * 0.21, 0.018)) }
  } else if (id === 7) {
    // The Golden Gherkin: a knobbly pickle on a little plinth.
    const gold = clay('#ffc23a', { rough: 0.2, metal: 0.85 })
    put7(g, gold)
  } else {
    const gold = clay('#ffb83d', { rough: 0.25, metal: 0.75 })
    g.add(mesh(cyl(0.015, 0.34), gold, 0, 0.15), mesh(cyl(0.014, 0.42).rotateZ(Math.PI / 2), gold, 0, 0.16))
    g.add(mesh(new THREE.ConeGeometry(0.045, 0.1, 10).rotateZ(-Math.PI / 2), gold, 0.24, 0.16))
    const s = new THREE.Shape()
    s.moveTo(-0.2, 0.2); s.quadraticCurveTo(-0.26, 0.06, -0.1, 0.02); s.lineTo(0.05, 0.02); s.quadraticCurveTo(0.16, 0.06, 0.13, 0.2)
    s.lineTo(0.2, 0.22); s.lineTo(0.13, 0.27); s.lineTo(0.06, 0.29); s.quadraticCurveTo(0.03, 0.12, -0.06, 0.14); s.closePath()
    g.add(mesh(new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2 }), glaze('#f26a4b'), 0, 0.3, -0.015))
  }
  return g
}
