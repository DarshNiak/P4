import * as THREE from 'three'
import type { Level } from '../sim/levels'

export type Theme = Level['theme']
export interface Look { sky: string; wall: string; wall2: string; ledge: string; lip: string; floor: string; light: string; glow: string }

export const LOOKS: Record<Theme, Look> = {
  sink: { sky: '#8fd0cf', wall: '#7fc4c4', wall2: '#9ed8d3', ledge: '#ffd45e', lip: '#55b48b', floor: '#e2a067', light: '#fff1d6', glow: '#fff3c4' },
  drawer: { sky: '#e0a878', wall: '#c98a5c', wall2: '#daa172', ledge: '#dfe6ee', lip: '#8fa3bd', floor: '#b97548', light: '#ffe9c9', glow: '#ffdf9e' },
  stove: { sky: '#8a5f86', wall: '#7c5279', wall2: '#94658d', ledge: '#5a6076', lip: '#f0925a', floor: '#454a5e', light: '#ffd9bd', glow: '#ffb070' },
  fridge: { sky: '#6fb2d2', wall: '#5fa6c9', wall2: '#7dbdd9', ledge: '#ff7fa8', lip: '#ffffff', floor: '#a9d6e8', light: '#fff6ea', glow: '#eafaff' },
  chimney: { sky: '#7d4a40', wall: '#a45f4c', wall2: '#bb735b', ledge: '#c9b8a8', lip: '#8d7d72', floor: '#6d5a52', light: '#ffd2a8', glow: '#ffb56b' },
  roof: { sky: '#d9799a', wall: '#c56f96', wall2: '#8f6fc0', ledge: '#fff3ea', lip: '#ffe6ee', floor: '#b5523f', light: '#ffdcb8', glow: '#ffd79a' },
}

const cache = new Map<string, THREE.Material>()
export function clay(color: string, o: { rough?: number; metal?: number; bump?: THREE.Texture; bumpScale?: number; map?: THREE.Texture; opacity?: number; emissive?: string; glow?: number } = {}): THREE.MeshStandardMaterial {
  const key = `${color}|${o.rough}|${o.metal}|${o.bump?.uuid}|${o.bumpScale}|${o.map?.uuid}|${o.opacity}|${o.emissive}|${o.glow}`
  let m = cache.get(key) as THREE.MeshStandardMaterial | undefined
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color, roughness: o.rough ?? 0.6, metalness: o.metal ?? 0, map: o.map ?? null, bumpMap: o.bump ?? null, bumpScale: o.bumpScale ?? 1,
      transparent: o.opacity !== undefined, opacity: o.opacity ?? 1,
      emissive: o.emissive ?? '#000000', emissiveIntensity: o.glow ?? 1,
    })
    cache.set(key, m)
  }
  return m
}

/** Glazed, sweet-shop finish for the things players look at most. */
export function glaze(color: string): THREE.MeshPhysicalMaterial {
  const key = `glaze|${color}`
  let m = cache.get(key) as THREE.MeshPhysicalMaterial | undefined
  if (!m) {
    m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.12 })
    cache.set(key, m)
  }
  return m
}

export function seeded(seed: number): () => number {
  let s = (seed * 2654435761) % 2147483647 || 1
  return () => (s = (s * 16807) % 2147483647) / 2147483647
}

function paint(w: number, h: number, draw: (c: CanvasRenderingContext2D, r: () => number) => void): THREE.CanvasTexture {
  const cv = document.createElement('canvas')
  cv.width = w
  cv.height = h
  draw(cv.getContext('2d')!, seeded(w + h * 3))
  const t = new THREE.CanvasTexture(cv)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.anisotropy = 4
  return t
}
const once = <T>(f: () => T) => { let v: T | undefined; return () => (v ??= f()) }

/** Fine pores and grain, used as a bump map so big shapes never look like plastic. */
export const grain = once(() => paint(256, 256, (c, r) => {
  c.fillStyle = '#888'
  c.fillRect(0, 0, 256, 256)
  for (let i = 0; i < 2600; i++) {
    const v = Math.floor(90 + r() * 90)
    c.fillStyle = `rgba(${v},${v},${v},.5)`
    c.beginPath()
    c.arc(r() * 256, r() * 256, 0.6 + r() * 2.2, 0, 7)
    c.fill()
  }
}))

