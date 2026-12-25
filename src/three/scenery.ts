import * as THREE from 'three'
import type { RiverLook, Scene } from '../looks'
import { clay, glaze, grain } from './materials'
import { ball, lathe, put } from './world'

/** For specks nobody sees up close. */
export const dot = new THREE.SphereGeometry(1, 7, 5)
const blob = () => new THREE.SphereGeometry(1, 10, 7)
type Rand = () => number
type Maker = (g: THREE.Group, r: Rand) => void
const rod = (a: number, b: number, h: number, n = 10) => new THREE.CylinderGeometry(a, b, h, n).translate(0, h / 2, 0)
const matt = (c: string) => clay(c, { rough: 0.95, bump: grain(), bumpScale: 5 })
const lamp = (c: string, glow = 1.1) => clay(c, { emissive: c, glow, rough: 0.5 })

// ---------- things that stand on the islands ----------
const broccoli: Maker = (g, r) => {
  put(g, lathe([[0, 0], [0.34, 0], [0.24, 0.6], [0.3, 1.4], [0, 1.5]], 12), clay('#a9cf6f'))
  const n = 6 + Math.floor(r() * 3)
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.28, d = i ? 0.62 : 0
    put(g, blob(), clay(i % 2 ? '#4f9e4a' : '#5fb053', { rough: 0.95, bump: grain(), bumpScale: 9 }), Math.cos(a) * d, 1.75 + r() * 0.35 + (i ? 0 : 0.45), Math.sin(a) * d, 0.5 + r() * 0.2)
  }
}
const strawberry: Maker = (g) => {
  put(g, lathe([[0, 0], [0.3, 0.06], [0.62, 0.5], [0.66, 0.85], [0.45, 1.12], [0, 1.2]], 20), glaze('#ee3d4f'))
  for (let i = 0; i < 6; i++) put(g, dot, clay('#5cb34e'), Math.cos(i) * 0.24, 1.2, Math.sin(i) * 0.24, [0.26, 0.05, 0.12]).rotation.y = -i
  for (let i = 0; i < 14; i++) { const a = i * 2.4, y = 0.35 + (i / 14) * 0.6; put(g, dot, clay('#ffe08a'), Math.cos(a) * 0.62, y, Math.sin(a) * 0.62, 0.045) }
}
const candle: Maker = (g) => {
  put(g, lathe([[0, 0], [0.7, 0], [0.76, 0.18], [0.5, 0.36], [0.56, 0.5], [0.3, 0.66], [0.34, 0.8], [0.12, 0.95], [0, 1.1]], 20), clay('#fff6e8', { rough: 0.4 }))
  put(g, new THREE.CylinderGeometry(0.1, 0.1, 1.3, 12), glaze('#7fb2f0'), 0, 1.5)
  put(g, ball, lamp('#ffa233', 2.2), 0, 2.34, 0, [0.09, 0.18, 0.09])
}
/** A squat pumpkin; some of them are grinning. */
const pumpkin: Maker = (g, r) => {
  const s = 0.9 + r() * 0.7, skin = glaze('#f5811f')
  for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283; put(g, blob(), skin, Math.cos(a) * 0.42 * s, 0.62 * s, Math.sin(a) * 0.42 * s, [0.5 * s, 0.62 * s, 0.5 * s]) }
  put(g, rod(0.07, 0.14, 0.45, 7), clay('#5f7d3a'), 0, 1.15 * s).rotation.z = 0.25
  if (r() < 0.6) {
    const lit = lamp('#ffd94a', 1.6), at = (x: number, y: number, w: number, h: number) => put(g, dot, lit, x * s, y * s, 0.86 * s, [w * s, h * s, 0.08])
    at(-0.27, 0.82, 0.13, 0.16); at(0.27, 0.82, 0.13, 0.16); at(0, 0.44, 0.36, 0.09); at(-0.3, 0.52, 0.08, 0.09); at(0.3, 0.52, 0.08, 0.09)
  }
}
/** A bare, twisty liquorice tree. */
const liquorice: Maker = (g, r) => {
  const m = clay('#3c2440', { rough: 0.5 })
  const limb = (pts: [number, number, number][], w: number) => put(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 10, w, 6), m)
  limb([[0, 0, 0], [0.25, 1, 0], [-0.1, 2, 0.1], [0.2, 3, 0]], 0.17)
  for (let i = 0; i < 4; i++) {
    const a = i * 1.7 + r(), c = Math.cos(a), s = Math.sin(a), y = 1.5 + i * 0.4
    limb([[0, y, 0], [c * 0.6, y + 0.35, s * 0.6], [c * 1.1, y + 0.2, s * 1.1], [c * 1.3, y + 0.75, s * 1.3]], 0.085)
  }
}
const candyCorn: Maker = (g) => {
  put(g, rod(0.46, 0.62, 0.6, 16), glaze('#ffd23d')); put(g, rod(0.28, 0.46, 0.6, 16), glaze('#ff7d26'), 0, 0.6); put(g, rod(0.05, 0.28, 0.6, 16), glaze('#fff6e4'), 0, 1.2)
}
/** A celery palm with drooping leaves. */
const palm: Maker = (g, r) => {
  const lean = (r() - 0.5) * 1.2, top = new THREE.Vector3(lean, 3.4, 0)
  put(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(lean * 0.2, 1.7, 0), top]), 10, 0.2, 8), matt('#c8a05e'))
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * 6.283 + r() * 0.3, c = Math.cos(a), s = Math.sin(a)
    const leaf = put(g, new THREE.SphereGeometry(1, 8, 5), clay(i % 2 ? '#3dae5b' : '#5cc56a'), top.x + c * 0.85, 3.4, s * 0.85, [0.95, 0.07, 0.28])
    leaf.rotation.set(0, -a, 0); leaf.rotateZ(-0.35)
  }
  for (let i = 0; i < 3; i++) put(g, dot, clay('#8a5630'), top.x + Math.cos(i * 2.1) * 0.24, 3.18, Math.sin(i * 2.1) * 0.24, 0.2)
}
const citrus: Maker = (g, r) => {
  const [peel, flesh] = r() < 0.5 ? ['#ff9a2b', '#ffc65c'] : ['#8fd14a', '#d5f08c'], slice = new THREE.Group()
  put(slice, new THREE.CylinderGeometry(1.1, 1.1, 0.3, 28).rotateX(Math.PI / 2), glaze(peel))
  put(slice, new THREE.CylinderGeometry(0.98, 0.98, 0.34, 28).rotateX(Math.PI / 2), clay('#fffbe6'))
  for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283; put(slice, dot, glaze(flesh), Math.cos(a) * 0.56, Math.sin(a) * 0.56, 0, [0.36, 0.17, 0.21]).rotation.z = a }
  slice.position.y = 0.85; slice.rotation.z = r() * 3
  g.add(slice)
}
const parasol: Maker = (g, r) => {
  const hue = ['#ff6f8f', '#ffcf33', '#5cc8ff'][Math.floor(r() * 3)], t = new THREE.Group()
  put(t, rod(0.06, 0.06, 2.6, 7), clay('#e0b77c'))
  for (let i = 0; i < 8; i++) put(t, new THREE.ConeGeometry(1.35, 0.7, 2, 1, true, (i / 8) * 6.283, 0.79), clay(i % 2 ? hue : '#fffdf4', { rough: 0.8 }), 0, 2.45).castShadow = i === 0
  t.rotation.z = 0.22
  g.add(t)
}
/** Two scoops and a wafer. */
const cone: Maker = (g, r) => {
  const hues = ['#ffb3cf', '#c9f0dc', '#fff2cf', '#c5b3f5']
  put(g, rod(0.72, 0.2, 1.5, 14), matt('#e0a35c'))
  put(g, ball, matt(hues[Math.floor(r() * 4)]), 0, 1.9, 0, 0.82); put(g, ball, matt(hues[Math.floor(r() * 4)]), 0.08, 2.9, 0, 0.62)
  put(g, dot, glaze('#e02f48'), 0.08, 3.6, 0, 0.18)
}
const candyCane: Maker = (g) => {
  const path = new THREE.CatmullRomCurve3([[0, 0], [0, 1.4], [0, 2.4], [0.3, 2.95], [0.8, 2.95], [1.05, 2.5]].map(([x, y]) => new THREE.Vector3(x, y, 0)))
  put(g, new THREE.TubeGeometry(path, 26, 0.17, 8), glaze('#fffdf8'))
  for (let i = 0; i < 9; i++) {
    const k = (i + 0.5) / 9, p = path.getPoint(k), t = put(g, new THREE.TorusGeometry(0.15, 0.06, 5, 10), glaze('#ef3b52'), p.x, p.y, 0)
    t.lookAt(p.clone().add(path.getTangent(k))); t.rotateX(0.5)
  }
}
const snowPine: Maker = (g, r) => {
  const h = 0.8 + r() * 0.4
  put(g, rod(0.16, 0.2, 0.6, 7), clay('#a77a52'))
  for (let i = 0; i < 3; i++) {
    put(g, new THREE.ConeGeometry((1.15 - i * 0.28) * h, 1.2, 12), matt('#6fc3a8'), 0, 1.05 + i * 0.72)
    put(g, new THREE.ConeGeometry((0.86 - i * 0.22) * h, 0.72, 12), clay('#ffffff', { rough: 0.8 }), 0, 1.34 + i * 0.72)
  }
}
const marshmallows: Maker = (g, r) => {
  for (let i = 0; i < 3; i++) put(g, lathe([[0, 0], [0.85, 0.02], [1, 0.16], [1, 0.6], [0.85, 0.74], [0, 0.76]], 14), clay(i === 1 ? '#ffc7d6' : '#fffaf2', { rough: 0.85 }), (r() - 0.5) * 0.2, i * 0.72, 0, [0.66 - i * 0.1, 1, 0.66 - i * 0.1])
}
/** Chocolate squares, half unwrapped. */
const chocolate: Maker = (g, r) => {
  const t = new THREE.Group(), m = glaze(r() < 0.6 ? '#5a2f1c' : '#f6e2c4')
  for (let y = 0; y < 4; y++) for (let x = 0; x < 2; x++) put(t, new THREE.CylinderGeometry(0.4, 0.51, 0.3, 4, 1).rotateY(Math.PI / 4).rotateX(Math.PI / 2), m, x * 0.74 - 0.37, 0.5 + y * 0.64)
  put(t, new THREE.BoxGeometry(1.4, 2.6, 0.16), m, 0, 1.45, -0.12)
  put(t, new THREE.BoxGeometry(1.6, 1.1, 0.44), clay('#d8493c', { rough: 0.35 }), 0, 0.45)
  t.rotation.z = (r() - 0.5) * 0.3
  g.add(t)
}
const wafers: Maker = (g, r) => {
  for (let i = 0; i < 3; i++) {
    const h = 1.8 + r() * 1.6, x = Math.cos(i * 2.1) * 0.42, z = Math.sin(i * 2.1) * 0.42
    put(g, rod(0.27, 0.27, h, 12), matt('#e8b46e'), x, 0, z)
    for (let k = 0; k < 4; k++) put(g, new THREE.TorusGeometry(0.27, 0.045, 5, 12).rotateX(Math.PI / 2 - 0.35), clay('#6b3a22'), x, 0.3 + (k / 4) * h, z)
  }
}
/** A cherry tree made of candyfloss. */
const cherryTree: Maker = (g, r) => {
  const m = matt('#7c5140')
  put(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.25, 0.9, 0), new THREE.Vector3(-0.05, 1.9, 0.1)]), 8, 0.2, 7), m)
  for (let i = 0; i < 8; i++) {
    const a = i * 2.4, d = i ? 0.55 + (i % 3) * 0.28 : 0
    put(g, blob(), matt(['#ffb7cf', '#ff9cbd', '#ffd3e0'][i % 3]), Math.cos(a) * d, 2.2 + r() * 0.6 + (i ? 0 : 0.5), Math.sin(a) * d, 0.62 + r() * 0.24)
  }
}
const dango: Maker = (g, r) => {
  const t = new THREE.Group()
  put(t, rod(0.06, 0.06, 3.1, 7), clay('#e3bd83'))
  ;['#a8cf72', '#fffaf0', '#ff9dba'].forEach((c, i) => put(t, ball, glaze(c), 0, 1.05 + i * 0.86, 0, 0.47))
  t.rotation.z = (r() - 0.5) * 0.4
  g.add(t)
}
const maki: Maker = (g, r) => {
  const roll = (x: number, y: number, z: number) => {
    put(g, new THREE.CylinderGeometry(0.62, 0.62, 0.72, 20), clay('#26382c', { rough: 0.7 }), x, y, z); put(g, new THREE.CylinderGeometry(0.54, 0.54, 0.76, 20), clay('#fffdf5', { rough: 0.95 }), x, y, z)
    put(g, new THREE.CylinderGeometry(0.24, 0.24, 0.8, 12), glaze(r() < 0.5 ? '#ff7a4f' : '#7fc455'), x, y, z)
  }
  roll(-0.62, 0.36, 0); roll(0.66, 0.36, 0.1); roll(0, 1.1, 0.05)
}
const bamboo: Maker = (g, r) => {
  for (let i = 0; i < 4; i++) {
    const x = Math.cos(i * 1.6) * 0.5, z = Math.sin(i * 1.6) * 0.5, n = 4 + Math.floor(r() * 3)
    for (let k = 0; k < n; k++) put(g, rod(0.11, 0.12, 0.66, 8), clay(k % 2 ? '#86bd4f' : '#9bcd5f'), x, k * 0.68, z)
    for (let k = 0; k < 3; k++) put(g, dot, clay('#6aae48'), x + Math.cos(k * 2 + i) * 0.34, n * 0.6 + k * 0.2, z + Math.sin(k * 2 + i) * 0.34, [0.42, 0.05, 0.12]).rotation.y = -(k * 2 + i)
  }
}
const glowShroom: Maker = (g, r) => {
  const hue = ['#ff5fd2', '#49f0e0', '#9a7bff'][Math.floor(r() * 3)]
  const one = (x: number, z: number, s: number) => {
    put(g, lathe([[0, 0], [0.26, 0], [0.16, 0.7], [0.2, 1.4], [0, 1.45]], 10), clay('#d9d2ff', { emissive: '#7a6be0', glow: 0.35 }), x, 0, z, s)
    put(g, lathe([[0, 1.1], [0.75, 1.02], [0.98, 1.2], [0.8, 1.65], [0.4, 1.95], [0, 2.05]], 18), lamp(hue, 0.75), x, 0, z, s)
    for (let i = 0; i < 5; i++) put(g, dot, lamp('#fff6d8', 0.9), x + Math.cos(i * 1.3) * 0.68 * s, 1.68 * s, z + Math.sin(i * 1.3) * 0.68 * s, 0.11 * s)
  }
  one(0, 0, 1 + r() * 0.8); one(1, 0.5, 0.55); one(-0.7, 0.8, 0.4)
}
const crystals: Maker = (g, r) => {
  const hue = r() < 0.5 ? '#6fe9ff' : '#c08bff', m = clay(hue, { emissive: hue, glow: 0.55, rough: 0.15 })
  for (let i = 0; i < 6; i++) {
    const h = 0.8 + r() * 1.8, a = i * 1.05, c = put(g, new THREE.CylinderGeometry(0, 0.26, 0.5, 6).translate(0, h + 0.25, 0), m, Math.cos(a) * 0.4, 0, Math.sin(a) * 0.4)
    const b = put(g, rod(0.26, 0.2, h, 6), m, Math.cos(a) * 0.4, 0, Math.sin(a) * 0.4)
    c.rotation.set(Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35); b.rotation.copy(c.rotation)
  }
}
const lanternTree: Maker = (g, r) => {
  liquorice(g, r)
  for (let i = 0; i < 4; i++) { const a = i * 1.7 + 0.5; put(g, ball, lamp(['#ffe066', '#ff7ad9', '#6ff0d8'][i % 3], 1.3), Math.cos(a) * 1.2, 1.7 + i * 0.35, Math.sin(a) * 1.2, [0.22, 0.28, 0.22]) }
}
/** Corn chips stuck in like shark fins. */
const nachos: Maker = (g, r) => {
  const s = new THREE.Shape(); s.moveTo(-1.1, 0); s.lineTo(1.1, 0); s.quadraticCurveTo(0.6, 1.2, 0, 2.3); s.quadraticCurveTo(-0.6, 1.2, -1.1, 0)
  for (let i = 0; i < 3; i++) {
    const m = put(g, new THREE.ExtrudeGeometry(s, { depth: 0.14, bevelEnabled: false, curveSegments: 5 }), matt(i % 2 ? '#f2b63c' : '#ffc957'), (i - 1) * 0.7, -0.1, (r() - 0.5) * 0.8, 0.8 + r() * 0.5)
    m.rotation.set((r() - 0.5) * 0.5, r() * 3, (r() - 0.5) * 0.4)
  }
}
const chilli: Maker = (g, r) => {
  const path = new THREE.CatmullRomCurve3([[0, 0], [0.12, 1], [-0.1, 2], [0.35, 2.9]].map(([x, y]) => new THREE.Vector3(x, y, 0)))
  const hue = r() < 0.7 ? '#e3241c' : '#5bb83c'
  for (let i = 0; i < 8; i++) { const p = path.getPoint(i / 7); put(g, blob(), glaze(hue), p.x, p.y + 0.35, 0, [0.5 - i * 0.055, 0.42, 0.5 - i * 0.055]) }
  put(g, new THREE.TorusGeometry(0.4, 0.12, 6, 12).rotateX(Math.PI / 2), clay('#4f9a3a'), 0, 0.1)
}
const vent: Maker = (g, r) => {
  const h = 1.6 + r() * 1.4
  put(g, lathe([[1.25, 0], [0.95, h * 0.45], [0.55, h], [0.4, h], [0.34, h - 0.2], [0, h - 0.2]], 12), matt('#4a3238'))
  put(g, dot, lamp('#ff8a1f', 1.6), 0, h - 0.12, 0, [0.42, 0.16, 0.42])
  for (let i = 0; i < 4; i++) { const a = i * 1.6 + r(); put(g, dot, lamp('#ff5a1f', 1.1), Math.cos(a) * 0.72, h * 0.62, Math.sin(a) * 0.72, [0.12, 0.62, 0.12]) }
}

