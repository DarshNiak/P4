import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { type Course, GAP, type Sample, edgeAt } from '../sim/course'
import { type Level, moverPose } from '../sim/levels'
import { clay, glaze, grain, seeded } from './materials'
import { ball, box, lathe, pepperModel, put } from './world'

export const SKY = '#a9dcee'
const CAKE = { crust: '#e9ae62', cream: '#fff3e0', sponge: '#f3c98b', jam: '#e4587a', pink: '#f7b3c8' }
const FLOOR = -17

/** The plane the game runs on lies flat here: its y is into the screen. */
const spot = (p: Sample, d: number, h: number) => new THREE.Vector3(p.x + Math.sin(p.h) * d, h, -(p.y - Math.cos(p.h) * d))

/** Sweeps a cross-section of [distance from the middle, height] along part of the river. */
function sweep(samples: Sample[], profile: (p: Sample) => [number, number][], flip = false): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], idx: number[] = []
  const n = profile(samples[0]).length
  samples.forEach((p, i) => profile(p).forEach(([d, h], k) => {
    pos.push(...spot(p, d, h).toArray())
    uv.push(k / (n - 1), i * GAP * 2)
    if (i && k) {
      const a = i * n + k, b = a - 1, c = a - n, e = c - 1
      idx.push(...(flip ? [a, c, b, b, c, e] : [a, b, c, b, e, c]))
    }
  }))
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

/** Thick, glossy soup with cream swirls that stream along and froth at the banks. */
function soup(u: { t: { value: number } }): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({ color: '#ff9d42', roughness: 0.22, clearcoat: 0.8, clearcoatRoughness: 0.12 })
  m.onBeforeCompile = (s) => {
    s.uniforms.t = u.t
    s.vertexShader = 'varying vec2 su;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nsu=uv;')
    s.fragmentShader = `uniform float t; varying vec2 su;
      float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        #define H(q) fract(sin(dot(q,vec2(12.9,78.2)))*43758.5)
        return mix(mix(H(i),H(i+vec2(1,0)),f.x),mix(H(i+vec2(0,1)),H(i+vec2(1,1)),f.x),f.y);}
      float flow(vec2 u){vec2 p=vec2(u.x*5.,u.y*.32-t*.75);return n2(p+n2(p*1.7+3.)*1.6);}
      ` + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        float f=flow(su), e=min(su.x,1.-su.x);
        diffuseColor.rgb=mix(diffuseColor.rgb*vec3(.93,.78,.7),diffuseColor.rgb*vec3(1.05,1.12,1.1),smoothstep(.25,.75,f));
        float swirl=smoothstep(.055,.0,abs(f-.52))*.55+smoothstep(.03,.0,abs(f-.7))*.35;
        float froth=smoothstep(.055+.025*sin(su.y*2.3-t*3.)+.02*n2(vec2(su.y*1.5-t*2.,1.)),.02,e);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(1.,.93,.8),clamp(swirl+froth,0.,1.));`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {float a=flow(su),b=flow(su+vec2(.02,0.)),c=flow(su+vec2(0.,.3)); normal=normalize(normal+vec3((a-b),0.,(a-c))*.55);}`)
  }
  m.defines = { ...m.defines, USE_UV: '' }
  return m
}

/** Joins still objects that share a material into a few big ones per patch of ground, which phones draw far faster. */
function bake(group: THREE.Object3D, patch = 44): THREE.Group {
  group.updateMatrixWorld(true)
  const heaps = new Map<string, { m: THREE.Material; list: THREE.BufferGeometry[] }>()
  const at = new THREE.Vector3()
  group.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return
    const g = (o.geometry as THREE.BufferGeometry).clone(), m = o.material as THREE.Material
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k)
    if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()])
    g.applyMatrix4(o.matrixWorld)
    at.setFromMatrixPosition(o.matrixWorld)
    const key = `${m.uuid}|${Math.round(at.x / patch)}|${Math.round(at.z / patch)}`
    const heap = heaps.get(key) ?? { m, list: [] }
    heap.list.push(g)
    heaps.set(key, heap)
    if (o.geometry !== ball && o.geometry !== dot) o.geometry.dispose()
  })
  const out = new THREE.Group()
  for (const { m, list } of heaps.values()) {
    put(out, mergeGeometries(list)!, m)
    list.forEach((g) => g.dispose())
  }
  return out
}
/** For specks nobody sees up close. */
const dot = new THREE.SphereGeometry(1, 7, 5)