export const stripes = once(() => {
  const t = paint(128, 128, (c) => {
    c.fillStyle = '#fff'
    c.fillRect(0, 0, 128, 128)
    c.fillStyle = '#ff9d7a'
    for (let i = -1; i < 3; i++) { c.beginPath(); c.moveTo(i * 64, 0); c.lineTo(i * 64 + 32, 0); c.lineTo(i * 64 + 96, 128); c.lineTo(i * 64 + 64, 128); c.fill() }
  })
  t.colorSpace = THREE.SRGBColorSpace
  return t
})

const walls = new Map<Theme, { map: THREE.Texture; bump: THREE.Texture }>()
/** One wall pattern per place, painted twice: once for colour and once for relief. */
export function wall(theme: Theme): { map: THREE.Texture; bump: THREE.Texture } {
  const had = walls.get(theme)
  if (had) return had
  const L = LOOKS[theme]
  const make = (relief: boolean) => paint(512, 512, (c, r) => {
    const a = new THREE.Color(L.wall), b = new THREE.Color(L.wall2)
    const tone = () => relief ? '#d0d0d0' : `#${a.clone().lerp(b, r()).getHexString(THREE.SRGBColorSpace)}`
    const tile = (x: number, y: number, w: number, h: number, rad: number) => {
      c.fillStyle = tone()
      c.beginPath(); c.roundRect(x, y, w, h, rad); c.fill()
      if (!relief) {
        const g = c.createLinearGradient(0, y, 0, y + h)
        g.addColorStop(0, 'rgba(255,255,255,.22)'); g.addColorStop(0.35, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(60,20,50,.14)')
        c.fillStyle = g
        c.fill()
      }
    }
    c.fillStyle = relief ? '#404040' : `#${a.clone().multiplyScalar(0.62).getHexString(THREE.SRGBColorSpace)}`
    c.fillRect(0, 0, 512, 512)
    if (theme === 'drawer') {
      for (let i = 0; i < 4; i++) {
        tile(2, i * 128 + 3, 508, 122, 8)
        c.strokeStyle = relief ? 'rgba(80,80,80,.5)' : 'rgba(110,60,30,.22)'
        for (let k = 0; k < 9; k++) {
          const y = i * 128 + 14 + k * 12, w = r() * 6
          c.lineWidth = 1 + r() * 2
          c.beginPath(); c.moveTo(0, y); c.bezierCurveTo(170, y - w, 340, y + w, 512, y); c.stroke()
        }
      }
    } else if (theme === 'chimney') {
      for (let y = 0; y < 8; y++) for (let x = -1; x < 4; x++) tile(x * 128 + (y & 1 ? 64 : 0) + 4, y * 64 + 4, 120, 56, 9)
    } else if (theme === 'fridge') {
      for (let i = 0; i < 8; i++) tile(0, i * 64 + 5, 512, 54, 24)
    } else {
      const n = theme === 'stove' ? 4 : 5.12, s = 512 / Math.round(n)
      for (let y = 0; y < Math.round(n); y++) for (let x = 0; x < Math.round(n); x++) tile(x * s + 4, y * s + 4, s - 8, s - 8, 12)
    }
  })
  const map = make(false)
  map.colorSpace = THREE.SRGBColorSpace
  const out = { map, bump: make(true) }
  walls.set(theme, out)
  return out
}

/** Soft studio lighting for reflections, built from a few glowing panels. */
export function studio(gl: THREE.WebGLRenderer): THREE.Texture {
  const s = new THREE.Scene()
  s.background = new THREE.Color('#b8a8b8')
  const panel = (color: string, power: number, x: number, y: number, z: number, w: number, h: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }))
    m.position.set(x, y, z)
    m.lookAt(0, 0, 0)
    s.add(m)
  }
  panel('#fff6e6', 7, -4, 7, 5, 5, 4)
  panel('#ffd7e4', 3, 7, 2, 3, 3, 7)
  panel('#cfe6ff', 3, -7, 0, 0, 3, 8)
  panel('#7a5a68', 1, 0, -7, 0, 14, 14)
  const pm = new THREE.PMREMGenerator(gl)
  const tex = pm.fromScene(s, 0.05).texture
  pm.dispose()
  return tex
}