/** The first of each set is the common one. */
const PROPS: Record<Scene, Maker[]> = {
  picnic: [broccoli, strawberry, candle], harvest: [pumpkin, liquorice, candyCorn], lagoon: [palm, citrus, parasol], frost: [snowPine, cone, candyCane],
  cocoa: [marshmallows, chocolate, wafers], blossom: [cherryTree, dango, maki, bamboo], midnight: [glowShroom, crystals, lanternTree], volcano: [nachos, chilli, vent],
}
export function prop(scene: Scene, r: Rand): THREE.Group {
  const g = new THREE.Group(), set = PROPS[scene], k = r()
  set[k < 0.5 ? 0 : 1 + Math.floor(((k - 0.5) / 0.5) * (set.length - 1))](g, r)
  return g
}

/** An island the props stand on, from its top at 0 down to `h` below. */
export function island(scene: Scene, L: RiverLook, R: number, h: number, r: Rand): THREE.Group {
  const g = new THREE.Group(), side = matt(r() < 0.5 ? L.sponge : L.base), top = clay(L.cream, { rough: 0.5 }), band = clay(L.jam, { rough: 0.25 })
  const lid = (w: number, y = 0.12) => put(g, new THREE.CylinderGeometry(w, w, 0.32, 24), top, 0, y)
  if (scene === 'cocoa') {
    // Cookies stacked up like canyon rock.
    const n = Math.max(3, Math.round(h / 1.7))
    for (let i = 0; i < n; i++) put(g, new THREE.CylinderGeometry(1, 1.03, h / n - 0.16, 20), i % 3 === 1 ? clay('#5a2f1c', { rough: 0.8 }) : matt(i % 2 ? L.sponge : L.crust), (r() - 0.5) * 0.4, -(i + 0.5) * (h / n) + 0.2, (r() - 0.5) * 0.4, [R * (0.94 + i * 0.03), 1, R * (0.94 + i * 0.03)])
    for (let i = 0; i < 9; i++) put(g, dot, clay('#3f2015'), Math.cos(i * 2.4) * R * 0.75 * Math.sqrt(i / 9), 0.2, Math.sin(i * 2.4) * R * 0.75 * Math.sqrt(i / 9), [0.22, 0.14, 0.22])
  } else if (scene === 'lagoon') {
    // A biscuit-crumb beach with a line of foam.
    put(g, lathe([[R * 1.5, -h], [R * 1.3, -h * 0.5], [R * 1.1, -0.6], [R * 0.9, 0], [R * 0.5, 0.24], [0, 0.3]], 24), matt(L.crust))
  } else if (scene === 'frost') {
    put(g, new THREE.CylinderGeometry(R, R * 1.15, h, 24).translate(0, -h / 2, 0), clay(L.sponge, { rough: 0.25 }))
    put(g, lathe([[R + 0.1, -0.5], [R + 0.22, -0.1], [R * 0.8, 0.28], [0, 0.34]], 24), clay('#ffffff', { rough: 0.9 }))
    for (let i = 0; i < 10; i++) { const a = (i / 10) * 6.283; put(g, new THREE.ConeGeometry(0.17, 0.9 + r(), 6).rotateX(Math.PI), clay('#ffffff', { rough: 0.3 }), Math.cos(a) * R, -0.9, Math.sin(a) * R) }
  } else if (scene === 'volcano') {
    put(g, lathe([[R * 1.6, -h], [R * 1.25, -h * 0.55], [R * 1.12, -1], [R, 0], [0, 0.22]], 9), side)
    for (let i = 0; i < 5; i++) { const a = i * 1.27 + r(), y = -1 - r() * 2.5; put(g, dot, lamp(L.jam, 0.9), Math.cos(a) * R * 1.1, y, Math.sin(a) * R * 1.1, [0.2, 1.3, 0.2]) }
  } else if (scene === 'blossom') {
    // Terraces of tea.
    for (let i = 0; i < 3; i++) {
      put(g, new THREE.CylinderGeometry(R * (1 + i * 0.16), R * (1.02 + i * 0.16), h - i * 1.3, 24).translate(0, -(h + i * 1.3) / 2, 0), matt(i % 2 ? L.base : L.sponge))
      put(g, new THREE.TorusGeometry(R * (1 + i * 0.16) - 0.1, 0.2, 6, 24).rotateX(Math.PI / 2), matt('#b4dc8a'), 0, -i * 1.3)
    }
    put(g, new THREE.CylinderGeometry(R, R, 0.32, 24), matt('#b4dc8a'), 0, 0.02)
  } else {
    put(g, new THREE.CylinderGeometry(R, R * 1.03, h, 24).translate(0, -h / 2, 0), side)
    put(g, new THREE.TorusGeometry(R - 0.12, 0.34, 7, 26).rotateX(Math.PI / 2), scene === 'midnight' ? lamp(L.cream, 0.45) : top)
    if (scene === 'midnight') put(g, new THREE.CylinderGeometry(R, R, 0.32, 24), matt('#5b4ab0'), 0, 0.12); else lid(R)
    put(g, new THREE.TorusGeometry(R, 0.22, 6, 26).rotateX(Math.PI / 2), band, 0, -h * 0.4)
    // Icing runs down the pumpkin-patch cakes.
    if (scene === 'harvest') for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283, l = 0.5 + r(); put(g, dot, top, Math.cos(a) * R, -l * 0.7, Math.sin(a) * R, [0.3, l, 0.3]) }
  }
  return g
}

