import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { type Block, type Level, critterPose, moverPose, zoneOn, zonePhase } from '../sim/levels'
import { LOOKS, type Theme, clay, glaze, grain, seeded, stripes, wall } from './materials'

const DEPTH = 2.4
const BACK = -5.5
export const ball = new THREE.SphereGeometry(1, 24, 16)
const V = (x: number, y: number) => new THREE.Vector2(x, y)
export const lathe = (pts: [number, number][], n = 32) => new THREE.LatheGeometry(pts.map(([x, y]) => V(x, y)), n)
export const box = (w: number, h: number, d: number, r = 0.15) => new RoundedBoxGeometry(w, h, d, 4, Math.min(r, w / 2.01, h / 2.01, d / 2.01))

export function put(parent: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, s: number | [number, number, number] = 1): THREE.Mesh {
  const o = new THREE.Mesh(g, m)
  o.position.set(x, y, z)
  if (typeof s === 'number') o.scale.setScalar(s); else o.scale.set(...s)
  o.castShadow = o.receiveShadow = true
  parent.add(o)
  return o
}

/** The top of every ledge is exactly where the physics says it is; the rest is decoration. */
function ledge(b: Block, theme: Theme, moving: boolean, seed: number): THREE.Group {
  const g = new THREE.Group()
  const L = LOOKS[theme]
  const bump = grain()
  const r = seeded(seed + 3)
  if (moving) {
    if (theme === 'roof') { cloud(g, b, r, '#ffe3f0'); return g }
    const m = clay('#ffd166', { rough: 0.35, map: stripes() })
    put(g, box(b.w, b.h, DEPTH * 0.8, 0.22), m)
    for (const s of [-1, 1]) if (b.w > 1.2) put(g, ball, glaze('#ff7a59'), s * (b.w / 2 - 0.28), 0, DEPTH * 0.4, 0.16)
    return g
  }
  if (theme === 'roof') { cloud(g, b, r, L.ledge); return g }
  const tall = b.h > 1.4
  if (theme === 'sink') {
    // A washing-up sponge: soft yellow below, green scourer on top.
    put(g, box(b.w, b.h * 0.72, DEPTH, 0.16), clay(L.ledge, { rough: 0.95, bump, bumpScale: 5 }), 0, -b.h * 0.14)
    put(g, box(b.w, b.h * 0.32, DEPTH, 0.1), clay(L.lip, { rough: 1, bump, bumpScale: 7 }), 0, b.h * 0.34)
    for (let i = 0; i < b.w * 3; i++) put(g, ball, clay('#e0ac37', { rough: 1 }), (r() - 0.5) * (b.w - 0.4), -b.h * (0.02 + r() * 0.34), DEPTH / 2, [0.04 + r() * 0.05, 0.03 + r() * 0.04, 0.015]).castShadow = false
  } else if (theme === 'drawer') {
    put(g, box(b.w, b.h, DEPTH, 0.24), clay(L.ledge, { rough: 0.22, metal: 0.75 }))
    put(g, box(b.w - 0.5, b.h * 0.3, 0.12, 0.08), clay(L.lip, { rough: 0.3, metal: 0.7 }), 0, 0, DEPTH / 2)
  } else if (theme === 'stove') {
    put(g, box(b.w, b.h, DEPTH, 0.2), clay(L.ledge, { rough: 0.5, metal: 0.35, bump, bumpScale: 2 }))
    put(g, box(b.w - 0.15, 0.1, DEPTH + 0.08, 0.05), clay(L.lip, { rough: 0.3, metal: 0.6 }), 0, tall ? 0 : -b.h * 0.12)
  } else if (theme === 'fridge') {
    // Jelly slab with fruit set inside.
    const jelly = new THREE.MeshPhysicalMaterial({ color: L.ledge, roughness: 0.08, clearcoat: 1, transparent: true, opacity: 0.8 })
    for (let i = 0; i < b.w * 1.3; i++) put(g, ball, glaze(['#fff0c9', '#ffb648', '#8fd45f'][i % 3]), (r() - 0.5) * (b.w - 0.7), (r() - 0.5) * b.h * 0.3, 0.3 + r() * 0.5, 0.13 + r() * 0.06)
    put(g, box(b.w, b.h, DEPTH, 0.26), jelly).renderOrder = 1
  } else {
    const n = Math.max(1, Math.round(b.w / 1.5))
    for (let i = 0; i < n; i++) put(g, box(b.w / n - 0.05, b.h, DEPTH + (i & 1 ? 0.1 : 0), 0.12), clay(i & 1 ? L.ledge : '#b7a493', { rough: 0.95, bump, bumpScale: 5 }), (i + 0.5) * (b.w / n) - b.w / 2)
    put(g, box(b.w * 0.6, 0.09, DEPTH * 0.7, 0.045), clay('#7aa05a', { rough: 1, bump, bumpScale: 6 }), (r() - 0.5) * b.w * 0.3, b.h / 2 - 0.02)
  }
  return g
}

