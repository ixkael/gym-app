// Where every piece of the 3D anatomy goes for a pose. No WebGL here, so it can be tested on its own.
import { Matrix4, Quaternion, Vector3 } from 'three'
import type { PoseFile } from './schema.ts'
import { across, add, chestFrame, cross, dot, len, mul, sub, unit, type Joint, type Joints, type V } from './skeleton.ts'

export interface Part { id: string; group?: string | null; kind: 'bone' | 'muscle'; side: 'mid' | 'right'; start: number; count: number; first: number; verts: number; fibres?: boolean }
export interface Body { vertices: number; indices: number; lo: V; hi: V; segments: string[]; joints: Record<string, V>; parts: Part[] }
export type Limb = 'L' | 'R'
const rad = Math.PI / 180, X: V = [1, 0, 0]

/** A frame along a bone: y along it, x towards its front. */
const frame = (at: V, along: V, front: V): Matrix4 => {
  const y = unit(along), x = across(front, y), z = cross(x, y)
  return new Matrix4().set(x[0], y[0], z[0], at[0], x[1], y[1], z[1], at[1], x[2], y[2], z[2], at[2], 0, 0, 0, 1)
}
/** From the frame at rest to the frame in the pose, stretched along the bone so both ends land on their joints. */
const carry = (rest: Matrix4, pose: Matrix4, stretch = 1) => pose.clone().multiply(new Matrix4().makeScale(1, stretch, 1)).multiply(rest.clone().invert())
/** The front of an arm pointing along d: the front it has when hanging, carried along as the arm is raised. */
const armFront = (up: V, forward: V, right: V, d: V): V => {
  const high = dot(d, up); if (high > 0.7) return cross(right, d)
  return add(forward, mul(sub(up, d), dot(d, forward) / (1 - high)))
}
const turn = (v: V, axis: V, a: number): V => add(add(mul(v, Math.cos(a)), mul(cross(axis, v), Math.sin(a))), mul(axis, dot(axis, v) * (1 - Math.cos(a))))
/** Turns `v` by the shortest rotation that takes direction `a` to direction `b`. */
const follow = (v: V, a: V, b: V): V => {
  const axis = cross(a, b), s = len(axis), c = dot(a, b)
  return s < 1e-6 ? v : turn(v, mul(axis, 1 / s), Math.atan2(s, c))
}

/** The way the palm faces, from what the hand holds or rests on. */
export function palm(f: PoseFile, j: Joints, s: Limb, turnOut: number): V {
  const q = s === 'R' ? 1 : -1, c = chestFrame(j, f.square_chest), upper = unit(sub(j[`elbow${s}`], j[`shoulder${s}`])), fore = unit(sub(j[`wrist${s}`], j[`elbow${s}`]))
  const inward = mul(c.right, -q), out = turnOut * rad
  if (f.props.some(p => p.kind === 'rings')) return [Math.sin(out), 0, -q * Math.cos(out)]
  if (onFloor(f, s)) return [0, -1, 0]
  if (f.held?.includes(`hand${s}`)) return mul(c.forward, -1)
  for (const p of f.props) {
    // On an upright handle the palm faces the way the handle is pushed.
    if (p.kind === 'lever' && p.to === s) { const r = sub(j[`hand${s}`], p.pivot); return unit([q * r[2], 0, -q * r[0]]) }
    if (p.kind === 'cable' && (p.to === s || p.to === 'both')) {
      if (p.grip === 'bar') return cross(fore, c.right)
      if (p.grip === 'cuff') { const hang = Math.max(0, -dot(upper, c.up)); return unit(add(mul(inward, hang), mul(c.up, hang - 1))) }
    }
  }
  return inward
}
/** Hands that carry the body on the floor lie flat; so do empty hands. */
export const onFloor = (f: PoseFile, s: Limb) => !f.props.some(p => p.kind === 'rings') && f.poses.some(p => p.contacts.some(k => k === `hand${s}` || k === `wrist${s}`))
export const flatHand = (f: PoseFile, s: Limb) => onFloor(f, s) || !f.held?.includes(`hand${s}`) && !f.props.some(p => p.kind === 'rings' || (p.kind === 'lever' || p.kind === 'cable') && (p.to === s || p.to === 'both'))

/** Where a bar runs through a closed hand, for one side; `hand` is that side's hand matrix. */
export function gripPoint(body: Body, hand: Matrix4, s: Limb): V { const v = new Vector3(...body.joints.grip).applyMatrix4(hand); return [v.x, v.y, s === 'R' ? v.z : -v.z] }