function gingham(): THREE.CanvasTexture {
  const cv = document.createElement('canvas'), c = cv.getContext('2d')!
  cv.width = cv.height = 64
  c.fillStyle = '#fff6ea'; c.fillRect(0, 0, 64, 64)
  c.fillStyle = 'rgba(94,176,190,.5)'; c.fillRect(0, 0, 32, 64); c.fillRect(0, 0, 64, 32)
  const t = new THREE.CanvasTexture(cv)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(70, 70)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

/** A cake at a picnic, with a soup river running over the top. */
export class RiverWorld {
  readonly root = new THREE.Group()
  private u = { t: { value: 0 } }
  private own: THREE.Material[] = []
  private movers: { g: THREE.Group; roll: THREE.Object3D | null }[] = []
  private jellies: { g: THREE.Group; k: number; v: number; x: number; y: number; r: number }[] = []
  private whirls: THREE.Mesh[] = []
  private peppers: THREE.Group[] = []
  private gates: { mat: THREE.MeshStandardMaterial; bowl: THREE.Object3D; swing: number; v: number; lit: boolean }[] = []
  private flags: THREE.Object3D[] = []

  constructor(readonly level: Level) {
    const c = level.river!
    const all = c.samples.filter((_, i) => i % 2 === 0)
    const water = put(this.root, sweep(all, (p) => [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1].map((k) => [k * (p.w + 0.12), 0])), this.keep(soup(this.u)))
    water.castShadow = false
    for (const side of [-1, 1] as const) this.bank(c, all, side)
    this.forks(c)
    this.floor(c)
    this.scenery(c)
    for (const b of c.bumpers) this.jelly(b.x, b.y, b.r)
    for (const w of c.whirls) this.whirl(w.x, w.y, w.r, w.spin)
    for (const m of level.movers) this.mover(m.w, m.h, !!m.spin)
    for (const [x, y] of level.peppers) {
      const g = pepperModel()
      g.position.set(x, 1.1, -y)
      g.scale.setScalar(1.25)
      this.root.add(g)
      this.peppers.push(g)
    }
    for (const s of c.gates) this.gate(c, s)
    this.arch(c, 9, ['#ff7a59', '#ffd166', '#6cc5a1', '#7fb2f0'])
    this.arch(c, level.exit, ['#ffffff', '#4a3340'])
  }

  private keep<T extends THREE.Material>(m: T): T { this.own.push(m); return m }

  private bank(c: Course, all: Sample[], side: -1 | 1): void {
    const runs: { open: boolean; list: Sample[] }[] = []
    all.forEach((p, i) => {
      const open = edgeAt(c, i * GAP * 2, side)?.kind === 'open'
      const last = runs[runs.length - 1]
      if (last && last.open === open) last.list.push(p)
      else { last?.list.push(p); runs.push({ open, list: [p] }) }
    })
    const flip = side < 0
    const bump = grain()
    const layer = (list: Sample[], prof: (p: Sample) => [number, number][], m: THREE.Material) => {
      if (list.length > 1) put(this.root, sweep(list, (p) => prof(p).map(([d, h]) => [side * (p.w + d), h]), flip), m)
    }
    for (const { open, list } of runs) {
      // The physics wall is the inner face of the crust.
      if (!open) layer(list, () => [[0.02, -0.4], [0, 0.25], [0.12, 0.55], [0.42, 0.72], [0.78, 0.68], [1.02, 0.42], [1.1, 0.05], [1.05, -0.5]], clay(CAKE.crust, { rough: 0.8, bump, bumpScale: 3 }))
      else {
        const pour = put(this.root, sweep(list, (p) => ([[0.1, 0], [0.55, -0.1], [0.95, -0.7], [1.15, -2], [1.25, -7]] as [number, number][]).map(([d, h]) => [side * (p.w + d), h]), flip), this.pour())
        pour.castShadow = false
      }
      layer(list, () => [[1, -0.35], [1.16, -0.7], [1.06, -1.25], [0.95, -1.4]], clay(CAKE.cream, { rough: 0.45 }))
      layer(list, () => [[0.95, -1.3], [0.98, -5]], clay(CAKE.sponge, { rough: 0.95, bump, bumpScale: 6 }))
      layer(list, () => [[0.98, -4.9], [1.15, -5.2], [1.1, -5.8], [0.98, -6]], clay(CAKE.jam, { rough: 0.25 }))
      layer(list, () => [[0.98, -5.9], [1, -10]], clay(CAKE.sponge, { rough: 0.95, bump, bumpScale: 6 }))
      layer(list, () => [[1, -9.9], [1.2, -10.3], [1.15, -10.9], [1, -11]], clay(CAKE.cream, { rough: 0.45 }))
      layer(list, () => [[1, -10.9], [1.1, FLOOR]], clay(CAKE.pink, { rough: 0.9, bump, bumpScale: 5 }))
    }
  }

  private falls: THREE.MeshStandardMaterial | null = null
  private pour(): THREE.MeshStandardMaterial {
    if (this.falls) return this.falls
    const m = this.falls = this.keep(new THREE.MeshStandardMaterial({ color: '#ffab55', roughness: 0.25, transparent: true, side: THREE.DoubleSide }))
    m.defines = { ...m.defines, USE_UV: '' }
    m.onBeforeCompile = (s) => {
      s.uniforms.t = this.u.t
      s.vertexShader = 'varying vec2 su;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nsu=uv;')
      s.fragmentShader = 'uniform float t; varying vec2 su;\n' + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        float k=sin(su.y*3.1)*.5+sin(su.y*7.7+1.)*.3; float run=.5+.5*sin(su.x*22.-t*11.+k*5.);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(1.,.93,.8),smoothstep(.72,1.,run)*.7); diffuseColor.a=smoothstep(1.,.45+.2*k,su.x);`)
    }
    return m
  }

  private forks(c: Course): void {
    const steel = clay('#c9d1de', { rough: 0.18, metal: 0.85 })
    const spots: [Sample, number][] = []
    for (const e of c.edges) if (e.kind === 'fork') for (let s = e.from + 0.7; s < e.to; s += 1.9) spots.push([c.samples[Math.round(s / GAP)], e.side])
    const tine = new THREE.ConeGeometry(0.1, 1.7, 8).translate(0, 0.75, 0)
    const m = new THREE.InstancedMesh(tine, steel, spots.length * 4), base = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.24, 1.05, 4, 12).rotateZ(Math.PI / 2), glaze('#e8364a'), spots.length)
    const o = new THREE.Object3D()
    spots.forEach(([p, side], i) => {
      o.position.copy(spot(p, side * (p.w + 0.3), 0.98))
      o.rotation.set(0, p.h, 0)
      o.updateMatrix()
      base.setMatrixAt(i, o.matrix)
      for (let k = 0; k < 4; k++) {
        const f = (k - 1.5) * 0.38
        o.position.copy(spot(p, side * (p.w + 0.1), 0.98)).add(new THREE.Vector3(Math.cos(p.h) * f, 0, -Math.sin(p.h) * f))
        // Tines lean in over the soup.
        o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-Math.sin(p.h) * side, 0.3, -Math.cos(p.h) * side).normalize())
        o.updateMatrix()
        m.setMatrixAt(i * 4 + k, o.matrix)
      }
    })
    m.castShadow = base.castShadow = true
    m.frustumCulled = base.frustumCulled = false
    this.root.add(m, base)
  }

  private floor(c: Course): void {
    const mid = c.samples[Math.floor(c.samples.length / 2)]
    const map = gingham()
    const f = put(this.root, new THREE.PlaneGeometry(600, 600).rotateX(-Math.PI / 2), this.keep(new THREE.MeshStandardMaterial({ map, roughness: 0.95 })), mid.x, FLOOR, -mid.y)
    f.castShadow = false
  }

  /** Cake islands, broccoli trees and berries, kept clear of the river. */
  private scenery(c: Course): void {
    const r = seeded(Math.round(c.length)), all = new THREE.Group()
    const clear = (x: number, y: number, gap: number) => c.samples.every((p, i) => i % 4 || Math.hypot(p.x - x, p.y - y) > p.w + gap)
    const bump = grain()
    for (let s = 2; s < c.length; s += 4.2) {
      for (const side of [-1, 1]) {
        const p = c.samples[Math.min(c.samples.length - 1, Math.round(s / GAP))]
        const R = 2.2 + r() * 2.6, off = p.w + R + 2 + r() * 6
        const x = p.x + Math.sin(p.h) * off * side, y = p.y - Math.cos(p.h) * off * side
        const top = -0.6 - r() * 3.2
        // Leave the view open where there is no crust, so the drop is easy to see coming.
        const bare = [-6, 0, 6].some((k) => edgeAt(c, s + k, side)?.kind === 'open')
        if (r() < 0.2 || bare || !clear(x, y, R + 1.3)) continue
        const g = new THREE.Group()
        g.position.set(x, top, -y)
        const h = top - FLOOR
        put(g, new THREE.CylinderGeometry(R, R * 1.03, h, 28).translate(0, -h / 2, 0), clay(r() < 0.5 ? CAKE.sponge : CAKE.pink, { rough: 0.95, bump, bumpScale: 6 }))
        put(g, new THREE.TorusGeometry(R - 0.12, 0.34, 7, 26).rotateX(Math.PI / 2), clay(CAKE.cream, { rough: 0.45 }))
        put(g, new THREE.CylinderGeometry(R, R, 0.32, 28), clay(CAKE.cream, { rough: 0.45 }), 0, 0.12)
        put(g, new THREE.TorusGeometry(R, 0.22, 6, 26).rotateX(Math.PI / 2), clay(CAKE.jam, { rough: 0.25 }), 0, -h * 0.4)
        const n = 1 + Math.floor(r() * 3)
        for (let i = 0; i < n; i++) {
          const a = r() * 6.28, d = r() * R * 0.6, t = topping(r)
          t.position.set(Math.cos(a) * d, 0.26, Math.sin(a) * d)
          t.rotation.y = r() * 6
          t.scale.setScalar(0.8 + r() * 0.6)
          g.add(t)
        }
        all.add(g)
      }
    }
    for (let i = 0; i < 16; i++) {
      const p = c.samples[Math.floor(r() * c.samples.length)], g = new THREE.Group()
      for (let k = 0; k < 4; k++) put(g, new THREE.SphereGeometry(1, 14, 10), clay('#ffffff', { rough: 1 }), (k - 1.5) * 2, r() * 0.8, r(), 1.5 + r()).castShadow = false
      g.position.set(p.x + (r() - 0.5) * 90, -8 + r() * 4, -p.y + (r() - 0.5) * 60)
      if (clear(g.position.x, -g.position.z, 9)) all.add(g)
    }
    this.root.add(bake(all))
  }

  private jelly(x: number, y: number, r: number): void {
    const g = new THREE.Group(), hue = ['#ff5f7e', '#8bd450', '#a77bf0'][this.jellies.length % 3]
    const m = this.keep(new THREE.MeshPhysicalMaterial({ color: hue, roughness: 0.08, clearcoat: 1, transparent: true, opacity: 0.88, emissive: hue, emissiveIntensity: 0.22 }))
    put(g, lathe([[1, -0.3], [1, 0], [0.95, 0.5], [0.84, 0.6], [0.76, 0.98], [0.66, 1.05], [0.6, 1.3], [0.42, 1.46], [0, 1.5]], 28), m, 0, 0, 0, [r, 1.15, r])
    put(g, ball, glaze('#fff6e4'), 0, 1.8, 0, [0.34, 0.22, 0.34])
    put(g, ball, glaze('#d92f45'), 0, 2.05, 0, 0.17)
    g.position.set(x, 0, -y)
    this.root.add(g)
    this.jellies.push({ g, k: 0, v: 0, x, y, r })
  }

  private whirl(x: number, y: number, r: number, spin: number): void {
    const mat = this.keep(new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { t: this.u.t, spin: { value: spin } },
      vertexShader: 'varying vec2 u; void main(){u=(uv-.5)*2.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec2 u; uniform float t,spin; void main(){ float r=length(u), a=atan(u.y,u.x)*spin;
        float s=.5+.5*sin(a*3.+log(r+.03)*7.+t*6.); float edge=smoothstep(1.,.72,r);
        vec3 c=mix(vec3(.62,.2,.07),vec3(1.,.9,.72),smoothstep(.62,.95,s)); c=mix(vec3(.25,.07,.04),c,smoothstep(.05,.42,r));
        gl_FragColor=vec4(c,edge*mix(.95,.72,r));
        #include <colorspace_fragment>
      }`,
    }))
    const m = put(this.root, new THREE.PlaneGeometry(r * 2.3, r * 2.3).rotateX(-Math.PI / 2), mat, x, 0.04, -y)
    m.castShadow = m.receiveShadow = false
    this.whirls.push(m)
  }

  private mover(w: number, h: number, pin: boolean): void {
    const g = new THREE.Group()
    let roll: THREE.Object3D | null = null
    if (pin) {
      roll = new THREE.Group()
      const wood = clay('#d99a5b', { rough: 0.5, bump: grain(), bumpScale: 2 })
      put(roll, new THREE.CapsuleGeometry(h * 0.62, w - 1.2, 8, 24).rotateZ(Math.PI / 2), wood)
      for (const s of [-1, 1]) put(roll, new THREE.CapsuleGeometry(0.16, 0.36, 6, 14).rotateZ(Math.PI / 2), glaze('#e8503c'), s * (w / 2 - 0.2))
      for (const s of [-0.7, 0, 0.7]) put(roll, new THREE.TorusGeometry(h * 0.63, 0.035, 6, 24).rotateY(Math.PI / 2), clay('#fff3e0'), s)
      roll.position.y = 0.72
      g.add(roll)
      put(g, new THREE.CylinderGeometry(0.2, 0.3, 1.4, 16), clay('#b9c3d3', { rough: 0.2, metal: 0.8 }), 0, 0)
    } else {
      put(g, box(w, 0.5, h, 0.24), clay('#c98a4a', { rough: 0.9, bump: grain(), bumpScale: 4 }), 0, 0.2)
      put(g, box(w - 0.3, 0.12, h - 0.3, 0.06), clay('#f6d596', { rough: 0.95, bump: grain(), bumpScale: 4 }), 0, 0.45)
      put(g, box(0.7, 0.2, 0.55, 0.08), glaze('#ffe36e'), 0.1, 0.58)
    }
    this.root.add(g)
    this.movers.push({ g, roll })
  }

  private gate(c: Course, s: number): void {
    const p = c.samples[Math.round(s / GAP)], mat = this.keep(new THREE.MeshStandardMaterial({ color: '#b9c3d3', roughness: 0.2, metalness: 0.8, emissive: '#ffb52e', emissiveIntensity: 0 }))
    const w = p.w + 0.6, g = new THREE.Group()
    const curve = new THREE.CatmullRomCurve3([[-w, -0.3], [-w, 3.4], [-w * 0.6, 5.4], [0, 5.9], [w * 0.6, 5.4], [w, 3.4], [w, -0.3]].map(([a, b]) => new THREE.Vector3(a, b, 0)))
    put(g, new THREE.TubeGeometry(curve, 50, 0.16, 10), mat)
    const bowl = new THREE.Group()
    put(bowl, new THREE.CylinderGeometry(0.07, 0.07, 0.9, 10), mat, 0, -0.4)
    put(bowl, lathe([[0, -0.62], [0.42, -0.52], [0.66, -0.16], [0.7, 0.1], [0.62, 0.1], [0.56, -0.14], [0.36, -0.44], [0, -0.52]]), mat, 0, -0.9)
    bowl.position.y = 5.9
    g.add(bowl)
    g.position.copy(spot(p, 0, 0))
    g.rotation.y = p.h - Math.PI / 2
    this.root.add(g)
    this.gates.push({ mat, bowl, swing: 0, v: 0, lit: false })
  }

  /** Breadstick posts with bunting, for the start and the finish. */
  private arch(c: Course, s: number, colors: string[]): void {
    const p = c.samples[Math.min(c.samples.length - 1, Math.round(s / GAP))], w = p.w + 0.7, g = new THREE.Group()
    const bread = clay('#dc9a4d', { rough: 0.75, bump: grain(), bumpScale: 5 })
    for (const q of [-w, w]) {
      put(g, new THREE.CapsuleGeometry(0.36, 5.2, 8, 18), bread, q, 2.6)
      for (let i = 0; i < 9; i++) put(g, dot, clay('#fff0d2'), q + Math.cos(i * 2.4) * 0.34, 0.8 + i * 0.5, Math.abs(Math.sin(i * 2.4)) * 0.34, [0.07, 0.11, 0.07])
    }
    const still = bake(g)
    g.clear()
    g.add(still)
    const rope = new THREE.CatmullRomCurve3(Array.from({ length: 9 }, (_, i) => new THREE.Vector3(-w + (i / 8) * w * 2, 5.3 - Math.sin((i / 8) * Math.PI) * 0.8, 0)))
    put(g, new THREE.TubeGeometry(rope, 40, 0.05, 8), clay('#fff4dc'))
    for (let i = 0; i < 15; i++) {
      const at = rope.getPoint((i + 0.5) / 15)
      this.flags.push(put(g, new THREE.ConeGeometry(0.36, 0.85, 3, 1).rotateX(Math.PI), glaze(colors[i % colors.length]), at.x, at.y - 0.44, 0, [1, 1, 0.25]))
    }
    g.position.copy(spot(p, 0, 0))
    g.rotation.y = p.h - Math.PI / 2
    this.root.add(g)
  }

  /** The pot knocked into something: any jelly close by wobbles. */
  land(x: number, y: number, power: number): void {
    for (const j of this.jellies) if (Math.hypot(j.x - x, j.y - y) < j.r + 2.6) j.v += 5 + power * 5
  }

  update(t: number, dt: number, clock: number, checkpoint: number, taken: number, calm: boolean): void {
    const h = Math.min(dt, 1 / 30)
    this.u.t.value = clock
    this.level.movers.forEach((m, i) => {
      const p = moverPose(m, t), q = this.movers[i]
      q.g.position.set(p.x, calm || m.spin ? 0 : Math.sin(clock * 2 + i) * 0.06, -p.y)
      q.g.rotation.y = p.a
      if (q.roll) q.roll.rotation.x = clock * 3
    })
    for (const j of this.jellies) {
      j.v += (-j.k * 190 - j.v * 5) * h
      j.k = THREE.MathUtils.clamp(j.k + j.v * h, -0.3, 0.3)
      const idle = calm ? 0 : Math.sin(clock * 2.4 + j.x) * 0.018
      j.g.scale.set(1 + j.k * 0.5, 1 - j.k - idle, 1 + j.k * 0.5)
      j.g.rotation.z = j.k * 0.35
    }
    this.peppers.forEach((g, i) => {
      const s = THREE.MathUtils.lerp(g.scale.x, taken & (1 << i) ? 0 : 1.25, Math.min(1, dt * 14))
      g.scale.setScalar(s)
      g.visible = s > 0.02
      g.rotation.y = calm ? 0.4 : clock * 1.6 + i
      g.position.y = 1.15 + (calm ? 0 : Math.sin(clock * 2 + i) * 0.16)
    })
    this.gates.forEach((q, i) => {
      const lit = checkpoint >= i
      if (lit && !q.lit) q.v += 7
      q.lit = lit
      q.v += (-q.swing * 26 - q.v * 1.3) * h
      q.swing += q.v * h
      q.bowl.rotation.z = q.swing * 0.6 + (calm ? 0 : Math.sin(clock * 1.2 + i) * 0.05)
      q.mat.color.lerp(lit ? GOLD : STEEL, Math.min(1, dt * 5))
      q.mat.emissiveIntensity += ((lit ? 0.35 : 0) - q.mat.emissiveIntensity) * Math.min(1, dt * 4)
    })
    if (!calm) this.flags.forEach((f, i) => { f.rotation.z = Math.sin(clock * 2.2 + i) * 0.17 })
  }

  dispose(): void {
    this.root.traverse((o) => { if (o instanceof THREE.Mesh && o.geometry !== ball && o.geometry !== dot) o.geometry.dispose() })
    for (const m of this.own) { if (m instanceof THREE.MeshStandardMaterial) m.map?.dispose(); m.dispose() }
  }
}
const GOLD = new THREE.Color('#ffc545'), STEEL = new THREE.Color('#b9c3d3')