function cloud(g: THREE.Group, b: Block, r: () => number, color: string): void {
  const m = clay(color, { rough: 1, emissive: '#ff9f8a', glow: 0.05 })
  put(g, box(b.w, b.h, DEPTH, b.h / 2), m)
  const n = Math.ceil(b.w * 2.2)
  for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n - 0.5) * (b.w - 0.5)
    const s = 0.34 + r() * 0.26
    put(g, ball, m, x, -0.12 - r() * 0.12, DEPTH * 0.34 + r() * 0.25, [s * 1.2, s, s])
  }
}

function pan(g: THREE.Object3D, x: number, y: number, z: number, s: number, color: string): void {
  const p = new THREE.Group()
  put(p, lathe([[0, 0], [0.9, 0], [1, 0.28], [1.05, 0.28], [0.95, -0.08], [0, -0.1]]).rotateX(Math.PI / 2), clay(color, { rough: 0.28, metal: 0.7 }))
  put(p, box(0.24, 1.5, 0.14, 0.07), clay('#5b3b32', { rough: 0.6 }), 0, 1.7, 0.05)
  p.position.set(x, y, z)
  p.scale.setScalar(s)
  p.rotation.z = (x > 5 ? 1 : -1) * 0.12
  g.add(p)
}

function jar(g: THREE.Object3D, x: number, y: number, z: number, s: number, color: string): void {
  put(g, lathe([[0, 0], [0.55, 0], [0.62, 0.1], [0.62, 1.1], [0.45, 1.3], [0.45, 1.45], [0, 1.45]]), glaze(color), x, y, z, s)
  put(g, lathe([[0, 0], [0.52, 0], [0.52, 0.26], [0, 0.28]]), clay('#fff4dc', { rough: 0.5 }), x, y + 1.42 * s, z, s)
}

