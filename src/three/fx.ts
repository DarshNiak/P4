import * as THREE from 'three'

const o = new THREE.Object3D()
const col = new THREE.Color()

interface Bit { x: number; y: number; z: number; vx: number; vy: number; vz: number; r: number; age: number; life: number; spin: number }

/** Pool of little solid shapes. `soft` ones swell and drift; the rest are tossed and fall. */
export class Pool {
  readonly mesh: THREE.InstancedMesh
  private bits: (Bit | null)[]
  private next = 0
  constructor(geo: THREE.BufferGeometry, mat: THREE.Material, private size: number, private soft: boolean) {
    this.mesh = new THREE.InstancedMesh(geo, mat, size)
    this.mesh.frustumCulled = false
    this.mesh.castShadow = !soft
    this.bits = Array(size).fill(null)
    o.position.set(0, 0, 0)
    o.scale.setScalar(0)
    o.updateMatrix()
    for (let i = 0; i < size; i++) { this.mesh.setMatrixAt(i, o.matrix); this.mesh.setColorAt(i, col.set('#ffffff')) }
  }
  add(b: Omit<Bit, 'age' | 'spin'>, color: string): void {
    this.bits[this.next] = { ...b, age: 0, spin: Math.random() * 9 }
    this.mesh.setColorAt(this.next, col.set(color))
    this.mesh.instanceColor!.needsUpdate = true
    this.next = (this.next + 1) % this.size
  }
  clear(): void { for (const b of this.bits) if (b) b.age = b.life }
  update(dt: number): void {
    let any = false
    this.bits.forEach((b, i) => {
      if (!b) return
      any = true
      b.age += dt
      const k = b.age / b.life
      if (k >= 1) { this.bits[i] = null; o.scale.setScalar(0); o.updateMatrix(); this.mesh.setMatrixAt(i, o.matrix); return }
      const drag = Math.exp(-dt * (this.soft ? 3.4 : 0.8))
      b.vx *= drag; b.vy *= drag; b.vz *= drag
      b.vy += (this.soft ? 0.5 : -11) * dt
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt
      // Soft puffs pop up like dough, hold, then shrink neatly to nothing.
      const s = this.soft ? Math.min(1, k * 7) * (1 + k * 1.5) * (1 - k ** 3) : Math.min(1, (1 - k) * 3)
      o.position.set(b.x, b.y, b.z)
      o.rotation.set(b.spin + b.age * (this.soft ? 0.4 : 7), b.spin * 2 + b.age * (this.soft ? 0.3 : 5), 0)
      o.scale.setScalar(b.r * s)
      o.updateMatrix()
      this.mesh.setMatrixAt(i, o.matrix)
    })
    if (any) this.mesh.instanceMatrix.needsUpdate = true
  }
}

/** Dust motes that wrap around the camera, moved entirely on the graphics chip. */
export class Motes {
  readonly points: THREE.Points
  private u = { t: { value: 0 }, cam: { value: 0 }, c: { value: new THREE.Color('#fff') }, px: { value: 1 } }
  constructor(n = 110) {
    const p = new Float32Array(n * 3), s = new Float32Array(n)
    for (let i = 0; i < n; i++) { p.set([Math.random() * 12 - 1, Math.random() * 26, -4.5 + Math.random() * 8], i * 3); s[i] = Math.random() }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(p, 3))
    g.setAttribute('s', new THREE.BufferAttribute(s, 1))
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: this.u,
      vertexShader: `attribute float s; uniform float t,cam,px; varying float a; void main(){ vec3 p=position;
        p.y=mod(p.y+t*(.12+s*.25)-cam,26.)+cam-13.; p.x+=sin(t*.35+s*40.)*.6;
        a=(.25+.75*s)*(.6+.4*sin(t*1.3+s*50.)); vec4 v=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*v; gl_PointSize=px*(.05+s*s*.17)/-v.z; }`,
      fragmentShader: 'uniform vec3 c; varying float a; void main(){ float d=length(gl_PointCoord-.5)*2.; gl_FragColor=vec4(c,a*.55*smoothstep(1.,.2,d)); }',
    }))
    this.points.frustumCulled = false
  }
  update(clock: number, camY: number, px: number, color: string): void {
    this.u.t.value = clock; this.u.cam.value = camY; this.u.px.value = px; this.u.c.value.set(color)
  }
}