export function floorMap([kind, a, b]: RiverLook['floor']): THREE.CanvasTexture {
  const cv = document.createElement('canvas'), c = cv.getContext('2d')!
  cv.width = cv.height = 64
  c.fillStyle = a; c.fillRect(0, 0, 64, 64)
  c.fillStyle = c.strokeStyle = b
  if (kind === 'check') { c.globalAlpha = 0.5; c.fillRect(0, 0, 32, 64); c.fillRect(0, 0, 64, 32) }
  else if (kind === 'dots') for (const [x, y, q] of [[16, 16, 5], [48, 46, 3.5], [46, 12, 2], [12, 48, 2.5]]) { c.beginPath(); c.arc(x, y, q, 0, 7); c.fill() }
  else if (kind === 'stripe') c.fillRect(0, 0, 64, 30)
  else { c.lineWidth = 9; c.beginPath(); c.moveTo(-8, 40); c.lineTo(16, 16); c.lineTo(48, 48); c.lineTo(72, 24); c.stroke() }
  const t = new THREE.CanvasTexture(cv)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(70, 70)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

/** Speed, size, swirl, then shape: 0 a soft dot, 1 a petal or leaf. */
const WEATHER = {
  leaves: [-1.5, 0.17, 1.6, 1], fizz: [1.5, 0.13, 0.4, 0], snow: [-1.7, 0.16, 0.8, 0], motes: [0.15, 0.09, 1.2, 0],
  petals: [-1, 0.17, 1.8, 1], glow: [0.25, 0.17, 1.6, 0], embers: [2.6, 0.12, 1, 0],
} as const
/** Snow, petals, embers and so on: one cheap cloud of points that wraps round the camera for ever. */
export function weather(L: RiverLook, t: { value: number }): THREE.Points | null {
  if (!L.weather) return null
  const [fall, size, swirl, leaf] = WEATHER[L.weather], n = 170, pos = new Float32Array(n * 3)
  for (let i = 0; i < pos.length; i++) pos[i] = Math.random()
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(pos, 3))
  const lit = L.weather === 'glow' || L.weather === 'embers'
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: lit ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: { t, tall: { value: 700 }, color: { value: new THREE.Color(L.flake) }, k: { value: new THREE.Vector3(fall, size, swirl) } },
    vertexShader: `uniform float t, tall; uniform vec3 k; varying float a, spin;
      void main(){ vec3 b=vec3(34.,15.,34.), p=position*b; p.y+=t*k.x*(.6+position.x*.8);
        p.x+=sin(t*.7+position.y*40.)*k.z; p.z+=cos(t*.6+position.x*40.)*k.z;
        vec3 mid=vec3(cameraPosition.x,7.,cameraPosition.z); vec3 q=mod(p-mid+b*.5,b)-b*.5+mid;
        vec4 v=viewMatrix*vec4(q,1.); a=smoothstep(.0,2.5,q.y+.5)*smoothstep(5.,9.,-v.z)*(.65+.35*sin(t*2.+position.z*50.)); spin=t*(1.+position.x*2.)+position.y*30.;
        gl_PointSize=k.y*(.6+position.z*.8)*projectionMatrix[1][1]*tall*.5/-v.z; gl_Position=projectionMatrix*v; }`,
    fragmentShader: `uniform vec3 color; varying float a, spin;
      void main(){ vec2 p=gl_PointCoord*2.-1.; ${leaf ? 'float c=cos(spin),s=sin(spin); p=mat2(c,-s,s,c)*p; p.y*=1.6+sin(spin*.7)*.8;' : ''}
        float d=length(p), o=${leaf ? 'smoothstep(1.,.85,d)' : 'smoothstep(1.,.2,d)'}; if(o*a<.02) discard; gl_FragColor=vec4(color,o*a);
        #include <colorspace_fragment>
      }`,
  })
  const w = new THREE.Points(g, m)
  w.frustumCulled = false
  const px = new THREE.Vector2()
  w.onBeforeRender = (gl) => { m.uniforms.tall.value = gl.getDrawingBufferSize(px).y; m.uniformsNeedUpdate = true }
  w.renderOrder = 3
  return w
}