/** One 9 m stretch of scenery behind the climb. */
function scenery(theme: Theme, i: number, r: () => number): THREE.Group {
  const g = new THREE.Group()
  const side = i & 1 ? 1 : -1
  const X = 5 + side * 2.7
  const z = BACK + 1.1
  if (theme === 'sink') {
    const flip = side
    const path = new THREE.CatmullRomCurve3([[5 + 3.3 * flip, -0.2], [5 + 3.3 * flip, 2.6], [5 + 2.4 * flip, 3.7], [5 - 2.4 * flip, 4.3], [5 - 3.3 * flip, 5.5], [5 - 3.3 * flip, 8.9]].map(([x, y]) => new THREE.Vector3(x, y, z)), false, 'catmullrom', 0.35)
    const chrome = clay('#e9f0f2', { rough: 0.16, metal: 0.85 })
    put(g, new THREE.TubeGeometry(path, 60, 0.42, 18), chrome)
    for (const [x, y] of [[5 + 3.3 * flip, 2], [5 - 3.3 * flip, 6.3]]) put(g, new THREE.TorusGeometry(0.48, 0.13, 12, 28).rotateX(Math.PI / 2), clay('#f2a65a', { rough: 0.25, metal: 0.7 }), x, y, z)
    jar(g, 5 + 1.6 * flip, 5.2, z - 0.2, 0.85, ['#ff9bb0', '#8fc7ff', '#c4a5ff'][i % 3])
  } else if (theme === 'drawer') {
    const steel = clay('#f2f5fa', { rough: 0.18, metal: 0.85 })
    const u = new THREE.Group()
    put(u, box(0.36, 5, 0.18, 0.09), steel, 0, 0)
    if (i % 3 === 0) put(u, ball, steel, 0, 3.1, 0, [0.85, 1.25, 0.22])
    else if (i % 3 === 1) {
      put(u, box(1.4, 0.5, 0.18, 0.09), steel, 0, 2.6)
      for (let k = 0; k < 4; k++) put(u, box(0.2, 1.5, 0.16, 0.08), steel, -0.58 + k * 0.386, 3.4)
    } else for (let k = 0; k < 5; k++) put(u, new THREE.TorusGeometry(0.85, 0.055, 8, 30), steel, 0, 3.2, 0, [1, 1.35, 1]).rotation.y = (k / 5) * Math.PI
    u.position.set(X, 4.2, z + 0.1)
    u.rotation.z = side * 0.35
    g.add(u)
    put(g, lathe([[0, 0], [0.55, 0], [0.6, 0.4], [0, 0.6]]), glaze(['#ff8a73', '#7ec8a5', '#ffd166'][i % 3]), 10 - X, 2.5, z - 0.3).rotation.x = Math.PI / 2
  } else if (theme === 'stove') {
    pan(g, X, 3.4, z, 1.15, ['#f0925a', '#7fa8d6', '#e86a78'][i % 3])
    put(g, new THREE.CylinderGeometry(0.09, 0.09, 10.6, 12).rotateZ(Math.PI / 2), clay('#f7c98b', { rough: 0.25, metal: 0.8 }), 5, 6.4, z - 0.1)
    jar(g, 10 - X, 6.7, z, 0.75, ['#ffcb5c', '#ff8f6b', '#8ccf7e'][i % 3])
  } else if (theme === 'fridge') {
    put(g, box(10, 0.18, 2, 0.08), clay('#ffffff', { rough: 0.1, opacity: 0.6 }), 5, 1, z)
    jar(g, X, 1.1, z + 0.1, 1.05, ['#ff8fa5', '#ffc65c', '#a68cf0'][i % 3])
    for (let k = 0; k < 3; k++) put(g, ball, glaze(['#fff1df', '#ffe0c2'][k & 1]), 10 - X + (k - 1) * 0.85, 1.6, z + 0.3, [0.4, 0.52, 0.4])
    put(g, ball, clay('#9ad66b', { rough: 0.8 }), 5, 5.6, z, [0.9, 0.8, 0.8])
  } else if (theme === 'chimney') {
    for (let k = 0; k < 5; k++) put(g, box(1.5, 0.75, 0.5 + r() * 0.5, 0.1), clay(['#c98267', '#b86d55', '#d99a7c'][k % 3], { rough: 0.95, bump: grain(), bumpScale: 5 }), 0.8 + r() * 8.4, r() * 8.5, BACK + 0.2)
    put(g, new THREE.TorusGeometry(0.4, 0.1, 10, 24), clay('#6b6470', { rough: 0.4, metal: 0.7 }), X, 4.5, BACK + 0.6)
  } else {
    for (let k = 0; k < 4; k++) {
      const c = new THREE.Group(), x = -2 + r() * 14, m = clay(['#f0a3ae', '#b58ad0', '#f7b795'][k % 3], { rough: 1, emissive: '#d9607f', glow: 0.12 })
      for (const [px, py, s] of [[-1, 0, 0.7], [0, 0.3, 1.05], [1.1, 0, 0.75], [0.4, -0.25, 0.8]]) put(c, ball, m, px, py, 0, [s * 1.2, s * 0.85, s * 0.7]).castShadow = false
      c.position.set(x, r() * 8.5, BACK - 3 - r() * 7)
      g.add(c)
    }
  }
  return g
}

