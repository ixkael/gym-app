// Moves a figure between key poses without changing the length of any limb.
// World axes in metres: x is where the person faces when upright, y is up, z is their right.
import type { PoseFile } from './schema.ts'

export type V = [number, number, number]
export type Joints = Record<Joint, V>
/** Every bone, as [end, start]. The order matters: a start is always placed before its end. */
export const BONES = [
  ['waist', 'pelvis'], ['neck', 'waist'], ['head', 'neck'],
  ['shoulderL', 'neck'], ['elbowL', 'shoulderL'], ['wristL', 'elbowL'], ['handL', 'wristL'],
  ['shoulderR', 'neck'], ['elbowR', 'shoulderR'], ['wristR', 'elbowR'], ['handR', 'wristR'],
  ['hipL', 'pelvis'], ['kneeL', 'hipL'], ['ankleL', 'kneeL'], ['toeL', 'ankleL'],
  ['hipR', 'pelvis'], ['kneeR', 'hipR'], ['ankleR', 'kneeR'], ['toeR', 'ankleR'],
] as const
export type Joint = 'pelvis' | (typeof BONES)[number][0]
export const JOINTS: Joint[] = ['pelvis', ...BONES.map(b => b[0])]

export const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k]
export const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const len = (a: V) => Math.hypot(...a)
export const unit = (a: V): V => { const l = len(a); return l < 1e-9 ? [0, 1, 0] : mul(a, 1 / l) }
export const lerp = (a: V, b: V, t: number): V => add(a, mul(sub(b, a), t))
/** The part of `a` at right angles to the unit vector `n`, made one unit long. */
export const across = (a: V, n: V): V => unit(sub(a, mul(n, dot(a, n))))

/** Turns direction a towards b along the shortest arc. */
export function slerp(a: V, b: V, t: number): V {
  const angle = Math.acos(Math.min(1, Math.max(-1, dot(a, b))))
  if (angle < 1e-5) return b
  const side = across(b, a)
  return add(mul(a, Math.cos(angle * t)), mul(side, Math.sin(angle * t)))
}

