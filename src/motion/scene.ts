// Draws the 3D anatomy with WebGL. Loaded only when a picture is first shown.
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import binary from './body.bin?url'
import about from './body.json'
import { mirrored } from './mirror.ts'
import { cameraOf, frame as flatFrame, hasCuff, TENDONS, type Marks } from './draw.ts'
import { flatHand, palm, segments, type Body, type Limb, type Part } from './rig.ts'
import type { PoseFile } from './schema.ts'
import { add, chestFrame, duration, figureAt, lerp, mul, sub, unit, type Joints, type V } from './skeleton.ts'

export type Peel = 'working' | 'all' | 'cuff'
export type Zoom = 'close' | 'whole'
type Role = 'bone' | 'main' | 'helping' | 'other' | 'cuff'
export const LOOK = { bone: '#d9cfb8', main: '#d8442b', helping: '#3f9dff', other: '#8f6a63', cuff: '#c98276', cord: '#f4ecd6', tendon: '#6fd0c5' }
const body = about as unknown as Body, SIDES: Limb[] = ['R', 'L'], rad = Math.PI / 180

const vertex = `
  attribute vec4 w; attribute vec4 k; attribute float cord; uniform mat4 seg[${body.segments.length}]; uniform float mirror; varying vec3 vN; varying vec3 vP; varying float vT; varying vec3 vR;
  void main() {
    mat4 M = w.x * seg[int(k.x)] + w.y * seg[int(k.y)] + w.z * seg[int(k.z)] + w.w * seg[int(k.w)];
    vec4 p = M * vec4(position, 1.0); vec3 n = mat3(M) * normal; p.z *= mirror; n.z *= mirror;
    vec4 q = modelViewMatrix * p; vP = q.xyz; vN = normalMatrix * n; vT = cord; vR = position; gl_Position = projectionMatrix * q;
  }`
const fragment = `
  uniform vec3 colour; uniform vec3 cordColour; uniform float mirror; uniform float alpha; uniform float stripes; varying vec3 vN; varying vec3 vP; varying float vT; varying vec3 vR;
  void main() {
    vec3 n = normalize(vN); if (gl_FrontFacing == (mirror < 0.0)) n = -n; vec3 v = normalize(-vP), l = normalize(vec3(0.35, 0.8, 0.75));
    vec3 c = colour; if (stripes > 0.5) c *= 0.82 + 0.26 * step(0.45, fract((vR.x + vR.y + vR.z) * 60.0));
    c = mix(c, cordColour, vT);
    float d = 0.38 + 0.72 * max(0.0, dot(n, l)) + 0.16 * max(0.0, dot(n, vec3(-0.7, 0.1, 0.4))); float s = pow(max(0.0, dot(reflect(-l, n), v)), 28.0) * 0.18;
    float rim = smoothstep(0.0, 0.42, abs(dot(n, v))); gl_FragColor = vec4((c * d + s) * mix(0.45, 1.0, rim), alpha);
    #include <colorspace_fragment>
  }`

/** From where a muscle is best seen: forward, up and to the right of the chest; and whether one side is enough. */
const SEEN: Record<string, [V, 'one' | 'both']> = {
  chest: [[1, 0.1, 0.55], 'both'], 'front-abs': [[1, 0.1, 0.45], 'both'], obliques: [[-0.5, 0.05, 1], 'one'], serratus: [[0.55, 0.05, 1], 'one'], lats: [[-1, 0.1, 0.6], 'both'],
  'upper-mid-back': [[-1, 0.2, 0.4], 'both'], glutes: [[-1, 0.1, 0.7], 'both'], 'front-delts': [[1, 0.25, 0.8], 'one'], 'side-delts': [[1, 0.45, 0.7], 'one'], 'rear-delts': [[-1, 0.35, 0.7], 'one'],
  triceps: [[-0.8, 0.1, 1], 'one'], 'biceps-brachialis': [[1, 0.1, 0.8], 'one'], 'forearms-grip': [[1, 0.1, 0.8], 'one'], 'finger-extensors': [[-0.3, 0.2, 1], 'one'], 'rotator-cuff': [[-1, 0.35, 0.75], 'one'],
  'hip-flexors': [[1, 0.1, 0.7], 'both'], quads: [[1, 0.05, 0.6], 'both'], hamstrings: [[-1, 0.05, 0.6], 'both'], adductors: [[1, 0.05, 0.1], 'both'], calves: [[-1, 0.05, 0.6], 'both'], tibialis: [[1, 0.05, 0.6], 'both'],
}