const flameMat = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NormalBlending,
  uniforms: { t: { value: 0 }, on: { value: 0 }, seed: { value: Math.random() * 9 } },
  vertexShader: 'varying vec2 u; void main(){u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `varying vec2 u; uniform float t,on,seed;
    float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}
    float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
    void main(){
      float y=u.y/max(on,.001); float x=(u.x-.5)*2.;
      x+=(n(vec2(u.x*2.+seed,u.y*3.-t*3.))-.5)*.9*y;
      float body=(1.-y)*(.55+.45*smoothstep(0.,.18,y))+ (n(vec2(u.x*4.+seed,u.y*4.-t*5.))-.5)*.35*y;
      float d=body-abs(x)*.75;
      float a=smoothstep(.0,.07,d);
      vec3 c=mix(vec3(1.,.27,.16),vec3(1.,.62,.15),smoothstep(.06,.26,d));
      c=mix(c,vec3(1.,.93,.6),smoothstep(.26,.5,d));
      gl_FragColor=vec4(c*1.7,a*step(y,1.));
      #include <colorspace_fragment>
    }`,
})

interface Springy { group: THREE.Object3D; b: Block; y: number; v: number; moving: boolean }

/** Everything in a level except the pot, the beans and loose particles. */
export class World {
  readonly root = new THREE.Group()
  private ledges: Springy[] = []
  private flames: { mat: THREE.ShaderMaterial; burner: THREE.MeshStandardMaterial; i: number }[] = []
  private streaks: { mesh: THREE.InstancedMesh; i: number }[] = []
  private ladles: { g: THREE.Group; mat: THREE.MeshStandardMaterial; swing: number; v: number; lit: boolean }[] = []
  private peppers: THREE.Group[] = []
  private critters: { g: THREE.Group; wings: THREE.Object3D[] }[] = []
  private flags: THREE.Object3D[] = []
  private own: THREE.Material[] = []

  constructor(readonly level: Level) {
    const { theme } = level
    const L = LOOKS[theme]
    this.backdrop(L)
    level.blocks.forEach((b, i) => this.addLedge(b, theme, false, i))
    level.movers.forEach((b, i) => this.addLedge(b, theme, true, i))
    put(this.root, box(14, 4, 9, 0.35), clay(L.floor, { rough: 0.75, bump: grain(), bumpScale: 4 }), 5, -2, -1)
    level.flames.forEach((f, i) => {
      const mat = flameMat()
      const p = put(this.root, new THREE.PlaneGeometry(f.w * 1.9, f.h * 1.15).translate(0, f.h * 0.575, 0), mat, f.x, f.y + 0.05, 0.25)
      p.castShadow = p.receiveShadow = false
      p.renderOrder = 3
      const burner = new THREE.MeshStandardMaterial({ color: '#4a4250', roughness: 0.4, metalness: 0.5, emissive: '#ff5a26', emissiveIntensity: 0 })
      put(this.root, new THREE.TorusGeometry(f.w * 0.42, 0.09, 12, 32).rotateX(Math.PI / 2), burner, f.x, f.y + 0.06, 0.2)
      this.own.push(mat, burner)
      this.flames.push({ mat, burner, i })
    })
    level.steam.forEach((s, i) => {
      if (!s.fx) return
      const mat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.5, depthWrite: false })
      const m = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.035, 1, 4, 8).rotateZ(Math.PI / 2), mat, 14)
      m.frustumCulled = false
      this.own.push(mat)
      this.streaks.push({ mesh: m, i })
      this.root.add(m)
    })
    for (const [x, y] of level.checkpoints) this.ladle(x, y)
    for (const [x, y] of level.peppers) this.pepper(x, y)
    for (const c of level.critters ?? []) this.critter(c.kind, c.r)
    this.finish(L)
  }

  private backdrop(L: (typeof LOOKS)[Theme]): void {
    const { level } = this
    const top = level.exit + 34, h = top + 14
    if (level.theme === 'roof') {
      const mat = new THREE.ShaderMaterial({
        depthWrite: false, fog: false,
        uniforms: { a: { value: new THREE.Color('#ff9f6e') }, b: { value: new THREE.Color('#d8648f') }, c: { value: new THREE.Color('#3f3b94') } },
        vertexShader: 'varying vec2 u; void main(){u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader: `varying vec2 u; uniform vec3 a,b,c; float h(vec2 p){return fract(sin(dot(p,vec2(12.9,78.2)))*43758.5);}
          void main(){ vec3 k=mix(a,b,smoothstep(0.,.45,u.y)); k=mix(k,c,smoothstep(.4,1.,u.y));
          vec2 g=u*vec2(60.,220.); float s=step(.985,h(floor(g)))*smoothstep(.35,.0,length(fract(g)-.5)); k+=s*smoothstep(.45,.9,u.y);
          gl_FragColor=vec4(k,1.);
          #include <colorspace_fragment>
          }`,
      })
      this.own.push(mat)
      const sky = put(this.root, new THREE.PlaneGeometry(60, h + 30), mat, 5, h / 2 - 14, -20)
      sky.castShadow = sky.receiveShadow = false
      sky.renderOrder = -1
    } else {
      const t = wall(level.theme)
      const scaled = (w: number) => {
        const map = t.map.clone(), bump = t.bump.clone()
        for (const q of [map, bump]) q.repeat.set(w / 5.2, h / 5.2)
        const m = new THREE.MeshStandardMaterial({ map, bumpMap: bump, bumpScale: 3, roughness: level.theme === 'chimney' || level.theme === 'drawer' ? 0.85 : 0.35 })
        this.own.push(m)
        return m
      }
      const back = put(this.root, new THREE.PlaneGeometry(11, h), scaled(11), 5, h / 2 - 7, BACK)
      back.castShadow = false
      const sideMat = scaled(9)
      for (const s of [0, 1]) {
        const p = put(this.root, new THREE.PlaneGeometry(9, h), sideMat, s ? 10 : 0, h / 2 - 7, BACK + 4.5)
        p.rotation.y = s ? -Math.PI / 2 : Math.PI / 2
        p.castShadow = false
      }
    }
    const r = seeded(level.exit + 11)
    for (let i = 0; i * 9 < level.exit + 12; i++) {
      const g = scenery(level.theme, i, r)
      g.position.y = i * 9 + 0.5
      this.root.add(g)
    }
  }

  private addLedge(b: Block, theme: Theme, moving: boolean, i: number): void {
    const group = new THREE.Group()
    group.add(ledge(b, theme, moving, i + (moving ? 50 : 0)))
    group.position.set(b.x, b.y, 0)
    group.rotation.z = b.a ?? 0
    this.root.add(group)
    this.ledges.push({ group, b, y: 0, v: 0, moving })
    if (b.spin) put(group, new THREE.CylinderGeometry(0.22, 0.22, DEPTH + 0.5, 20).rotateX(Math.PI / 2), glaze('#ff7a59'))
  }

  private ladle(x: number, y: number): void {
    const g = new THREE.Group()
    const mat = new THREE.MeshStandardMaterial({ color: '#b9c3d3', roughness: 0.2, metalness: 0.8, emissive: '#ffb52e', emissiveIntensity: 0 })
    this.own.push(mat)
    const hook = new THREE.CatmullRomCurve3([[0.35, 1.55], [0.18, 1.75], [0, 1.6], [0, 0.6], [0, -0.1]].map(([a, b]) => new THREE.Vector3(a, b, 0)))
    put(g, new THREE.TubeGeometry(hook, 30, 0.06, 10), mat)
    put(g, lathe([[0, -0.42], [0.26, -0.36], [0.42, -0.12], [0.44, 0.06], [0.39, 0.06], [0.36, -0.1], [0.22, -0.3], [0, -0.35]]), mat, -0.34, 0)
    g.position.set(x, y + 0.1, -0.75)
    this.root.add(g)
    this.ladles.push({ g, mat, swing: 0, v: 0, lit: false })
  }

  private pepper(x: number, y: number): void {
    const g = pepperModel()
    g.position.set(x, y, 0)
    this.root.add(g)
    this.peppers.push(g)
  }

  private critter(kind: 'soot' | 'bird', r: number): void {
    const g = new THREE.Group(), wings: THREE.Object3D[] = []
    if (kind === 'soot') {
      // A lump of charcoal with embers glowing in the cracks.
      const geo = new THREE.IcosahedronGeometry(r * 1.15, 1)
      const p = geo.attributes.position as THREE.BufferAttribute
      for (let i = 0; i < p.count; i++) {
        const k = 1 + 0.16 * Math.sin(p.getX(i) * 19 + p.getY(i) * 23 + p.getZ(i) * 17)
        p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k)
      }
      geo.computeVertexNormals()
      put(g, geo, clay('#3a3138', { rough: 0.95 }))
      put(g, new THREE.IcosahedronGeometry(r * 1.06, 1), clay('#ff6a2b', { emissive: '#ff6a2b', glow: 1.6 }))
    } else {
      const m = glaze('#5b8fd0')
      put(g, ball, m, 0, 0, 0, [0.52, 0.44, 0.42])
      put(g, ball, clay('#fff1dc'), 0.06, -0.1, 0.05, [0.42, 0.34, 0.4])
      put(g, new THREE.ConeGeometry(0.1, 0.3, 14).rotateZ(-Math.PI / 2), glaze('#ffb13d'), 0.6, 0.04)
      put(g, ball, m, -0.55, 0.1, 0, [0.28, 0.08, 0.16]).rotation.z = -0.5
      for (const s of [-1, 1]) {
        put(g, ball, glaze('#ffffff'), 0.3, 0.17, s * 0.24, 0.12)
        put(g, ball, glaze('#35222a'), 0.37, 0.18, s * 0.3, 0.06)
        const w = new THREE.Group()
        put(w, ball, clay('#3f6fb0'), -0.05, 0, s * 0.3, [0.24, 0.05, 0.36])
        w.position.set(0, 0.08, s * 0.3)
        g.add(w)
        wings.push(w)
      }
    }
    this.root.add(g)
    this.critters.push({ g, wings })
  }

  private finish(L: (typeof LOOKS)[Theme]): void {
    const y = this.level.exit
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { c: { value: new THREE.Color(L.glow) } },
      vertexShader: 'varying vec2 u; void main(){u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: 'varying vec2 u; uniform vec3 c; void main(){ gl_FragColor=vec4(c*1.25, smoothstep(0.,.12,u.y)*.55);\n#include <colorspace_fragment>\n}',
    })
    this.own.push(mat)
    const glow = put(this.root, new THREE.PlaneGeometry(24, 34), mat, 5, y + 15, BACK + 2.4)
    glow.castShadow = glow.receiveShadow = false
    const rope = new THREE.CatmullRomCurve3(Array.from({ length: 11 }, (_, i) => new THREE.Vector3(i, y + 0.1 - (i % 5 === 0 ? 0 : 0.35 + 0.15 * (i % 5 === 2 || i % 5 === 3 ? 1 : 0)), 0.6)))
    put(this.root, new THREE.TubeGeometry(rope, 60, 0.035, 8), clay('#fff4dc'))
    for (let i = 0; i < 14; i++) {
      const at = rope.getPoint((i + 0.5) / 14)
      const f = put(this.root, new THREE.ConeGeometry(0.27, 0.62, 3, 1).rotateX(Math.PI), glaze(['#ff7a59', '#ffd166', '#6cc5a1', '#7fb2f0'][i % 4]), at.x, at.y - 0.32, at.z, [1, 1, 0.3])
      this.flags.push(f)
    }
  }

  /** Something heavy landed: the nearest ledge below gives way a little, then springs back. */
  land(x: number, y: number, power: number): void {
    let best: Springy | null = null, d = 2.4
    for (const l of this.ledges) {
      const p = l.group.position
      const gap = Math.hypot(Math.max(0, Math.abs(x - p.x) - l.b.w / 2), y - p.y)
      if (p.y < y + 0.4 && gap < d) { d = gap; best = l }
    }
    if (best) best.v -= power * 4.2
  }

  update(t: number, dt: number, clock: number, checkpoint: number, taken: number, calm: boolean): void {
    const { level } = this
    const h = Math.min(dt, 1 / 30)
    for (const l of this.ledges) {
      l.v += (-l.y * 170 - l.v * 9) * h
      l.y = THREE.MathUtils.clamp(l.y + l.v * h, -0.3, 0.2)
      if (l.moving) {
        const p = moverPose(l.b, t)
        l.group.position.set(p.x, p.y + l.y * 0.5, 0)
        l.group.rotation.z = p.a
      } else l.group.position.y = l.b.y + l.y * 0.5
      l.group.scale.set(1 - l.y * 0.12, 1 + l.y * 0.9, 1 - l.y * 0.25)
    }
    for (const f of this.flames) {
      const z = level.flames[f.i], on = zoneOn(z, t), ph = zonePhase(z, t)
      const want = on ? 1 : ph > 0.8 ? 0.2 + 0.06 * Math.sin(clock * 30) : 0
      const u = f.mat.uniforms
      u.t.value = clock
      u.on.value += (want - u.on.value) * Math.min(1, dt * 11)
      f.burner.emissiveIntensity = 0.2 + u.on.value * 2.4
    }
    for (const s of this.streaks) {
      const z = level.steam[s.i], on = zoneOn(z, t), way = Math.sign(z.fx)
      const mat = s.mesh.material as THREE.MeshBasicMaterial
      mat.opacity += ((on ? 0.6 : 0.1) - mat.opacity) * Math.min(1, dt * 6)
      for (let i = 0; i < 14; i++) {
        const k = (clock * (on ? 0.75 : 0.12) + i * 0.37) % 1
        tmp.position.set(z.x + way * (k - 0.5) * (z.w + 2), z.y + ((i + 0.5) / 14) * z.h + Math.sin(k * 9 + i) * 0.14, ((i * 7) % 5) * 0.5 - 1.4)
        const e = Math.sin(k * Math.PI)
        tmp.scale.set(e * (on ? 1.7 : 0.5) + 0.01, e + 0.01, e + 0.01)
        tmp.rotation.set(0, 0, Math.cos(k * 9 + i) * 0.1)
        tmp.updateMatrix()
        s.mesh.setMatrixAt(i, tmp.matrix)
      }
      s.mesh.instanceMatrix.needsUpdate = true
    }
    this.ladles.forEach((l, i) => {
      const lit = checkpoint >= i
      if (lit && !l.lit) l.v += 9
      l.lit = lit
      l.v += (-l.swing * 34 - l.v * 1.5) * h
      l.swing += l.v * h
      l.g.rotation.z = l.swing * 0.5 + (calm ? 0 : Math.sin(clock * 1.3 + i) * 0.04)
      l.mat.color.lerp(lit ? GOLD : STEEL, Math.min(1, dt * 5))
      l.mat.emissiveIntensity += ((lit ? 0.35 : 0) - l.mat.emissiveIntensity) * Math.min(1, dt * 4)
    })
    this.peppers.forEach((g, i) => {
      const gone = !!(taken & (1 << i))
      const s = THREE.MathUtils.lerp(g.scale.x, gone ? 0 : 1, Math.min(1, dt * 14))
      g.scale.setScalar(s)
      g.visible = s > 0.02
      g.rotation.y = calm ? 0.4 : clock * 1.4 + i
      g.position.y = level.peppers[i][1] + (calm ? 0 : Math.sin(clock * 2 + i) * 0.13)
    })
    this.critters.forEach((c, i) => {
      const p = critterPose(level.critters![i], t)
      c.g.position.set(p.x, p.y, 0)
      if (c.wings.length) {
        c.g.rotation.y += ((p.vx < 0 ? Math.PI - 0.5 : 0.5) - c.g.rotation.y) * Math.min(1, dt * 6)
        c.g.rotation.z = Math.sin(clock * 3 + i) * 0.08
        c.wings.forEach((w, k) => { w.rotation.x = (k ? -1 : 1) * Math.sin(clock * 15) * 0.8 })
      } else c.g.rotation.set(clock * 1.7, clock * 1.1, 0)
    })
    if (!calm) this.flags.forEach((f, i) => { f.rotation.z = Math.sin(clock * 2 + i) * 0.16 })
  }

  dispose(): void {
    this.root.traverse((o) => { if (o instanceof THREE.Mesh && o.geometry !== ball) o.geometry.dispose() })
    for (const m of this.own) {
      if (m instanceof THREE.MeshStandardMaterial) { m.map?.dispose(); m.bumpMap?.dispose() }
      m.dispose()
    }
  }
}
const tmp = new THREE.Object3D()
const GOLD = new THREE.Color('#ffc545'), STEEL = new THREE.Color('#b9c3d3')

export function pepperModel(): THREE.Group {
    const g = new THREE.Group()
    const geo = lathe([[0, -0.75], [0.07, -0.62], [0.18, -0.3], [0.27, 0.05], [0.27, 0.22], [0.16, 0.33], [0, 0.34]], 24)
    const p = geo.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + (p.getY(i) - 0.3) ** 2 * 0.42)
    geo.computeVertexNormals()
    put(g, geo, glaze('#ff3b30'))
    put(g, lathe([[0, 0.4], [0.1, 0.38], [0.24, 0.24], [0.2, 0.2], [0, 0.3]], 12), clay('#58b04a'))
    put(g, new THREE.CapsuleGeometry(0.045, 0.2, 4, 8), clay('#58b04a'), 0.03, 0.5).rotation.z = -0.35
    return g
}

/** A round copper pot whose soup keeps itself level, ripples and slops. */
export class Pot {
  readonly root = new THREE.Group()
  private soup: THREE.Mesh
  private uniforms = { t: { value: 0 }, tilt: { value: 0 }, amp: { value: 0.1 } }
  private bits: THREE.Mesh[] = []
  private slosh = 0
  private sloshV = 0
  private amp = 0
  materials: THREE.Material[] = []
  readonly copper = new THREE.MeshPhysicalMaterial({ color: '#6f9bea', roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.1, emissive: '#ff5a26', emissiveIntensity: 0 })

  tint(color: string): void { this.copper.color.set(color) }

  /** Climbs lean the pot towards the camera; on the river it sits level. */
  lean(on: boolean): void { this.body.rotation.x = on ? 0.34 : 0 }

  private body = new THREE.Group()
  constructor() {
    const body = this.body
    // Leaning the pot towards the camera shows off the soup without touching the physics.
    body.rotation.x = 0.34
    const rim = clay('#ffcf70', { rough: 0.22, metal: 0.8 })
    put(body, lathe([[0, -0.52], [0.55, -0.52], [0.7, -0.44], [0.8, -0.1], [0.88, 0.42], [0.8, 0.42], [0.72, 0.1], [0, 0.1]], 48), this.copper)
    put(body, new THREE.TorusGeometry(0.86, 0.07, 14, 56).rotateX(Math.PI / 2), rim, 0, 0.45)
    put(body, new THREE.TorusGeometry(0.795, 0.03, 10, 56).rotateX(Math.PI / 2), rim, 0, -0.12)
    const soupMat = new THREE.MeshPhysicalMaterial({ color: '#ff9a3d', roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.05 })
    soupMat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.uniforms)
      s.vertexShader = 'uniform float t,tilt,amp;\nfloat wave(vec2 p){float r=length(p);return p.x*tilt+amp*(sin(r*11.-t*9.)*.5+sin(p.x*7.+t*5.)*.3+sin(p.y*8.-t*6.)*.3);}\n' + s.vertexShader
        .replace('#include <beginnormal_vertex>', 'float e=.03;float h0=wave(position.xz);vec3 objectNormal=normalize(vec3(h0-wave(position.xz+vec2(e,0.)),e,h0-wave(position.xz+vec2(0.,e))));')
        .replace('#include <begin_vertex>', 'vec3 transformed=position;transformed.y+=wave(position.xz);')
    }
    this.soup = put(body, new THREE.RingGeometry(0.001, 0.81, 44, 12).rotateX(-Math.PI / 2), soupMat, 0, 0.36)
    this.soup.castShadow = false
    const kinds: [THREE.BufferGeometry, string][] = [[new THREE.CylinderGeometry(0.12, 0.12, 0.06, 18), '#ff6a3c'], [ball, '#8fd45f'], [ball, '#fff0c9']]
    for (let i = 0; i < 7; i++) {
      const [g, c] = kinds[i % 3]
      this.bits.push(put(body, g, glaze(c), 0, 0, 0, i % 3 ? 0.075 : 1))
    }
    this.root.add(body)
    this.materials = [this.copper, soupMat]
  }

  dispose(): void {
    this.root.traverse((o) => { if (o instanceof THREE.Mesh && o.geometry !== ball) o.geometry.dispose() })
    for (const m of this.materials) m.dispose()
  }

  update(dt: number, clock: number, ax: number, jolt: number, tilt: number, boost: boolean): void {
    const h = Math.min(dt, 1 / 30)
    this.sloshV += (-this.slosh * 60 - this.sloshV * 2.6) * h - THREE.MathUtils.clamp(ax, -3, 3) * 0.5
    this.slosh = THREE.MathUtils.clamp(this.slosh + this.sloshV * h, -0.35, 0.35)
    this.amp = Math.min(0.1, this.amp + jolt * 0.02) * Math.exp(-h * 1.7)
    const lean = THREE.MathUtils.clamp(-Math.tan(THREE.MathUtils.clamp(tilt, -0.5, 0.5)) * 0.35 + this.slosh, -0.3, 0.3)
    const u = this.uniforms
    u.t.value = clock
    u.tilt.value = lean
    u.amp.value = 0.012 + this.amp
    this.copper.emissiveIntensity += ((boost ? 0.45 + Math.sin(clock * 9) * 0.15 : 0) - this.copper.emissiveIntensity) * Math.min(1, dt * 6)
    this.bits.forEach((b, i) => {
      const a = i * 2.4 + clock * 0.12, r = 0.2 + (i % 4) * 0.13
      const x = Math.cos(a) * r, z = Math.sin(a) * r
      const wave = u.amp.value * Math.sin(r * 11 - clock * 9)
      b.position.set(x, 0.38 + x * lean + wave, z)
      b.rotation.set(Math.sin(clock * 1.7 + i) * 0.2, a, lean + Math.cos(clock * 1.4 + i) * 0.18)
    })
  }
}