const blob = () => new THREE.SphereGeometry(1, 10, 7)

function topping(r: () => number): THREE.Group {
  const g = new THREE.Group(), k = r()
  if (k < 0.55) {
    // Broccoli tree.
    put(g, lathe([[0, 0], [0.34, 0], [0.24, 0.6], [0.3, 1.4], [0, 1.5]], 12), clay('#a9cf6f'))
    const n = 6 + Math.floor(r() * 3)
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.28, d = i ? 0.62 : 0
      put(g, blob(), clay(i % 2 ? '#4f9e4a' : '#5fb053', { rough: 0.95, bump: grain(), bumpScale: 9 }), Math.cos(a) * d, 1.75 + r() * 0.35 + (i ? 0 : 0.45), Math.sin(a) * d, 0.5 + r() * 0.2)
    }
  } else if (k < 0.8) {
    put(g, lathe([[0, 0], [0.3, 0.06], [0.62, 0.5], [0.66, 0.85], [0.45, 1.12], [0, 1.2]], 20), glaze('#ee3d4f'))
    for (let i = 0; i < 6; i++) put(g, dot, clay('#5cb34e'), Math.cos(i) * 0.24, 1.2, Math.sin(i) * 0.24, [0.26, 0.05, 0.12]).rotation.y = -i
    for (let i = 0; i < 14; i++) { const a = i * 2.4, y = 0.35 + (i / 14) * 0.6; put(g, dot, clay('#ffe08a'), Math.cos(a) * 0.62, y, Math.sin(a) * 0.62, 0.045) }
  } else {
    // Piped cream with a birthday candle.
    put(g, lathe([[0, 0], [0.7, 0], [0.76, 0.18], [0.5, 0.36], [0.56, 0.5], [0.3, 0.66], [0.34, 0.8], [0.12, 0.95], [0, 1.1]], 20), clay('#fff6e8', { rough: 0.4 }))
    put(g, new THREE.CylinderGeometry(0.1, 0.1, 1.3, 12), glaze('#7fb2f0'), 0, 1.5)
    put(g, ball, clay('#ffb03a', { emissive: '#ff9a2a', glow: 2.2 }), 0, 2.34, 0, [0.09, 0.18, 0.09])
  }
  return g
}

