// Draws the 3D anatomy with WebGL. Loaded only when a picture is first shown.
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import binary from './body.bin?url'
import about from './body.json'
import { mirrored } from './mirror.ts'
import { bandWay, beltAt, crankAt, cuffAt, riderAt, riderTilt, rollerAt, ropeDepth } from './kit.ts'
import { cameraOf, frame as flatFrame, TENDONS, type Marks } from './draw.ts'
import { flatHand, gripAxis, gripPoint, palm, segments, toesDown, type Body, type Limb, type Part } from './rig.ts'
import type { PoseFile } from './schema.ts'
import { add, chestFrame, duration, figureAt, lerp, mul, sub, unit, type Figure, type Joints, type V } from './skeleton.ts'

export type Peel = 'working' | 'all' | 'cuff'
export type Zoom = 'close' | 'whole'
type Role = 'bone' | 'main' | 'helping' | 'other' | 'cuff'
export const LOOK = { bone: '#d9cfb8', main: '#d8442b', helping: '#3f9dff', other: '#8f6a63', cuff: '#c98276', cord: '#f4ecd6', tendon: '#6fd0c5' }
const body = about as unknown as Body, SIDES: Limb[] = ['R', 'L'], rad = Math.PI / 180
const BLADE = body.segments.indexOf('scapula'), HUMERUS = body.segments.indexOf('humerus'), HAND = body.segments.indexOf('hand')
const CUFF = ['rotator-cuff']
/** The deltoid lies between two extremes: straight fibres (1) cut into the joint, turning with the joint (0) sags. */
const STRAIGHT = 0.5
/** How solid the skull is, 0 to 1: see-through, so that it never hides the neck, the shoulders or the arms behind it. */
const SKULL = 0.22
/** The rings lean outwards, so that the straps pass outside the arms. */
const LEAN = 0.32

const vertex = `
  attribute vec4 w; attribute vec4 k; attribute float cord; attribute vec3 fibre; attribute vec3 offset; uniform float fibred; uniform mat4 seg[${body.segments.length}]; uniform float mirror; varying vec3 vN; varying vec3 vP; varying float vT; varying vec3 vR;
  void main() {
    mat4 M = w.x * seg[int(k.x)] + w.y * seg[int(k.y)] + w.z * seg[int(k.z)] + w.w * seg[int(k.w)];
    vec4 p = M * vec4(position, 1.0); vec3 n = mat3(M) * normal;
    if (fibred > 0.5) { // Stays on the straight line between the two ends of its fibre, at its own distance from it.
      vec4 arm = vec4(equal(k, vec4(${HUMERUS}.0))); float s = dot(w, arm), t = s * 3.0; vec3 o = position - offset - s * fibre; vec4 q = vec4(0.0);
      for (int i = 0; i < 4; i++) q += w[i] * seg[int(k[i])] * vec4(o + arm[i] * fibre, 1.0);
      int a = int(min(floor(t), 2.0)); mat4 T = (1.0 - t + float(a)) * seg[${BLADE} + a] + (t - float(a)) * seg[${BLADE + 1} + a];
      p = vec4(mix((T * vec4(position, 1.0)).xyz, q.xyz + mat3(T) * offset, ${STRAIGHT.toFixed(2)}), 1.0); n = mat3(T) * normal;
    }
    p.z *= mirror; n.z *= mirror;
    vec4 q = modelViewMatrix * p; vP = q.xyz; vN = normalMatrix * n; vT = cord; vR = position; gl_Position = projectionMatrix * q;
  }`