/** Expanding halo for landings, ladles and mega toots. */
export class Rings {
  readonly root = new THREE.Group()
  private items: { m: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; age: number; life: number; size: number }[] = []
  private next = 0
  constructor(n = 10) {
    const g = new THREE.TorusGeometry(1, 0.045, 8, 48)
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: 0 }))
      m.visible = false
      this.root.add(m)
      this.items.push({ m, age: 1, life: 1, size: 1 })
    }
  }
  add(x: number, y: number, z: number, size: number, color: string, flat = false, life = 0.7): void {
    const q = this.items[this.next = (this.next + 1) % this.items.length]
    q.m.position.set(x, y, z)
    q.m.rotation.x = flat ? Math.PI / 2 - 0.2 : 0
    q.m.material.color.set(color)
    q.m.visible = true
    q.age = 0
    q.life = life
    q.size = size
  }
  update(dt: number): void {
    for (const q of this.items) {
      if (!q.m.visible) continue
      q.age += dt
      const k = q.age / q.life
      if (k >= 1) { q.m.visible = false; continue }
      q.m.scale.setScalar(0.15 + q.size * (1 - (1 - k) ** 3))
      q.m.material.opacity = 0.85 * (1 - k) ** 1.5
    }
  }
}

interface Bubble { x: number; y: number; z: number; r: number; back: number; grow: number; seed: number }

/** Soap bubbles drifting beside the climb. They exist only to be popped. */
export class Bubbles {
  readonly mesh: THREE.InstancedMesh
  private list: Bubble[] = []
  private u = { t: { value: 0 } }
  constructor(private max = 170) {
    this.mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 24, 16), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: this.u,
      vertexShader: `uniform float t; varying vec3 n,v; varying float id; void main(){ id=instanceMatrix[3][0]*3.1+instanceMatrix[3][1];
        vec3 p=position; p*=1.+.045*sin(t*3.+p.y*4.+id); vec4 m=modelViewMatrix*instanceMatrix*vec4(p,1.); v=normalize(-m.xyz);
        n=normalize(normalMatrix*mat3(instanceMatrix)*normal); gl_Position=projectionMatrix*m; }`,
      fragmentShader: `uniform float t; varying vec3 n,v; varying float id; void main(){ float f=1.-max(dot(n,v),0.);
        vec3 film=.62+.38*cos(6.283*(f*1.3+n.y*.35+t*.06+id*.1)+vec3(0.,2.1,4.2));
        float hi=smoothstep(.93,.985,dot(n,normalize(vec3(-.5,.65,.58))))+.5*smoothstep(.97,.99,dot(n,normalize(vec3(.45,-.55,.7))));
        gl_FragColor=vec4(mix(film,vec3(1.),hi*.9), .06+pow(f,2.2)*.75+hi*.9);
        #include <colorspace_fragment>
      }`,
    }), max)
    this.mesh.frustumCulled = false
  }
  fill(list: { x: number; y: number; r: number }[]): void {
    this.list = list.slice(0, this.max).map((b, i) => ({ ...b, z: 0.1 + (i % 3) * 0.2, back: 0, grow: 1, seed: i * 1.7 }))
    this.mesh.count = this.list.length
  }
  /** Pops anything within reach and reports each one. */
  update(dt: number, clock: number, reach: { x: number; y: number; r: number } | null, pop: (b: { x: number; y: number; z: number; r: number }) => void): void {
    this.u.t.value = clock
    this.list.forEach((b, i) => {
      const x = b.x + Math.sin(clock * 0.5 + b.seed) * 0.18, y = b.y + Math.sin(clock * 0.7 + b.seed * 2) * 0.22
      if (b.back > 0) { b.back -= dt; if (b.back <= 0) b.grow = 0 }
      else {
        b.grow = Math.min(1, b.grow + dt * 0.8)
        if (reach && b.grow > 0.8 && Math.hypot(x - reach.x, y - reach.y) < b.r + reach.r) { b.back = 25; pop({ x, y, z: b.z, r: b.r }) }
      }
      o.position.set(x, y, b.z)
      o.rotation.set(0, 0, 0)
      o.scale.setScalar(b.back > 0 ? 0 : b.r * (1 - (1 - b.grow) ** 3))
      o.updateMatrix()
      this.mesh.setMatrixAt(i, o.matrix)
    })
    this.mesh.instanceMatrix.needsUpdate = true
  }
}