/** The giant doughnut that keeps the pot afloat. */
export function doughnut(): THREE.Group {
  const g = new THREE.Group()
  put(g, new THREE.TorusGeometry(1.24, 0.54, 20, 56).rotateX(Math.PI / 2), clay('#e3a45c', { rough: 0.8, bump: grain(), bumpScale: 3 }))
  const icing = new THREE.TorusGeometry(1.24, 0.565, 20, 72).rotateX(Math.PI / 2)
  const p = icing.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getZ(i), p.getX(i)), edge = 0.02 + 0.09 * Math.sin(a * 9) + 0.05 * Math.sin(a * 5 + 1)
    if (p.getY(i) < edge) p.setY(i, edge - 0.02)
  }
  icing.computeVertexNormals()
  put(g, icing, glaze('#ff8fb4'))
  const hues = ['#fff4dc', '#ffd166', '#6cc5a1', '#7fb2f0', '#ff6a4c']
  for (let i = 0; i < 44; i++) {
    const a = i * 2.39996, q = 0.5 + 0.9 * Math.sin(i * 7.3), R = 1.24 + Math.sin(q - 0.5) * 0.56
    const s = put(g, new THREE.CapsuleGeometry(0.032, 0.11, 2, 5), glaze(hues[i % 5]), Math.cos(a) * R, Math.cos(q - 0.5) * 0.57, Math.sin(a) * R)
    s.rotation.set(Math.PI / 2, 0, i * 1.9)
  }
  return bake(g)
}