/** One matrix per segment, for one side. The left side is worked out in a mirror (z reversed), so the same mesh serves both. */
export function segments(body: Body, j: Joints, s: Limb, facing: V, square = false): Matrix4[] {
  const m = (v: V): V => s === 'R' ? v : [v[0], v[1], -v[2]], R = body.joints, side = (v: V): V => s === 'R' ? m(v) : mul(m(v), -1)
  const g = (k: string) => m(j[(k + s) as Joint]), chest = chestFrame(j, square), up = m(chest.up), forward = m(chest.forward), right = side(chest.right)
  const neck = m(j.neck), waist = m(j.waist), pelvis = m(j.pelvis), out: Record<string, Matrix4> = {}
  const limb = (a: V, b: V, ra: V, rb: V, front: V, rfront: V = X) => carry(frame(ra, sub(rb, ra), rfront), frame(a, sub(b, a), front), len(sub(b, a)) / len(sub(rb, ra)))
  const hips = unit(side(sub(j.hipR, j.hipL))), low = unit(sub(waist, pelvis))
  out.pelvis = limb(pelvis, waist, R.pelvis, R.waist, cross(low, across(hips, low)))
  out.thorax = limb(waist, neck, R.waist, R.neck, forward)
  const nod = unit(sub(m(j.head), neck)); out.head = limb(neck, m(j.head), R.neck, R.head, across(forward, nod), across(X, unit(sub(R.head, R.neck))))

  // Arm. The elbow is a hinge: when it is bent, the forearm shows which way the upper arm is turned.
  const sh = g('shoulder'), el = g('elbow'), wr = g('wrist'), ha = g('hand'), upper = unit(sub(el, sh)), lower = unit(sub(wr, el)), along = unit(sub(ha, wr))
  const bend = across(lower, upper), bent = Math.min(1, Math.max(0, (Math.acos(Math.min(1, Math.max(-1, dot(upper, lower)))) / rad - 12) / 25))
  const f0 = across(armFront(up, forward, right, upper), upper), front = unit(add(mul(f0, 1 - bent), mul(dot(bend, f0) > -0.5 ? bend : f0, bent)))
  out.humerus = limb(sh, el, R.shoulder, R.elbow, front)
  const fold = across(cross(cross(front, upper), lower), lower), elbowFront = dot(fold, front) < 0 && dot(lower, upper) > 0 ? mul(fold, -1) : fold
  // The palm faces forward at rest; the forearm turns by the angle that brings it to `facing`.
  const face = across(m(facing), along), p = across(follow(face, along, lower), lower), twist = Math.atan2(dot(cross(elbowFront, p), lower), dot(elbowFront, p))
  for (let i = 0; i < 4; i++) out['fore' + i] = limb(el, wr, R.elbow, R.wrist, turn(elbowFront, lower, twist * i / 3))
  out.hand = limb(wr, ha, R.wrist, R.hand, face)

  // The shoulder blade follows the arm: it turns up as the arm is raised beyond 30 degrees, tips forward by a quarter
  // of the backward swing beyond 20, and swings about the upright axis until its inner edge glides on the ribs.
  // In life it turns up about twice as far, but the joint also moves in; the pose files keep the joint out, and a
  // larger turn would push the tip of the blade off the ribs.
  const raised = Math.acos(Math.min(1, Math.max(-1, -dot(upper, up)))) / rad, ahead = dot(upper, forward), level = Math.hypot(ahead, dot(upper, right))
  const behind = level < 1e-6 ? 0 : Math.max(0, -ahead / level), opens = 1 - behind * Math.min(1, Math.max(0, (150 - raised) / 30))
  const upward = Math.max(0, raised - 30) * 0.15 * opens * rad, tilt = Math.max(0, raised - 20) * 0.25 * (1 - opens) * rad
  const place = (slide: number) => carry(frame(R.shoulder, [0, 1, 0], X), frame(sh, turn(turn(up, forward, -upward), right, -tilt), turn(turn(forward, up, slide), right, -tilt)))
  const chestBack = out.thorax.clone().invert(), [cx, deep, broad] = R.cage, lift = (v: Vector3) => Math.hypot((v.x - cx) / deep, v.z / broad), rested = lift(new Vector3(...R.edge))
  // The edge moves outwards as the blade swings, so halving the interval finds the angle, between -20 and 50 degrees.
  let lo = -20 * rad, hi = 50 * rad
  for (let n = 0; n < 12; n++) { const mid = (lo + hi) / 2; if (lift(new Vector3(...R.edge).applyMatrix4(place(mid)).applyMatrix4(chestBack)) < rested) lo = mid; else hi = mid }
  out.scapula = place((lo + hi) / 2)
  // Two steps between the shoulder blade and the upper arm, turning about the joint.
  const rest = frame(R.shoulder, sub(R.elbow, R.shoulder), X), back = rest.clone().invert(), long = len(sub(el, sh)) / len(sub(R.elbow, R.shoulder))
  const spin = (M: Matrix4) => new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(M.clone().multiply(rest))), a = spin(out.scapula), b = spin(out.humerus)
  for (const [k, t] of [['arm1', 1 / 3], ['arm2', 2 / 3]] as const)
    out[k] = new Matrix4().compose(new Vector3(...sh), a.clone().slerp(b, t), new Vector3(1, 1 + (long - 1) * t, 1)).multiply(back)
  const at = (M: Matrix4, v: V) => new Vector3(...v).applyMatrix4(M).toArray() as V
  out.clavicle = limb(at(out.thorax, R.sc), at(out.scapula, R.ac), R.sc, R.ac, up, [0, 1, 0])

  // Legs. Hips, knees and ankles bend about the line through the hips, so that line gives every front.
  const hip = g('hip'), kn = g('knee'), an = g('ankle'), toe = g('toe'), ahead_ = (a: V, b: V) => cross(hips, unit(sub(b, a)))
  out.thigh = limb(hip, kn, R.hip, R.knee, ahead_(hip, kn)); out.shin = limb(kn, an, R.knee, R.ankle, ahead_(kn, an)); out.foot = limb(an, toe, R.ankle, R.toe, ahead_(an, toe), [0, 1, 0])
  return body.segments.map(k => out[k])
}
