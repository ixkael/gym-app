// Where every piece of the 3D anatomy goes for a pose. No WebGL here, so it can be tested on its own.
import { Matrix4, Quaternion, Vector3 } from 'three'
import type { PoseFile } from './schema.ts'
import { across, add, armFront, chestFrame, cross, dot, len, mul, slerp, sub, unit, type Figure, type Joint, type Joints, type V } from './skeleton.ts'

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
const turn = (v: V, axis: V, a: number): V => add(add(mul(v, Math.cos(a)), mul(cross(axis, v), Math.sin(a))), mul(axis, dot(axis, v) * (1 - Math.cos(a))))
/** Turns `v` by the shortest rotation that takes direction `a` to direction `b`. */
const follow = (v: V, a: V, b: V): V => {
  const axis = cross(a, b), s = len(axis), c = dot(a, b)
  return s < 1e-6 ? v : turn(v, mul(axis, 1 / s), Math.atan2(s, c))
}

/** The way the palm faces: as written in the pose file, or else from what the hand holds or rests on. */
export function palm(f: PoseFile, { joints: j, turnOut, palms }: Figure, s: Limb): V {
  if (palms) return palms[s]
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
/** Whether this hand is closed round something. */
const holds = (f: PoseFile, s: Limb) => f.props.some(p => p.kind === 'rings' || p.kind === 'bar' || p.kind === 'stretch' || (p.kind === 'lever' || p.kind === 'cable' || p.kind === 'arm' || p.kind === 'dumbbell') && (p.to === s || p.to === 'both' || p.kind === 'cable' && p.shared) && !(p.kind === 'cable' && p.grip === 'ankle'))
/** Hands that carry the body on the floor lie flat; so do empty hands. */
export const onFloor = (f: PoseFile, s: Limb) => !holds(f, s) && f.poses.some(p => p.contacts.some(k => k === `hand${s}` || k === `wrist${s}`))
export const flatHand = (f: PoseFile, s: Limb) => onFloor(f, s) || !f.held?.includes(`hand${s}`) && !holds(f, s)

/** Where a bar runs through a closed hand, for one side; `hand` is that side's hand matrix. */
export function gripPoint(body: Body, hand: Matrix4, s: Limb): V { const v = new Vector3(...body.joints.grip).applyMatrix4(hand); return [v.x, v.y, s === 'R' ? v.z : -v.z] }

/** The direction of a bar held in a closed hand, towards the thumb. */
export function gripAxis(body: Body, hand: Matrix4, s: Limb): V {
  const R = body.joints, along = unit(sub(R.hand, R.wrist)), v = new Vector3(...cross(along, across(X, along))).transformDirection(hand)
  return [v.x, v.y, s === 'R' ? v.z : -v.z]
}

/** How flat the toes lie, 0 to 1: flat where the ball of the foot stands, in line with the foot once it is 12 cm up. */
export function toesDown(f: PoseFile, j: Joints, s: Limb): number {
  if (!f.toes_flat?.includes(s)) return 0
  const ground = Math.min(...f.poses.map(p => p.joints[`toe${s}`][1])), up = Math.min(1, Math.max(0, (j[`toe${s}`][1] - ground - 0.01) / 0.11)); return 1 - up * up * (3 - 2 * up)
}

/** One matrix per segment, for one side. The left side is worked out in a mirror (z reversed), so the same mesh serves both. */
export function segments(body: Body, j: Joints, s: Limb, facing: V, square = false, toesFlat = 0): Matrix4[] {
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
  const elbowFront = across(cross(lower, cross(front, upper)), lower)
  // The palm faces forward at rest; the forearm turns by the angle that brings it to `facing`.
  const face = across(m(facing), along), p = across(follow(face, along, lower), lower), turned = Math.atan2(dot(cross(elbowFront, p), lower), dot(elbowFront, p))
  // A forearm rolls inwards by up to half a turn and hardly outwards, so the angle is read that way round.
  const twist = turned > Math.PI / 2 ? turned - 2 * Math.PI : turned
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
  // Raising the arm and rolling it about its own length are shared out separately; together, the shortest way between
  // the two could change from one side to the other from one picture to the next. Overhead the roll passes half a
  // turn, always the same way round, so it is read between -120 and 240 degrees.
  const both = a.clone().invert().multiply(b), roll = 2 * Math.atan2(both.y, both.w), rolled = roll - 2 * Math.PI * Math.floor((roll + 120 * rad) / (2 * Math.PI)), Y = new Vector3(0, 1, 0)
  const raise = both.clone().multiply(new Quaternion().setFromAxisAngle(Y, -rolled)), part = (t: number) => a.clone().multiply(new Quaternion().slerp(raise, t)).multiply(new Quaternion().setFromAxisAngle(Y, rolled * t))
  for (const [k, t] of [['arm1', 1 / 3], ['arm2', 2 / 3]] as const)
    out[k] = new Matrix4().compose(new Vector3(...sh), part(t), new Vector3(1, 1 + (long - 1) * t, 1)).multiply(back)
  const at = (M: Matrix4, v: V) => new Vector3(...v).applyMatrix4(M).toArray() as V
  // The long head of the triceps runs straight from the shoulder blade to the arm, unless the head of the arm bone is in
  // the way: then it passes beside it, `CLEAR` from the middle of the joint, a fifth of the way round from the
  // shoulder blade to the arm, so that neither piece cuts through the bone.
  const CLEAR = 0.042, short = (v: number) => (v + Math.hypot(v, 0.03)) / 2, half = part(0.2), aim = (v: V) => new Vector3(...v).applyQuaternion(half.clone().multiply(new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(back)))).toArray() as V
  const from = at(out.scapula, R.triTop), to = at(out.humerus, R.triArm), beside = add(from, mul(sub(to, from), len(sub(R.triSide, R.triTop)) / (len(sub(R.triSide, R.triTop)) + len(sub(R.triArm, R.triSide))))), way = unit(aim(sub(R.triSide, R.shoulder)))
  const past = add(beside, mul(way, short(CLEAR - dot(sub(beside, sh), way))))
  // Each piece turns the shortest way from how the skin there would be carried, so that it never rolls about itself.
  const restTurn = new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(back)), carried = (share: number, v: V) => new Vector3(...v).applyQuaternion(part(share).multiply(restTurn)).toArray() as V
  const sling = (share: number, a: V, b: V, ra: V, rb: V) => limb(a, b, ra, rb, follow(carried(share, X), unit(carried(share, sub(rb, ra))), unit(sub(b, a))))
  out.sling1 = sling(0.4, from, past, R.triTop, R.triSide); out.sling2 = sling(0.9, past, to, R.triSide, R.triArm)
  out.clavicle = limb(at(out.thorax, R.sc), at(out.scapula, R.ac), R.sc, R.ac, up, [0, 1, 0])

  // Legs. A bent knee is a hinge, which shows where the leg is turned; a straight leg faces the way the hips do.
  const hip = g('hip'), kn = g('knee'), an = g('ankle'), toe = g('toe'), hinge = cross(unit(sub(an, kn)), unit(sub(kn, hip))), share = (v: number) => Math.min(1, Math.max(0, v))
  // A slightly bent knee is trusted only while it points roughly the way the hips do; one bent past 50 to 75 degrees
  // also when the leg lies on its side, as when sitting with the knees dropped to one side.
  const bentLeg = Math.atan2(len(hinge), dot(unit(sub(an, kn)), unit(sub(kn, hip)))) / rad, sure = share((bentLeg - 12) / 25) * share((dot(unit(hinge), hips) - 0.2 + 0.4 * share((bentLeg - 50) / 25)) / 0.3)
  const axis = unit(add(mul(hips, 1 - sure), mul(unit(hinge), sure))), ahead_ = (a: V, b: V) => cross(axis, unit(sub(b, a)))
  out.thigh = limb(hip, kn, R.hip, R.knee, ahead_(hip, kn)); out.shin = limb(kn, an, R.knee, R.ankle, ahead_(kn, an)); out.foot = limb(an, toe, R.ankle, R.toe, ahead_(an, toe), [0, 1, 0])
  // The toes go on in line with the foot, or lie flat while the heel moves.
  const top = across(ahead_(an, toe), unit(sub(toe, an))), outward = cross(unit(sub(toe, an)), top), sky: V = [0, 1, 0]
  out.toes = out.foot
  if (toesFlat > 0) {
    const level = carry(frame(R.toe, sky, sub(R.toe, R.ankle)), frame(toe, sky, cross(sky, outward))), spin_ = (M: Matrix4) => new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(M))
    // The foot is drawn longer than the model's, flat toes are not: the lengthening fades with the bend, so that nothing jumps.
    const longer = new Matrix4().makeRotationFromQuaternion(spin_(out.foot).invert()).multiply(out.foot).setPosition(0, 0, 0)
    longer.elements.forEach((v, i) => { longer.elements[i] = v * (1 - toesFlat) + (i % 5 ? 0 : toesFlat) })
    out.toes = toesFlat >= 1 ? level : new Matrix4().compose(new Vector3(...toe), spin_(out.foot).slerp(spin_(level), toesFlat), new Vector3(1, 1, 1)).multiply(longer).multiply(new Matrix4().makeTranslation(-R.toe[0], -R.toe[1], -R.toe[2]))
  }
  // The kneecap glides round the end of the thigh bone, turning about 0.7 times as far as the shin.
  // It also sinks into the groove between the two knuckles of the bone: 12 mm by 80 degrees, measured on this body.
  const cap = slerp(unit(sub(kn, hip)), unit(sub(an, kn)), 0.7), capFront = cross(axis, cap), bentKnee = Math.atan2(len(hinge), dot(unit(sub(an, kn)), unit(sub(kn, hip)))) / rad
  out.kneecap = carry(frame(R.knee, sub(R.ankle, R.knee), X), frame(add(kn, mul(capFront, -0.012 * Math.min(1, bentKnee / 80))), cap, capFront))
  // The Achilles tendon runs straight from the back of the shin to the heel.
  const cord = at(out.shin, R.cordTop), heel = at(out.foot, R.heel); out.cord = limb(cord, heel, R.cordTop, R.heel, ahead_(cord, heel))
  // The rectus runs straight from the pubic bone to the edge of the ribs, and shortens as the trunk curls.
  const low_ = at(out.pelvis, R.pubis), edge = at(out.thorax, R.ribEdge); out.belly = limb(low_, edge, R.pubis, R.ribEdge, add(forward, cross(low, across(hips, low))))
  return body.segments.map(k => out[k])
}