const fragment = `
  uniform vec3 colour; uniform vec3 cordColour; uniform float mirror; uniform float alpha; uniform float stripes; uniform float mark; varying vec3 vN; varying vec3 vP; varying float vT; varying vec3 vR;
  void main() {
    if (mark > 0.0) { gl_FragColor = vec4(mark, 0.0, 0.0, 1.0); return; }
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

// Made once and kept, so that changing exercise needs no new shaders.
const solid = (color: string) => new THREE.MeshStandardMaterial({ color, roughness: 0.6 }), faint = (opacity: number) => new THREE.MeshBasicMaterial({ color: '#808a90', transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false })
const STUFF = { wood: solid('#c98f3a'), grey: solid('#7d878e'), dark: solid('#3b444b'), pad: new THREE.MeshStandardMaterial({ color: '#8a6844', roughness: 0.6, transparent: true, opacity: 0.55, depthWrite: false }), cord: solid('#8d979d'), floor: faint(0.2), wall: faint(0.26), tendon: new THREE.MeshBasicMaterial({ color: LOOK.tendon, depthTest: false, transparent: true }) }

interface Mesh { part: Part; side: Limb; mesh: THREE.Mesh; u: Record<string, THREE.IUniform> }
interface Tag { el: HTMLElement; line: SVGLineElement; id: string; vertex: number; side: Limb; seen: boolean; only?: Limb }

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
  private fibre: Float32Array; private offset: Float32Array; private fibred: Uint8Array
  private ids = new THREE.WebGLRenderTarget(1, 1); private idPixels = new Uint8Array(4); private stale = 0
  private seg = Object.fromEntries(SIDES.map(s => [s, body.segments.map(() => new THREE.Matrix4())])) as Record<Limb, THREE.Matrix4[]>
  private file!: PoseFile; private marks!: Marks; private t = 0
  private place: (j: Joints, out: number) => void = () => {}
  private tags: Tag[] = []
  private aims: Record<Zoom | 'cuff', { at: V; from: V; high: number; wide: number }> = {} as never
  private zoom: Zoom = 'close'; private behind = false; private pair = false; private flip = false; private touched = false; private glide = 0; private checked = -1
  peel: Peel = 'working'; names = false; inset = false
  /** Told when the 3D picture is gone for good, so that the drawing can take over. */
  readonly lost = new Set<() => void>()

  constructor(bin: ArrayBuffer) {
    let o = 0; const n = body.vertices
    const take = <T>(C: new (b: ArrayBuffer, o: number, n: number) => T, count: number, size: number) => { const a = new C(bin, o, count); o += count * size; o += (4 - o % 4) % 4; return a }
    const index = take(Uint32Array, body.indices, 4), q = take(Uint16Array, n * 3, 2), nx = take(Int8Array, n * 4, 1)
    this.w = take(Uint8Array, n * 4, 1); this.k = take(Uint8Array, n * 4, 1); this.pos = new Float32Array(n * 3); this.cords = new Float32Array(n)
    const nor = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) { for (let a = 0; a < 3; a++) { this.pos[3 * i + a] = body.lo[a] + q[3 * i + a] / 65535 * (body.hi[a] - body.lo[a]); nor[3 * i + a] = nx[4 * i + a] / 127 } this.cords[i] = nx[4 * i + 3] / 127 }
    this.fibre = new Float32Array(n * 3); this.offset = new Float32Array(n * 3); this.fibred = new Uint8Array(n)
    const strands = body.parts.filter(p => p.fibres), thread = take(Int16Array, strands.reduce((s, p) => s + p.verts, 0) * 6, 2); let at = 0
    for (const p of strands) for (let i = p.first; i < p.first + p.verts; i++) { this.fibred[i] = 1; for (let a = 0; a < 3; a++) { this.fibre[3 * i + a] = thread[at + a] * 1e-5; this.offset[3 * i + a] = thread[at + a + 3] * 1e-5 } at += 6 }
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true })
    const attributes = { position: new THREE.BufferAttribute(this.pos, 3), normal: new THREE.BufferAttribute(nor, 3), cord: new THREE.BufferAttribute(this.cords, 1), w: new THREE.BufferAttribute(this.w, 4, true), k: new THREE.BufferAttribute(this.k, 4), fibre: new THREE.BufferAttribute(this.fibre, 3), offset: new THREE.BufferAttribute(this.offset, 3) }
    for (const part of body.parts) {
      const geo = new THREE.BufferGeometry(); for (const [name, a] of Object.entries(attributes)) geo.setAttribute(name, a)
      geo.setIndex(new THREE.BufferAttribute(index.subarray(part.start, part.start + part.count), 1))
      for (const side of part.side === 'mid' ? SIDES.slice(0, 1) : SIDES) {
        const u = { seg: { value: this.seg[side] }, mirror: { value: side === 'R' ? 1 : -1 }, colour: { value: new THREE.Color() }, cordColour: { value: new THREE.Color(LOOK.cord) }, alpha: { value: 1 }, stripes: { value: 0 }, mark: { value: 0 }, fibred: { value: part.fibres ? 1 : 0 } }
        const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader: vertex, fragmentShader: fragment, uniforms: u, side: THREE.DoubleSide })); mesh.frustumCulled = false
        this.scene.add(mesh); this.meshes.push({ part, side, mesh, u })
      }
    }
    const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(2, 3, 2); this.scene.add(this.kit, new THREE.HemisphereLight(0xffffff, 0x555555, 2.2), sun)
    this.root.className = 'anatomy'; this.labels.className = 'labels'; this.lines.setAttribute('aria-hidden', 'true'); this.root.append(this.canvas, this.lines, this.labels)
    this.orbit = new OrbitControls(this.cam, this.root); this.orbit.enablePan = false; this.orbit.minDistance = 0.4; this.orbit.maxDistance = 9
    this.orbit.addEventListener('start', () => { this.touched = true; cancelAnimationFrame(this.glide); this.glide = 0 }); this.orbit.addEventListener('change', () => this.render())
    this.canvas.addEventListener('webglcontextrestored', () => this.render())
    // A phone may take the 3D picture away while another app is open, and usually gives it back.
    const gone = () => setTimeout(() => { if (!document.hidden && this.renderer.getContext().isContextLost()) { ready = undefined; this.lost.forEach(f => f()) } }, 2000)
    this.canvas.addEventListener('webglcontextlost', gone); document.addEventListener('visibilitychange', gone)
    new ResizeObserver(() => { if (this.root.clientWidth && this.file) { this.size(); if (!this.touched) this.look(); else if (!this.pair) this.shape(); this.render() } }).observe(this.root)
  }

  /** Puts the picture into `host`. `pair` shows the close-up and the whole body side by side, without touch. */
  attach(host: HTMLElement, pair: boolean) {
    this.pair = pair; this.orbit.enabled = !pair; this.root.style.touchAction = pair ? '' : 'none'; this.root.style.pointerEvents = pair ? 'none' : ''
    this.zoom = 'close'; this.behind = false; this.touched = false; this.peel = 'working'; this.names = !pair; host.append(this.root); this.size()
  }
  detach() { cancelAnimationFrame(this.glide); this.glide = 0; this.root.remove() }
  /** `flip` when the file is the mirror image of the one that was drawn: the camera then changes sides too. */
  show(file: PoseFile, marks: Marks, flip = false) { this.file = file; this.marks = marks; this.flip = flip; this.equip(); this.paint(); this.aim(); this.look(); this.render() }
  /** Where a bar, ring or handle sits in the hand. */
  private grip = (s: Limb) => gripPoint(body, this.seg[s][HAND], s)
  /** Where a ring lies: in a false grip that is under the heel of the hand, not in the fingers. */
  private held = (j: Joints, s: Limb): V => this.file.false_grip ? add(this.grip(s), mul(sub(j[`wrist${s}`], j[`hand${s}`]), 0.5)) : this.grip(s)
  private bar = (s: Limb) => gripAxis(body, this.seg[s][HAND], s)
  set(o: { peel?: Peel; names?: boolean; inset?: boolean }) { const cuff = this.peel === 'cuff'; Object.assign(this, o); this.paint(); this.render(); if (this.zoom === 'close' && cuff !== (this.peel === 'cuff')) this.view('close', this.behind) }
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
    return p.group === 'rotator-cuff' && this.peel === 'cuff' ? 'cuff' : 'other'
  }
  private paint() {
    const marked = this.marks.main.length + this.marks.helping.length > 0
    for (const { part, side, mesh, u } of this.meshes) {
      const r = this.role(part, side); u.colour.value.set(LOOK[r]); u.stripes.value = r === 'helping' ? 1 : 0
      const cuffPart = part.group === 'rotator-cuff'
      const a = part.id === 'skull' ? SKULL : r === 'bone' ? 1 : this.peel === 'all' || !marked ? 1 : this.peel === 'working' ? (r === 'other' ? 0.16 : 1) : cuffPart ? 1 : r === 'other' ? 0 : 0.16
      u.alpha.value = a; const m = mesh.material as THREE.ShaderMaterial; m.transparent = a < 1; m.depthWrite = a === 1; mesh.renderOrder = a < 1 ? 2 : 0
      mesh.visible = a > 0 && !((part.id === 'hand' && flatHand(this.file, side)) || (part.id === 'open hand' && !flatHand(this.file, side)))
    }
    this.labels.replaceChildren(); this.lines.replaceChildren(); this.tags = []; this.checked = -1
    const seen = new Set<string>()
    if (this.names) for (const p of body.parts) {
      const r = this.role(p, this.file.one_side?.[p.group ?? ''] ?? 'R'), name = p.id.split(',')[0]
      if (!(this.peel === 'cuff' ? p.group === 'rotator-cuff' : r === 'main' || r === 'helping') || seen.has(name)) continue
      seen.add(name); let c: V = [0, 0, 0]; const q = (i: number): V => [this.pos[3 * i], this.pos[3 * i + 1], this.pos[3 * i + 2]]
      for (let i = p.first; i < p.first + p.verts; i++) c = add(c, q(i))
      c = mul(c, 1 / p.verts); let best = p.first, d = 9
      for (let i = p.first; i < p.first + p.verts; i++) { const e = Math.hypot(...sub(q(i), c)); if (e < d && this.cords[i] < 0.3) { d = e; best = i } }
      const el = document.createElement('span'), line = document.createElementNS('http://www.w3.org/2000/svg', 'line'); el.className = `is-${r}`; el.textContent = name
      this.labels.append(el); this.lines.append(line); this.tags.push({ el, line, id: name, vertex: best, side: 'R', seen: true, only: this.file.one_side?.[p.group ?? ''] })
    }
  }
  /** Where a point of the body is now. */
  private skin(i: number, side: Limb): V {
    const p = new THREE.Vector3(this.pos[3 * i], this.pos[3 * i + 1], this.pos[3 * i + 2]), q = new THREE.Vector3(), r = new THREE.Vector3(), M = this.seg[side], own = this.fibred[i], f = new THREE.Vector3(), d = new THREE.Vector3(); let s = 0
    if (own) { f.fromArray(this.fibre, 3 * i); d.fromArray(this.offset, 3 * i); for (let a = 0; a < 4; a++) if (this.k[4 * i + a] === HUMERUS) s += this.w[4 * i + a] / 255; p.sub(d).addScaledVector(f, -s) }
    for (let a = 0; a < 4; a++) { const w = this.w[4 * i + a], k = this.k[4 * i + a]; if (!w) continue; q.copy(p); if (own && k === HUMERUS) q.add(f); r.addScaledVector(q.applyMatrix4(M[k]), w / 255) }
    // The offset turns with the arm; a direction, so the shift in the matrix is taken out again.
    if (own) { const t = s * 3, a = Math.min(2, Math.floor(t)); for (const [k, w] of [[BLADE + a, 1 - t + a], [BLADE + 1 + a, t - a]]) r.addScaledVector(q.copy(d).applyMatrix4(M[k]).sub(new THREE.Vector3().applyMatrix4(M[k])), w)
      const whole = new THREE.Vector3(this.pos[3 * i], this.pos[3 * i + 1], this.pos[3 * i + 2]), round = new THREE.Vector3(); for (const [k, w] of [[BLADE + a, 1 - t + a], [BLADE + 1 + a, t - a]]) round.addScaledVector(q.copy(whole).applyMatrix4(M[k]), w)
      r.lerp(round, 1 - STRAIGHT) }
    return [r.x, r.y, side === 'R' ? r.z : -r.z]
  }
  private pose(t: number): Figure {
    const g = figureAt(this.file, t)
    for (const s of SIDES) segments(body, g.joints, s, palm(this.file, g, s), this.file.square_chest, toesDown(this.file, g.joints, s)).forEach((M, i) => this.seg[s][i].copy(M))
    return g
  }

  // ---------- Camera ----------
  /** Works out both views once per movement, so the picture never jumps. */
  private aim() {
    const f = this.file, drawn = this.flip ? mirrored(f) : f, view = f.views[0], c = cameraOf(drawn, view), [x, y, w, h] = flatFrame(drawn, view).map(v => v / 100), middle = figureAt(drawn, 0).joints.pelvis, z = (v: V): V => [v[0], v[1], this.flip ? -v[2] : v[2]]
    const depth = middle[0] * c.look[0] + middle[1] * c.look[1] + middle[2] * c.look[2], at = add(add(mul(c.right, x + w / 2), mul(c.up, -(y + h / 2))), mul(c.look, depth))
    // Seen from well above, the feet come towards the viewer and need more room.
    const room = (f.look_down ?? 0) > 25 ? 1.35 : 1.08; this.aims.whole = { at: z(at), from: z(mul(c.look, -1)), high: h * room, wide: w * room }

    this.aims.close = this.closeOn(this.marks.main.length ? this.marks.main : this.marks.helping); this.aims.cuff = this.closeOn(CUFF)
  }
  /** The view that holds these muscles through the whole movement. */
  private closeOn(groups: string[]) {
    const f = this.file, lead = groups[0], [dir, sides] = SEEN[lead] ?? [[0.4, 0.3, 1], 'one'], only = f.one_side?.[lead]
    const side: Limb = only ?? 'R', pts: V[] = [], total = duration(f); let way: V = [0, 0, 0]
    for (let n = 0; n < 8; n++) {
      const { joints } = this.pose(total * n / 8), chest = chestFrame(joints, f.square_chest)
      way = add(way, add(add(mul(chest.forward, dir[0]), mul(chest.up, dir[1])), mul(chest.right, dir[2] * (side === 'R' ? 1 : -1))))
      if (!lead) for (const k of f.close_on ?? ['wristL', 'wristR', 'elbowR', 'elbowL', 'handL', 'handR'] as const) { const r = f.close_on ? k === 'head' ? 0.13 : 0.07 : 0; pts.push(add(joints[k], [r, r, r]), add(joints[k], [-r, -r, -r])) }
      for (const p of body.parts) if (groups.includes(p.group ?? '')) for (const s of sides === 'both' && !only ? SIDES : [side]) for (let i = p.first; i < p.first + p.verts; i += 9) pts.push(this.skin(i, s))
    }
    let from = unit(f.seen_from && groups !== CUFF ? f.seen_from : way); if (f.props.some(p => p.kind === 'floor') && from[1] < (f.seen_from ? -0.4 : 0.06)) from = unit([from[0], 0.06, from[2]])
    // Straight from above there is no telling which way is up, so stay a little to the side.
    if (Math.abs(from[1]) > 0.9) from = unit([from[0], Math.sign(from[1]) * 0.9 * Math.hypot(from[0], from[2]) / 0.436, from[2]])
    const right = unit([from[2], 0, -from[0]]), up: V = [from[1] * right[2] - from[2] * right[1], from[2] * right[0] - from[0] * right[2], from[0] * right[1] - from[1] * right[0]]
    const box = [right, up, from].map(a => { const v = pts.map(p => p[0] * a[0] + p[1] * a[1] + p[2] * a[2]); return [Math.min(...v), Math.max(...v)] })
    return { at: [right, up, from].reduce<V>((s, a, i) => add(s, mul(a, (box[i][0] + box[i][1]) / 2)), [0, 0, 0]), from, high: Math.max(0.42, (box[1][1] - box[1][0]) * 1.2), wide: Math.max(0.36, (box[0][1] - box[0][0]) * 1.2) }
  }
  private eye(zoom: Zoom, aspect: number) {
    const a = this.aims[zoom === 'close' && this.peel === 'cuff' ? 'cuff' : zoom], from: V = this.behind ? [-a.from[0], a.from[1], -a.from[2]] : a.from, fit = Math.tan(this.cam.fov / 2 * rad)
    return { at: a.at, eye: add(a.at, mul(from, Math.max(a.high / 2 / fit, a.wide / 2 / fit / aspect) + (zoom === 'close' ? 0.12 : 0.2))) }
  }
  private shape() { this.cam.aspect = this.root.clientWidth / Math.max(1, this.root.clientHeight); this.cam.updateProjectionMatrix() }
  private look(slowly = false) {
    if (this.pair || !this.file) return
    cancelAnimationFrame(this.glide); this.glide = 0
    this.shape(); const g = this.eye(this.zoom, this.cam.aspect), at = new THREE.Vector3(...g.at), eye = new THREE.Vector3(...g.eye)
    if (!slowly || matchMedia('(prefers-reduced-motion: reduce)').matches) { this.orbit.target.copy(at); this.cam.position.copy(eye); this.orbit.update(); return this.render() }
    // The camera swings round the body rather than through it.
    const way = (p: THREE.Vector3, o: THREE.Vector3) => new THREE.Spherical().setFromVector3(p.clone().sub(o)), end = way(eye, at), now = way(this.cam.position, this.orbit.target)
    const round = Math.atan2(Math.sin(end.theta - now.theta), Math.cos(end.theta - now.theta)); let left = 1
    const go = () => {
      left *= 0.8; const done = left < 0.004; this.orbit.target.lerp(at, 0.2)
      this.cam.position.setFromSpherical(new THREE.Spherical(end.radius + (now.radius - end.radius) * left, end.phi + (now.phi - end.phi) * left, now.theta + round * (1 - left))).add(this.orbit.target)
      if (done) { this.orbit.target.copy(at); this.cam.position.copy(eye) }
      this.orbit.update(); this.render(); this.glide = done ? 0 : requestAnimationFrame(go)
    }
    this.glide = requestAnimationFrame(go)
  }

  // ---------- Equipment ----------
  private equip() {
    this.kit.traverse(x => { if (x instanceof THREE.Mesh) x.geometry.dispose() }); this.kit.clear()
    const f = this.file, todo: ((j: Joints, out: number) => void)[] = [], Y = new THREE.Vector3(0, 1, 0)
    const { wood, grey, dark, pad, cord, floor, wall, tendon } = STUFF
    const put = <T extends THREE.Object3D>(x: T) => { this.kit.add(x); return x }
    const rod = (r: number, m: THREE.Material) => put(new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1, r > 0.1 ? 48 : 16), m))
    const span = (x: THREE.Mesh, a: V, b: V) => { const d = new THREE.Vector3(...sub(b, a)); x.position.set(...lerp(a, b, 0.5)); x.scale.y = Math.max(1e-4, d.length()); x.quaternion.setFromUnitVectors(Y, d.normalize()) }
    const sheet = (w: number, h: number, m: THREE.Material) => put(new THREE.Mesh(new THREE.PlaneGeometry(w, h), m))
    for (const p of f.props) {
      if (p.kind === 'floor') { const x = sheet(p.to - p.from, f.views[0] === 'side' ? 0.84 : 2.1, floor); x.rotation.x = -Math.PI / 2; x.position.set((p.from + p.to) / 2, 0, 0) }
      if (p.kind === 'wall') { const x = sheet(0.84, p.height, wall); x.rotation.y = Math.PI / 2; x.position.set(p.x, p.height / 2, 0) }
      if (p.kind === 'beam') span(rod(p.width / 2, p.soft ? pad : grey), p.from, p.to)
      if (p.kind === 'rings') for (const s of SIDES) {
        const ring = put(new THREE.Mesh(new THREE.TorusGeometry(0.112, 0.014, 12, 48), wood)), strap = rod(0.009, cord), q = s === 'R' ? 1 : -1
        todo.push((j, out) => {
          const h = this.held(j, s), b = this.bar(s), yaw = f.false_grip ? -Math.atan2(b[2], b[0]) : -q * out * rad
          const at = (d: number): V => [h[0], h[1] + d * Math.cos(LEAN), h[2] + q * d * Math.sin(LEAN)]; ring.position.set(...at(0.112)); ring.rotation.set(q * LEAN, yaw, 0); const top = at(0.224); span(strap, top, [top[0], top[1] + p.strap, top[2] + q * 0.02]) })
      }
      if (p.kind === 'plate') { const disc = rod(0.15, dark), hub = rod(0.022, grey); todo.push(j => { const c = chestFrame(j), at = add(j.neck, add(mul(c.up, -0.2), mul(c.forward, 0.13))); span(disc, at, add(at, mul(c.forward, 0.03))); span(hub, at, add(at, mul(c.forward, 0.034))) }) }
      if (p.kind === 'lever') { const a = rod(0.0175, grey), b = rod(0.0175, grey), grip = rod(0.017, wood); todo.push(() => { const h = this.grip(p.to), corner: V = [h[0], p.pivot[1], h[2]]; span(a, p.pivot, corner); span(b, corner, h); span(grip, add(h, [0, 0.07, 0]), sub(h, [0, 0.07, 0])) }) }
      if (p.kind === 'arm') { const a = rod(0.0175, grey), grip = rod(0.016, wood); todo.push(() => { const h = this.grip(p.to), b = mul(this.bar(p.to), 0.06); span(a, p.pivot, h); span(grip, add(h, b), sub(h, b)) }) }
      if (p.kind === 'bar') span(rod(0.015, wood), p.from, p.to)
      if (p.kind === 'cushion') { const x = put(new THREE.Mesh(new THREE.BoxGeometry(...p.size), p.hard ? grey : pad)); x.position.set(...p.at); x.rotation.z = -p.tilt * rad }
      if (p.kind === 'rider') { const x = put(new THREE.Mesh(new THREE.BoxGeometry(...p.size), p.hard ? grey : pad)), rodTo = p.pivot && rod(0.02, grey); todo.push(j => { const at = riderAt(j, p); x.position.set(...at); x.rotation.z = -riderTilt(j, p) * rad; if (rodTo) span(rodTo, p.pivot!, at) }) }
      if (p.kind === 'roller') { const x = rod(p.width / 2, pad), rods = p.pivot ? [0, 1].slice(p.fork ? 0 : 1).map(() => rod(0.02, grey)) : []; todo.push(j => { const r = rollerAt(j, p); span(x, ...r.ends); r.arms.forEach((a, i) => span(rods[i], ...a)) }) }
      if (p.kind === 'dumbbell') { const rods = [rod(0.014, grey), rod(0.045, dark), rod(0.045, dark)]; todo.push(() => { const h = this.grip(p.to), b = this.bar(p.to), at = (d: number) => add(h, mul(b, d)); span(rods[0], at(-0.07), at(0.07)); span(rods[1], at(0.065), at(0.125)); span(rods[2], at(-0.065), at(-0.125)) }) }
      if (p.kind === 'crank') { const ring = rod(0.085, dark); span(ring, add(p.at, [0, 0, -0.008]), add(p.at, [0, 0, 0.008])); const sides = SIDES.map(() => ({ arm: rod(0.014, grey), axle: rod(0.007, grey), pedal: put(new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.02, 0.09), dark)) }))
        todo.push(j => crankAt(j, p).forEach((a, i) => { const s = sides[i]; span(s.arm, a.hub, a.end); span(s.axle, a.end, a.pedal); s.pedal.position.set(...a.pedal); s.pedal.rotation.z = Math.atan2(a.ahead[1], a.ahead[0]) })) }
      if (p.kind === 'straps') for (const s of SIDES) { const x = rod(0.034, dark), tail = rod(0.009, dark); todo.push(j => { const wr = j[`wrist${s}`], b = unit(sub(j[`elbow${s}`], wr)); span(x, wr, add(wr, mul(b, 0.035))); span(tail, add(wr, mul(sub(this.grip(s), j[`hand${s}`]), 0.8)), this.grip(s)) }) }
      if (p.kind === 'band') { const rods = [0, 1, 2].map(() => rod(0.008, dark)); todo.push(j => { const way = bandWay(j, this.held(j, 'L'), this.held(j, 'R')); rods.forEach((r, i) => span(r, way[i], way[i + 1])) }) }
      if (p.kind === 'stretch') { const line = rod(0.007, dark); todo.push(() => span(line, this.grip('L'), this.grip('R'))) }
      if (p.kind === 'belt') {
        const strap = put(new THREE.Mesh(new THREE.TorusGeometry(1, 0.07, 10, 48), dark)), disc = rod(0.15, dark), hub = rod(0.022, grey), chains = [rod(0.005, cord), rod(0.005, cord)]
        todo.push(j => { const b = beltAt(j); strap.position.set(...b.middle); strap.scale.set(0.15, 0.112, 0.2); strap.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(...b.right), new THREE.Vector3(...b.forward), new THREE.Vector3(...b.up)))
          b.sides.forEach((p, i) => span(chains[i], p, b.top)); span(disc, add(b.plate, mul(b.forward, -0.016)), add(b.plate, mul(b.forward, 0.016))); span(hub, add(b.plate, mul(b.forward, -0.02)), add(b.plate, mul(b.forward, 0.02))) })
      }
      if (p.kind === 'cable') {
        const wheel = put(new THREE.Mesh(new THREE.SphereGeometry(0.04, 16, 12), dark)), line = rod(p.elastic ? 0.007 : 0.003, p.elastic ? dark : cord); wheel.position.set(...p.from); wheel.visible = !p.elastic
        if (p.grip === 'cuff') { const s = p.to as Limb, cuff = rod(0.037, dark); todo.push(j => { const wr = j[`wrist${s}`], b = unit(sub(j[`elbow${s}`], wr)), at = (n: number) => add(wr, mul(b, n)); span(cuff, at(0.015), at(0.06)); span(line, p.from, at(0.035)) }) }
        if (p.grip === 'ankle') { const s = p.to as Limb, cuff = rod(0.045, dark); todo.push(j => { const c = cuffAt(j, s); span(cuff, ...c); span(line, p.from, lerp(...c, 0.5)) }) }
        if (p.grip === 'handle') { const s = p.to as Limb, grip = rod(0.015, wood); todo.push(() => { const h = p.shared ? lerp(this.grip('L'), this.grip('R'), 0.5) : this.grip(s), b = mul(this.bar(s), p.shared ? 0.105 : 0.065); span(grip, add(h, b), sub(h, b)); span(line, p.from, h) }) }
        if (p.grip === 'bar') { const bar = rod(0.015, wood); todo.push(() => { const L = this.grip('L'), R = this.grip('R'), out = mul(unit(sub(R, L)), 0.09); span(bar, sub(L, out), add(R, out)); span(line, p.from, lerp(L, R, 0.5)) }) }
        if (p.grip === 'rope') { const ropes = SIDES.map(() => rod(0.013, wood)); todo.push(() => { const L = this.grip('L'), R = this.grip('R'), mid = lerp(L, R, 0.5), knot = add(mid, mul(unit(sub(p.from, mid)), ropeDepth(p.rope, L, R))); SIDES.forEach((s, i) => { const h = this.grip(s); span(ropes[i], knot, add(h, mul(unit(sub(h, knot)), 0.06))) }); span(line, p.from, knot) }) }
      }
    }
    // Loaded tendons get a mark that shows through the body, one per joint.
    const spots = this.marks.tendons.filter(n => TENDONS[n]).flatMap(n => SIDES.map(s => ({ n, s }))), first = f.poses[0].joints, kept: V[] = []
    for (const { n, s } of spots) {
      const at = TENDONS[n](first, s); if (kept.some(k => Math.hypot(...sub(k, at)) < 0.07)) continue
      kept.push(at); const dot = put(new THREE.Mesh(new THREE.OctahedronGeometry(0.014), tendon)); dot.renderOrder = 9
      todo.push(j => dot.position.set(...TENDONS[n](j, s)))
    }
    this.place = (j, out) => todo.forEach(g => g(j, out))
  }

  // ---------- Picture ----------
  render() {
    if (!this.file || !this.root.isConnected) return
    const { joints, turnOut } = this.pose(this.t), w = this.root.clientWidth, h = this.root.clientHeight, r = this.renderer; if (!w || !h) return
    this.place(joints, turnOut)
    if (!this.pair) { r.setScissorTest(false); r.setViewport(0, 0, w, h); r.render(this.scene, this.cam); return this.tagsAt(w, h, Math.abs(this.t - this.checked) > 0.1 || ++this.stale >= 6) }
    const left = Math.round(w * 0.58); r.setScissorTest(true)
    for (const [zoom, x, wide] of [['close', 0, left], ['whole', left, w - left]] as const) {
      const g = this.eye(zoom, wide / h); this.cam.aspect = wide / h; this.cam.updateProjectionMatrix(); this.cam.position.set(...g.eye); this.cam.lookAt(...g.at)
      r.setViewport(x, 0, wide, h); r.setScissor(x, 0, wide, h); r.render(this.scene, this.cam)
    }
  }
  /** Draws each named muscle in a number instead of a colour, small, to learn which ones can be seen and where.
   *  A name whose muscle is covered is hidden; one whose spot got covered moves to a spot that can be seen. */
  private findVisible(w: number, h: number) {
    this.stale = 0; this.checked = this.t; const W = 110, H = Math.max(1, Math.round(W * h / w)), r = this.renderer, shown = this.meshes.map(m => m.mesh.visible)
    if (this.ids.width !== W || this.ids.height !== H) { this.ids.setSize(W, H); this.idPixels = new Uint8Array(W * H * 4) }
    for (const { part, side, mesh, u } of this.meshes) {
      const i = this.tags.findIndex(t => t.id === part.id.split(',')[0] && (!t.only || t.only === side)); u.mark.value = part.kind === 'muscle' && i >= 0 ? (2 * i + (side === 'R' ? 1 : 2)) / 255 : 1
      if (u.alpha.value < 1) mesh.visible = false
    }
    this.kit.visible = false; r.setRenderTarget(this.ids); r.setClearColor(0, 0); r.clear(); r.render(this.scene, this.cam); r.readRenderTargetPixels(this.ids, 0, 0, W, H, this.idPixels); r.setRenderTarget(null); this.kit.visible = true
    this.meshes.forEach((m, i) => { m.u.mark.value = 0; m.mesh.visible = shown[i] })
    const px = new Map<number, [number, number][]>(); for (let i = 0; i < W * H; i++) { const c = this.idPixels[4 * i]; if (c && c < 255) { if (!px.has(c)) px.set(c, []); px.get(c)!.push([i % W, Math.floor(i / W)]) } }
    this.tags.forEach((t, i) => {
      const sides = SIDES.map((s, n) => ({ s, at: px.get(2 * i + 1 + n) ?? [] })), best = sides.sort((a, b) => b.at.length - a.at.length)[0]
      t.seen = best.at.length >= 40; if (!t.seen) return
      const spot = (v: number, s: Limb) => { const q = new THREE.Vector3(...this.skin(v, s)).project(this.cam); return [(q.x + 1) / 2 * W, (q.y + 1) / 2 * H] as const }, id = (s: Limb) => 2 * i + (s === 'R' ? 1 : 2)
      const here = (x: number, y: number, s: Limb) => { let n = 0; for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = Math.floor(x) + a, Y = Math.floor(y) + b; if (X >= 0 && Y >= 0 && X < W && Y < H && this.idPixels[4 * (Y * W + X)] === id(s)) n++ } return n >= 4 }
      if (here(...spot(t.vertex, t.side), t.side)) return
      // The middle of what is visible, then the nearest point of the muscle that can itself be seen.
      const mx = best.at.reduce((n, p) => n + p[0], 0) / best.at.length, my = best.at.reduce((n, p) => n + p[1], 0) / best.at.length; let d = 1e9
      for (const p of body.parts) if (p.kind === 'muscle' && p.id.split(',')[0] === t.id) for (let v = p.first; v < p.first + p.verts; v += 2) { const [x, y] = spot(v, best.s), e = Math.hypot(x - mx, y - my); if (e < d && here(x, y, best.s)) { d = e; t.vertex = v; t.side = best.s } }
      if (d === 1e9) t.seen = false
    })
  }
  /** Names sit at the edge, joined by a line to the muscle they name. */
  private tagsAt(w: number, h: number, look: boolean) {
    if (!this.tags.length) return
    if (look) this.findVisible(w, h)
    const spots = this.tags.map(t => {
      const q = new THREE.Vector3(...this.skin(t.vertex, t.side)).project(this.cam); t.el.hidden = !t.seen; t.line.style.display = t.seen ? '' : 'none'
      return { t, x: (q.x + 1) / 2 * w, y: (1 - q.y) / 2 * h }
    }).filter(p => p.t.seen).sort((a, b) => a.y - b.y)
    const middle = spots.reduce((n, p) => n + p.x, 0) / Math.max(1, spots.length)
    // Each column is filled from the top, then pushed up where it would leave the picture or run under the button.
    for (const left of [true, false]) {
      const col = spots.filter(p => p.x < middle === left).map(p => ({ ...p, W: p.t.el.offsetWidth, H: p.t.el.offsetHeight, top: 0 })); let y = 8, low = left ? h - (this.inset ? 104 : 8) : h - 66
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