/** Turns direction a towards b about the upright axis, changing its slope evenly. */
export function swing(a: V, b: V, t: number): V {
  const slope = (v: V) => Math.asin(Math.min(1, Math.max(-1, v[1]))), way = (v: V) => Math.atan2(v[2], v[0])
  const turn = ((way(b) - way(a) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI
  const s = slope(a) + (slope(b) - slope(a)) * t, w = way(a) + turn * t
  return [Math.cos(s) * Math.cos(w), Math.sin(s), Math.cos(s) * Math.sin(w)]
}

/** The chest as three directions: along the spine, forward, and to the person's right.
 *  `square` takes the right from the hips, for when a shoulder blade slides forward on a still chest. */
export function chestFrame(j: Joints, square = false) {
  const up = unit(sub(j.neck, j.waist)), right = across(square ? sub(j.hipR, j.hipL) : sub(j.shoulderR, j.shoulderL), up)
  return { up, right, forward: cross(up, right) }
}

/** The front of an arm pointing along `d`: the front it has when hanging, carried along as the arm is raised. Overhead that has
 *  no answer, so there it is taken from the line through the shoulders; in between, one turns over into the other, always the same way
 *  round (`side`: 1 for a right arm, -1 for a left one), because for an arm raised straight sideways both ways are equally long. */
export function armFront(up: V, forward: V, right: V, d: V, side: 1 | -1 = 1): V {
  const high = dot(d, up), s = Math.min(1, Math.max(0, (high - 0.5) / 0.4)); if (s === 1) return cross(right, d)
  const carried = add(forward, mul(sub(up, d), dot(d, forward) / (1 - high))); if (s === 0) return carried
  const a = across(carried, d), b = across(cross(right, d), d), angle = side * Math.atan2(dot(cross(a, b), d), dot(a, b)), t = side * (angle < -Math.PI / 2 ? angle + 2 * Math.PI : angle) * s * s * (3 - 2 * s)
  return add(mul(a, Math.cos(t)), mul(cross(d, a), Math.sin(t)))
}

/** Bends a two-bone limb so that its end lands on `target`; the middle joint stays on the side it was. */
export function reach(j: Joints, [root, mid, end]: [Joint, Joint, Joint], target: V, a: number, b: number) {
  const line = sub(target, j[root]), axis = unit(line)
  const d = Math.min(a + b, Math.max(Math.abs(a - b), len(line)))
  const along = (a * a - b * b + d * d) / (2 * d), out = Math.sqrt(Math.max(0, a * a - along * along))
  const bend = across(sub(j[mid], j[root]), axis)
  j[mid] = add(j[root], add(mul(axis, along), mul(bend, out)))
  j[end] = add(j[root], mul(axis, d))
}

export interface Moment { from: number; to: number; share: number; wrapped: boolean }
/** Anything with key poses in time: a whole figure or a hand. */
export interface Timed { poses: { move: number; hold: number; through?: boolean }[]; steady?: boolean }
export const duration = (f: Timed) => f.poses.reduce((s, p) => s + p.move + p.hold, 0)

/** From one stop to the next, over the in-between positions: speed rises and falls once. `end` may be the number of poses. */
function run(f: Timed, i: number) {
  let end = i, length = 0
  do { end++; length += f.poses[end % f.poses.length].move } while (end < f.poses.length && f.poses[end].through)
  return { end, length }
}
/** Where time `t` falls: which two key poses, and how far between them (eased, so it starts and stops gently). */
export function momentAt(f: Timed, t: number): Moment {
  const n = f.poses.length
  let left = ((t % duration(f)) + duration(f)) % duration(f)
  for (let i = 0; i < n;) {
    if (left < f.poses[i].hold) return { from: i, to: i, share: 0, wrapped: false }
    left -= f.poses[i].hold
    const { end, length } = run(f, i)
    // The small allowance keeps rounding from stopping just short of a key pose.
    if (left < length - 1e-6) {
      let on = f.steady ? left : length * (1 - Math.cos(Math.PI * left / length)) / 2
      for (let k = i; ; k++) { const to = (k + 1) % n, move = f.poses[to].move; if (on < move - 1e-6 || k === end - 1) return { from: k, to, share: Math.min(1, on / move), wrapped: to === 0 }; on = Math.max(0, on - move) }
    }
    left = Math.max(0, left - length); i = end
  }
  return { from: 0, to: 0, share: 0, wrapped: false }
}
/** The time at which key pose `i` is reached. */
export function timeOf(f: Timed, i: number): number {
  let t = 0
  for (let k = 0; k < i;) {
    t += f.poses[k].hold; const { end, length } = run(f, k)
    if (end > i) { let on = 0; for (let m = k + 1; m <= i; m++) on += f.poses[m].move; return t + (f.steady ? on : length * Math.acos(1 - 2 * on / length) / Math.PI) }
    t += length; k = end
  }
  return t
}

const limb = (s: 'L' | 'R') => ({ arm: [`shoulder${s}`, `elbow${s}`, `wrist${s}`] as [Joint, Joint, Joint], leg: [`hip${s}`, `knee${s}`, `ankle${s}`] as [Joint, Joint, Joint] })

/** The whole figure at time `t`. `turnOut` is the ring angle in degrees. */
export interface Figure { joints: Joints; turnOut: number; palms?: Record<'L' | 'R', V> }
export function figureAt(f: PoseFile, t: number): Figure {
  const { from, to, share } = momentAt(f, t), A = f.poses[from], B = f.poses[to]
  const a = A.joints, b = B.joints, first = f.poses[0].joints
  const length = (end: Joint, start: Joint) => len(sub(first[end], first[start]))
  const j = { pelvis: lerp(a.pelvis, b.pelvis, share) } as Joints
  for (const [end, start] of BONES)
    j[end] = add(j[start], mul((f.level_arms && /elbow|wrist|hand/.test(end) ? swing : slerp)(unit(sub(a[end], a[start])), unit(sub(b[end], b[start])), share), length(end, start)))

  // Slide the whole body so that the joints it stands or hangs on stay put.
  const shift = mul(f.anchor.reduce<V>((s, k) => add(s, sub(lerp(a[k], b[k], share), j[k])), [0, 0, 0]), 1 / f.anchor.length)
  for (const k of JOINTS) j[k] = add(j[k], shift)

  // Then close what is left over by bending the arms and legs.
  const put = (k: Joint, target: V) => {
    const s = k.at(-1) as 'L' | 'R', l = limb(s)
    if (k.startsWith('hand')) {
      const palm = sub(j[k], j[`wrist${s}`])
      reach(j, l.arm, sub(target, palm), length(l.arm[1], l.arm[0]), length(l.arm[2], l.arm[1]))
      j[k] = add(j[`wrist${s}`], palm)
    } else if (k.startsWith('wrist') && f.false_grip) {
      const palm = sub(j[`hand${s}`], j[k])
      reach(j, l.arm, target, length(l.arm[1], l.arm[0]), length(l.arm[2], l.arm[1]))
      j[`hand${s}`] = add(j[k], palm)
    } else if (k.startsWith('ankle')) {
      const foot = sub(j[`toe${s}`], j[k])
      reach(j, l.leg, target, length(l.leg[1], l.leg[0]), length(l.leg[2], l.leg[1]))
      j[`toe${s}`] = add(j[k], foot)
    } else if (k.startsWith('toe')) {
      // The ball of the foot stays put while the heel rises or drops.
      const foot = sub(j[k], j[`ankle${s}`])
      reach(j, l.leg, sub(target, foot), length(l.leg[1], l.leg[0]), length(l.leg[2], l.leg[1]))
      j[k] = add(j[`ankle${s}`], foot)
    }
  }
  const both = A.contacts.filter(k => B.contacts.includes(k))
  for (const k of both) if (!k.startsWith('toe') || !both.includes(k.replace('toe', 'ankle') as Joint)) put(k, lerp(a[k], b[k], share))
  for (const k of f.guided ?? []) put(k, lerp(a[k], b[k], share))
  if (f.held) {
    const c0 = chestFrame(first), c = chestFrame(j)
    for (const k of f.held) {
      const o = sub(first[k], first.neck)
      put(k, add(j.neck, add(mul(c.up, dot(o, c0.up)), add(mul(c.right, dot(o, c0.right)), mul(c.forward, dot(o, c0.forward))))))
    }
  }
  const palms = A.palms && B.palms && { L: slerp(unit(A.palms.L), unit(B.palms.L), share), R: slerp(unit(A.palms.R), unit(B.palms.R), share) }
  return { joints: j, turnOut: A.turn_out + (B.turn_out - A.turn_out) * share, palms }
}

// Share of body mass and position of its centre along each segment, from standard
// anthropometric tables (Winter, Biomechanics and Motor Control of Human Movement).
const MASS: [Joint, Joint, number, number][] = [
  ['neck', 'head', 0.081, 1], ['pelvis', 'neck', 0.497, 0.5],
  ...(['L', 'R'] as const).flatMap((s): [Joint, Joint, number, number][] => [
    [`shoulder${s}`, `elbow${s}`, 0.028, 0.436], [`elbow${s}`, `wrist${s}`, 0.016, 0.43], [`wrist${s}`, `hand${s}`, 0.006, 0.5],
    [`hip${s}`, `knee${s}`, 0.1, 0.433], [`knee${s}`, `ankle${s}`, 0.0465, 0.433], [`ankle${s}`, `toe${s}`, 0.0145, 0.5]]),
]
/** Centre of mass of the body, without any equipment. */
export const centreOfMass = (j: Joints): V => {
  const total = MASS.reduce((s, m) => s + m[2], 0)
  return mul(MASS.reduce<V>((s, [a, b, m, at]) => add(s, mul(lerp(j[a], j[b], at), m)), [0, 0, 0]), 1 / total)
}
