// Turns a figure into flat shapes, furthest first. No React here, so it can be tested on its own.
import { bandWay, beltAt, crankAt, cuffAt, riderAt, riderTilt, rollerAt, ropeDepth } from './kit.ts'
import type { PoseFile, View } from './schema.ts'
import { across, add, armFront, chestFrame, cross, dot, duration, figureAt, JOINTS, lerp, mul, sub, unit, type Figure, type Joint, type Joints, type V } from './skeleton.ts'

export type P2 = [number, number]
export type Tone = 'near' | 'far' | 'head' | 'main' | 'helping' | 'pad' | 'steel' | 'plate' | 'floor' | 'wall' | 'strap' | 'ring'
export interface Shape { tone: Tone; d: string; line?: number; depth: number; name?: string }
export interface Drawing { shapes: Shape[]; tendons: { at: P2; name: string }[]; box: [number, number, number, number] }
export interface Marks { main: string[]; helping: string[]; tendons: string[] }
/** Whether the rotator cuff, under the shoulder muscles, is worth a look of its own. */
export const hasCuff = (m: Marks) => m.tendons.includes('rotator-cuff-tendons') || [...m.main, ...m.helping].includes('rotator-cuff')

/** Looking along `look`, with `right` and `up` on the screen. */
export interface Camera { right: V; up: V; look: V }
export function camera(yaw: number, pitch: number): Camera {
  // yaw 0 looks from the person's right-hand side; 90 looks them in the face.
  const y = yaw * Math.PI / 180, p = pitch * Math.PI / 180
  const from: V = [Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p)]
  const right = unit([Math.cos(y), 0, -Math.sin(y)])
  return { right, up: cross(from, right), look: mul(from, -1) }
}
export const CAMERAS: Record<View, Camera> = { side: camera(14, 7), front: camera(90, 7), back: camera(-48, 16), 'hand-close-up': camera(90, 0) }
/** Some movements go towards the viewer, so they are seen from higher up. */
export const cameraOf = (f: PoseFile, view: View) => f.look_down && view === 'front' ? camera(90, f.look_down) : CAMERAS[view]
export const flat = (c: Camera, p: V): P2 => [dot(p, c.right), -dot(p, c.up)]
export const depthOf = (c: Camera, p: V) => dot(p, c.look)

/** A body part: a stack of ellipses from start to end. `w` is half the width, `d` half the thickness. */
interface Ring { at: V; w: V; d: V }
interface Part { name: string; rings: Ring[]; side?: 'L' | 'R' }