interface Mesh { part: Part; side: Limb; mesh: THREE.Mesh; u: Record<string, THREE.IUniform> }
interface Tag { el: HTMLElement; line: SVGLineElement; vertex: number; only?: Limb }

export class Scene {
  readonly root = document.createElement('div')
  private canvas = document.createElement('canvas')
  private labels = document.createElement('div')
  private lines = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private cam = new THREE.PerspectiveCamera(28, 1, 0.05, 30)
  private orbit: OrbitControls
  private meshes: Mesh[] = []
  private kit = new THREE.Group()
  private pos: Float32Array; private cords: Float32Array; private w: Uint8Array; private k: Uint8Array
  private seg = Object.fromEntries(SIDES.map(s => [s, body.segments.map(() => new THREE.Matrix4())])) as Record<Limb, THREE.Matrix4[]>
  private file!: PoseFile; private marks!: Marks; private t = 0
  private place: (j: Joints, out: number) => void = () => {}
  private tags: Tag[] = []
  private aims: Record<Zoom, { at: V; from: V; high: number; wide: number }> = {} as never
  private zoom: Zoom = 'close'; private behind = false; private pair = false; private flip = false; private touched = false; private glide = 0
  peel: Peel = 'working'; names = false

  constructor(bin: ArrayBuffer) {
    let o = 0; const n = body.vertices
    const take = <T>(C: new (b: ArrayBuffer, o: number, n: number) => T, count: number, size: number) => { const a = new C(bin, o, count); o += count * size; o += (4 - o % 4) % 4; return a }
    const index = take(Uint32Array, body.indices, 4), q = take(Uint16Array, n * 3, 2), nx = take(Int8Array, n * 4, 1)
    this.w = take(Uint8Array, n * 4, 1); this.k = take(Uint8Array, n * 4, 1); this.pos = new Float32Array(n * 3); this.cords = new Float32Array(n)
    const nor = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) { for (let a = 0; a < 3; a++) { this.pos[3 * i + a] = body.lo[a] + q[3 * i + a] / 65535 * (body.hi[a] - body.lo[a]); nor[3 * i + a] = nx[4 * i + a] / 127 } this.cords[i] = nx[4 * i + 3] / 127 }
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true })
    const attributes = { position: new THREE.BufferAttribute(this.pos, 3), normal: new THREE.BufferAttribute(nor, 3), cord: new THREE.BufferAttribute(this.cords, 1), w: new THREE.BufferAttribute(this.w, 4, true), k: new THREE.BufferAttribute(this.k, 4) }
    for (const part of body.parts) {
      const geo = new THREE.BufferGeometry(); for (const [name, a] of Object.entries(attributes)) geo.setAttribute(name, a)
      geo.setIndex(new THREE.BufferAttribute(index.subarray(part.start, part.start + part.count), 1))
      for (const side of part.side === 'mid' ? SIDES.slice(0, 1) : SIDES) {
        const u = { seg: { value: this.seg[side] }, mirror: { value: side === 'R' ? 1 : -1 }, colour: { value: new THREE.Color() }, cordColour: { value: new THREE.Color(LOOK.cord) }, alpha: { value: 1 }, stripes: { value: 0 } }
        const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader: vertex, fragmentShader: fragment, uniforms: u, side: THREE.DoubleSide })); mesh.frustumCulled = false
        this.scene.add(mesh); this.meshes.push({ part, side, mesh, u })
      }
    }
    const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(2, 3, 2); this.scene.add(this.kit, new THREE.HemisphereLight(0xffffff, 0x555555, 2.2), sun)
    this.root.className = 'anatomy'; this.labels.className = 'labels'; this.lines.setAttribute('aria-hidden', 'true'); this.root.append(this.canvas, this.lines, this.labels)
    this.orbit = new OrbitControls(this.cam, this.root); this.orbit.enablePan = false; this.orbit.minDistance = 0.4; this.orbit.maxDistance = 9
    this.orbit.addEventListener('start', () => { this.touched = true; this.glide = 0 }); this.orbit.addEventListener('change', () => this.render())
    this.canvas.addEventListener('webglcontextrestored', () => this.render())
    new ResizeObserver(() => { if (this.root.clientWidth && this.file) { this.size(); if (!this.touched) this.look(); this.render() } }).observe(this.root)
  }

  /** Puts the picture into `host`. `pair` shows the close-up and the whole body side by side, without touch. */
  attach(host: HTMLElement, pair: boolean) {
    this.pair = pair; this.orbit.enabled = !pair; this.root.style.touchAction = pair ? '' : 'none'; this.root.style.pointerEvents = pair ? 'none' : ''
    this.zoom = 'close'; this.behind = false; this.touched = false; this.peel = 'working'; this.names = !pair; host.append(this.root); this.size()
  }
  detach() { cancelAnimationFrame(this.glide); this.glide = 0; this.root.remove() }
  /** `flip` when the file is the mirror image of the one that was drawn: the camera then changes sides too. */
  show(file: PoseFile, marks: Marks, flip = false) { this.file = file; this.marks = marks; this.flip = flip; this.t = 0; this.equip(); this.paint(); this.aim(); this.look(); this.render() }
  set(o: { peel?: Peel; names?: boolean }) { Object.assign(this, o); this.paint(); this.render() }
  view(zoom: Zoom, behind: boolean) { this.zoom = zoom; this.behind = behind; this.touched = false; this.look(true) }
  at(t: number) { this.t = t; this.render() }

  private size() {
    const w = this.root.clientWidth, h = this.root.clientHeight; if (!w || !h) return
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio)); this.renderer.setSize(w, h, false); this.lines.setAttribute('viewBox', `0 0 ${w} ${h}`)
  }

  // ---------- Muscles ----------
  private role(p: Part, side: Limb): Role {
    if (p.kind === 'bone') return 'bone'
    const only = this.file.one_side?.[p.group ?? ''], here = !only || only === side
    if (here && this.marks.main.includes(p.group ?? '')) return 'main'
    if (here && this.marks.helping.includes(p.group ?? '')) return 'helping'
    return p.group === 'rotator-cuff' && this.cuff ? 'cuff' : 'other'
  }
  /** Whether the cuff under the shoulder muscles is worth a look of its own. */
  private get cuff() { return hasCuff(this.marks) }
  private paint() {
    const marked = this.marks.main.length + this.marks.helping.length > 0
    for (const { part, side, mesh, u } of this.meshes) {
      const r = this.role(part, side); u.colour.value.set(LOOK[r]); u.stripes.value = r === 'helping' ? 1 : 0
      const cuffPart = part.group === 'rotator-cuff'
      const a = r === 'bone' ? 1 : this.peel === 'all' || !marked ? 1 : this.peel === 'working' ? (r === 'other' ? 0.16 : 1) : cuffPart ? 1 : r === 'other' ? 0 : 0.16
      u.alpha.value = a; const m = mesh.material as THREE.ShaderMaterial; m.transparent = a < 1; m.depthWrite = a === 1; mesh.renderOrder = a < 1 ? 2 : 0
      mesh.visible = a > 0 && !((part.id === 'hand' && flatHand(this.file, side)) || (part.id === 'open hand' && !flatHand(this.file, side)))
    }
    this.labels.replaceChildren(); this.lines.replaceChildren(); this.tags = []
    const seen = new Set<string>()
    if (this.names) for (const p of body.parts) {
      const r = this.role(p, this.file.one_side?.[p.group ?? ''] ?? 'R'), name = p.id.split(',')[0]
      if (!(this.peel === 'cuff' ? p.group === 'rotator-cuff' : r === 'main' || r === 'helping') || seen.has(name)) continue
      seen.add(name); let c: V = [0, 0, 0]; const q = (i: number): V => [this.pos[3 * i], this.pos[3 * i + 1], this.pos[3 * i + 2]]
      for (let i = p.first; i < p.first + p.verts; i++) c = add(c, q(i))
      c = mul(c, 1 / p.verts); let best = p.first, d = 9
      for (let i = p.first; i < p.first + p.verts; i++) { const e = Math.hypot(...sub(q(i), c)); if (e < d && this.cords[i] < 0.3) { d = e; best = i } }
      const el = document.createElement('span'), line = document.createElementNS('http://www.w3.org/2000/svg', 'line'); el.className = `is-${r}`; el.textContent = name
      this.labels.append(el); this.lines.append(line); this.tags.push({ el, line, vertex: best, only: this.file.one_side?.[p.group ?? ''] })
    }
  }
  /** Where a point of the body is now. */
  private skin(i: number, side: Limb): V {
    const p = new THREE.Vector3(this.pos[3 * i], this.pos[3 * i + 1], this.pos[3 * i + 2]), q = new THREE.Vector3(), r = new THREE.Vector3()
    for (let a = 0; a < 4; a++) { const w = this.w[4 * i + a]; if (w) r.addScaledVector(q.copy(p).applyMatrix4(this.seg[side][this.k[4 * i + a]]), w / 255) }
    return [r.x, r.y, side === 'R' ? r.z : -r.z]
  }
  private pose(t: number): { joints: Joints; turnOut: number } {
    const g = figureAt(this.file, t)
    for (const s of SIDES) segments(body, g.joints, s, palm(this.file, g.joints, s, g.turnOut), this.file.square_chest).forEach((M, i) => this.seg[s][i].copy(M))
    return g
  }

  // ---------- Camera ----------
  /** Works out both views once per movement, so the picture never jumps. */
  private aim() {
    const f = this.file, drawn = this.flip ? mirrored(f) : f, view = f.views[0], c = cameraOf(drawn, view), [x, y, w, h] = flatFrame(drawn, view).map(v => v / 100), middle = figureAt(drawn, 0).joints.pelvis, z = (v: V): V => [v[0], v[1], this.flip ? -v[2] : v[2]]
    const depth = middle[0] * c.look[0] + middle[1] * c.look[1] + middle[2] * c.look[2], at = add(add(mul(c.right, x + w / 2), mul(c.up, -(y + h / 2))), mul(c.look, depth))
    this.aims.whole = { at: z(at), from: z(mul(c.look, -1)), high: h * 1.04, wide: w * 1.04 }

    const groups = this.marks.main.length ? this.marks.main : this.marks.helping, lead = groups[0], [dir, sides] = SEEN[lead] ?? [[0.4, 0.3, 1], 'one'], only = f.one_side?.[lead]
    const side: Limb = only ?? 'R', pts: V[] = [], total = duration(f); let way: V = [0, 0, 0]
    for (let n = 0; n < 8; n++) {
      const { joints } = this.pose(total * n / 8), chest = chestFrame(joints, f.square_chest)
      way = add(way, add(add(mul(chest.forward, dir[0]), mul(chest.up, dir[1])), mul(chest.right, dir[2] * (side === 'R' ? 1 : -1))))
      if (!lead) pts.push(joints.wristL, joints.wristR, joints.elbowR, joints.elbowL, joints.handL, joints.handR)
      for (const p of body.parts) if (groups.includes(p.group ?? '')) for (const s of sides === 'both' && !only ? SIDES : [side]) for (let i = p.first; i < p.first + p.verts; i += 9) pts.push(this.skin(i, s))
    }
    let from = unit(way); if (f.props.some(p => p.kind === 'floor') && from[1] < 0.06) from = unit([from[0], 0.06, from[2]])
    // Straight from above there is no telling which way is up, so stay a little to the side.
    if (Math.abs(from[1]) > 0.9) from = unit([from[0], Math.sign(from[1]) * 0.9 * Math.hypot(from[0], from[2]) / 0.436, from[2]])
    const right = unit([from[2], 0, -from[0]]), up: V = [from[1] * right[2] - from[2] * right[1], from[2] * right[0] - from[0] * right[2], from[0] * right[1] - from[1] * right[0]]
    const box = [right, up, from].map(a => { const v = pts.map(p => p[0] * a[0] + p[1] * a[1] + p[2] * a[2]); return [Math.min(...v), Math.max(...v)] })
    this.aims.close = { at: [right, up, from].reduce<V>((s, a, i) => add(s, mul(a, (box[i][0] + box[i][1]) / 2)), [0, 0, 0]), from, high: Math.max(0.42, (box[1][1] - box[1][0]) * 1.2), wide: Math.max(0.36, (box[0][1] - box[0][0]) * 1.2) }
  }
  private eye(zoom: Zoom, aspect: number) {
    const a = this.aims[zoom], from: V = this.behind ? [-a.from[0], a.from[1], -a.from[2]] : a.from, fit = Math.tan(this.cam.fov / 2 * rad)
    return { at: a.at, eye: add(a.at, mul(from, Math.max(a.high / 2 / fit, a.wide / 2 / fit / aspect) + (zoom === 'close' ? 0.12 : 0.2))) }
  }
  private look(slowly = false) {
    if (this.pair || !this.file) return
    cancelAnimationFrame(this.glide); this.glide = 0
    const aspect = this.root.clientWidth / Math.max(1, this.root.clientHeight), g = this.eye(this.zoom, aspect), at = new THREE.Vector3(...g.at), eye = new THREE.Vector3(...g.eye)
    this.cam.aspect = aspect; this.cam.updateProjectionMatrix()
    if (!slowly || matchMedia('(prefers-reduced-motion: reduce)').matches) { this.orbit.target.copy(at); this.cam.position.copy(eye); this.orbit.update(); return this.render() }
    const go = () => {
      this.orbit.target.lerp(at, 0.2); this.cam.position.lerp(eye, 0.2); const done = this.cam.position.distanceTo(eye) < 0.005
      if (done) { this.orbit.target.copy(at); this.cam.position.copy(eye) }
      this.orbit.update(); this.render(); this.glide = done ? 0 : requestAnimationFrame(go)
    }
    this.glide = requestAnimationFrame(go)
  }

  // ---------- Equipment ----------
  private equip() {
    this.kit.traverse(x => { if (x instanceof THREE.Mesh) { x.geometry.dispose(); (x.material as THREE.Material).dispose() } }); this.kit.clear()
    const f = this.file, todo: ((j: Joints, out: number) => void)[] = [], Y = new THREE.Vector3(0, 1, 0)
    const stuff = (color: string) => new THREE.MeshStandardMaterial({ color, roughness: 0.6 }), faint = (o: number) => new THREE.MeshBasicMaterial({ color: '#808a90', transparent: true, opacity: o, side: THREE.DoubleSide, depthWrite: false })
    const wood = stuff('#c98f3a'), grey = stuff('#7d878e'), dark = stuff('#3b444b'), pad = stuff('#8a6844'), cord = stuff('#8d979d')
    const put = <T extends THREE.Object3D>(x: T) => { this.kit.add(x); return x }
    const rod = (r: number, m: THREE.Material) => put(new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1, r > 0.1 ? 48 : 16), m))
    const span = (x: THREE.Mesh, a: V, b: V) => { const d = new THREE.Vector3(...sub(b, a)); x.position.set(...lerp(a, b, 0.5)); x.scale.y = Math.max(1e-4, d.length()); x.quaternion.setFromUnitVectors(Y, d.normalize()) }
    const sheet = (w: number, h: number, o: number) => put(new THREE.Mesh(new THREE.PlaneGeometry(w, h), faint(o)))
    for (const p of f.props) {
      if (p.kind === 'floor') { const x = sheet(p.to - p.from, f.views[0] === 'side' ? 0.84 : 2.1, 0.2); x.rotation.x = -Math.PI / 2; x.position.set((p.from + p.to) / 2, 0, 0) }
      if (p.kind === 'wall') { const x = sheet(0.84, p.height, 0.26); x.rotation.y = Math.PI / 2; x.position.set(p.x, p.height / 2, 0) }
      if (p.kind === 'beam') span(rod(p.width / 2, p.soft ? pad : grey), p.from, p.to)
      if (p.kind === 'rings') for (const s of SIDES) {
        const ring = put(new THREE.Mesh(new THREE.TorusGeometry(0.112, 0.014, 12, 48), wood)), strap = rod(0.009, cord), q = s === 'R' ? 1 : -1
        todo.push((j, out) => { const h = j[`hand${s}`]; ring.position.set(h[0], h[1] + 0.112, h[2]); ring.rotation.y = -q * out * rad; span(strap, [h[0], h[1] + 0.224, h[2]], [h[0], h[1] + 0.224 + p.strap, h[2] + q * 0.02]) })
      }
      if (p.kind === 'plate') { const disc = rod(0.15, dark), hub = rod(0.022, grey); todo.push(j => { const c = chestFrame(j), at = add(j.neck, add(mul(c.up, -0.2), mul(c.forward, 0.13))); span(disc, at, add(at, mul(c.forward, 0.03))); span(hub, at, add(at, mul(c.forward, 0.034))) }) }
      if (p.kind === 'lever') { const a = rod(0.0175, grey), b = rod(0.0175, grey), grip = rod(0.017, wood); todo.push(j => { const h = j[`hand${p.to}`], corner: V = [h[0], p.pivot[1], h[2]]; span(a, p.pivot, corner); span(b, corner, h); span(grip, add(h, [0, 0.07, 0]), sub(h, [0, 0.07, 0])) }) }
      if (p.kind === 'cable') {
        const wheel = put(new THREE.Mesh(new THREE.SphereGeometry(0.04, 16, 12), dark)), line = rod(0.003, cord); wheel.position.set(...p.from)
        if (p.grip === 'cuff') { const s = p.to as Limb, cuff = rod(0.037, dark); todo.push(j => { const wr = j[`wrist${s}`], b = unit(sub(j[`elbow${s}`], wr)), at = (n: number) => add(wr, mul(b, n)); span(cuff, at(0.015), at(0.06)); span(line, p.from, at(0.035)) }) }
        if (p.grip === 'handle') { const s = p.to as Limb, grip = rod(0.015, wood); todo.push(j => { const h = j[`hand${s}`]; span(grip, add(h, [0, 0.065, 0]), sub(h, [0, 0.065, 0])); span(line, p.from, h) }) }
        if (p.grip === 'bar') { const bar = rod(0.015, wood); todo.push(j => { const out = mul(unit(sub(j.handR, j.handL)), 0.09); span(bar, sub(j.handL, out), add(j.handR, out)); span(line, p.from, lerp(j.handL, j.handR, 0.5)) }) }
        if (p.grip === 'rope') { const ropes = SIDES.map(() => rod(0.013, wood)); todo.push(j => { const mid = lerp(j.handL, j.handR, 0.5), knot = add(mid, mul(unit(sub(p.from, mid)), 0.17)); SIDES.forEach((s, i) => { const h = j[`hand${s}`]; span(ropes[i], knot, add(h, mul(unit(sub(h, knot)), 0.06))) }); span(line, p.from, knot) }) }
      }
    }
    // Loaded tendons get a mark that shows through the body, one per joint.
    const spots = this.marks.tendons.filter(n => TENDONS[n]).flatMap(n => SIDES.map(s => ({ n, s }))), first = f.poses[0].joints, kept: V[] = []
    for (const { n, s } of spots) {
      const at = TENDONS[n](first, s); if (kept.some(k => Math.hypot(...sub(k, at)) < 0.07)) continue
      kept.push(at); const dot = put(new THREE.Mesh(new THREE.OctahedronGeometry(0.014), new THREE.MeshBasicMaterial({ color: LOOK.tendon, depthTest: false, transparent: true }))); dot.renderOrder = 9
      todo.push(j => dot.position.set(...TENDONS[n](j, s)))
    }
    this.place = (j, out) => todo.forEach(g => g(j, out))
  }

  // ---------- Picture ----------
  render() {
    if (!this.file || !this.root.isConnected) return
    const { joints, turnOut } = this.pose(this.t), w = this.root.clientWidth, h = this.root.clientHeight, r = this.renderer; if (!w || !h) return
    this.place(joints, turnOut)
    if (!this.pair) { r.setScissorTest(false); r.setViewport(0, 0, w, h); r.render(this.scene, this.cam); return this.tagsAt(w, h) }
    const left = Math.round(w * 0.58); r.setScissorTest(true)
    for (const [zoom, x, wide] of [['close', 0, left], ['whole', left, w - left]] as const) {
      const g = this.eye(zoom, wide / h); this.cam.aspect = wide / h; this.cam.updateProjectionMatrix(); this.cam.position.set(...g.eye); this.cam.lookAt(...g.at)
      r.setViewport(x, 0, wide, h); r.setScissor(x, 0, wide, h); r.render(this.scene, this.cam)
    }
  }
  /** Names sit at the edge, joined by a line to the muscle they name. */
  private tagsAt(w: number, h: number) {
    if (!this.tags.length) return
    const spots = this.tags.map(t => {
      const q = (t.only ? [t.only] : SIDES).map(s => new THREE.Vector3(...this.skin(t.vertex, s))).sort((a, b) => a.distanceTo(this.cam.position) - b.distanceTo(this.cam.position))[0].project(this.cam)
      return { t, x: (q.x + 1) / 2 * w, y: (1 - q.y) / 2 * h }
    }).sort((a, b) => a.y - b.y)
    const middle = spots.reduce((n, p) => n + p.x, 0) / spots.length
    // Each column is filled from the top, then pushed up where it would leave the picture or run under the button.
    for (const left of [true, false]) {
      const col = spots.filter(p => p.x < middle === left).map(p => ({ ...p, W: p.t.el.offsetWidth, H: p.t.el.offsetHeight, top: 0 })); let y = 8, low = left ? h - 8 : h - 66
      for (const p of col) { p.top = Math.max(y, p.y - 12); y = p.top + p.H + 6 }
      for (const p of col.reverse()) { p.top = Math.min(p.top, low - p.H); low = p.top - 6 }
      for (const { t, x, y, W, H, top } of col) { t.el.style.transform = `translate(${left ? 8 : w - W - 8}px,${top}px)`
      for (const [n, v] of Object.entries({ x1: left ? 8 + W : w - W - 8, y1: top + H / 2, x2: x, y2: y })) t.line.setAttribute(n, v.toFixed(1)) }
    }
  }

}

let ready: Promise<Scene> | undefined
/** The one 3D picture of the app, made when first needed. Fails where WebGL or the anatomy file is missing. */
export const theScene = () => ready ??= fetch(binary).then(r => { if (!r.ok) throw new Error(`anatomy file: ${r.status}`); return r.arrayBuffer() }).then(b => new Scene(b)).catch(e => { ready = undefined; throw e })