function hull(points: P2[]): P2[] {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const turn = (o: P2, a: P2, b: P2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const half = (list: P2[]) => { const h: P2[] = []; for (const q of list) { while (h.length > 1 && turn(h.at(-2)!, h.at(-1)!, q) <= 0) h.pop(); h.push(q) } h.pop(); return h }
  return [...half(p), ...half(p.reverse())]
}
const n = (v: number) => (v * 100).toFixed(2)
export const path = (p: P2[], close = true) => 'M' + p.map(q => `${n(q[0])} ${n(q[1])}`).join('L') + (close ? 'Z' : '')

const TURNS = Array.from({ length: 24 }, (_, i) => i / 24 * 2 * Math.PI)
/** A point on the skin: `a` in degrees, 0 at the front, 90 at the part's right. */
const skin = (r: Ring, a: number): V => add(r.at, add(mul(r.d, Math.cos(a)), mul(r.w, Math.sin(a))))

export function tube(name: string, stops: V[], w: number[], d: number[], front: V, side?: 'L' | 'R', cap = true): Part {
  const rings = stops.map((at, i): Ring => {
    const axis = unit(sub(stops[Math.min(i + 1, stops.length - 1)], stops[Math.max(i - 1, 0)]))
    const f = across(front, axis)
    return { at, w: mul(cross(f, axis), -w[i]), d: mul(f, d[i]) }
  })
  if (cap) { // round ends
    const end = (i: number, k: number): Ring[] => {
      const o = stops[i], axis = unit(sub(o, stops[k])), r = Math.min(w[i], d[i])
      return [0.5, 0.87].map(h => ({ at: add(o, mul(axis, r * h)), w: mul(rings[i].w, Math.sqrt(1 - h * h)), d: mul(rings[i].d, Math.sqrt(1 - h * h)) }))
    }
    return { name, side, rings: [...end(0, 1).reverse(), ...rings, ...end(stops.length - 1, stops.length - 2)] }
  }
  return { name, side, rings }
}
/** Points spread along a straight line. */
const spread = (a: V, b: V, count: number) => Array.from({ length: count }, (_, i) => lerp(a, b, i / (count - 1)))

function bodyParts(j: Joints, grip: (s: 'L' | 'R') => 'fist' | 'flat', square = false): Part[] {
  const chest = chestFrame(j, square), hips = unit(sub(j.hipR, j.hipL)), low = unit(sub(j.waist, j.pelvis))
  const pelvisFront = cross(low, across(hips, low))
  const parts: Part[] = []
  // Trunk: a smooth curve through pelvis, waist and neck.
  const curve = (t: number): V => { // quadratic through the three joints
    const a = 2 * (t - 0.5) * (t - 1), b = -4 * t * (t - 1), c = 2 * t * (t - 0.5)
    return add(mul(j.pelvis, a), add(mul(j.waist, b), mul(j.neck, c)))
  }
  const T = [-0.1, 0, 0.12, 0.25, 0.38, 0.5, 0.62, 0.74, 0.86, 0.94], W = [0.1, 0.155, 0.155, 0.14, 0.128, 0.133, 0.15, 0.165, 0.165, 0.12], D = [0.07, 0.105, 0.105, 0.092, 0.085, 0.092, 0.105, 0.11, 0.092, 0.065]
  parts.push({ name: 'trunk', rings: T.map((t, i) => {
    const axis = unit(sub(curve(t + 0.05), curve(t - 0.05))), across_ = across(lerp(hips, chest.right, Math.min(1, Math.max(0, t))), axis)
    const front = cross(axis, across_)
    return { at: curve(t), w: mul(across_, W[i]), d: mul(front, D[i]) }
  }) })
  const nod = unit(sub(j.head, j.neck)), face = across(chest.forward, nod)
  parts.push(tube('neck', [add(j.neck, mul(chest.up, -0.02)), lerp(j.neck, j.head, 0.6)], [0.058, 0.052], [0.055, 0.052], chest.forward))
  // A small nose shows which way the person looks.
  parts.push(tube('nose', [add(j.head, add(mul(face, 0.07), mul(nod, 0.012))), add(j.head, add(mul(face, 0.12), mul(nod, -0.022)))], [0.02, 0.013], [0.02, 0.012], nod))
  parts.push({ name: 'head', rings: [-1, -0.95, -0.85, -0.7, -0.5, -0.25, 0, 0.25, 0.5, 0.7, 0.85, 0.95, 1].map(h => ({
    at: add(j.head, add(mul(nod, h * 0.122), mul(face, 0.012 * (1 - h)))), w: mul(cross(face, nod), -0.078 * Math.sqrt(1 - h * h * 0.98)), d: mul(face, 0.095 * Math.sqrt(1 - h * h * 0.98)) })) })
  for (const s of ['L', 'R'] as const) {
    const upper = unit(sub(j[`elbow${s}`], j[`shoulder${s}`])), fore = unit(sub(j[`wrist${s}`], j[`elbow${s}`]))
    const thigh = unit(sub(j[`knee${s}`], j[`hip${s}`])), shin = unit(sub(j[`ankle${s}`], j[`knee${s}`]))
    parts.push(tube('upper arm', spread(j[`shoulder${s}`], j[`elbow${s}`], 5), [0.062, 0.058, 0.05, 0.043, 0.037], [0.064, 0.06, 0.053, 0.045, 0.038], armFront(chest.up, chest.forward, chest.right, upper, s === 'R' ? 1 : -1), s))
    parts.push(tube('forearm', spread(j[`elbow${s}`], j[`wrist${s}`], 5), [0.038, 0.043, 0.039, 0.031, 0.025], [0.038, 0.043, 0.037, 0.028, 0.022], armFront(chest.up, chest.forward, chest.right, fore, s === 'R' ? 1 : -1), s))
    const palm = sub(j[`hand${s}`], j[`wrist${s}`]), reachOut = unit(palm)
    // The flat of the hand faces the way the forearm bends.
    const flatSide = across(grip(s) === 'flat' ? [0, 1, 0] : chest.right, reachOut)
    parts.push(grip(s) === 'fist'
      ? tube('hand', [lerp(j[`wrist${s}`], j[`hand${s}`], 0.35), add(j[`hand${s}`], mul(reachOut, 0.006))], [0.034, 0.04], [0.027, 0.034], flatSide, s)
      : tube('hand', [j[`wrist${s}`], j[`hand${s}`], add(j[`hand${s}`], mul(reachOut, 0.09))], [0.03, 0.045, 0.036], [0.024, 0.018, 0.01], flatSide, s))
    parts.push(tube('thigh', spread(j[`hip${s}`], j[`knee${s}`], 5), [0.088, 0.085, 0.074, 0.062, 0.052], [0.092, 0.09, 0.079, 0.066, 0.055], cross(hips, thigh), s))
    const calf = spread(j[`knee${s}`], j[`ankle${s}`], 6)
    parts.push(tube('shin', calf, [0.051, 0.054, 0.055, 0.045, 0.035, 0.031], [0.054, 0.058, 0.06, 0.048, 0.037, 0.033], cross(hips, shin), s))
    const foot = unit(sub(j[`toe${s}`], j[`ankle${s}`])), sole = unit(cross(foot, hips))
    const back = add(j[`ankle${s}`], add(mul(foot, -0.035), mul(sole, 0.012)))
    parts.push(tube('foot', [back, lerp(back, j[`toe${s}`], 0.5), j[`toe${s}`]], [0.034, 0.04, 0.036], [0.038, 0.033, 0.018], mul(sole, -1), s))
  }
  return parts
}

/** Where each muscle sits: body part, from-to along it (0 to 1), from-to around it in degrees (0 front, 180 back).
 *  For the trunk, "around" is given for the right half and mirrored for the left. */
type Patch = [part: string, along: [number, number], around: [number, number]]
export const MUSCLES: Record<string, Patch[]> = {
  chest: [['trunk', [0.68, 0.93], [6, 72]]],
  'front-abs': [['trunk', [0.12, 0.64], [0, 26]]],
  obliques: [['trunk', [0.2, 0.6], [38, 112]]],
  serratus: [['trunk', [0.5, 0.78], [70, 106]]],
  lats: [['trunk', [0.36, 0.78], [112, 168]]],
  'upper-mid-back': [['trunk', [0.72, 1], [112, 180]]],
  glutes: [['trunk', [0, 0.22], [104, 176]], ['thigh', [0, 0.16], [120, 240]]],
  'rotator-cuff': [['trunk', [0.82, 0.94], [116, 150]]],
  'hip-flexors': [['trunk', [0.02, 0.16], [22, 58]], ['thigh', [0, 0.12], [-30, 30]]],
  'front-delts': [['upper arm', [0, 0.34], [-50, 40]]],
  'side-delts': [['upper arm', [0, 0.38], [45, 125]]],
  'rear-delts': [['upper arm', [0, 0.34], [130, 215]]],
  'biceps-brachialis': [['upper arm', [0.38, 0.92], [-60, 60]]],
  triceps: [['upper arm', [0.34, 0.94], [115, 245]]],
  'forearms-grip': [['forearm', [0.06, 0.72], [-80, 80]]],
  'finger-extensors': [['forearm', [0.06, 0.72], [110, 250]]],
  quads: [['thigh', [0.16, 0.92], [-70, 75]]],
  hamstrings: [['thigh', [0.2, 0.94], [120, 240]]],
  adductors: [['thigh', [0.06, 0.6], [-125, -75]]],
  calves: [['shin', [0.06, 0.62], [110, 250]]],
  tibialis: [['shin', [0.1, 0.7], [-10, 60]]],
}
/** A point `share` of the way down the shin, `front` metres before the bone. */
const onShin = (j: Joints, s: 'L' | 'R', share: number, front: number): V => add(lerp(j[`knee${s}`], j[`ankle${s}`], share), mul(unit(cross(sub(j.hipR, j.hipL), sub(j[`ankle${s}`], j[`knee${s}`]))), front))
const sitBone = (j: Joints, s: 'L' | 'R'): V => { const up = unit(sub(j.waist, j.pelvis)), right = unit(sub(j.hipR, j.hipL)); return add(j[`hip${s}`], add(mul(up, -0.055), add(mul(cross(up, right), -0.04), mul(right, s === 'R' ? -0.03 : 0.03)))) }
export const TENDONS: Record<string, (j: Joints, s: 'L' | 'R') => V> = {
  patellar: (j, s) => onShin(j, s, 0.1, 0.03), achilles: (j, s) => onShin(j, s, 0.88, -0.05), wrist: (j, s) => j[`wrist${s}`],
  'hamstring-tendons': sitBone, 'adductor-tendons': (j, s) => lerp(j[`hip${s}`], j.pelvis, 0.5),
  'biceps-tendon': (j, s) => lerp(j[`shoulder${s}`], j[`elbow${s}`], 0.14), 'triceps-tendon': (j, s) => j[`elbow${s}`],
  'inner-elbow-finger-flexors': (j, s) => j[`elbow${s}`], 'outer-elbow-finger-extensors': (j, s) => j[`elbow${s}`],
  'rotator-cuff-tendons': (j, s) => j[`shoulder${s}`],
}
export const TENDON_NAMES = Object.keys(TENDONS)

/** The part of a muscle that faces the viewer, as one path; empty when it is out of sight. */
export function patch(c: Camera, part: Part, along: [number, number], around: [number, number]): string {
  // Rounded ends do not count towards "along".
  const r = part.name === 'trunk' ? part.rings : part.rings.slice(2, -2)
  const ringAt = (t: number): Ring => { const x = Math.min(0.9999, Math.max(0, t)) * (r.length - 1), i = Math.floor(x), f = x - i; return { at: lerp(r[i].at, r[i + 1].at, f), w: lerp(r[i].w, r[i + 1].w, f), d: lerp(r[i].d, r[i + 1].d, f) } }
  const A = 7, B = 12, rad = Math.PI / 180, middle = (around[0] + around[1]) / 2, half = (around[1] - around[0]) / 2
  const grid = Array.from({ length: A + 1 }, (_, i) => {
    const u = i / A, ring = ringAt(along[0] + (along[1] - along[0]) * u), narrow = Math.pow(Math.sin(Math.PI * (0.12 + 0.76 * u)), 0.6)
    return Array.from({ length: B + 1 }, (_, k) => skin(ring, (middle + half * narrow * (2 * k / B - 1)) * rad))
  })
  let out = ''
  for (let i = 0; i < A; i++) for (let k = 0; k < B; k++) {
    const q = [grid[i][k], grid[i][k + 1], grid[i + 1][k + 1], grid[i + 1][k]]
    const mid = mul(q.reduce(add), 0.25), axis = ringAt(along[0] + (along[1] - along[0]) * (i + 0.5) / A).at
    if (dot(sub(mid, axis), c.look) < 0) out += path(hull(q.map(p => flat(c, p))))
  }
  return out
}

export const outline = (c: Camera, p: Part) => p.rings.slice(1).map((r, i) => path(hull([p.rings[i], r].flatMap(x => TURNS.map(a => flat(c, skin(x, a))))))).join('')
export const middle = (p: Part) => mul(p.rings.reduce<V>((s, r) => add(s, r.at), [0, 0, 0]), 1 / p.rings.length)

/** A cable, its pulley and what the hand holds. */
function cableShapes(c: Camera, p: Extract<PoseFile['props'][number], { kind: 'cable' }>, j: Joints): Shape[] {
  const out: Shape[] = [], sides = p.to === 'both' ? (['L', 'R'] as const) : [p.to]
  const line = (tone: Tone, width: number, depth: number, points: V[]) => out.push({ tone, line: width, depth, d: path(points.map(q => flat(c, q)), false) })
  const held = sides.map(s => p.grip === 'ankle' ? lerp(...cuffAt(j, s), 0.5) : p.grip === 'cuff' ? j[`wrist${s}`] : j[`hand${s}`]), depths = held.map(h => depthOf(c, h))
  let end = mul(held.reduce(add), 1 / held.length)
  if (p.grip === 'rope') {
    end = add(end, mul(unit(sub(p.from, end)), ropeDepth(p.rope, held[0], held[1])))
    held.forEach((h, i) => line('ring', 0.026, depths[i] + 0.001, [end, h, add(h, mul(unit(sub(h, end)), 0.06))]))
  } else if (p.grip === 'bar') {
    const along = mul(unit(sub(held[1], held[0])), 0.07)
    line('ring', 0.03, (depths[0] + depths[1]) / 2, [sub(held[0], along), add(held[1], along)])
  } else if (p.grip === 'ankle') {
    out.push({ tone: 'ring', line: 0.1, depth: depths[0] - 0.05, d: path(cuffAt(j, sides[0]).map(q => flat(c, q)), false) })
  } else if (p.grip === 'handle') {
    line('ring', 0.03, depths[0] + 0.001, [add(end, [0, 0.065, 0]), sub(end, [0, 0.065, 0])])
  } else {
    // A cuff just above the wrist.
    const s = sides[0], back = unit(sub(j[`elbow${s}`], j[`wrist${s}`])), at = (k: number) => add(held[0], mul(back, k))
    out.push({ tone: 'ring', depth: depths[0] - 0.05, d: outline(c, tube('cuff', [at(0.015), at(0.065)], [0.036, 0.039], [0.034, 0.037], [0.31, 0.62, 0.72], undefined, false)) })
    end = at(0.04)
  }
  line('strap', p.elastic ? 0.022 : 0.012, (depthOf(c, p.from) + depthOf(c, end)) / 2, [p.from, end])
  if (p.elastic) return out
  const wheel: Ring = { at: p.from, w: mul(c.right, 0.045), d: mul(c.up, 0.045) }
  out.push({ tone: 'plate', depth: depthOf(c, p.from) - 0.06, d: path(TURNS.map(a => flat(c, skin(wheel, a)))) })
  return out
}

function propShapes(c: Camera, f: PoseFile, { joints: j, turnOut, palms }: Figure, front: boolean): Shape[] {
  const out: Shape[] = []
  for (const p of f.props) {
    if (p.kind === 'floor') {
      const z = 0.42, x: [number, number] = front ? [-0.3, Math.max(0.45, p.to)] : [p.from, p.to], w = front ? 1.05 : z
      out.push({ tone: 'floor', depth: 1e3, d: path([[x[0], 0, -w], [x[1], 0, -w], [x[1], 0, w], [x[0], 0, w]].map(q => flat(c, q as V))) })
    } else if (p.kind === 'wall') {
      const z = 0.42
      out.push({ tone: 'wall', depth: 1e3 - 1, d: path([[p.x, 0, -z], [p.x, p.height, -z], [p.x, p.height, z], [p.x, 0, z]].map(q => flat(c, q as V))) + path([[p.x, 0, z], [p.x, p.height, z], [p.x - 0.08, p.height, z], [p.x - 0.08, 0, z]].map(q => flat(c, q as V))) })
    } else if (p.kind === 'beam') {
      const mid = lerp(p.from, p.to, 0.5)
      out.push({ tone: p.soft ? 'pad' : 'steel', line: p.width, depth: depthOf(c, mid) + 0.2, d: path([p.from, p.to].map(q => flat(c, q)), false) })
    } else if (p.kind === 'rings') {
      for (const s of ['L', 'R'] as const) {
        const k = s === 'R' ? 1 : -1, a = turnOut * Math.PI / 180, bar: V = [Math.cos(a), 0, k * Math.sin(a)], r = 0.112
        const centre = add(f.false_grip ? lerp(j[`wrist${s}`], j[`hand${s}`], 0.5) : j[`hand${s}`], [0, r, 0])
        const loop = Array.from({ length: 32 }, (_, i) => { const t = i / 32 * 2 * Math.PI; return add(centre, add(mul(bar, r * Math.sin(t)), [0, r * Math.cos(t), 0])) })
        const depth = depthOf(c, j[`hand${s}`]) + 0.001
        const top = add(centre, [0, r, 0])
        out.push({ tone: 'strap', line: 0.022, depth: depth + 0.02, d: path([top, add(top, [0, p.strap, k * 0.02])].map(q => flat(c, q)), false) })
        out.push({ tone: 'ring', line: 0.03, depth: depth + 0.01, d: path(loop.map(q => flat(c, q))) })
      }
    } else if (p.kind === 'arm') {
      const h = j[`hand${p.to}`], depth = depthOf(c, h)
      out.push({ tone: 'steel', line: 0.035, depth: depth + 0.02, d: path([p.pivot, h].map(q => flat(c, q)), false) }, { tone: 'ring', line: 0.034, depth: depth + 0.01, d: path([add(h, [0, 0.05, 0]), sub(h, [0, 0.05, 0])].map(q => flat(c, q)), false) })
    } else if (p.kind === 'bar') {
      out.push({ tone: 'ring', line: 0.03, depth: depthOf(c, lerp(p.from, p.to, 0.5)), d: path([p.from, p.to].map(q => flat(c, q)), false) })
    } else if (p.kind === 'roller') {
      const r = rollerAt(j, p), depth = depthOf(c, r.middle)
      for (const a of r.arms) out.push({ tone: 'steel', line: 0.04, depth: depthOf(c, lerp(...a, 0.5)) + 0.03, d: path(a.map(q => flat(c, q)), false) })
      out.push({ tone: 'pad', line: p.width, depth: depth + (p.front < 0 ? 0.02 : -0.02), d: path(r.ends.map(q => flat(c, q)), false) })
    } else if (p.kind === 'cushion' || p.kind === 'rider') {
      const mid = p.kind === 'rider' ? riderAt(j, p) : p.at
      if (p.kind === 'rider' && p.pivot) out.push({ tone: 'steel', line: 0.04, depth: depthOf(c, mid) + 0.11, d: path([p.pivot, mid].map(q => flat(c, q)), false) })
      const a = (p.kind === 'rider' ? riderTilt(j, p) : p.tilt) * Math.PI / 180, corners = [-1, 1].flatMap(x => [-1, 1].flatMap(y => [-1, 1].map((z): V => { const X = x * p.size[0] / 2, Y = y * p.size[1] / 2; return add(mid, [X * Math.cos(a) + Y * Math.sin(a), Y * Math.cos(a) - X * Math.sin(a), z * p.size[2] / 2]) })))
      out.push({ tone: p.hard ? 'steel' : 'pad', depth: depthOf(c, mid) + 0.1, d: path(hull(corners.map(q => flat(c, q)))) })
    } else if (p.kind === 'dumbbell') {
      const s = p.to, h = j[`hand${s}`], face = palms?.[s] ?? [0, 0, s === 'R' ? -1 : 1], b = unit(cross(sub(h, j[`wrist${s}`]), face)), depth = depthOf(c, h), at = (d: number) => flat(c, add(h, mul(b, d)))
      out.push({ tone: 'steel', line: 0.03, depth: depth + 0.01, d: path([at(-0.07), at(0.07)], false) })
      for (const q of [-1, 1]) out.push({ tone: 'plate', line: 0.085, depth: depth + 0.01 + q * 0.03 * dot(b, c.look), d: path([at(q * 0.09), at(q * 0.1)], false) })
    } else if (p.kind === 'crank') {
      const wheel: Ring = { at: p.at, w: [0.085, 0, 0], d: [0, 0.085, 0] }
      out.push({ tone: 'plate', depth: depthOf(c, p.at), d: path(TURNS.map(a => flat(c, skin(wheel, a)))) })
      for (const a of crankAt(j, p)) out.push({ tone: 'steel', line: 0.03, depth: depthOf(c, a.end) - 0.02, d: path([a.hub, a.end].map(q => flat(c, q)), false) }, { tone: 'plate', line: 0.026, depth: depthOf(c, a.pedal) + 0.02, d: path([-0.045, 0.045].map(d => flat(c, add(a.pedal, mul(a.ahead, d)))), false) })
    } else if (p.kind === 'straps') {
      for (const s of ['L', 'R'] as const) { const w = j[`wrist${s}`], b = unit(sub(j[`elbow${s}`], w)); out.push({ tone: 'plate', line: 0.06, depth: depthOf(c, w) - 0.05, d: path([w, add(w, mul(b, 0.02))].map(q => flat(c, q)), false) }) }
    } else if (p.kind === 'band') {
      const way = bandWay(j, j.wristL, j.wristR); out.push({ tone: 'strap', line: 0.018, depth: depthOf(c, way[2]) - 0.02, d: path(way.map(q => flat(c, q)), false) })
    } else if (p.kind === 'stretch') {
      out.push({ tone: 'strap', line: 0.022, depth: depthOf(c, lerp(j.handL, j.handR, 0.5)) - 0.02, d: path([j.handL, j.handR].map(q => flat(c, q)), false) })
    } else if (p.kind === 'belt') {
      const b = beltAt(j), depth = depthOf(c, b.plate), loop = TURNS.map(a => add(b.middle, add(mul(b.forward, 0.12 * Math.cos(a)), mul(b.right, 0.165 * Math.sin(a))))).filter(q => dot(sub(q, b.middle), c.look) < 0.02)
      out.push({ tone: 'strap', line: 0.012, depth: depth + 0.01, d: b.sides.map(q => path([q, b.top].map(v => flat(c, v)), false)).join('') })
      out.push({ tone: 'plate', depth, d: outline(c, { name: 'plate', rings: [-0.016, 0.016].map(t => ({ at: add(b.plate, mul(b.forward, t)), w: mul(b.right, 0.15), d: [0, 0.15, 0] as V })) }) })
      for (const q of loop) { const [x, y] = flat(c, q); out.push({ tone: 'plate', line: 0.03, depth: depthOf(c, q) - 0.13, d: path([[x, y], [x + 0.001, y]], false) }) }
    } else if (p.kind === 'cable') {
      out.push(...cableShapes(c, p, j))
    } else if (p.kind === 'lever') {
      const h = j[`hand${p.to}`], corner: V = [h[0], p.pivot[1], h[2]], depth = depthOf(c, h)
      out.push({ tone: 'steel', line: 0.035, depth: depth + 0.02, d: path([p.pivot, corner, h].map(q => flat(c, q)), false) })
      out.push({ tone: 'ring', line: 0.034, depth: depth + 0.01, d: path([add(h, [0, 0.07, 0]), sub(h, [0, 0.07, 0])].map(q => flat(c, q)), false) })
    } else if (p.kind === 'plate') {
      // A disc 30 cm across, flat against the chest, 3 cm thick.
      const { up, right, forward } = chestFrame(j), at = add(j.neck, add(mul(up, -0.2), mul(forward, 0.13))), r = 0.15
      const rings: Ring[] = [0, 0.03].map(t => ({ at: add(at, mul(forward, t)), w: mul(right, r), d: mul(up, r) }))
      out.push({ tone: 'plate', depth: depthOf(c, at), d: outline(c, { name: 'plate', rings }) })
      const hole: Ring = { at: add(at, mul(forward, 0.031)), w: mul(right, 0.022), d: mul(up, 0.022) }
      out.push({ tone: 'steel', depth: depthOf(c, at) - 1e-4, d: path(TURNS.map(a => flat(c, skin(hole, a)))) })
    }
  }
  return out
}

/** Draws one moment. `cam` overrides the camera of the view, for the body map. */
export function draw(f: PoseFile, t: number, view: View, marks: Marks, cam?: Camera): Omit<Drawing, 'box'> {
  const now = figureAt(f, t), j = now.joints, c = cam ?? cameraOf(f, view)
  // Hands lie flat where they carry the body on the floor; elsewhere they grip or stay loosely closed.
  const onFloor = f.poses[0].contacts.includes('handL') && !f.props.some(p => p.kind === 'crank') && !f.props.some(p => p.kind === 'rings' || p.kind === 'bar')
  const parts = bodyParts(j, s => !f.props.length || onFloor && !f.props.some(p => p.kind === 'dumbbell' && p.to === s) ? 'flat' : 'fist', f.square_chest)
  const trunkDepth = depthOf(c, middle(parts[0]))
  const nearSide = depthOf(c, j.shoulderR) < depthOf(c, j.shoulderL) ? 'R' : 'L'
  const shapes = propShapes(c, f, now, view !== 'side')
  for (const p of parts) {
    const m = middle(p)
    let depth = depthOf(c, m)
    // The head sits in front of the neck, the feet in front of the shins.
    if (p.name === 'neck') depth = Math.max(trunkDepth, depthOf(c, j.head)) + 0.04
    if (p.name === 'nose') depth = depthOf(c, j.head) + 0.03
    if (p.name === 'hand' || p.name === 'foot') depth -= 0.02
    const far = !!p.side && view === 'side' && !cam && p.side !== nearSide
    shapes.push({ tone: far ? 'far' : p.name === 'head' ? 'head' : 'near', depth, d: outline(c, p), name: p.name })
    const mark = (list: string[], tone: 'main' | 'helping', lift: number) => {
      for (const muscle of list) for (const [name, along, around] of MUSCLES[muscle] ?? []) if (name === p.name) {
        const only = f.one_side?.[muscle]
        const sides = p.side ? [p.side] : (['L', 'R'] as const)
        let d = ''
        for (const s of sides) if (!only || only === s) d += patch(c, p, along, s === 'R' ? around : [-around[1], -around[0]])
        if (d) shapes.push({ tone, depth: depth - lift, d, name: muscle })
      }
    }
    mark(marks.helping, 'helping', 1e-5); mark(marks.main, 'main', 2e-5)
  }
  shapes.sort((a, b) => b.depth - a.depth)
  const near = view === 'side' && !cam ? [nearSide] : ['L', 'R']
  // Two tendons at one joint would hide each other, so each joint gets one marker.
  const tendons: Drawing['tendons'] = []
  for (const name of marks.tendons) for (const s of near as ('L' | 'R')[]) {
    if (!TENDONS[name]) continue
    const at = flat(c, TENDONS[name](j, s))
    if (!tendons.some(o => Math.hypot(o.at[0] - at[0], o.at[1] - at[1]) < 0.07)) tendons.push({ at, name })
  }
  return { shapes, tendons: tendons.map(o => ({ ...o, at: [o.at[0] * 100, o.at[1] * 100] })) }
}

/** One frame that holds the whole movement, so the picture never jumps: [x, y, width, height] in centimetres. */
export function frame(f: PoseFile, view: View, cam?: Camera): [number, number, number, number] {
  const c = cam ?? cameraOf(f, view), pts: P2[] = [], total = duration(f)
  for (let i = 0; i < 24; i++) {
    const { joints: j } = figureAt(f, total * i / 24)
    for (const k of JOINTS) { const [x, y] = flat(c, j[k as Joint]), r = k === 'head' ? 0.15 : k === 'pelvis' ? 0.16 : 0.08; pts.push([x - r, y - r], [x + r, y + r]) }
    if (f.props.some(p => p.kind === 'rings')) for (const h of [j.handL, j.handR]) for (const d of [-0.14, 0.14]) pts.push(flat(c, add(h, [d, 0.1, d])), flat(c, add(h, [d, 0.1, -d])))
  }
  for (const p of cam ? [] : f.props) {
    if (p.kind === 'cushion') { const [x, y] = flat(c, p.at), r = p.size[1] / 2; pts.push([x - r, y - r], [x + r, y + r]) }
    if (p.kind === 'beam' || p.kind === 'bar') for (const q of [p.from, p.to]) { const [x, y] = flat(c, q); pts.push([x - 0.05, y - 0.05], [x + 0.05, y + 0.05]) }
    if (p.kind === 'cable' || p.kind === 'lever' || p.kind === 'arm' || (p.kind === 'rider' || p.kind === 'roller') && p.pivot) { const [x, y] = flat(c, p.kind === 'cable' ? p.from : p.pivot!); pts.push([x - 0.06, y - 0.06], [x + 0.06, y + 0.06]) }
    if (p.kind === 'wall') pts.push(flat(c, [p.x - 0.1, 0, 0.42]))
    if (p.kind === 'floor' && view === 'side') pts.push(flat(c, [p.from, 0, 0.42]))
  }
  const x = pts.map(p => p[0]), y = pts.map(p => p[1]), x0 = Math.min(...x), y0 = Math.min(...y)
  return [x0 * 100, y0 * 100, (Math.max(...x) - x0) * 100, (Math.max(...y) - y0) * 100]
}
