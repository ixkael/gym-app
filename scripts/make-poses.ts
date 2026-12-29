// Writes the numeric key poses in poses/ from body angles. Edit the angles here, then run `npm run make-poses`.
// Angles are in degrees. Axes: x forward, y up, z to the person's right when they stand facing x.
import { writeFileSync } from 'node:fs'
import { add, centreOfMass, cross, dot, len, mul, reach, sub, unit, type Joint, type Joints, type V } from '../src/motion/skeleton.ts'

// Lengths in metres for a person of about 1.78 m.
const L = { lumbar: 0.22, thorax: 0.29, head: 0.2, shoulder: 0.185, hip: 0.095, upperArm: 0.29, forearm: 0.26, palm: 0.09, thigh: 0.43, shin: 0.42, foot: 0.17 }
const rad = Math.PI / 180, S = ['L', 'R'] as const
/** Direction in the side plane: 0 is up, 90 is forward, 180 is down. */
const dir = (deg: number): V => [Math.sin(deg * rad), Math.cos(deg * rad), 0]
const round = (j: Joints) => Object.fromEntries(Object.entries(j).map(([k, v]) => [k, v.map(n => Math.round(n * 1e5) / 1e5)]))

interface Body {
  lumbar: V; thorax: V; head: V
  /** To the person's right, across the shoulders and the hips. */
  right?: V; hipRight?: V
  /** How far the shoulders are pushed towards the head (negative) or away from it, in degrees. */
  shrug?: number
  thigh: (s: 'L' | 'R') => V; shin: (s: 'L' | 'R') => V; foot: (s: 'L' | 'R') => V
}
/** Places everything except the arms, with the pelvis at `pelvis`. */
function body(pelvis: V, b: Body): Joints {
  const right: V = b.right ?? [0, 0, 1], hipRight = b.hipRight ?? right, up = unit(b.thorax)
  const j = { pelvis } as Joints
  j.waist = add(pelvis, mul(unit(b.lumbar), L.lumbar)); j.neck = add(j.waist, mul(up, L.thorax)); j.head = add(j.neck, mul(unit(b.head), L.head))
  for (const s of S) {
    const k = s === 'R' ? 1 : -1, a = (b.shrug ?? -12) * rad
    j[`shoulder${s}`] = add(j.neck, mul(add(mul(right, k * Math.cos(a)), mul(up, Math.sin(a))), L.shoulder))
    j[`hip${s}`] = add(pelvis, mul(hipRight, k * L.hip))
    j[`knee${s}`] = add(j[`hip${s}`], mul(unit(b.thigh(s)), L.thigh))
    j[`ankle${s}`] = add(j[`knee${s}`], mul(unit(b.shin(s)), L.shin))
    j[`toe${s}`] = add(j[`ankle${s}`], mul(unit(b.foot(s)), L.foot))
  }
  return j
}
/** Puts a hand at `hand`, with the palm pointing along `palm` and the elbow towards `elbow`. */
function arm(j: Joints, s: 'L' | 'R', hand: V, palm: V, elbow: V) {
  const wrist = sub(hand, mul(unit(palm), L.palm)), sh = j[`shoulder${s}`]
  const d = Math.hypot(...sub(wrist, sh))
  if (d > L.upperArm + L.forearm) throw new Error(`arm ${s} is ${((d - L.upperArm - L.forearm) * 100).toFixed(1)} cm too short`)
  j[`elbow${s}`] = add(sh, elbow)
  reach(j, [`shoulder${s}`, `elbow${s}`, `wrist${s}`], wrist, L.upperArm, L.forearm)
  j[`hand${s}`] = add(j[`wrist${s}`], mul(unit(palm), L.palm))
}
const move = (j: Joints, by: V) => { for (const k of Object.keys(j) as Joint[]) j[k] = add(j[k], by); return j }
const side = (s: 'L' | 'R') => (s === 'R' ? 1 : -1)
function save(name: string, file: { poses: { joints: Joints; [key: string]: unknown }[]; [key: string]: unknown }) {
  file.poses.forEach((p, i) => console.log(`${name} pose ${i + 1}: centre of mass x ${centreOfMass(p.joints)[0].toFixed(3)} y ${centreOfMass(p.joints)[1].toFixed(3)}`))
  writeFileSync(name === 'standing' ? 'src/motion/standing.json' : `poses/${name}.json`, JSON.stringify({ ...file, poses: file.poses.map(p => ({ ...p, joints: round(p.joints) })) }, null, 1).replace(/\[\s+(-?[\d.]+),\s+(-?[\d.]+),\s+(-?[\d.]+)\s+\]/g, '[$1, $2, $3]') + '\n')
}

// ---------- Ring dip ----------
{
  const HAND: V = [0, 0, 0.235] // the ring grips; heights are measured from here
  const dip = (neck: V, o: { lean: number; legs: number; elbow: V; shrug: number; head: number }) => {
    const straight = dir(180 + o.legs)
    const b: Body = { lumbar: dir(o.lean * 0.8), thorax: dir(o.lean), head: dir(o.head), shrug: o.shrug,
      thigh: () => straight, shin: () => dir(180 + o.legs + 6), foot: () => dir(180 + o.legs - 28) }
    const j = body([0, 0, 0], b); move(j, sub(neck, j.neck))
    for (const s of S) arm(j, s, [HAND[0], HAND[1], side(s) * HAND[2]], [0, -1, 0], [o.elbow[0], o.elbow[1], side(s) * o.elbow[2]])
    return j
  }
  const top = () => dip([0.015, 0.665, 0], { lean: 4, legs: -5, elbow: [-0.1, -1, 0.02], shrug: -9, head: 6 })
  const bottom = dip([0.155, 0.4, 0], { lean: 27, legs: 12, elbow: [-1, 0.05, 0.12], shrug: -4, head: 16 })
  const contacts = ['handL', 'handR']
  save('ring-dip', {
    views: ['side', 'front'], inset: 'rings-from-above', anchor: contacts, props: [{ kind: 'rings', strap: 1.0 }],
    poses: [
      { move: 0.8, hold: 1, contacts, turn_out: 45, joints: top() },
      { move: 2.5, hold: 0.5, contacts, turn_out: 0, joints: bottom },
      { move: 1.3, hold: 0.2, contacts, turn_out: 0, joints: top() },
    ],
  })
}

// ---------- 45 degree side bend: lying on the left side, seen from the front ----------
{
  // `tilt` turns a direction from straight up towards the person's left.
  const lean = (deg: number): V => [0, Math.cos(deg * rad), -Math.sin(deg * rad)]
  const rightOf = (deg: number): V => [0, Math.sin(deg * rad), Math.cos(deg * rad)]
  const pose = (lumbar: number, thorax: number, head: number) => {
    const legs = mul(lean(45), -1)
    // The right (upper) foot is a little in front of the left one.
    const leg = (s: 'L' | 'R'): V => add(legs, [s === 'R' ? 0.13 : -0.13, 0, 0])
    const j = body([0, 0.93, 0], { lumbar: lean(lumbar), thorax: lean(thorax), head: lean(head), right: rightOf(thorax), hipRight: rightOf(45), shrug: -10,
      thigh: leg, shin: leg, foot: () => [1, -0.25, 0.1] })
    const up = lean(thorax), right = rightOf(thorax)
    for (const s of S) {
      // Forearms crossed over the plate.
      const at = add(j.neck, add(mul(up, s === 'R' ? -0.15 : -0.25), add(mul(right, -side(s) * 0.06), [0.2, 0, 0])))
      arm(j, s, at, add(mul(right, -side(s)), mul(up, 0.25)), add(mul(up, -1), add(mul(right, side(s) * 0.3), [0.1, 0, 0])))
    }
    return j
  }
  const straight = pose(45, 45, 45), contacts = ['ankleL', 'ankleR', 'toeL', 'toeR', 'hipL']
  const foot = straight.ankleL, hip = straight.hipL, along = lean(45), under = mul(rightOf(45), -1)
  const at = (p: V, a: number, u: number, x = 0): V => add(p, add(mul(along, a), add(mul(under, u), [x, 0, 0])))
  const n3 = (v: V) => v.map(n => Math.round(n * 1000) / 1000) as V
  save('side-bend-45', {
    views: ['front'], drawn_side: 'left', anchor: ['ankleL', 'ankleR'], held: ['handL', 'handR'], one_side: { obliques: 'R', glutes: 'R' },
    props: [
      { kind: 'floor', from: -0.45, to: 0.45 }, { kind: 'plate' },
      { kind: 'beam', from: n3(at(foot, -0.12, 0.17, -0.12)), to: n3(at(hip, -0.02, 0.17, -0.12)), width: 0.05 },
      { kind: 'beam', from: n3(at(hip, -0.1, 0.17, -0.12)), to: n3([-0.12, 0.02, at(hip, -0.1, 0.17)[2]]), width: 0.05 },
      { kind: 'beam', from: [-0.12, 0.025, n3(at(hip, -0.1, 0.17))[2] - 0.22], to: [-0.12, 0.025, n3(at(foot, 0, 0))[2] + 0.2], width: 0.05 },
      { kind: 'beam', from: n3(at(hip, -0.17, 0.125, -0.05)), to: n3(at(hip, 0.06, 0.125, -0.05)), width: 0.09, soft: true },
      { kind: 'beam', from: n3(at(foot, -0.1, -0.24, -0.06)), to: n3(at(foot, -0.1, 0.17, -0.06)), width: 0.04 },
    ],
    // Down 3 s, pause 1 s, up 1 s: the tempo in exercises.yaml.
    poses: [
      { move: 1, hold: 0, contacts, joints: straight },
      { move: 3, hold: 1, contacts, joints: pose(62, 98, 112) },
    ],
  })
}

// ---------- Handstand, back to the wall. The person faces away from the wall, fingers towards it ----------
{
  const WALL = -0.36, HEEL = 0.075
  const palm: V = [-1, 0, 0]
  /** `line` is the lean of the body from vertical; each leg is given as [thigh, shin]. */
  const stand = (line: number, legs: Record<'L' | 'R', [number, number]>) => {
    // Upside down: the spine points down, and the person's right is on the other side.
    const j = body([0, 0, 0], { lumbar: dir(180 + line + 1), thorax: dir(180 + line - 1), head: dir(180 + line - 8), right: [0, 0, -1], shrug: 28,
      thigh: s => dir(legs[s][0]), shin: s => dir(legs[s][1]), foot: s => dir(legs[s][1] + 20) })
    for (const s of S) {
      // Straight arms in line with the body.
      const d = dir(180 + line + 1), sh = j[`shoulder${s}`]
      j[`elbow${s}`] = add(sh, mul(d, L.upperArm)); j[`wrist${s}`] = add(j[`elbow${s}`], mul(d, L.forearm)); j[`hand${s}`] = add(j[`wrist${s}`], mul(palm, L.palm))
    }
    return move(j, sub([0, 0.035, j.wristL[2]], j.wristL))
  }
  /** Bends a leg slightly so that its heel rests on the wall. */
  const heel = (j: Joints, s: 'L' | 'R') => {
    const old = j[`ankle${s}`], target: V = [WALL + HEEL, 0, old[2]], hip = j[`hip${s}`], reachable = L.thigh + L.shin - 0.004
    target[1] = hip[1] + Math.sqrt(reachable ** 2 - (target[0] - hip[0]) ** 2)
    j[`knee${s}`] = add(hip, [0.1, 0.4, 0])
    reach(j, [`hip${s}`, `knee${s}`, `ankle${s}`], target, L.thigh, L.shin)
    j[`toe${s}`] = add(j[`ankle${s}`], mul(dir(8), L.foot))
    return j
  }
  const hands = ['wristL', 'wristR', 'handL', 'handR'], wall = -8, split: [number, number] = [32, 32], up: [number, number] = [-3, -3]
  const resting: [number, number] = [wall, wall]
  save('handstand-practice.2', {
    views: ['side'], anchor: ['wristL', 'wristR'],
    props: [{ kind: 'floor', from: WALL, to: 0.75 }, { kind: 'wall', x: WALL, height: 2.2 }],
    poses: [
      { move: 1.6, hold: 1, contacts: [...hands, 'ankleL', 'ankleR'], joints: heel(heel(stand(wall, { L: resting, R: resting }), 'L'), 'R') },
      { move: 1.4, hold: 0.8, contacts: [...hands, 'ankleL'], joints: heel(stand(-6.5, { L: resting, R: split }), 'L') },
      { move: 1.4, hold: 2.5, contacts: hands, joints: stand(-4.2, { L: up, R: up }) },
      { move: 1.2, hold: 0.5, contacts: [...hands, 'ankleL'], joints: heel(stand(-6.5, { L: resting, R: [8, 8] }), 'L') },
    ],
  })

  /** Upside down on straight arms: `arms`, `trunk` lean from vertical; the legs are placed by `legs`. */
  const upside = (arms: number, trunk: number, head: number, legs: Pick<Body, 'thigh' | 'shin' | 'foot'>, shrug = 28) => {
    const j = body([0, 0, 0], { lumbar: dir(180 + trunk + 1), thorax: dir(180 + trunk - 1), head: dir(180 + head), right: [0, 0, -1], shrug, ...legs }), d = dir(180 + arms)
    for (const s of S) { j[`elbow${s}`] = add(j[`shoulder${s}`], mul(d, L.upperArm)); j[`wrist${s}`] = add(j[`elbow${s}`], mul(d, L.forearm)); j[`hand${s}`] = add(j[`wrist${s}`], mul(palm, L.palm)) }
    return move(j, sub([0, 0.035, j.wristL[2]], j.wristL))
  }
  // ---------- Stage 1, chest to the wall: the figure is turned round, so that the wall is again on the left ----------
  const about = (j: Joints) => { for (const k of Object.keys(j) as Joint[]) j[k] = [-j[k][0], j[k][1], -j[k][2]]; return j }
  /** The body leans on the wall as one line; `TIP` is how far the toes reach beyond the ball of the foot. */
  const TIP = 0.098, NEAR = 0.17, tip = (j: Joints) => j.toeL[0] + TIP * (j.toeL[0] - j.ankleL[0]) / L.foot
  const line = (arms: number, gap: number) => {
    const at = (b: number) => upside(arms, b, b - 6, { thigh: () => dir(b), shin: () => dir(b), foot: () => dir(b + 28) })
    let lo = -10, hi = 30; for (let n = 0; n < 50; n++) { const mid = (lo + hi) / 2; if (tip(at(mid)) > NEAR - gap) hi = mid; else lo = mid }
    return about(at((lo + hi) / 2))
  }
  const wallward = [...hands, 'toeL', 'toeR'], off = line(-9, 0.027)
  save('handstand-practice.1', {
    views: ['side'], seen_from: [0.15, 0.08, 1], anchor: ['wristL', 'wristR'], props: [{ kind: 'floor', from: -NEAR, to: 0.8 }, { kind: 'wall', x: -NEAR, height: 2.4 }],
    poses: [
      { move: 1.4, hold: 1.5, contacts: wallward, joints: line(-3, 0) },
      { move: 1.2, hold: 1.5, contacts: hands, joints: off },
      { move: 1.4, hold: 0.6, contacts: wallward, joints: line(-3, 0) },
    ],
  })

  // ---------- Stage 3, kicking up from a lunge into a free handstand ----------
  const BALL_ = 0.029, FRONT: V = [0.68, BALL_, 0], BACK: V = [1.04, BALL_, 0], heelUp = (lift: number, x: V, z: number): [V, V] => { const f = dir(270 - 19.3 - lift); return [sub([x[0], x[1], z], mul(f, L.foot)), f] }
  const lunge = () => {
    const j = upside(4, 66, 40, { thigh: () => [0, -1, 0], shin: () => [0, -1, 0], foot: () => [-1, 0, 0] }, 14)
    for (const [s, at, lift] of [['R', BACK, 45], ['L', FRONT, 26]] as const) { const [ankle, f] = heelUp(lift, at, j[`hip${s}`][2]); leg(j, s, ankle, f, [-0.6, -0.3, 0]) }
    return j
  }
  /** One leg up, the other on its way: each leg is given as [thigh, shin]. */
  const kick = (arms: number, trunk: number, R: [number, number], l: [number, number], shrug: number) => upside(arms, trunk, trunk - 14, { thigh: s => dir((s === 'R' ? R : l)[0]), shin: s => dir((s === 'R' ? R : l)[1]), foot: s => dir((s === 'R' ? R : l)[1] + 24) }, shrug)
  /** The back leg is up; the front foot still stands on its ball and carries the body until then. */
  const tiptoe = () => {
    const j = upside(2, 50, 34, { thigh: () => dir(42), shin: () => dir(40), foot: () => dir(62) }, 18), [ankle, f] = heelUp(48, FRONT, j.hipL[2])
    leg(j, 'L', ankle, f, [-0.6, -0.3, 0]); return j
  }
  const free = stand(-4.2, { L: up, R: up }), balls = [...hands, 'toeL', 'toeR']
  save('handstand-practice.3', {
    views: ['side'], anchor: ['wristL', 'wristR'], toes_flat: ['L', 'R'], props: [{ kind: 'floor', from: -0.45, to: 1.45 }],
    poses: [
      { move: 1.1, hold: 0.8, contacts: balls, joints: lunge() },
      { move: 1, hold: 0, through: true, says: 1, contacts: [...hands, 'toeL'], joints: tiptoe() },
      { move: 0.8, hold: 0, through: true, says: 1, contacts: hands, joints: kick(0, 24, [20, 19], [104, 82], 22) },
      { move: 1.2, hold: 3, says: 2, contacts: hands, joints: free },
      { move: 1.5, hold: 0, through: true, says: 3, contacts: hands, joints: kick(0, 24, [20, 19], [104, 82], 22) },
      { move: 0.8, hold: 0, through: true, says: 3, contacts: [...hands, 'toeL'], joints: tiptoe() },
    ],
  })
}

// ---------- Warm-up: rocking over flat palms ----------
{
  const KNEE: V = [-0.5, 0.06, 0], WRIST: V = [0, 0.035, 0.19]
  const rock = (thigh: number, spine: number) => {
    // Hips turn about the knees; the arms stay straight, so the trunk angle follows.
    const b = (deg: number) => {
      const t = dir(thigh)
      const j = body([0, 0, 0], { lumbar: dir(deg - 3), thorax: dir(deg + 3), head: dir(deg + 4), shrug: -4,
        thigh: () => mul(t, -1), shin: () => dir(269), foot: () => dir(266) })
      return move(j, sub(KNEE, [j.kneeL[0], j.kneeL[1], 0]))
    }
    const gap = (deg: number) => Math.hypot(...sub(b(deg).shoulderR, WRIST)) - (L.upperArm + L.forearm - 0.003)
    let lo = spine - 25, hi = spine + 25
    if (gap(lo) * gap(hi) > 0) throw new Error('no trunk angle keeps the arms straight')
    for (let n = 0; n < 50; n++) { const mid = (lo + hi) / 2; if (gap(lo) * gap(mid) <= 0) hi = mid; else lo = mid }
    const j = b((lo + hi) / 2)
    for (const s of S) arm(j, s, [WRIST[0] + L.palm, WRIST[1], side(s) * WRIST[2]], [1, 0, 0], [-1, -1, side(s) * 0.3])
    return j
  }
  const contacts = ['wristL', 'wristR', 'handL', 'handR', 'kneeL', 'kneeR', 'ankleL', 'ankleR', 'toeL', 'toeR']
  save('warmup-palm-rock', {
    views: ['side'], anchor: ['kneeL', 'kneeR'], props: [{ kind: 'floor', from: -1.25, to: 0.5 }],
    poses: [
      { move: 1.8, hold: 0.3, contacts, joints: rock(-12, 88) },
      { move: 1.8, hold: 0.6, contacts, joints: rock(20, 92) },
    ],
  })
}

// ---------- Ring support, turning the rings out ----------
{
  const support = (neck: V) => {
    const legs = dir(171)
    const j = body([0, 0, 0], { lumbar: dir(6), thorax: dir(1), head: dir(4), shrug: -9, thigh: () => legs, shin: () => dir(170), foot: () => dir(146) })
    move(j, sub(neck, j.neck))
    for (const s of S) arm(j, s, [0, 0, side(s) * 0.235], [0, -1, 0], [-0.1, -1, side(s) * 0.02])
    return j
  }
  const contacts = ['handL', 'handR'], j = support([-0.005, 0.664, 0])
  save('ring-support-hold.2', {
    views: ['front', 'side'], inset: 'rings-from-above', anchor: contacts, props: [{ kind: 'rings', strap: 1.0 }],
    poses: [
      { move: 1.5, hold: 0.8, contacts, turn_out: 0, joints: j },
      { move: 1.5, hold: 3, contacts, turn_out: 45, joints: j },
    ],
  })
  // Stages 1 and 3. `lean` tilts the whole body, legs included; the centre of mass stays over the rings and the arms stay straight.
  const tilted = (lean: number, hollow: number) => balanced(x => {
    const legs = dir(180 + lean - hollow), j = body([0, 0, 0], { lumbar: dir(lean + 5), thorax: dir(lean), head: dir(lean * 0.4 + 4), shrug: -9, thigh: () => legs, shin: () => legs, foot: () => dir(180 + lean - hollow - 25) })
    const o = sub(j.shoulderR, j.neck), z = o[2] - 0.235, y = 0.09 + Math.sqrt(0.5485 ** 2 - x ** 2 - z ** 2)
    move(j, sub([x - o[0], y - o[1], 0], j.neck)); for (const s of S) arm(j, s, [0, 0, side(s) * 0.235], [0, -1, 0], [-0.1, -1, side(s) * 0.02])
    return j
  }, 0)
  save('ring-support-hold.1', {
    views: ['front', 'side'], anchor: contacts, props: [{ kind: 'rings', strap: 1.0 }],
    poses: [{ move: 1.8, hold: 0.2, contacts, turn_out: 0, joints: tilted(1, 9) }, { move: 1.8, hold: 0.2, contacts, turn_out: 0, joints: tilted(2.5, 12) }],
  })
  const upright = tilted(1, 9)
  save('ring-support-hold.3', {
    views: ['side', 'front'], inset: 'rings-from-above', anchor: contacts, props: [{ kind: 'rings', strap: 1.0 }],
    poses: [
      { move: 1.5, hold: 0.8, contacts, turn_out: 45, joints: upright }, { move: 1.8, hold: 3, contacts, turn_out: 45, joints: tilted(14, 5) },
      { move: 1.5, hold: 0.4, contacts, turn_out: 45, joints: upright },
    ],
  })
}

// ---------- L-sit on the rings ----------
{
  const HAND = 0.235
  /** The neck height keeps the arms nearly straight; the lean keeps the centre of mass over the rings. */
  const sit = (thigh: number, lean: number) => {
    const at = (x: number) => {
      const j = body([0, 0, 0], { lumbar: dir(lean - 4), thorax: dir(lean + 2), head: dir(lean * 0.4 + 4), shrug: -9, thigh: () => dir(thigh), shin: () => dir(thigh), foot: () => dir(thigh - 12) })
      const shoulder = sub(j.shoulderR, j.neck), z = shoulder[2] - HAND, y = 0.09 + Math.sqrt(0.5485 ** 2 - x ** 2 - z ** 2)
      return move(j, sub([x - shoulder[0], y - shoulder[1], 0], j.neck))
    }
    const place = (x: number) => { const j = at(x); for (const s of S) arm(j, s, [0, 0, side(s) * HAND], [0, -1, 0], [-0.1, -1, side(s) * 0.02]); return j }
    let lo = -0.3, hi = 0.3
    for (let n = 0; n < 50; n++) { const mid = (lo + hi) / 2; if (centreOfMass(place(mid))[0] > 0) hi = mid; else lo = mid }
    return place((lo + hi) / 2)
  }
  const contacts = ['handL', 'handR']
  save('l-sit-hold', {
    views: ['side'], anchor: contacts, props: [{ kind: 'rings', strap: 1.0 }],
    poses: [
      { move: 2, hold: 0.8, contacts, joints: sit(178, 3) },
      { move: 1.6, hold: 3, contacts, joints: sit(90, 14) },
    ],
  })
}

// ---------- Standing at a cable machine ----------
const FLOOR_ANKLE = 0.085
/** Stands with the ankles at the given x positions, `left` and `right`, the knees slightly soft. */
function stand(o: { hip: V; lean: number; feet: Record<'L' | 'R', [x: number, z: number]>; head?: number; toe?: number }): Joints {
  const j = body(o.hip, { lumbar: dir(o.lean), thorax: dir(o.lean), head: dir(o.head ?? o.lean + 3), shrug: -12, thigh: () => [0, -1, 0], shin: () => [0, -1, 0], foot: () => [1, -0.4, 0] })
  for (const s of S) {
    const ankle: V = [o.feet[s][0], FLOOR_ANKLE, side(s) * o.feet[s][1]], hip = j[`hip${s}`]
    if (Math.hypot(...sub(ankle, hip)) > L.thigh + L.shin) throw new Error(`leg ${s} is too short`)
    j[`knee${s}`] = add(hip, [0.3, -0.4, 0])
    reach(j, [`hip${s}`, `knee${s}`, `ankle${s}`], ankle, L.thigh, L.shin)
    j[`toe${s}`] = add(ankle, mul(unit([0.94, -0.33, side(s) * (o.toe ?? 0.12)]), L.foot))
  }
  return j
}
/** Puts an arm along two directions, given for the right side; the left is its mirror image. */
function armAlong(j: Joints, s: 'L' | 'R', upper: V, fore: V, palm: V = fore) {
  const m = (v: V): V => unit([v[0], v[1], side(s) * v[2]])
  j[`elbow${s}`] = add(j[`shoulder${s}`], mul(m(upper), L.upperArm)); j[`wrist${s}`] = add(j[`elbow${s}`], mul(m(fore), L.forearm)); j[`hand${s}`] = add(j[`wrist${s}`], mul(m(palm), L.palm))
}
const FEET = ['ankleL', 'ankleR', 'toeL', 'toeR'], ANKLES = ['ankleL', 'ankleR']
/** A direction at shoulder level: 0 straight ahead, 90 out to the right; `down` in degrees below level. */
const level = (deg: number, down = 0): V => [Math.cos(deg * rad) * Math.cos(down * rad), -Math.sin(down * rad), Math.sin(deg * rad) * Math.cos(down * rad)]
const column = (x: number, z: number, height: number) => ({ kind: 'beam', from: [x, 0.02, z], to: [x, height, z], width: 0.06 })

// ---------- One-arm cable punch, right arm, cable behind ----------
{
  const base = () => {
    const j = stand({ hip: [0, 0.9, 0], lean: 4, feet: { L: [0.24, 0.1], R: [-0.24, 0.1] } })
    armAlong(j, 'L', [0.12, -1, 0.12], [0.55, -0.85, 0.02])
    return j
  }
  const start = base(), sh = start.shoulderR
  arm(start, 'R', add(sh, [0.19, -0.1, 0.06]), [1, 0.1, 0], [-0.7, -0.7, 0.25])
  const straight = base(); armAlong(straight, 'R', [1, -0.05, 0.02], [1, 0.02, -0.03])
  // The shoulder blade slides about 7 cm forward; the arm stays straight.
  const far = base(), o = sub(far.shoulderR, far.neck), a = 24 * rad
  far.shoulderR = add(far.neck, [o[0] * Math.cos(a) + o[2] * Math.sin(a), o[1], o[2] * Math.cos(a) - o[0] * Math.sin(a)])
  armAlong(far, 'R', [1, -0.05, 0.02], [1, 0.02, -0.03])
  save('cable-punch', {
    views: ['side'], drawn_side: 'right', square_chest: true, one_side: { serratus: 'R' }, guided: ['handR'], anchor: ANKLES,
    props: [{ kind: 'floor', from: -1.05, to: 0.75 }, column(-0.95, 0.28, 1.75), { kind: 'cable', from: [-0.9, 1.27, 0.28], to: 'R', grip: 'handle' }],
    poses: [
      { move: 2, hold: 0.4, contacts: FEET, joints: start },
      { move: 0.9, hold: 0.1, contacts: FEET, joints: straight },
      { move: 0.6, hold: 1, contacts: FEET, joints: far },
    ],
  })
}

// ---------- Lateral raise with cuffs: two low pulleys, the cables cross in front ----------
{
  const pose = (upper: V, fore: V) => {
    const j = stand({ hip: [0, 0.925, 0], lean: 1, feet: { L: [0, 0.13], R: [0, 0.13] } })
    for (const s of S) armAlong(j, s, upper, fore)
    return j
  }
  save('cuff-lateral-raise', {
    views: ['front'], look_down: 18, anchor: ANKLES,
    props: [{ kind: 'floor', from: -0.4, to: 0.6 }, column(0.24, -0.95, 1.7), column(0.24, 0.95, 1.7),
      { kind: 'cable', from: [0.24, 0.2, -0.9], to: 'R', grip: 'cuff' }, { kind: 'cable', from: [0.24, 0.2, 0.9], to: 'L', grip: 'cuff' }],
    // Up 1 s, top 1 s, down 2 s: the tempo in exercises.yaml.
    poses: [
      { move: 2, hold: 0, contacts: FEET, joints: pose([0.06, -1, 0.14], [0.14, -1, 0.1]) },
      { move: 1, hold: 1, contacts: FEET, joints: pose(level(68, 3), level(60, 3)) },
    ],
  })
}

// ---------- Rear-delt flye with cuffs: pulleys in front at shoulder height, cables crossed ----------
{
  const pose = (upper: V, fore: V) => {
    const j = stand({ hip: [0, 0.925, 0], lean: 2, feet: { L: [0, 0.13], R: [0, 0.13] } })
    for (const s of S) armAlong(j, s, upper, fore)
    return j
  }
  save('rear-delt-cable-flye', {
    views: ['back'], level_arms: true, anchor: ANKLES,
    props: [{ kind: 'floor', from: -0.4, to: 0.9 }, column(0.75, -0.95, 1.7), column(0.75, 0.95, 1.7),
      { kind: 'cable', from: [0.75, 1.42, -0.9], to: 'R', grip: 'cuff' }, { kind: 'cable', from: [0.75, 1.42, 0.9], to: 'L', grip: 'cuff' }],
    poses: [
      { move: 2, hold: 0, contacts: FEET, joints: pose(level(2, 3), level(-6, 3)) },
      { move: 1, hold: 1, contacts: FEET, joints: pose(level(92, 3), level(84, 3)) },
    ],
  })
}

// ---------- Pushdown: the same movement with a bar and with a rope ----------
for (const [name, grip, half] of [['cable-pushdown', 'bar', 0.17], ['rope-pushdown', 'rope', 0.13]] as const) {
  const pose = (elbow: number, spread: number) => {
    const j = stand({ hip: [-0.06, 0.915, 0], lean: 9, feet: { L: [-0.02, 0.12], R: [-0.02, 0.12] }, head: 6 })
    for (const s of S) {
      // The upper arm hangs still; only the forearm turns at the elbow.
      const upper = dir(178), sh = j[`shoulder${s}`], e = add(sh, mul(upper, L.upperArm)), z = side(s) * spread
      const dz = z - e[2], flat = Math.sqrt((L.forearm + L.palm) ** 2 - dz ** 2), d = dir(elbow)
      const fore = unit([d[0] * flat, d[1] * flat, dz])
      j[`elbow${s}`] = e; j[`wrist${s}`] = add(e, mul(fore, L.forearm)); j[`hand${s}`] = add(j[`wrist${s}`], mul(fore, L.palm))
    }
    return j
  }
  save(name, {
    views: ['side'], anchor: ANKLES,
    props: [{ kind: 'floor', from: -0.5, to: 0.75 }, column(0.62, 0, 2.05), { kind: 'beam', from: [0.62, 2.05, 0], to: [0.4, 2.05, 0], width: 0.06 },
      { kind: 'cable', from: [0.4, 1.98, 0], to: 'both', grip }],
    // Down 1 s, bottom 1 s, up 2 s: the tempo in exercises.yaml.
    poses: [
      { move: 2, hold: 0, contacts: FEET, joints: pose(75, grip === 'rope' ? 0.05 : half) },
      { move: 1, hold: 1, contacts: FEET, joints: pose(170, half) },
    ],
  })
}

// ---------- Pec deck, seated, with handles ----------
{
  const HIP: V = [0, 0.56, 0]
  const pose = (upper: V, fore: V) => {
    const j = body(HIP, { lumbar: dir(-3), thorax: dir(-3), head: dir(3), shrug: -12, thigh: s => [1, -0.03, side(s) * 0.2], shin: s => [0.04, -1, side(s) * 0.05], foot: s => [1, -0.36, side(s) * 0.15] })
    for (const s of S) armAlong(j, s, upper, fore)
    return j
  }
  const open = pose(level(92, 9), level(78, 5)), closed = pose(level(-4, 9), level(-19, 5))
  const pivot = (s: 'L' | 'R') => [open[`shoulder${s}`][0], 1.52, open[`shoulder${s}`][2]].map(v => Math.round(v * 1000) / 1000)
  save('pec-deck', {
    views: ['front'], look_down: 16, level_arms: true, anchor: ['pelvis'],
    props: [
      { kind: 'floor', from: -0.4, to: 0.6 },
      { kind: 'beam', from: [-0.24, 0.02, 0], to: [-0.24, 1.52, 0], width: 0.09 },
      { kind: 'beam', from: [-0.2, 1.52, -0.24], to: [-0.2, 1.52, 0.24], width: 0.07 },
      { kind: 'beam', from: [-0.17, 0.62, 0], to: [-0.17, 1.12, 0], width: 0.3, soft: true },
      { kind: 'beam', from: [0.1, 0.03, 0], to: [0.1, 0.42, 0], width: 0.08 },
      { kind: 'beam', from: [0.08, 0.42, -0.13], to: [0.08, 0.42, 0.13], width: 0.09, soft: true },
      { kind: 'lever', pivot: pivot('L'), to: 'L' }, { kind: 'lever', pivot: pivot('R'), to: 'R' },
    ],
    // Open 2 s, close 1 s, squeeze 1 s: the tempo in exercises.yaml.
    poses: [
      { move: 2, hold: 0, contacts: ['pelvis', ...FEET], joints: open },
      { move: 1, hold: 1, contacts: ['pelvis', ...FEET], joints: closed },
    ],
  })
}

// ---------- Dead bug: on the back, head to the left of the picture ----------
{
  const pose = (reaching: 'L' | 'R' | null) => {
    const legOut = reaching === 'R' ? 'L' : reaching === 'L' ? 'R' : null
    const j = body([0, 0.115, 0], { lumbar: [-1, -0.02, 0], thorax: [-1, 0.02, 0], head: [-1, 0.1, 0], shrug: -10,
      thigh: s => s === legOut ? [1, 0.03, side(s) * 0.03] : [0, 1, 0], shin: s => s === legOut ? [1, 0.02, 0] : [1, 0, 0], foot: s => s === legOut ? [0.55, 0.85, 0] : [0.45, 0.9, 0] })
    for (const s of S) { const d: V = s === reaching ? [-1, 0.06, 0.06] : [0, 1, 0]; armAlong(j, s, d, d) }
    return j
  }
  const contacts = ['pelvis', 'waist', 'neck']
  save('dead-bug', {
    views: ['side'], anchor: ['pelvis'], props: [{ kind: 'floor', from: -1.25, to: 1.15 }],
    // Reach 3 s, hold 1 s, return 2 s: the tempo in exercises.yaml. Both sides are shown in turn.
    poses: [
      { move: 2, hold: 0.4, contacts, joints: pose(null) },
      { move: 3, hold: 1, contacts, joints: pose('R') },
      { move: 2, hold: 0.4, contacts, joints: pose(null) },
      { move: 3, hold: 1, contacts, says: 1, joints: pose('L') },
    ],
  })
}

// ---------- Close-up of the right hand: opening the fingers against a band ----------
{
  type Name = 'thumb' | 'index' | 'middle' | 'ring' | 'little'
  // Knuckle position and the three bone lengths; x towards the fingers, y out of the back of the hand, z to the little finger.
  const F: Record<Name, { at: V; bones: [number, number, number] }> = {
    thumb: { at: [0.026, -0.008, -0.028], bones: [0.046, 0.034, 0.028] }, index: { at: [0.09, 0, -0.03], bones: [0.044, 0.026, 0.021] },
    middle: { at: [0.094, 0.002, -0.009], bones: [0.049, 0.03, 0.022] }, ring: { at: [0.089, 0, 0.012], bones: [0.045, 0.028, 0.022] }, little: { at: [0.08, -0.003, 0.031], bones: [0.036, 0.021, 0.02] },
  }
  /** `out`: degrees towards the little finger; `bend`: at the knuckle; `curl`: at the middle joint (two thirds of it at the last). */
  const finger = (k: Name, [out, bend, curl]: number[]) => {
    const p: V[] = [F[k].at], angles = [bend, bend + curl, bend + curl * 5 / 3]
    F[k].bones.forEach((b, i) => { const a = angles[i] * rad; p.push(add(p[i], mul([Math.cos(a) * Math.cos(out * rad), -Math.sin(a), Math.cos(a) * Math.sin(out * rad)], b))) })
    return p
  }
  /** Finds the joint angles that bring the fingertip to `tip`. */
  const reachTip = (k: Name, tip: V, from: number[]) => {
    let best = from, err = Math.hypot(...sub(finger(k, best)[3], tip))
    for (let step = 16; step > 0.02; step *= 0.6) for (let again = 0; again < 30; again++) {
      let better = false
      for (let i = 0; i < 3; i++) for (const d of [-step, step]) {
        const t = [...best]; t[i] += d
        if (t[2] < 4 || t[2] > 100 || t[1] < -5 || t[1] > 85) continue
        const e = Math.hypot(...sub(finger(k, t)[3], tip)); if (e < err) { best = t; err = e; better = true }
      }
      if (!better) break
    }
    if (err > 0.002) throw new Error(`${k} misses the other fingertips by ${(err * 1000).toFixed(1)} mm`)
    return finger(k, best)
  }
  const T: V = [0.128, -0.055, -0.008]
  const closed = {
    thumb: reachTip('thumb', add(T, [-0.012, 0, -0.006]), [10, 40, 10]), index: reachTip('index', add(T, [0.004, 0.002, -0.013]), [5, 40, 50]),
    middle: reachTip('middle', add(T, [0.011, 0.002, -0.001]), [0, 40, 50]), ring: reachTip('ring', add(T, [0.005, 0.001, 0.011]), [-5, 40, 50]), little: reachTip('little', add(T, [-0.007, 0.001, 0.013]), [-10, 40, 40]),
  }
  const open = { thumb: finger('thumb', [-52, 14, 6]), index: finger('index', [-17, 4, 10]), middle: finger('middle', [-2, 2, 10]), ring: finger('ring', [12, 4, 10]), little: finger('little', [30, 6, 10]) }
  const tidy = (h: Record<Name, V[]>) => Object.fromEntries(Object.entries(h).map(([k, p]) => [k, p.map(v => v.map(n => Math.round(n * 1e5) / 1e5))]))
  // Open 0.5 s, hold 0.5 s, close 3 s: the tempo in exercises.yaml.
  writeFileSync('poses/finger-extensor-band.json', JSON.stringify({ views: ['hand-close-up'], hand: 'right', poses: [{ move: 3, hold: 0.3, fingers: tidy(closed) }, { move: 0.5, hold: 0.5, fingers: tidy(open) }] }, null, 1).replace(/\[\s+(-?[\d.]+),\s+(-?[\d.]+),\s+(-?[\d.]+)\s+\]/g, '[$1, $2, $3]') + '\n')
}

// ---------- Thursday, the pull day ----------
/** The same direction for both hands, given for the right. */
const pair = (v: V) => ({ R: v, L: [v[0], v[1], -v[2]] as V })
/** Finds the x at which the centre of mass is at `under`; `at(x)` places the figure. */
function balanced(at: (x: number) => Joints, under: number) {
  let lo = -0.4, hi = 0.4
  for (let n = 0; n < 50; n++) { const mid = (lo + hi) / 2; let x = mid // where the arms do not reach, move back towards the hands
    try { x = centreOfMass(at(mid))[0] - under } catch { /* too far */ }
    if (x > 0) hi = mid; else lo = mid }
  return at((lo + hi) / 2)
}
/** Turns the shoulders about the neck: forward (positive) as when reaching, or back as when squeezing; in degrees. */
function reachForward(j: Joints, deg: number) {
  const up = unit(sub(j.neck, j.waist))
  for (const s of S) {
    const o = sub(j[`shoulder${s}`], j.neck), a = side(s) * deg * rad, along = up[0] * o[0] + up[1] * o[1] + up[2] * o[2]
    const c: V = [up[1] * o[2] - up[2] * o[1], up[2] * o[0] - up[0] * o[2], up[0] * o[1] - up[1] * o[0]]
    j[`shoulder${s}`] = add(j.neck, add(add(mul(o, Math.cos(a)), mul(c, Math.sin(a))), mul(up, along * (1 - Math.cos(a)))))
  }
  return j
}

// ---------- Pull-up with a weight on a belt ----------
{
  const HAND: V = [0, 2.25, 0.3], BAR = 0.032 // the bar lies in the palms, in front of the middle of the hand
  const hang = (neck: number, o: { lean: number; thigh: number; shin: number; shrug: number; elbow: V; head: number; behind: number }) => balanced(x => {
    const j = body([0, 0, 0], { lumbar: dir(o.lean * 0.6), thorax: dir(o.lean), head: dir(o.head), shrug: o.shrug, thigh: () => dir(o.thigh), shin: () => dir(o.shin), foot: () => dir(o.shin - 35) })
    move(j, sub([x, neck, 0], j.neck))
    for (const s of S) arm(j, s, [HAND[0], HAND[1], side(s) * HAND[2]], [0, 1, 0], [o.elbow[0], o.elbow[1], side(s) * o.elbow[2]])
    return j
  }, BAR - o.behind)
  const contacts = ['handL', 'handR'], palms = pair([1, 0, 0])
  save('weighted-pull-up', {
    views: ['side', 'front'], anchor: contacts, props: [{ kind: 'bar', from: [BAR, HAND[1], -0.6], to: [BAR, HAND[1], 0.6] }, { kind: 'belt' }],
    poses: [
      { move: 2, hold: 0.7, contacts, palms, joints: hang(1.561, { lean: 0, thigh: 184, shin: 205, shrug: 22, elbow: [0.1, 0.3, 1], head: 4, behind: 0 }) },
      { move: 1.1, hold: 0.4, contacts, palms, joints: hang(2.165, { lean: -22, thigh: 170, shin: 200, shrug: -12, elbow: [0.2, -1, 0.35], head: -2, behind: 0.06 }) },
    ],
  })
}

// ---------- Ring muscle-up transition with a band ----------
{
  const HAND = 0.24
  const at = (neck: number, o: { lean: number; thigh: number; shin: number; shrug: number; head: number; elbow: V; hand: V }) => balanced(x => {
    const j = body([0, 0, 0], { lumbar: dir(o.lean * 0.6), thorax: dir(o.lean), head: dir(o.head), shrug: o.shrug, thigh: () => dir(o.thigh), shin: () => dir(o.shin), foot: () => dir(o.shin - 35) })
    move(j, sub([x, neck, 0], j.neck))
    // The wrists stay on the rings, and the hands turn over them.
    for (const s of S) { const d = unit([o.hand[0], o.hand[1], side(s) * o.hand[2]]); arm(j, s, add([0, 0, side(s) * HAND], mul(d, L.palm)), d, [o.elbow[0], o.elbow[1], side(s) * o.elbow[2]]) }
    return j
  }, 0)
  const contacts = ['wristL', 'wristR']
  const hang = at(-0.6, { lean: -6, thigh: 135, shin: 200, shrug: 20, head: 2, elbow: [0.3, 0.2, 1], hand: [0.35, 0.25, -0.9] })
  const half = at(-0.3, { lean: -20, thigh: 125, shin: 195, shrug: 2, head: -8, elbow: [0.5, -0.5, 0.9], hand: [0.7, 0.1, -0.7] })
  const chest = at(0.17, { lean: -28, thigh: 125, shin: 195, shrug: -12, head: -8, elbow: [-0.7, -0.8, 0.4], hand: [0.75, -0.2, -0.65] })
  const dip = at(0.27, { lean: 30, thigh: 150, shin: 215, shrug: -4, head: 22, elbow: [-1, 0.05, 0.15], hand: [0.45, -0.85, -0.2] })
  const P = { hang: pair([0, -1, -0.25]), half: pair([0, -1, -0.1]), chest: pair([-0.1, -1, -0.35]), dip: pair([-0.15, -0.45, -0.9]) }
  save('muscle-up-transition.2', {
    views: ['side'], anchor: contacts, false_grip: true, props: [{ kind: 'rings', strap: 1.0 }, { kind: 'band' }],
    poses: [
      { move: 0.9, hold: 0.8, contacts, palms: P.hang, joints: hang },
      { move: 0.8, hold: 0, through: true, says: 1, contacts, palms: P.half, joints: half },
      { move: 0.7, hold: 0.4, says: 1, contacts, palms: P.chest, joints: chest },
      { move: 1.3, hold: 0.8, says: 2, contacts, palms: P.dip, joints: dip },
      { move: 1.8, hold: 0, through: true, says: 3, contacts, palms: P.chest, joints: chest },
      { move: 0.9, hold: 0, through: true, says: 3, contacts, palms: P.half, joints: half },
    ],
  })
  // Stage 3: the same without the band, ending in a straight-arm support.
  const top = at(0.5745, { lean: 4, thigh: 172, shin: 176, shrug: -9, head: 6, elbow: [-0.3, -1, 0.1], hand: [0.35, -0.95, -0.1] }), topPalms = pair([-0.1, -0.1, -1])
  save('muscle-up-transition.3', {
    views: ['side'], anchor: contacts, false_grip: true, props: [{ kind: 'rings', strap: 1.0 }],
    poses: [
      { move: 0.9, hold: 0.8, contacts, palms: P.hang, joints: hang },
      { move: 0.8, hold: 0, through: true, says: 1, contacts, palms: P.half, joints: half },
      { move: 0.7, hold: 0.2, says: 1, contacts, palms: P.chest, joints: chest },
      { move: 1.2, hold: 0.3, says: 2, contacts, palms: P.dip, joints: dip },
      { move: 1.2, hold: 1, says: 3, contacts, palms: topPalms, joints: top },
      { move: 1.3, hold: 0, through: true, says: 4, contacts, palms: P.dip, joints: dip },
      { move: 1.4, hold: 0, through: true, says: 4, contacts, palms: P.chest, joints: chest },
      { move: 0.9, hold: 0, through: true, says: 4, contacts, palms: P.half, joints: half },
    ],
  })
}

// ---------- Chest-supported row, seated at a machine ----------
{
  const HIP: V = [0, 0.52, 0], LEAN = 8, Z = 0.33
  const pose = (hand: V, shoulders: number, elbow: V) => {
    const j = body(HIP, { lumbar: dir(LEAN), thorax: dir(LEAN), head: dir(LEAN - 2), shrug: -12, thigh: s => [1, -0.03, side(s) * 0.42], shin: s => [0.04, -1, 0], foot: s => [1, -0.36, side(s) * 0.15] })
    reachForward(j, shoulders)
    for (const s of S) arm(j, s, [hand[0], hand[1], side(s) * hand[2]], [1, 0, 0], [elbow[0], elbow[1], side(s) * elbow[2]])
    return j
  }
  const long = pose([0.725, 0.95, Z], 14, [0, -1, 0.5]), back = pose([0.2, 0.95, Z], -10, [-1, -0.55, 0.9]), x = 0.48
  const contacts = ['pelvis', ...FEET], palms = pair([0, -0.6, -0.8])
  save('chest-supported-row', {
    views: ['side'], anchor: ['pelvis'], guided: ['handL', 'handR'],
    props: [
      { kind: 'floor', from: -0.45, to: 1.05 }, { kind: 'cushion', at: [-0.02, 0.385, 0], size: [0.34, 0.07, 0.3], tilt: 0 }, { kind: 'beam', from: [-0.02, 0.02, 0], to: [-0.02, 0.35, 0], width: 0.07 },
      { kind: 'cushion', at: [0.235, 0.86, 0], size: [0.07, 0.32, 0.24], tilt: LEAN }, { kind: 'beam', from: [0.28, 0.84, 0], to: [0.85, 0.84, 0], width: 0.05 }, column(0.85, 0, 1.72),
      { kind: 'beam', from: [0.85, 1.7, 0], to: [x, 1.7, 0], width: 0.06 }, { kind: 'beam', from: [x, 1.7, -Z], to: [x, 1.7, Z], width: 0.06 },
      { kind: 'arm', pivot: [x, 1.7, -Z], to: 'L' }, { kind: 'arm', pivot: [x, 1.7, Z], to: 'R' }, { kind: 'straps' },
    ],
    poses: [
      { move: 2, hold: 0.4, contacts, palms, joints: long },
      { move: 1, hold: 1, contacts, palms, joints: back },
    ],
  })
}

// ---------- Cross-body hammer curl, right arm ----------
{
  const pose = (upper: V, hand: V | null, d: V) => {
    const j = stand({ hip: [0, 0.925, 0], lean: 1, feet: { L: [0, 0.12], R: [0, 0.12] } })
    armAlong(j, 'L', [0.02, -1, 0.14], [0.14, -1, 0.06]); armAlong(j, 'R', upper, d)
    if (hand) arm(j, 'R', hand, d, mul(unit(upper), 0.29))
    return j
  }
  save('cross-body-hammer-curl', {
    views: ['front'], look_down: 12, drawn_side: 'right', one_side: { 'biceps-brachialis': 'R', 'forearms-grip': 'R' }, anchor: ANKLES,
    props: [{ kind: 'floor', from: -0.4, to: 0.6 }, { kind: 'dumbbell', to: 'R' }],
    poses: [
      { move: 2, hold: 0.3, contacts: FEET, palms: { R: [0, 0, -1], L: [0, 0, 1] }, joints: pose([0.03, -1, 0.16], null, [0.1, -1, 0.08]) },
      { move: 1, hold: 0.5, contacts: FEET, palms: { R: [-0.9, 0.2, -0.4], L: [0, 0, 1] }, joints: pose([0.3, -1, 0.1], [0.22, 1.32, -0.1], [0.1, 0.6, -0.75]) },
    ],
  })
}

// ---------- One-arm cable pulldown, right arm, kneeling on the right knee ----------
{
  const PULLEY: V = [0.85, 2.15, 0.21]
  const pose = (shoulder: number, upper: V, fore: V) => {
    const j = body([0, 0.49, 0], { lumbar: dir(3), thorax: dir(3), head: dir(2), shrug: -12, thigh: s => s === 'R' ? [0, -1, 0] : [1, 0, -0.06], shin: s => s === 'R' ? dir(269) : [0, -1, 0], foot: s => s === 'R' ? dir(266) : [1, -0.3, -0.1] })
    // Only this shoulder blade rises at the top.
    const up = unit(sub(j.neck, j.waist)); j.shoulderR = add(j.neck, mul(add(mul([0, 0, 1], Math.cos(shoulder * rad)), mul(up, Math.sin(shoulder * rad))), L.shoulder))
    arm(j, 'L', [0.3, 0.6, -0.15], [1, -0.12, 0.1], [-0.5, -0.8, -0.6]); armAlong(j, 'R', upper, fore)
    return j
  }
  const long = pose(22, [0.52, 0.85, 0.05], [0.58, 0.81, 0]), contacts = ['kneeR', 'ankleR', 'toeR', 'ankleL', 'toeL', 'pelvis']
  save('one-arm-cable-pulldown', {
    views: ['side'], drawn_side: 'right', one_side: { lats: 'R', 'biceps-brachialis': 'R' }, guided: ['handR'], anchor: ['pelvis'],
    props: [{ kind: 'floor', from: -0.65, to: 1.18 }, column(1.08, PULLEY[2], 2.24), { kind: 'beam', from: [1.08, 2.21, PULLEY[2]], to: [0.85, 2.21, PULLEY[2]], width: 0.05 }, { kind: 'cable', from: PULLEY, to: 'R', grip: 'handle' }],
    poses: [
      { move: 2, hold: 0.6, contacts, palms: { R: [0.8, -0.3, -0.5], L: [0, -1, 0] }, joints: long },
      { move: 1.2, hold: 0.6, contacts, palms: { R: [0, 0, -1], L: [0, -1, 0] }, joints: pose(-14, [-0.22, -0.97, 0.1], [0.8, 0.6, 0.03]) },
    ],
  })
}

// ---------- Wrist curl and reverse wrist curl, kneeling at a bench ----------
{
  const TOP = 0.45, WIDE = 0.17
  const j0 = body([0, 0, 0], { lumbar: dir(46), thorax: dir(54), head: dir(66), shrug: -8, thigh: s => mul(dir(-28), -1), shin: () => dir(269), foot: () => dir(266) })
  move(j0, sub([0, 0.06, 0], [j0.kneeL[0], j0.kneeL[1], 0]))
  const sh = j0.shoulderR, drop = sh[1] - (TOP + 0.042), ex = sh[0] + Math.sqrt(L.upperArm ** 2 - drop ** 2 - (sh[2] - WIDE) ** 2)
  /** `bend`: the slope of the hand, in degrees above level. */
  const pose = (bend: number) => {
    const j = structuredClone(j0), d: V = [Math.cos(bend * rad), Math.sin(bend * rad), 0]
    for (const s of S) { const z = side(s) * WIDE; j[`elbow${s}`] = [ex, TOP + 0.042, z]; j[`wrist${s}`] = [ex + L.forearm, TOP + 0.042, z]; j[`hand${s}`] = add(j[`wrist${s}`], mul(d, L.palm)) }
    return j
  }
  /** Palm up (1) or down (-1), always turned a little inwards, so that the forearm rolls the way it can. */
  const palms = (bend: number, up: 1 | -1) => pair([-Math.sin(bend * rad) * up, Math.cos(bend * rad) * up, -0.15])
  const contacts = ['kneeL', 'kneeR', 'elbowL', 'elbowR', 'wristL', 'wristR', 'ankleL', 'ankleR'], far = ex + L.forearm - 0.035
  const key = (move: number, hold: number, says: number, bend: number, up: 1 | -1) => ({ move, hold, says, contacts, palms: palms(bend, up), joints: pose(bend) })
  // The forearm rolls with the hand level, so that the dumbbells clear the bench.
  const roll = (says: number) => ({ move: 0.9, hold: 0, through: true, says, contacts, palms: pair([0, 0, -1]), joints: pose(5) })
  // With a band: tied to the foot of the bench, below the hands.
  const LOW = (s: 'L' | 'R') => ({ kind: 'cable', from: [Number((far + 0.09).toFixed(4)), 0.04, side(s) * WIDE], to: s, grip: 'handle', elastic: true })
  for (const [name, held] of [['wrist-curl-pair', S.map(s => ({ kind: 'dumbbell', to: s }))], ['wrist-curl-pair.substitute', S.map(LOW)]] as const) save(name, {
    views: ['side'], anchor: ['kneeL', 'kneeR'],
    props: [{ kind: 'floor', from: -0.6, to: 0.9 }, { kind: 'cushion', at: [far - 0.15, TOP - 0.04, 0], size: [0.3, 0.08, 1.1], tilt: 0 },
      ...[-0.42, 0.42].map(z => ({ kind: 'beam', from: [far - 0.15, 0.02, z], to: [far - 0.15, TOP - 0.08, z], width: 0.05 })), ...held],
    // Up 1 s, down 3 s: the 3-4 s of the programme.
    poses: [key(0.9, 0.4, 0, -50, 1), key(1, 0.4, 1, 50, 1), key(3, 0.4, 0, -50, 1), roll(2), key(0.9, 0.4, 2, -55, -1), key(1, 0.4, 3, 42, -1), key(3, 0.4, 2, -55, -1), roll(0)],
  })
}

// ---------- Face pull with outward turn of the arms ----------
{
  const FACE = 1.6, PULLEY: V = [1.25, FACE, 0]
  const base = () => stand({ hip: [0, 0.925, 0], lean: -1, feet: { L: [0.02, 0.12], R: [0.02, 0.12] }, head: 1 })
  const place = (hand: V, d: V, elbow: V) => { const j = base(); for (const s of S) { const m = (v: V): V => [v[0], v[1], side(s) * v[2]]; arm(j, s, m(hand), m(d), m(elbow)) } return j }
  const long = reachForward(base(), 10); for (const s of S) arm(long, s, [0.62, FACE - 0.05, side(s) * 0.05], [1, 0.1, 0], [0.3, -0.5, side(s)])
  const face = place([0.17, FACE + 0.09, 0.26], [0.15, 0.55, -0.8], [-0.2, 0.15, 1])
  const turned = base(); for (const s of S) armAlong(turned, s, [-0.12, 0.12, 1], [-0.04, 0.93, -0.36])
  save('face-pull', {
    views: ['side', 'front'], anchor: ANKLES,
    props: [{ kind: 'floor', from: -0.45, to: 1.45 }, column(1.35, -0.5, 1.95), { kind: 'beam', from: [1.35, FACE, -0.5], to: [1.3, FACE, 0], width: 0.05 }, { kind: 'cable', from: PULLEY, to: 'both', grip: 'rope', rope: 0.42 }],
    poses: [
      { move: 2, hold: 0.4, contacts: FEET, palms: pair([0, -0.2, -1]), joints: long },
      { move: 1.1, hold: 0.3, contacts: FEET, palms: pair([0, -0.82, -0.57]), joints: face },
      { move: 0.9, hold: 0.8, contacts: FEET, palms: pair([0, -0.36, -0.93]), joints: turned },
    ],
  })
}

// ---------- Monday and Friday, the leg days ----------
/** The foot's direction when the sole is level; `heel` lifts the heel (negative: drops it), in degrees. */
const FLAT = 19.3, footAt = (heel = 0) => dir(90 + FLAT + heel)
/** A foot at right angles to a shin along dir(shin), pointing `down` degrees further away from it. */
const footOn = (shin: number, down = 0) => dir(shin - 90 + FLAT + down)
/** Height of the ball of the foot above the ground it stands on. */
const BALL = FLOOR_ANKLE - L.foot * Math.sin(FLAT * rad)
/** Puts an ankle at `ankle` by bending the leg, with the knee towards `knee`. */
function leg(j: Joints, s: 'L' | 'R', ankle: V, foot: V, knee: V) {
  const d = Math.hypot(...sub(ankle, j[`hip${s}`])); if (d > L.thigh + L.shin) throw new Error(`leg ${s} is ${((d - L.thigh - L.shin) * 100).toFixed(1)} cm too short`)
  j[`knee${s}`] = add(j[`hip${s}`], knee)
  reach(j, [`hip${s}`, `knee${s}`, `ankle${s}`], ankle, L.thigh, L.shin); j[`toe${s}`] = add(ankle, mul(unit(foot), L.foot))
}
/** Where the ankle is when the ball of the foot is at `ball`. */
const above = (ball: V, foot: V): V => sub(ball, mul(unit(foot), L.foot))
const straightDown = { thigh: (): V => [0, -1, 0], shin: (): V => [0, -1, 0], foot: (): V => [1, -0.35, 0] }
const r3 = (v: V) => v.map(n => Math.round(n * 1000) / 1000) as V
/** Two short handles, one beside each hip, for the hands on a machine. */
const handles = (x: number, y: number, z: number) => [-1, 1].map(k => ({ kind: 'bar', from: [r3([x - 0.07, 0, 0])[0], y, k * z], to: [r3([x + 0.07, 0, 0])[0], y, k * z] }))
/** Closes both hands on those handles, which lie in the palms, 3 cm inside the middle of the hands. */
const holdOn = (j: Joints, x: number, y: number, z: number) => { for (const s of S) arm(j, s, [x, y, side(s) * (z + 0.033)], [0.25, -1, 0], [-0.6, -0.5, side(s) * 0.7]); return j }
const INWARD = pair([0, 0, -1])

// ---------- Split squat, right foot in front on a step ----------
{
  const STEP = 0.08, FRONT: V = [0.36, STEP + FLOOR_ANKLE, 0.1], BACK: V = [-0.4, BALL, -0.1]
  const pose = (hip: V, heel: number, lean: number) => {
    const j = body(hip, { lumbar: dir(lean), thorax: dir(lean), head: dir(lean * 0.5), shrug: -13, ...straightDown }), foot = footAt(heel)
    leg(j, 'R', FRONT, footAt(), [0.4, 0.1, 0]); leg(j, 'L', above(BACK, foot), foot, [0.4, -0.4, 0])
    for (const s of S) armAlong(j, s, [0, -1, 0.16], [0.03, -1, 0.05])
    return j
  }
  const contacts = ['ankleR', 'toeR', 'toeL']
  save('split-squat', {
    views: ['side'], drawn_side: 'right', one_side: { quads: 'R', glutes: 'R', adductors: 'R' }, seen_from: [0.6, 0.15, 1], anchor: ['pelvis'], toes_flat: ['L'],
    props: [{ kind: 'floor', from: -0.75, to: 0.8 }, { kind: 'cushion', at: [0.42, STEP / 2, 0.1], size: [0.44, STEP, 0.36], hard: true }, { kind: 'dumbbell', to: 'L' }, { kind: 'dumbbell', to: 'R' }, { kind: 'straps' }],
    poses: [
      { move: 1.2, hold: 0.4, contacts, joints: pose([-0.04, 0.86, 0], 31, 4) },
      { move: 2.2, hold: 0.4, contacts, joints: pose([0.06, 0.525, 0], 78, 10) },
    ],
  })
}

// ---------- 45 degree back extension, hugging a plate ----------
{
  const HIP: V = [0, 0.92, 0], down = dir(225), front = dir(135)
  const pose = (lumbar: number, thorax: number, head: number) => {
    const j = body(HIP, { lumbar: dir(lumbar), thorax: dir(thorax), head: dir(head), shrug: -10, thigh: () => down, shin: () => down, foot: () => footOn(225) })
    const up = dir(thorax), forward = dir(thorax + 90)
    for (const s of S) {
      const at = add(j.neck, add(mul(up, s === 'R' ? -0.15 : -0.25), add([0, 0, -side(s) * 0.06], mul(forward, 0.2))))
      arm(j, s, at, add([0, 0, -side(s)], mul(up, 0.25)), add(mul(up, -1), add([0, 0, side(s) * 0.3], mul(forward, 0.1))))
    }
    return j
  }
  const straight = pose(45, 45, 45), at = (along: number, forward: number, z = 0): V => r3(add(HIP, add(mul(down, along), add(mul(front, forward), [0, 0, z]))))
  const contacts = ['pelvis', 'ankleL', 'ankleR', 'kneeL', 'kneeR']
  save('back-extension-45', {
    views: ['side'], anchor: ['pelvis'], held: ['handL', 'handR'],
    props: [
      { kind: 'floor', from: -1, to: 0.85 }, { kind: 'plate' },
      { kind: 'cushion', at: at(0.17, 0.14, 0.1), size: [0.08, 0.24, 0.17], tilt: 45 }, { kind: 'cushion', at: at(0.17, 0.14, -0.1), size: [0.08, 0.24, 0.17], tilt: 45 },
      { kind: 'beam', from: at(0.17, 0.2), to: at(0.95, 0.2), width: 0.06 }, { kind: 'beam', from: at(0.3, 0.2), to: [0.02, 0.03, 0], width: 0.06 }, { kind: 'beam', from: [-0.85, 0.03, 0], to: [0.3, 0.03, 0], width: 0.06 }, { kind: 'beam', from: at(0.95, 0.2), to: [-0.6, 0.03, 0], width: 0.06 },
      { kind: 'cushion', at: at(0.945, 0.07), size: [0.34, 0.025, 0.4], tilt: 45, hard: true },
      { kind: 'beam', from: at(0.76, -0.085, -0.2), to: at(0.76, -0.085, 0.2), width: 0.09, soft: true }, { kind: 'beam', from: at(0.76, -0.085), to: at(0.76, 0.2), width: 0.03 },
    ],
    poses: [
      { move: 1.3, hold: 0.6, contacts, joints: straight },
      { move: 2.2, hold: 0.4, contacts, joints: pose(122, 126, 122) },
    ],
  })
}

// ---------- Cable chop: the cable on the right, turning to the left ----------
{
  /** Degrees towards the cable. */
  const ahead = (deg: number): V => [Math.cos(deg * rad), 0, Math.sin(deg * rad)], rightOf = (deg: number): V => [-Math.sin(deg * rad), 0, Math.cos(deg * rad)]
  const pose = (chest: number, hips: number) => {
    const j = body([0, 0.915, 0], { lumbar: dir(0), thorax: dir(0), head: dir(2), right: rightOf(chest), hipRight: rightOf(hips), shrug: -12, ...straightDown })
    for (const s of S) {
      leg(j, s, [0, FLOOR_ANKLE, side(s) * 0.19], unit([0.94, -0.33, side(s) * 0.2]), [0.3, -0.4, side(s) * 0.05])
      const c = rightOf(chest), f = ahead(chest); arm(j, s, add(j.neck, add(add(mul(f, 0.525), mul(c, side(s) * 0.032)), [0, s === 'R' ? -0.23 : -0.32, 0])), add(f, mul(c, -side(s) * 0.12)), add(mul(c, side(s) * 0.4), [0, -1, 0]))
    }
    return { joints: j, palms: { R: r3(mul(rightOf(chest), -1)), L: r3(rightOf(chest)) } }
  }
  for (const [name, elastic] of [['cable-chop', {}], ['cable-chop.substitute', { from: [0.35, 0.98, 0.985], elastic: true }]] as const) save(name, {
    views: ['front'], look_down: 20, drawn_side: 'right', one_side: { obliques: 'R' }, anchor: ANKLES, held: ['handL', 'handR'],
    props: [{ kind: 'floor', from: -0.5, to: 0.8 }, column(0.35, 1.0, 1.7), { kind: 'cable', from: [0.35, 0.98, 0.93], to: 'R', grip: 'handle', shared: true, ...elastic }],
    poses: [
      { move: 3, hold: 0.4, contacts: FEET, ...pose(40, 12) },
      { move: 1.3, hold: 0.5, contacts: FEET, ...pose(-42, -14) },
    ],
  })
}

// ---------- Standing calf raise: balls of the feet on a block, pads on the shoulders ----------
{
  const TOP = 0.2, toe: V = [0, TOP + BALL, 0]
  const pose = (heel: number, lean: number) => {
    const j = body([0, 0, 0], { lumbar: dir(lean), thorax: dir(1), head: dir(2), shrug: -12, thigh: () => dir(180 + lean - 3), shin: () => dir(180 + lean + 3), foot: () => footAt(heel) })
    move(j, sub(toe, [j.toeL[0], j.toeL[1], 0]))
    for (const s of S) arm(j, s, [j.neck[0] + 0.3, j.neck[1] - 0.06, side(s) * 0.27], [0.7, 0.7, 0], [0.2, -1, side(s) * 0.4])
    return j
  }
  const contacts = ['toeL', 'toeR']
  save('standing-calf-raise', {
    views: ['side'], anchor: contacts, guided: ['handL', 'handR'], toes_flat: ['L', 'R'],
    props: [{ kind: 'floor', from: -0.5, to: 0.9 }, { kind: 'cushion', at: [0.14, TOP / 2, 0], size: [0.34, TOP, 0.62], hard: true }, column(0.75, 0, 1.95),
      { kind: 'beam', from: [0.75, 1.62, -0.27], to: [0.75, 1.62, 0.27], width: 0.05 },
      ...S.map(s => ({ kind: 'rider', on: [`shoulder${s}`], by: [0.02, 0.075, -side(s) * 0.045], size: [0.24, 0.07, 0.12], pivot: [0.75, 1.62, side(s) * 0.14] })),
      ...S.map(s => ({ kind: 'arm', pivot: [0.75, 1.62, side(s) * 0.27], to: s }))],
    poses: [
      { move: 2, hold: 2, contacts, palms: INWARD, joints: pose(-17, 4) },
      { move: 1, hold: 0.6, contacts, palms: INWARD, joints: pose(34, 1) },
    ],
  })
}

// ---------- Tibialis raise, back against a wall ----------
{
  const WALL = -0.135, ANKLE: V = [WALL + 0.34, FLOOR_ANKLE, 0]
  /** The foot turns about the back of the heel, 5 cm behind and 7 cm below the ankle. The legs stay straight, so the back slides up a little. */
  const pose = (lift: number) => {
    const c = Math.cos(lift * rad), n = Math.sin(lift * rad), x = ANKLE[0] - 0.05 + 0.05 * c - 0.07 * n, y = ANKLE[1] - 0.07 + 0.05 * n + 0.07 * c, j = body([0, y + Math.sqrt(0.848 ** 2 - x ** 2 - 0.015 ** 2), 0], { lumbar: dir(0), thorax: dir(0), head: dir(2), shrug: -12, ...straightDown })
    for (const s of S) { leg(j, s, [x, y, side(s) * 0.11], footAt(-lift), [0.4, -0.3, 0]); armAlong(j, s, [-0.02, -1, 0.16], [0.03, -1, 0.06]) }
    return j
  }
  save('tibialis-raise', {
    views: ['side'], anchor: ['pelvis'], guided: ANKLES,
    props: [{ kind: 'floor', from: WALL, to: 0.65 }, { kind: 'wall', x: WALL, height: 1.85 }],
    poses: [
      { move: 2.5, hold: 0.3, contacts: [], joints: pose(0) },
      { move: 0.9, hold: 0.7, contacts: [], joints: pose(25) },
    ],
  })
}

// ---------- Hip thrust at a machine: the upper back turns over the edge of the pad ----------
{
  const EDGE: V = [-0.41, 0.5, 0], FOOT = 0.43
  const pose = (trunk: number, tuck: number, head: number) => {
    const b: Body = { lumbar: dir(trunk - tuck), thorax: dir(trunk), head: dir(head), shrug: -12, ...straightDown }, j = body([0, 0, 0], b)
    move(j, sub(add(EDGE, mul(dir(trunk), 0.1)), j.neck))
    for (const s of S) {
      leg(j, s, [FOOT, FLOOR_ANKLE, side(s) * 0.13], unit([0.94, -0.33, side(s) * 0.15]), [0.3, 0.4, 0])
      const pad = add(add(j.pelvis, mul(dir(trunk - tuck), 0.02)), mul(dir(trunk - tuck + 90), 0.235)); arm(j, s, add(pad, [0, 0, side(s) * 0.25]), dir(trunk + 180), [0.1, -0.6, side(s) * 0.8])
    }
    return j
  }
  const contacts = FEET, turn = (deg: number) => pair(r3(mul(dir(deg + 90), -1)))
  save('hip-thrust', {
    views: ['side'], seen_from: [0.25, 0.1, 1], anchor: ['neck'], guided: ['handL', 'handR'],
    props: [{ kind: 'floor', from: -1.05, to: 0.75 }, { kind: 'cushion', at: [-0.5, 0.32, 0], size: [0.24, 0.13, 0.62] }, { kind: 'beam', from: [-0.5, 0.02, 0], to: [-0.5, 0.26, 0], width: 0.1 },
      { kind: 'roller', bone: ['waist', 'pelvis'], share: 0.91, front: 0.16, lies: 'across', length: 0.72, width: 0.11, pivot: [-0.72, 0.42, 0], fork: true },
      ...[-0.36, 0.36].map(z => ({ kind: 'beam', from: [-0.72, 0.02, z], to: [-0.72, 0.46, z], width: 0.06 })), { kind: 'beam', from: [-0.72, 0.03, -0.36], to: [-0.72, 0.03, 0.36], width: 0.06 }],
    poses: [
      { move: 2.2, hold: 0.3, contacts, palms: turn(303), joints: pose(303, 0, 322) },
      { move: 1.1, hold: 1, contacts, palms: turn(271), joints: pose(271, 5, 300) },
    ],
  })
}

// ---------- Adductor machine, seated ----------
{
  const HIP: V = [0, 0.56, 0], HOLD = [0, 0.47, 0.32] as const
  const pose = (open: number) => {
    const out = (s: 'L' | 'R', y: number): V => [Math.cos(open * rad), y, side(s) * Math.sin(open * rad)]
    const j = body(HIP, { lumbar: dir(-10), thorax: dir(-10), head: dir(-2), shrug: -12, thigh: s => out(s, 0.02), shin: () => [0, -1, 0], foot: s => out(s, -0.35) })
    return holdOn(j, ...HOLD)
  }
  save('adductor-machine', {
    views: ['front'], look_down: 24, anchor: ['pelvis'],
    props: [{ kind: 'floor', from: -0.5, to: 0.8 }, { kind: 'cushion', at: [0.06, 0.415, 0], size: [0.4, 0.08, 0.4] }, { kind: 'beam', from: [0, 0.02, 0], to: [0, 0.37, 0], width: 0.09 },
      { kind: 'cushion', at: [-0.22, 0.86, 0], size: [0.07, 0.62, 0.34], tilt: -10 }, ...handles(...HOLD),
      ...S.map(s => ({ kind: 'roller', bone: [`hip${s}`, `knee${s}`], share: 0.82, front: 0, side: -side(s) * 0.095, lies: 'along', length: 0.2, width: 0.075 }))],
    poses: [
      { move: 2.5, hold: 0.6, contacts: ['pelvis', 'handL', 'handR'], palms: INWARD, joints: pose(40) },
      { move: 1.2, hold: 0.7, contacts: ['pelvis', 'handL', 'handR'], palms: INWARD, joints: pose(5) },
    ],
  })
}

// ---------- Cable knee drive, right leg, the cable behind ----------
{
  const pose = (thigh: number, shin: number, foot: number) => {
    const j = body([0, 0.925, 0], { lumbar: dir(1), thorax: dir(1), head: dir(2), shrug: -12, thigh: () => dir(thigh), shin: () => dir(shin), foot: () => dir(foot) })
    leg(j, 'L', [0.01, FLOOR_ANKLE, -0.09], footAt(), [0.3, -0.4, 0])
    arm(j, 'L', [0.532, 1.12, -0.303], [1, 0.1, 0], [0.1, -1, -0.4]); armAlong(j, 'R', [-0.02, -1, 0.2], [0.25, -1, 0.05])
    return j
  }
  const contacts = ['ankleL', 'toeL', 'handL'], palms = { L: [0, 0, 1], R: [0, 0, -1] }
  save('cable-knee-drive', {
    views: ['side'], drawn_side: 'right', one_side: { 'hip-flexors': 'R' }, anchor: ['pelvis'],
    props: [{ kind: 'floor', from: -1.05, to: 0.7 }, column(-0.98, 0.1, 1.5), { kind: 'cable', from: [-0.93, 0.16, 0.1], to: 'R', grip: 'ankle' }, { kind: 'bar', from: [0.53, 0.02, -0.27], to: [0.53, 1.3, -0.27] }],
    poses: [
      { move: 2.2, hold: 0.3, contacts: [...contacts, 'pelvis'], palms, joints: pose(190, 224, 134) },
      { move: 1, hold: 0.6, contacts: [...contacts, 'pelvis'], palms, joints: pose(70, 186, 112) },
    ],
  })
}

// ---------- 45 degree leg press ----------
{
  const HIP: V = [0, 0.42, 0], TRUNK = -72, HOLD = [-0.02, 0.33, 0.3] as const, way = dir(45), sole = dir(-45)
  /** `far`: from the hips to the ankles, along the rails. The feet are 17 cm up the plate, so that the heels can stay down. */
  const pose = (far: number) => {
    const j = body(HIP, { lumbar: dir(TRUNK), thorax: dir(TRUNK), head: dir(TRUNK + 14), shrug: -12, ...straightDown })
    for (const s of S) leg(j, s, add(add(HIP, add(mul(way, far), mul(sole, 0.168))), [0, 0, side(s) * 0.15]), add(dir(45 - 90 + FLAT), [0, 0, side(s) * 0.12]), [-0.3, 0.6, side(s) * 0.12])
    return holdOn(j, ...HOLD)
  }
  const top = pose(0.823), mid = add(HIP, mul(dir(TRUNK), 0.3)), back = dir(TRUNK - 90), rail = (d: number, z: number): V => r3(add(add(HIP, mul(way, d)), add(mul(sole, -0.07), [0, 0, z])))
  save('leg-press-45', {
    views: ['side'], seen_from: [-0.25, 0.35, 1], anchor: ['pelvis'], guided: ANKLES,
    props: [{ kind: 'floor', from: -0.95, to: 1.25 }, { kind: 'cushion', at: r3(add(mid, mul(back, 0.15))), size: [0.08, 0.8, 0.44], tilt: TRUNK }, { kind: 'cushion', at: [0.05, 0.27, 0], size: [0.24, 0.08, 0.44], tilt: -12 },
      ...[-0.36, 0.36].flatMap(z => [{ kind: 'beam', from: rail(0.3, z), to: rail(1.2, z), width: 0.05 }, { kind: 'beam', from: rail(1.2, z), to: [rail(1.2, z)[0], 0.02, z], width: 0.05 }]), { kind: 'beam', from: r3(add(mid, mul(back, 0.2))), to: [r3(mid)[0] - 0.05, 0.02, 0], width: 0.07 },
      { kind: 'rider', on: ANKLES, by: r3(add(mul(way, FLOOR_ANKLE + 0.02), mul(sole, 0.02))), size: [0.04, 0.52, 0.66], tilt: -45, hard: true }, ...handles(...HOLD)],
    poses: [
      { move: 1.3, hold: 0.4, contacts: ['pelvis', 'handL', 'handR'], palms: INWARD, joints: top },
      { move: 2.4, hold: 0.3, contacts: ['pelvis', 'handL', 'handR'], palms: INWARD, joints: pose(0.6) },
    ],
  })
}

// ---------- Leg curl and leg extension: the same seat, the pad behind or in front of the shins ----------
for (const [name, pad, straight, bent] of [['seated-leg-curl', -0.075, 5, 112], ['leg-extension', 0.085, 4, 98]] as const) {
  const HIP: V = [0, 0.66, 0], HOLD = [-0.02, 0.55, 0.3] as const, KNEE: V = [0.43, 0.66, 0]
  const pose = (bend: number) => holdOn(body(HIP, { lumbar: dir(-14), thorax: dir(-14), head: dir(-4), shrug: -12, thigh: () => dir(90), shin: () => dir(90 + bend), foot: () => footOn(90 + bend) }), ...HOLD)
  const contacts = ['pelvis', 'kneeL', 'kneeR', 'handL', 'handR'], curl = name === 'seated-leg-curl'
  save(name, {
    views: ['side'], anchor: ['pelvis'], ...(curl ? { seen_from: [0.7, 0.06, 1] } : {}),
    props: [{ kind: 'floor', from: -0.55, to: 1.1 }, { kind: 'cushion', at: [0.12, 0.525, 0], size: [0.46, 0.08, 0.44] }, { kind: 'beam', from: [0.05, 0.02, 0], to: [0.05, 0.48, 0], width: 0.09 }, { kind: 'cushion', at: [-0.25, 0.95, 0], size: [0.07, 0.66, 0.38], tilt: -14 }, ...handles(...HOLD),
      ...(curl ? [{ kind: 'beam', from: [0.33, 0.785, -0.2], to: [0.33, 0.785, 0.2], width: 0.1, soft: true }] : []),
      { kind: 'roller', bone: ['kneeR', 'ankleR'], share: 0.84, front: pad, side: -0.095, lies: 'across', length: 0.4, width: 0.1, pivot: KNEE }],
    poses: curl
      ? [{ move: 2.5, hold: 0.4, contacts, palms: INWARD, joints: pose(straight) }, { move: 1.2, hold: 1, contacts, palms: INWARD, joints: pose(bent) }]
      : [{ move: 3, hold: 0.4, contacts, palms: INWARD, joints: pose(bent) }, { move: 1.1, hold: 0.5, contacts, palms: INWARD, joints: pose(straight) }],
  })
}

// ---------- Seated calf raise ----------
{
  const TOP = 0.12, TOE: V = [0.56, TOP + BALL, 0], HIP: V = [0, 0.52, 0]
  const pose = (heel: number) => {
    const j = body(HIP, { lumbar: dir(2), thorax: dir(4), head: dir(4), shrug: -12, ...straightDown }), foot = footAt(heel)
    for (const s of S) leg(j, s, above([TOE[0], TOE[1], side(s) * 0.1], foot), foot, [0.4, 0.2, 0])
    const along = unit(sub(j.kneeR, j.hipR)), pad = add(add(j.hipR, mul(along, 0.93 * L.thigh)), mul([-along[1], along[0], 0], 0.19))
    for (const s of S) arm(j, s, [pad[0], pad[1], side(s) * 0.2], [1, -0.2, 0], [0, -1, side(s) * 0.7])
    return j
  }
  // The arm keeps its length when its pivot is equally far from the pad's two ends of travel.
  const middle = (j: Joints) => { const a = unit(sub(j.kneeR, j.hipR)); return add(add(j.hipR, mul(a, 0.93 * L.thigh)), mul([-a[1], a[0], 0], 0.115)) }
  const [p, q] = [pose(-16), pose(33)].map(middle), PIVOT = Math.round(((q[0] ** 2 + q[1] ** 2 - p[0] ** 2 - p[1] ** 2) / 2 - (q[0] - p[0])) / (q[1] - p[1]) * 1000) / 1000
  const contacts = ['pelvis', 'toeL', 'toeR'], palms = pair([-0.2, -1, 0])
  save('seated-calf-raise', {
    views: ['side'], anchor: ['pelvis'], guided: ['handL', 'handR'], toes_flat: ['L', 'R'],
    props: [{ kind: 'floor', from: -0.4, to: 1.1 }, { kind: 'cushion', at: [0.02, 0.38, 0], size: [0.36, 0.08, 0.4] }, { kind: 'beam', from: [0, 0.02, 0], to: [0, 0.34, 0], width: 0.09 },
      { kind: 'cushion', at: [0.68, TOP / 2, 0], size: [0.3, TOP, 0.5], hard: true }, column(1, 0, PIVOT + 0.06),
      { kind: 'roller', bone: ['hipR', 'kneeR'], share: 0.93, front: 0.115, side: -0.095, lies: 'across', length: 0.56, width: 0.1, pivot: [1, PIVOT, 0] }],
    poses: [
      { move: 2, hold: 2, contacts, palms, joints: pose(-16) },
      { move: 1, hold: 0.6, contacts, palms, joints: pose(33) },
    ],
  })
}

// ---------- Saturday, the mixed day, and Sunday ----------
/** The palm that faces `towards` as nearly as a hand along `d` allows. */
const facing = (d: V, towards: V): V => { const u = unit(d), k = towards[0] * u[0] + towards[1] * u[1] + towards[2] * u[2]; return r3(unit(sub(towards, mul(u, k)))) }
/** A bench: the seat, and a back that leans `back` degrees from upright, touching a trunk that starts at `hip`. */
const bench = (hip: V, back: number, seat = 0.34) => {
  const along = dir(-back), behind = dir(-back - 90), mid = add(add(hip, mul(along, 0.33)), mul(behind, 0.15))
  return [{ kind: 'cushion', at: r3([hip[0] + seat / 2 - 0.12, hip[1] - 0.135, 0]), size: [seat, 0.08, 0.3] }, { kind: 'cushion', at: r3(mid), size: [0.07, 0.72, 0.28], tilt: -back },
    { kind: 'beam', from: r3([hip[0] + 0.05, 0.02, 0]), to: r3([hip[0] + 0.05, hip[1] - 0.175, 0]), width: 0.07 }, { kind: 'beam', from: r3([hip[0] + 0.05, 0.03, 0]), to: r3([mid[0] - 0.05, 0.03, 0]), width: 0.06 },
    { kind: 'beam', from: r3([mid[0] - 0.05, 0.03, 0]), to: r3(add(mid, mul(behind, 0.05))), width: 0.05 }]
}
/** Sits with the feet flat on the floor in front. */
const seated = (hip: V, back: number, head: number, feet: number, wide: number, shrug = -12) => {
  const j = body(hip, { lumbar: dir(-back), thorax: dir(-back), head: dir(head), shrug, ...straightDown })
  for (const s of S) leg(j, s, [feet, FLOOR_ANKLE, side(s) * wide], unit([0.94, -0.33, side(s) * 0.2]), [0.4, 0.3, side(s) * 0.05])
  return j
}
const BELLS = [{ kind: 'dumbbell', to: 'L' }, { kind: 'dumbbell', to: 'R' }]

// ---------- Weighted dip on parallel bars ----------
{
  const BAR: V = [0, 1.25, 0.25]
  const dip = (neck: number, o: { lean: number; thigh: number; shin: number; shrug: number; head: number; elbow: V }) => balanced(x => {
    const j = body([0, 0, 0], { lumbar: dir(o.lean * 0.8), thorax: dir(o.lean), head: dir(o.head), shrug: o.shrug, thigh: () => dir(o.thigh), shin: () => dir(o.shin), foot: () => dir(o.shin - 35) })
    move(j, sub([x, BAR[1] + neck, 0], j.neck))
    for (const s of S) arm(j, s, [0, BAR[1], side(s) * (BAR[2] + 0.033)], [0, -1, 0], [o.elbow[0], o.elbow[1], side(s) * o.elbow[2]])
    return j
  }, 0)
  const contacts = ['handL', 'handR']
  save('weighted-dip', {
    views: ['side'], anchor: contacts,
    props: [{ kind: 'floor', from: -0.6, to: 0.6 }, { kind: 'belt' }, ...[-1, 1].flatMap(k => [{ kind: 'bar', from: [-0.3, BAR[1], k * BAR[2]], to: [0.3, BAR[1], k * BAR[2]] }, { kind: 'beam', from: [-0.3, 0.02, k * BAR[2]], to: [-0.3, BAR[1], k * BAR[2]], width: 0.05 }])],
    poses: [
      { move: 1.2, hold: 0.5, contacts, palms: INWARD, joints: dip(0.658, { lean: 5, thigh: 172, shin: 210, shrug: -9, head: 6, elbow: [-0.1, -1, 0.02] }) },
      { move: 2.2, hold: 0.4, contacts, palms: INWARD, joints: dip(0.428, { lean: 24, thigh: 168, shin: 225, shrug: -4, head: 14, elbow: [-1, 0.05, 0.15] }) },
    ],
  })
}

// ---------- Seated dumbbell shoulder press ----------
{
  const HIP: V = [0, 0.52, 0], BACK = 14
  const pose = (upper: V, fore: V, shrug: number) => { const j = seated(HIP, BACK, -4, 0.42, 0.2, shrug); for (const s of S) armAlong(j, s, upper, fore, [0, 1, 0]); return j }
  const contacts = ['pelvis', ...FEET]
  save('seated-shoulder-press', {
    views: ['front'], look_down: 14, seen_from: [0.7, 0.55, -0.45], anchor: ['pelvis'], props: [{ kind: 'floor', from: -0.65, to: 0.75 }, ...bench(HIP, BACK), ...BELLS],
    poses: [
      { move: 2, hold: 0.4, contacts, palms: INWARD, joints: pose([0.5, -0.78, 0.4], [0.02, 1, 0.03], -12) },
      { move: 1.2, hold: 0.5, contacts, palms: INWARD, joints: pose([0.12, 0.97, 0.2], [0.02, 1, -0.06], 6) },
    ],
  })
}

// ---------- Incline dumbbell press, bench at 30 degrees ----------
{
  const HIP: V = [0, 0.48, 0], BACK = 60, feetwards = dir(180 - BACK), out = dir(90 - BACK)
  const pose = (upper: V, fore: V) => { const j = seated(HIP, BACK, -52, 0.5, 0.22); for (const s of S) armAlong(j, s, upper, fore, [0, 1, 0]); return j }
  // At the bottom the upper arm points 45 degrees out from the ribs and a little behind the chest.
  const low = add(add(mul(feetwards, 0.68), mul(out, -0.22)), [0, 0, 0.7]), contacts = ['pelvis', ...FEET], palms = pair(r3(unit([0.8, 0, -0.6])))
  save('incline-press', {
    views: ['side'], anchor: ['pelvis'], guided: ['handL', 'handR'], props: [{ kind: 'floor', from: -0.95, to: 0.8 }, ...bench(HIP, BACK), ...BELLS],
    // Lower for 2 s, as the programme says.
    poses: [
      { move: 1.1, hold: 0.4, contacts, palms, joints: pose([0.05, 1, 0.12], [0, 1, -0.06]) },
      { move: 2, hold: 0.3, contacts, palms, joints: pose(low, [0, 1, 0.02]) },
    ],
  })
}

// ---------- Overhead cable triceps extension, facing away from the cable ----------
{
  const UP = 24, PULLEY: V = [-1.05, 1.85, 0]
  const pose = (fore: number, z: number, hold: number) => {
    const j = stand({ hip: [0.05, 0.875, 0], lean: 12, feet: { L: [0.33, 0.1], R: [-0.22, 0.1] }, head: 10 })
    for (const s of S) j[`shoulder${s}`] = add(j.neck, mul([0, Math.sin(8 * rad), side(s) * Math.cos(8 * rad)], L.shoulder))
    for (const s of S) {
      const e = add(j[`shoulder${s}`], mul(unit(add(dir(UP), [0, 0, -side(s) * 0.06])), L.upperArm)), d = dir(fore), dz = side(s) * z - e[2], flat = Math.sqrt((L.forearm + L.palm) ** 2 - dz ** 2)
      const f = unit([d[0] * flat, d[1] * flat, dz]); j[`elbow${s}`] = e; j[`wrist${s}`] = add(e, mul(f, L.forearm)); j[`hand${s}`] = add(j[`wrist${s}`], mul(f, L.palm))
    }
    return { joints: j, palms: pair(facing(sub(j.handR, j.elbowR), [0, 0, -1])), hold }
  }
  save('overhead-triceps-extension', {
    views: ['side'], anchor: ANKLES,
    props: [{ kind: 'floor', from: -1.3, to: 0.75 }, column(-1.15, 0, 2.05), { kind: 'cable', from: PULLEY, to: 'both', grip: 'rope' }],
    poses: [{ move: 2.2, contacts: FEET, ...pose(-92, 0.1, 0.2) }, { move: 1.1, contacts: FEET, ...pose(28, 0.12, 0.6) }],
  })
}

// ---------- Kneeling cable crunch ----------
{
  const HIP: V = [0, 0.49, 0]
  /** The hands stay beside the head, whatever the back does. */
  const pose = (lumbar: number, thorax: number, head: number) => {
    const j = body(HIP, { lumbar: dir(lumbar), thorax: dir(thorax), head: dir(head), shrug: -4, thigh: () => [0, -1, 0], shin: () => dir(269), foot: () => dir(266) }), up = dir(head), front = dir(head + 90)
    for (const s of S) arm(j, s, add(j.head, add(mul(up, 0.055), add(mul(front, 0.08), [0, 0, side(s) * 0.172]))), add(mul(up, 1), mul(front, 0.1)), add(mul(up, -1), add(mul(front, 0.7), [0, 0, side(s) * 0.5])))
    return { joints: j, palms: pair([0, 0, -1]) }
  }
  const contacts = ['kneeL', 'kneeR', 'ankleL', 'ankleR', 'toeL', 'toeR', 'pelvis']
  save('cable-crunch', {
    views: ['side'], seen_from: [0.45, 0.1, 1], anchor: ['pelvis'],
    props: [{ kind: 'floor', from: -0.7, to: 1.05 }, column(0.92, 0, 2.1), { kind: 'beam', from: [0.92, 2.08, 0], to: [0.75, 2.08, 0], width: 0.05 }, { kind: 'cable', from: [0.75, 2.0, 0], to: 'both', grip: 'rope', rope: 0.5 }],
    poses: [{ move: 2.2, hold: 0.3, contacts, ...pose(4, 12, 20) }, { move: 1.3, hold: 0.7, contacts, ...pose(40, 84, 116) }],
  })
}

// ---------- Cable external rotation, right arm, the cable on the left ----------
{
  const pose = (turn: number) => { const j = stand({ hip: [0, 0.925, 0], lean: 1, feet: { L: [0, 0.13], R: [0, 0.13] } }); armAlong(j, 'L', [0.02, -1, 0.16], [0.1, -1, 0.08]); armAlong(j, 'R', [0.03, -1, 0.2], level(turn)); return { joints: j, palms: { R: r3(level(turn - 90)), L: [0, 0, 1] } } }
  const elbow = pose(0).joints.elbowR[1], y = Math.round(elbow * 1000) / 1000
  save('cable-external-rotation', {
    views: ['front'], look_down: 12, drawn_side: 'right', one_side: { 'rotator-cuff': 'R', 'rear-delts': 'R' }, level_arms: true, anchor: ANKLES,
    props: [{ kind: 'floor', from: -0.45, to: 0.7 }, column(0.3, -1.05, 1.7), { kind: 'cable', from: [0.3, y, -0.98], to: 'R', grip: 'handle' }, { kind: 'rider', on: ['elbowR'], by: [0, 0.05, -0.055], size: [0.13, 0.13, 0.035], tilt: 0 }],
    poses: [{ move: 2, hold: 0.3, contacts: FEET, ...pose(-52) }, { move: 1.2, hold: 0.6, contacts: FEET, ...pose(48) }],
  })
}

// ---------- Ring row, heels on a bench ----------
{
  const HAND: V = [0, 1.18, 0.27], HEEL: V = [0, 0.6, 0], LONG = L.thorax + L.lumbar + L.thigh + L.shin
  /** `x`, `y`: where the neck is. The body is one line from there to the heels, which rest at a fixed place. */
  const pose = (neck: V, ankle: V, shoulders: number, elbow: V) => {
    const down = unit(sub(ankle, neck)), up = mul(down, -1), a = Math.atan2(up[0], up[1]) / rad
    const j = body([0, 0, 0], { lumbar: up, thorax: up, head: dir(a + 4), shrug: -12, thigh: () => down, shin: () => down, foot: () => footOn(180 + a) }); move(j, sub(neck, j.neck)); reachForward(j, shoulders)
    for (const s of S) arm(j, s, [HAND[0], HAND[1], side(s) * HAND[2]], [0, 1, 0], [elbow[0], elbow[1], side(s) * elbow[2]])
    return j
  }
  const NX = -0.27, ny = 0.56, ax = NX + Math.sqrt(LONG ** 2 - (HEEL[1] - ny) ** 2), at = (y: number): V => [ax - Math.sqrt(LONG ** 2 - (y - HEEL[1]) ** 2), y, 0], ankle: V = [ax, HEEL[1], 0]
  const contacts = ['handL', 'handR', 'ankleL', 'ankleR']
  save('ring-row', {
    views: ['side'], seen_from: [-0.3, -0.36, 0.9], anchor: ANKLES,
    props: [{ kind: 'floor', from: -0.7, to: 1.5 }, { kind: 'rings', strap: 0.9 }, { kind: 'cushion', at: r3([ax, HEEL[1] - 0.11, 0]), size: [0.3, 0.08, 0.9] }, ...[-0.36, 0.36].map(z => ({ kind: 'beam', from: r3([ax, 0.02, z]), to: r3([ax, HEEL[1] - 0.15, z]), width: 0.05 }))],
    poses: [{ move: 2, hold: 0.5, contacts, joints: pose(at(ny), ankle, 14, [0.2, 0.6, 0.5]) }, { move: 1.1, hold: 0.7, contacts, joints: pose(at(1.07), ankle, -10, [0.15, -1, 0.35]) }],
  })
}

// ---------- Incline Zottman curl ----------
{
  const HIP: V = [0, 0.52, 0], BACK = 32
  const pose = (bend: number, supine: 1 | -1, says: number, move: number, hold: number) => {
    const j = seated(HIP, BACK, -22, 0.45, 0.2), d = dir(180 - bend); for (const s of S) armAlong(j, s, [0, -1, 0.2], add(d, [0, 0, 0.16]))
    // Always turned a little inwards, so that the forearm rolls the way it can.
    return { move, hold, says, contacts: ['pelvis', ...FEET], palms: pair(r3(add(mul(dir(90 - bend), supine), [0, 0, -0.15]))), joints: j }
  }
  save('incline-zottman-curl', {
    views: ['side'], anchor: ['pelvis'], props: [{ kind: 'floor', from: -0.75, to: 0.75 }, ...bench(HIP, BACK), ...BELLS],
    // Down 3 s, as the programme says.
    poses: [pose(6, 1, 0, 0.8, 0.3), pose(138, 1, 1, 1.2, 0.3), pose(138, -1, 2, 0.8, 0.3), pose(6, -1, 3, 3, 0.2)],
  })
}

// ---------- Cable Y-raise: two low pulleys in front, the cables crossed ----------
{
  const X = 0.75, base = (shrug: number) => { const j = stand({ hip: [0, 0.925, 0], lean: 2, feet: { L: [0, 0.13], R: [0, 0.13] } }); for (const s of S) j[`shoulder${s}`] = add(j.neck, mul([0, Math.sin(shrug * rad), side(s) * Math.cos(shrug * rad)], L.shoulder)); return j }
  // The right hand passes in front of the left one.
  const low = base(-12); for (const s of S) arm(low, s, [s === 'R' ? 0.37 : 0.25, s === 'R' ? 0.95 : 0.88, -side(s) * 0.05], [0.45, -0.85, -side(s) * 0.25], [-0.2, -1, side(s) * 0.7])
  const high = base(2), up: V = [0.3, 0.8, 0.52]; for (const s of S) armAlong(high, s, up, up)
  // Half way, the long arms point forwards and out.
  const way: V = [0.85, 0, 0.42], wide = base(-8); for (const s of S) armAlong(wide, s, way, way)
  const half = { move: 0.7, hold: 0, through: true, contacts: FEET, palms: pair(facing(way, [0, 0, -1])), joints: wide }
  save('cable-y-raise', {
    views: ['front'], look_down: 16, anchor: ANKLES,
    props: [{ kind: 'floor', from: -0.4, to: 0.95 }, column(X, -0.95, 1.7), column(X, 0.95, 1.7), { kind: 'cable', from: [X, 0.2, -0.9], to: 'R', grip: 'handle' }, { kind: 'cable', from: [X, 0.2, 0.9], to: 'L', grip: 'handle' }],
    poses: [
      { move: 1.1, hold: 0.3, contacts: FEET, palms: { R: facing([0.45, -0.85, -0.25], [-0.5, 0, -0.8]), L: facing([0.45, -0.85, 0.25], [-0.5, 0, 0.8]) }, joints: low },
      { ...half, says: 1 },
      { move: 0.7, hold: 0.7, says: 1, contacts: FEET, palms: pair(facing(up, [0, 0, -1])), joints: high },
      { ...half, move: 1.1, says: 2 },
    ],
  })
}

// ---------- Dumbbell lateral raise, standing and seated ----------
{
  const HIP: V = [0, 0.52, 0], BACK = 8, low: [V, V] = [[0.06, -1, 0.16], [0.14, -1, 0.1]], high: [V, V] = [level(68, 3), level(60, 3)]
  const raise = (base: () => Joints, [upper, fore]: [V, V]) => { const j = base(); for (const s of S) armAlong(j, s, upper, fore); return j }
  const upright = () => stand({ hip: [0, 0.925, 0], lean: 1, feet: { L: [0, 0.13], R: [0, 0.13] } }), sitting = () => seated(HIP, BACK, 0, 0.42, 0.2)
  const palms = pair(facing(high[1], [0, -1, 0]))
  // Up 1 s, top 1 s, down 2 s, as in the version with cuffs.
  const poses = (base: () => Joints, contacts: string[]) => [{ move: 2, hold: 0, contacts, palms: INWARD, joints: raise(base, low) }, { move: 1, hold: 1, contacts, palms, joints: raise(base, high) }]
  save('db-lateral-raise', { views: ['front'], look_down: 18, anchor: ANKLES, props: [{ kind: 'floor', from: -0.4, to: 0.6 }, ...BELLS], poses: poses(upright, FEET) })
  save('seated-db-lateral-raise', { views: ['front'], look_down: 18, anchor: ['pelvis'], props: [{ kind: 'floor', from: -0.65, to: 0.75 }, ...bench(HIP, BACK), ...BELLS], poses: poses(sitting, ['pelvis', ...FEET]) })
}

// ---------- Reverse crunch, head up on a bench at 25 degrees ----------
{
  const SLOPE = 65, up = dir(-SLOPE), out = dir(90 - SLOPE), WAIST: V = [-0.2, 0.67, 0]
  /** The chest stays on the bench; `curl` turns the pelvis towards the ribs. The hands hold the bench behind the head. */
  const pose = (curl: number, thigh: number, shin: number) => {
    const j = body([0, 0, 0], { lumbar: dir(-SLOPE - curl), thorax: up, head: dir(-SLOPE + 6), shrug: 4, thigh: s => add(dir(thigh), [0, 0, side(s) * 0.04]), shin: () => dir(shin), foot: () => dir(shin - 50) })
    move(j, sub(WAIST, j.waist))
    for (const s of S) arm(j, s, add(add(j.neck, mul(up, 0.4)), add(mul(out, -0.08), [0, 0, side(s) * 0.17])), add(up, mul(out, -0.25)), add(mul(out, 1), add(mul(up, 0.5), [0, 0, side(s) * 0.35])))
    return j
  }
  const contacts = ['handL', 'handR', 'neck', 'waist'], mid = add(add(WAIST, mul(up, 0.28)), mul(out, -0.15)), low = add(mid, mul(up, -0.45)), top = add(mid, mul(up, 0.4)), under = (p: V): V => r3(add(p, mul(out, -0.05)))
  save('reverse-crunch', {
    views: ['side'], anchor: ['waist'],
    props: [{ kind: 'floor', from: -1.35, to: 0.75 }, { kind: 'cushion', at: r3(mid), size: [0.07, 1.16, 0.28], tilt: -SLOPE },
      ...[low, top].map(p => ({ kind: 'beam', from: [under(p)[0], 0.02, 0], to: under(p), width: 0.06 })), { kind: 'beam', from: [under(low)[0], 0.03, 0], to: [under(top)[0], 0.03, 0], width: 0.06 }],
    poses: [{ move: 2.5, hold: 0.3, contacts, palms: INWARD, joints: pose(0, 28, 122) }, { move: 1.3, hold: 0.6, contacts, palms: INWARD, joints: pose(42, -38, 62) }],
  })
}

// ---------- Pallof press: the cable on the right, the chest stays straight ahead ----------
{
  const Y = 1.27, pose = (reach: number) => {
    const j = stand({ hip: [0, 0.915, 0], lean: 2, feet: { L: [0, 0.17], R: [0, 0.17] } })
    for (const s of S) arm(j, s, [reach, Y + (s === 'R' ? 0.045 : -0.045), side(s) * 0.032], [1, 0, -side(s) * 0.12], [-0.3, -1, side(s) * 0.7])
    return j
  }
  save('pallof-press', {
    views: ['front'], look_down: 20, drawn_side: 'right', one_side: { obliques: 'R' }, guided: ['handL', 'handR'], anchor: ANKLES,
    props: [{ kind: 'floor', from: -0.5, to: 0.8 }, column(0.4, 1.0, 1.7), { kind: 'cable', from: [0.4, Y, 0.93], to: 'R', grip: 'handle', shared: true }],
    // Out 1.5 s, hold 2 s, back 2 s: the tempo in exercises.yaml.
    poses: [{ move: 2, hold: 0.4, contacts: FEET, palms: INWARD, joints: pose(0.28) }, { move: 1.5, hold: 2, contacts: FEET, palms: INWARD, joints: pose(0.605) }],
  })
}

// ---------- Movements of later blocks, and the first stage of the muscle-up ----------
// ---------- Tuck front lever on the rings ----------
{
  const HAND = 0.25
  /** Straight arms: the height follows from how far the shoulders are behind the rings. */
  const lever = (trunk: number, thigh: number, shin: number, shrug: number, head: number) => balanced(x => {
    const j = body([0, 0, 0], { lumbar: dir(trunk), thorax: dir(trunk), head: dir(head), shrug, thigh: () => dir(thigh), shin: () => dir(shin), foot: () => footOn(shin, 25) }), o = sub(j.shoulderR, j.neck)
    move(j, sub([x - o[0], -Math.sqrt(0.637 ** 2 - x ** 2 - (HAND - o[2]) ** 2) - o[1], 0], j.neck))
    for (const s of S) arm(j, s, [0, 0, side(s) * HAND], sub([0, 0, side(s) * HAND], j[`shoulder${s}`]), [0, 0, side(s)])
    return j
  }, 0)
  const contacts = ['handL', 'handR'], half = lever(-45, 85, 178, 4, -38), palms = INWARD
  save('tuck-front-lever', {
    views: ['side'], anchor: contacts, props: [{ kind: 'rings', strap: 0.9 }],
    poses: [
      { move: 1, hold: 0.8, contacts, palms, joints: lever(0, 180, 184, 18, 3) },
      { move: 0.9, hold: 0, through: true, says: 1, contacts, palms, joints: half },
      { move: 0.9, hold: 3, says: 1, contacts, palms, joints: lever(-90, -30, 108, -10, -78) },
      { move: 1.2, hold: 0, through: true, says: 2, contacts, palms, joints: half },
    ],
  })
}

// ---------- Pistol squat to a box, on the right leg ----------
{
  const ANKLE: V = [0, FLOOR_ANKLE, 0.07], OVER = 0.05, SEAT = 0.53
  /** `hip`: how far the hips are behind the ankle. The free leg and the arms reach forward. */
  const pose = (hip: V, lumbar: number, thorax: number, free: [number, number], arms: number) => {
    const j = body(hip, { lumbar: dir(lumbar), thorax: dir(thorax), head: dir(thorax * 0.5), shrug: -12, thigh: () => dir(free[0]), shin: () => dir(free[1]), foot: () => dir(free[1] - 78) })
    leg(j, 'R', ANKLE, footAt(), [0.4, 0.1, 0.02]); for (const s of S) armAlong(j, s, add(dir(arms), [0, 0, -0.04]), add(dir(arms - 3), [0, 0, -0.1]))
    return j
  }
  /** Leans the chest until the centre of mass is over the middle of the foot. */
  const poised = (f: (lean: number) => Joints) => { let lo = 0, hi = 60; for (let n = 0; n < 40; n++) { const mid = (lo + hi) / 2; if (centreOfMass(f(mid))[0] > OVER) hi = mid; else lo = mid } console.log('pistol squat: chest leans', lo.toFixed(0)); return f((lo + hi) / 2) }
  const contacts = ['ankleR', 'toeR'], palms = pair([0, -1, 0]), low = poised(a => pose([-0.235, SEAT, 0], a * 0.7, a, [97, 98], 92)), stood = poised(a => pose([-0.01, 0.931, 0], a * 0.7, a, [152, 156], 100))
  save('pistol-squat-box', {
    views: ['side'], drawn_side: 'right', one_side: { quads: 'R', glutes: 'R', 'hip-flexors': 'L' }, seen_from: [0.6, 0.15, 1], anchor: ['pelvis'],
    props: [{ kind: 'floor', from: -0.65, to: 1.0 }, { kind: 'cushion', at: r3([-0.335, (SEAT - 0.095) / 2, 0]), size: [0.36, r3([SEAT - 0.095, 0, 0])[0], 0.45], hard: true }],
    poses: [
      { move: 0.6, hold: 0.5, contacts, palms, joints: stood }, { move: 2.5, hold: 0.4, contacts, palms, joints: low },
      { move: 1, hold: 0, through: true, contacts, palms, joints: poised(a => pose([-0.15, 0.74, 0], a * 0.7, a, [115, 118], 96)) },
    ],
  })
}

// ---------- Ring push-up ----------
{
  const HAND: V = [0, 0.13, 0.32], LONG = L.thorax + L.lumbar + L.thigh + L.shin, TOE = -1.18
  /** One line from the ankles to the neck, at `slope` degrees from level, turning over the balls of the feet. */
  const pose = (slope: number, blades: number, elbow: V, wide: number) => {
    const up = dir(90 - slope), down = mul(up, -1), foot = dir(270 - slope - 90 + 6), ankle = sub([TOE, BALL, 0], mul(foot, L.foot))
    const j = body([0, 0, 0], { lumbar: up, thorax: up, head: dir(84 - slope), shrug: -11, thigh: () => down, shin: () => down, foot: () => foot })
    move(j, sub(add(ankle, mul(up, LONG)), j.neck)); reachForward(j, blades)
    for (const s of S) arm(j, s, [HAND[0], HAND[1], side(s) * wide], [0, -1, 0], [elbow[0], elbow[1], side(s) * elbow[2]])
    return j
  }
  const contacts = ['handL', 'handR', 'toeL', 'toeR'], bent: V = [-0.7, 0.3, 0.7], T = { down: 2, bottom: 0, up: 1, top: 1 }
  const top = (() => { let lo = 5, hi = 40; for (let n = 0; n < 40; n++) { const mid = (lo + hi) / 2; try { pose(mid, 14, [-0.3, 0, 0.05], HAND[2]); lo = mid } catch { hi = mid } } return pose(lo - 0.15, 14, [-0.3, 0, 0.05], HAND[2]) })()
  const half = pose(14.5, 4, bent, HAND[2]), low = pose(7, -8, bent, HAND[2])
  save('ring-push-up', {
    views: ['side', 'front'], inset: 'rings-from-above', anchor: ['toeL', 'toeR'], toes_flat: ['L', 'R'], props: [{ kind: 'floor', from: -1.5, to: 0.65 }, { kind: 'rings', strap: 0.9 }],
    // Down 2 s, up 1 s, top 1 s: the tempo in exercises.yaml.
    poses: [
      { move: T.up / 2, hold: T.top, contacts, turn_out: 45, joints: top }, { move: T.down / 2, hold: 0, through: true, contacts, turn_out: 10, joints: half },
      { move: T.down / 2, hold: T.bottom, contacts, turn_out: 0, joints: low }, { move: T.up / 2, hold: 0, through: true, contacts, turn_out: 10, joints: half },
    ],
  })
}

// ---------- Muscle-up transition, stage 1: low rings, feet on the floor ----------
{
  const RING = 0.92, HAND = 0.27, FOOT = 0.47
  const at = (neck: [number, number], o: { lean: number; shrug: number; head: number; elbow: V; hand: V }) => {
    const j = body([0, 0, 0], { lumbar: dir(o.lean * 0.9), thorax: dir(o.lean), head: dir(o.head), shrug: o.shrug, ...straightDown }); move(j, sub([neck[0], RING + neck[1], 0], j.neck))
    for (const s of S) { const d = unit([o.hand[0], o.hand[1], side(s) * o.hand[2]]); arm(j, s, add([0, RING, side(s) * HAND], mul(d, L.palm)), d, [o.elbow[0], o.elbow[1], side(s) * o.elbow[2]]); leg(j, s, [FOOT, FLOOR_ANKLE, side(s) * 0.13], unit([0.94, -0.33, side(s) * 0.12]), [0.5, 0.5, side(s) * 0.08]) }
    return j
  }
  const hang = at([-0.39, -0.34], { lean: -72, shrug: 12, head: -58, elbow: [0, -0.3, 1], hand: [0.6, 0.35, -0.7] }), chest = at([-0.12, 0.17], { lean: -28, shrug: -12, head: -10, elbow: [-0.7, -0.8, 0.4], hand: [0.75, -0.2, -0.65] })
  const dip = at([0.17, 0.26], { lean: 28, shrug: -4, head: 22, elbow: [-1, 0.05, 0.15], hand: [0.45, -0.85, -0.2] }), contacts = ['wristL', 'wristR', ...FEET]
  const P = { hang: pair([0.2, -1, -0.25]), chest: pair([-0.1, -1, -0.35]), dip: pair([-0.15, -0.45, -0.9]) }
  save('muscle-up-transition.1', {
    views: ['side'], anchor: ['wristL', 'wristR'], false_grip: true, props: [{ kind: 'floor', from: -0.95, to: 0.95 }, { kind: 'rings', strap: 1.0 }],
    // Back down in 4 s: the text says 3-5 s.
    poses: [
      { move: 1.8, hold: 0.8, says: 0, contacts, palms: P.hang, joints: hang }, { move: 1.4, hold: 0.4, contacts, palms: P.chest, joints: chest },
      { move: 1.6, hold: 0.8, contacts, palms: P.dip, joints: dip }, { move: 2.2, hold: 0, through: true, says: 3, contacts, palms: P.chest, joints: chest },
    ],
  })
}

// ---------- Warm-ups ----------
// ---------- Easy bike: one turn of the pedals in 24 positions ----------
{
  const HIP: V = [-0.2, 1.08, 0], CRANK: V = [0, 0.32, 0], ARM = 0.17, WIDE = 0.12, GRIP: V = [0.4, 1.2, 0.21]
  /** `turn` 0: the right pedal is at the top; it goes forward and down. */
  const pose = (turn: number) => {
    const j = body(HIP, { lumbar: dir(22), thorax: dir(30), head: dir(16), shrug: -8, ...straightDown })
    for (const s of S) {
      const a = turn + (s === 'R' ? 0 : 180), foot = footAt(17 + 14 * Math.cos((a - 305) * rad)), tilt = 19.3 * rad
      const sole: V = [foot[1], -foot[0], 0], under = add(mul(sole, Math.cos(tilt)), mul(foot, -Math.sin(tilt)))
      const ball = sub([CRANK[0] + ARM * Math.sin(a * rad), CRANK[1] + ARM * Math.cos(a * rad), side(s) * WIDE], mul(under, 0.042))
      leg(j, s, above(ball, foot), foot, [0.4, 0.1, 0]); arm(j, s, [GRIP[0], GRIP[1], side(s) * GRIP[2]], [0.75, -0.5, 0], [0.05, -1, side(s) * 0.35])
    }
    return j
  }
  const palms = pair(r3(unit([-0.5, -0.75, 0]))), inPalm = add(GRIP, mul(unit([-0.5, -0.75, 0]), 0.033)), beam = (from: V, to: V, width = 0.05) => ({ kind: 'beam', from, to, width })
  save('warmup-bike', {
    views: ['side'], steady: true, anchor: ['pelvis'], guided: ['ankleL', 'ankleR'], close_on: ['hipR', 'kneeR', 'ankleR', 'toeR', 'toeL', 'kneeL'], seen_from: [0.35, 0.12, 1],
    props: [{ kind: 'floor', from: -0.75, to: 0.85 }, { kind: 'crank', at: CRANK }, { kind: 'cushion', at: [HIP[0] - 0.04, HIP[1] - 0.125, 0], size: [0.27, 0.06, 0.17] },
      beam(CRANK, [HIP[0] - 0.04, HIP[1] - 0.16, 0]), beam(CRANK, [0.42, 0.62, 0]), beam([0.42, 0.04, 0], [0.42, 1.12, 0]), beam([0.42, 1.12, 0], r3([inPalm[0], inPalm[1], 0]), 0.04), beam([-0.34, 0.04, 0], [0.42, 0.04, 0]), beam(CRANK, [0, 0.04, 0]),
      beam([0.42, 0.03, -0.25], [0.42, 0.03, 0.25]), beam([-0.34, 0.03, -0.25], [-0.34, 0.03, 0.25]), { kind: 'bar', from: r3([inPalm[0], inPalm[1], -0.29]), to: r3([inPalm[0], inPalm[1], 0.29]) }],
    // About 55 turns a minute.
    poses: Array.from({ length: 24 }, (_, n) => ({ move: 0.045, hold: 0, ...(n % 12 ? { through: true } : {}), contacts: ['pelvis', 'handL', 'handR'], palms, joints: pose(n * 15) })),
  })
}

// ---------- Slow circles: neck, shoulders, then the right hip and ankle, standing on the left leg ----------
{
  const HANG: [V, V] = [[0.05, -1, 0.16], [0.13, -1, 0.09]], WIDE_ARMS: [V, V] = [[-0.12, -0.8, 0.62], [0, -0.85, 0.5]]
  const base = (shift = 0, head: V = dir(3), arms: [V, V] = HANG) => {
    const j = stand({ hip: [0, 0.925, shift], lean: 1, feet: { L: [0, 0.1], R: [0, 0.1] } }); j.head = add(j.neck, mul(unit(head), L.head)); for (const s of S) armAlong(j, s, ...arms); return j
  }
  /** The head leans 35 degrees forwards, 30 to a side, 25 back; `a` goes from forwards to the right, back and left. */
  const nod = (a: number): V => [Math.cos(a * rad) * Math.tan((Math.cos(a * rad) > 0 ? 35 : 25) * rad), 1, Math.sin(a * rad) * Math.tan(30 * rad)]
  /** Straight arms: hanging, forwards and up, overhead, then out to the sides and a little behind. */
  const swing = (v: V) => base(0, dir(3), [v, v])
  const shifted = -0.1
  const lifted = (thigh: V, shin: V, foot: V = add(mul(unit(shin), 0.33), across_(shin))) => {
    const j = base(shifted, dir(3), WIDE_ARMS); j.kneeR = add(j.hipR, mul(unit(thigh), L.thigh)); j.ankleR = add(j.kneeR, mul(unit(shin), L.shin)); j.toeR = add(j.ankleR, mul(unit(foot), L.foot)); return j
  }
  /** Straight ahead of the foot when it hangs at a right angle to the shin. */
  function across_(shin: V): V { const u = unit(shin); return mul([-u[1], u[0], 0], 1 / Math.max(0.3, Math.hypot(u[0], u[1])) * 0.94) }
  const L_ = ['ankleL', 'toeL'], on = (says: number, move: number, joints: Joints, contacts = FEET, stop?: number, face: V = [0, 0, -1]) => ({ move, hold: stop ?? 0, ...(stop === undefined ? { through: true } : {}), says, contacts, palms: pair(face), joints })
  const THIGH: V = [0.8, -0.6, 0.12], SHIN: V = [0.25, -1, 0]
  /** The foot turns in a circle of about 24 degrees round its resting direction. */
  const ankle = (a: number) => { const u = unit(SHIN), rest = unit([0.93, -0.12, 0]), up: V = [-u[0], -u[1], 0]; return lifted(THIGH, SHIN, add(rest, add(mul(up, 0.45 * Math.cos(a * rad) - 0.15), [0, 0, 0.45 * Math.sin(a * rad)]))) }
  save('warmup-circles', {
    views: ['front', 'side'], drawn_side: 'right', seen_from: [1, 0.12, 0.75], anchor: ['ankleL', 'toeL'], close_on: ['head', 'handL', 'handR', 'kneeR', 'ankleL'],
    props: [{ kind: 'floor', from: -0.6, to: 0.8 }],
    poses: [
      on(0, 0.9, base(0, nod(0)), FEET, 0.2),
      ...[45, 90, 135, 180, 225, 270, 315, 360].map(a => on(0, 0.6, base(0, nod(a)))),
      on(1, 0.7, base()), on(1, 0.6, swing([1, -0.35, 0.2])), on(1, 0.6, swing([0.75, 0.7, 0.2])), on(1, 0.6, swing([0.12, 1, 0.25]), FEET, 0.3),
      on(1, 1.1, swing([-0.12, 0.7, 0.75]), FEET, undefined, [1, 0.1, 0.1]), on(1, 1, swing([-0.2, 0, 1]), FEET, undefined, [0.6, -0.8, 0.12]), on(1, 0.8, swing([-0.2, -0.75, 0.65]), FEET, undefined, [0.3, -0.6, -0.7]), on(1, 0.6, base()),
      on(2, 0.9, base(shifted, dir(3), WIDE_ARMS)), on(2, 0.8, lifted([0.9, -0.35, 0.1], [0, -1, 0]), L_), on(2, 0.8, lifted([0.72, -0.12, 0.68], [-0.05, -1, 0]), L_, 0.2),
      on(2, 0.7, lifted([0.35, -0.72, 0.6], [-0.7, -0.7, 0.05]), L_), on(2, 0.7, lifted([-0.12, -0.95, 0.24], [-0.75, -0.65, 0]), L_), on(2, 0.6, lifted([-0.05, -1, 0.05], [-0.9, -0.5, 0]), L_), on(3, 0.8, lifted([0.45, -0.88, 0.08], [-0.55, -0.85, 0]), L_),
      on(3, 0.6, ankle(0), L_, 0.2), ...[45, 90, 135, 180, 225, 270, 315, 360].map(a => on(3, 0.35, ankle(a), L_)),
      on(3, 0.9, base(shifted, dir(3), WIDE_ARMS)), on(0, 0.7, base()),
    ],
  })
}

// ---------- Warm-up: the same rocking with the fingers towards the knees ----------
{
  const KNEE: V = [-0.5, 0.06, 0], WRIST: V = [0, 0.035, 0.19]
  const rock = (thigh: number) => {
    const b = (deg: number) => { const j = body([0, 0, 0], { lumbar: dir(deg - 3), thorax: dir(deg + 3), head: dir(deg + 4), shrug: -4, thigh: () => mul(dir(thigh), -1), shin: () => dir(269), foot: () => dir(266) }); return move(j, sub(KNEE, [j.kneeL[0], j.kneeL[1], 0])) }
    const gap = (deg: number) => Math.hypot(...sub(b(deg).shoulderR, WRIST)) - (L.upperArm + L.forearm - 0.0005)
    let lo = 60, hi = 118; if (gap(lo) * gap(hi) > 0) throw new Error('no trunk angle keeps the arms straight')
    for (let n = 0; n < 50; n++) { const mid = (lo + hi) / 2; if (gap(lo) * gap(mid) <= 0) hi = mid; else lo = mid }
    const j = b((lo + hi) / 2); for (const s of S) arm(j, s, [WRIST[0] - L.palm, WRIST[1], side(s) * WRIST[2]], [-1, 0, 0], [-1, -1, side(s) * 0.3]); return j
  }
  const contacts = ['wristL', 'wristR', 'handL', 'handR', 'kneeL', 'kneeR', 'ankleL', 'ankleR', 'toeL', 'toeR']
  save('warmup-palm-rock-reversed', {
    views: ['side'], anchor: ['kneeL', 'kneeR'], props: [{ kind: 'floor', from: -1.25, to: 0.5 }],
    poses: [{ move: 1.8, hold: 0.3, says: 0, contacts, joints: rock(16) }, { move: 1.8, hold: 0.8, contacts, joints: rock(1) }],
  })
}

// ---------- Banded external rotation, right arm, the elbow at shoulder height ----------
{
  const OUT = 62, POST: V = [1.05, 1.36, 0.2]
  /** `up`: how far the forearm has turned up from level, in degrees. The palm faces the way it came from. */
  const pose = (up: number) => {
    const j = stand({ hip: [0, 0.925, 0], lean: 1, feet: { L: [0, 0.13], R: [0, 0.13] } }), ahead = level(OUT - 90), a = up * rad
    armAlong(j, 'L', [0.02, -1, 0.16], [0.1, -1, 0.08]); armAlong(j, 'R', level(OUT, 1), add(mul(ahead, Math.cos(a)), [0, Math.sin(a), 0]))
    return { joints: j, palms: { R: r3(add(mul(ahead, Math.sin(a)), [0, -Math.cos(a), 0])), L: [0, 0, 1] as V } }
  }
  save('warmup-band-rotation', {
    views: ['side', 'front'], drawn_side: 'right', anchor: ANKLES, close_on: ['shoulderR', 'elbowR', 'wristR', 'handR', 'head'], seen_from: [0.2, 0.2, 1],
    props: [{ kind: 'floor', from: -0.45, to: 1.2 }, column(POST[0] + 0.03, POST[2], 1.9), { kind: 'cable', from: POST, to: 'R', grip: 'handle', elastic: true }],
    poses: [{ move: 2, hold: 0.3, says: 0, contacts: FEET, ...pose(-5) }, { move: 1.2, hold: 0.7, contacts: FEET, ...pose(86) }],
  })
}

// ---------- Kneeling with the elbows on a bench, sinking the chest ----------
{
  const TOP = 0.45, KNEE: V = [0, 0.06, 0], WIDE = 0.17
  /** `drop`: how far the shoulders are below the elbows. The hips stay above the knees, `back` degrees behind them. */
  const trunk = (back: number, deg: number, arch: number) => { const j = body([0, 0, 0], { lumbar: dir(deg - arch), thorax: dir(deg + arch), head: dir(deg + 45), shrug: 16, thigh: () => mul(dir(-back), -1), shin: () => dir(269), foot: () => dir(266) }); return move(j, sub(KNEE, [j.kneeL[0], j.kneeL[1], 0])) }
  const place = (drop: number, arch: number, back: number) => { let lo = 60, hi = 125; for (let n = 0; n < 50; n++) { const mid = (lo + hi) / 2; if (trunk(back, mid, arch).shoulderR[1] > TOP + 0.042 - drop) lo = mid; else hi = mid } return trunk(back, (lo + hi) / 2, arch) }
  const high = place(-0.1, 0, 3), ELBOW: V = [high.shoulderR[0] + Math.sqrt(L.upperArm ** 2 - 0.1 ** 2 - (high.shoulderR[2] - WIDE) ** 2), TOP + 0.042, WIDE], fore = unit([-0.12, 1, -0.12])
  /** The hips move so that the shoulders stay one upper arm away from the elbows. */
  const pose = (drop: number, arch: number) => {
    let lo = -12, hi = 25; const far = (b: number) => len(sub(place(drop, arch, b).shoulderR, ELBOW)) - L.upperArm
    for (let n = 0; n < 50; n++) { const mid = (lo + hi) / 2; if (far(mid) < 0) lo = mid; else hi = mid }
    const j = place(drop, arch, (lo + hi) / 2)
    for (const s of S) { const m = (v: V): V => [v[0], v[1], side(s) * v[2]]; j[`elbow${s}`] = m(ELBOW); j[`wrist${s}`] = add(m(ELBOW), mul(m(fore), L.forearm)); j[`hand${s}`] = add(j[`wrist${s}`], mul(m(fore), L.palm)) }
    return j
  }
  const contacts = ['kneeL', 'kneeR', 'ankleL', 'ankleR', 'toeL', 'toeR', 'elbowL', 'elbowR', 'handL', 'handR'], palms = INWARD, x = ELBOW[0] + 0.135
  save('warmup-chest-sink', {
    views: ['side'], anchor: ['kneeL', 'kneeR'], close_on: ['head', 'shoulderR', 'elbowR', 'handR', 'waist'], seen_from: [0.25, 0.14, 1],
    props: [{ kind: 'floor', from: -0.65, to: 1.3 }, { kind: 'cushion', at: r3([x, TOP - 0.04, 0]), size: [0.3, 0.08, 1.1] }, ...[-0.42, 0.42].map(z => ({ kind: 'beam', from: r3([x, 0.02, z]), to: r3([x, TOP - 0.08, z]), width: 0.05 }))],
    poses: [{ move: 1, hold: 0.6, says: 0, contacts, palms, joints: pose(-0.1, 0) }, { move: 1, hold: 0, through: true, says: 1, contacts, palms, joints: pose(-0.03, 2) }, { move: 1.2, hold: 3, says: 1, contacts, palms, joints: pose(0.025, 4) }, { move: 1, hold: 0, through: true, says: 0, contacts, palms, joints: pose(-0.03, 2) }],
  })
}

// ---------- One light dumbbell, the right forearm on a bench: curling the wrist, and tilting it from side to side ----------
{
  const TOP = 0.45, WIDE = 0.17
  const j0 = body([0, 0, 0], { lumbar: dir(46), thorax: dir(54), head: dir(66), shrug: -8, thigh: () => mul(dir(-28), -1), shin: () => dir(269), foot: () => dir(266) })
  move(j0, sub([0, 0.06, 0], [j0.kneeL[0], j0.kneeL[1], 0]))
  const sh = j0.shoulderR, y = TOP + 0.042, ex = sh[0] + Math.sqrt(L.upperArm ** 2 - (sh[1] - y) ** 2 - (sh[2] - WIDE) ** 2), far = ex + L.forearm - 0.05
  const pose = (bend: number) => {
    const j = structuredClone(j0)
    for (const s of S) { const z = side(s) * WIDE, right = s === 'R'; j[`elbow${s}`] = [ex, y, z]; const flat = unit([1, -0.03, 0]); j[`wrist${s}`] = add(j[`elbow${s}`], mul(flat, L.forearm)); j[`hand${s}`] = add(j[`wrist${s}`], mul(right ? [Math.cos(bend * rad), Math.sin(bend * rad), 0] : flat, L.palm)) }
    return j
  }
  const contacts = ['kneeL', 'kneeR', 'ankleL', 'ankleR', 'elbowL', 'elbowR', 'wristL', 'wristR', 'handL'], LEFT: V = [0, -1, 0]
  const common = (seen: V) => ({ views: ['side'], drawn_side: 'right', seen_from: seen, anchor: ['kneeL', 'kneeR'], close_on: ['elbowR', 'wristR', 'handR'],
    props: [{ kind: 'floor', from: -0.6, to: 0.9 }, { kind: 'cushion', at: r3([far - 0.15, TOP - 0.04, 0]), size: [0.3, 0.08, 1.1] }, ...[-0.42, 0.42].map(z => ({ kind: 'beam', from: r3([far - 0.15, 0.02, z]), to: r3([far - 0.15, TOP - 0.08, z]), width: 0.05 })), { kind: 'dumbbell', to: 'R' }] })
  const up = (b: number): V => r3([-Math.sin(b * rad), Math.cos(b * rad), -0.15])
  save('warmup-wrist-curl', { ...common([0.5, 0.35, 1]), poses: [{ move: 2, hold: 0.3, says: 0, contacts, palms: { R: up(-45), L: LEFT }, joints: pose(-45) }, { move: 1.4, hold: 0.4, contacts, palms: { R: up(45), L: LEFT }, joints: pose(45) }] })
  const inward = { R: [0, 0, -1] as V, L: LEFT }
  save('warmup-wrist-tilt', { ...common([0.35, 0.25, 1]), poses: [{ move: 1.6, hold: 0.4, says: 0, contacts, palms: inward, joints: pose(-28) }, { move: 1.6, hold: 0.4, contacts, palms: inward, joints: pose(20) }] })
}

// ---------- Sitting with both knees bent, dropping them from side to side ----------
{
  const HIP: V = [0, 0.105, 0], ANKLE: V = [0.565, 0.085, 0.3], REACH = Math.sqrt(L.thigh ** 2 + L.shin ** 2)
  /** `tip`: how far the knees have dropped to the right, in degrees. The outer knee goes further than the one that turns in. */
  const pose = (tip: number) => {
    const roll = tip / 75, j = body(HIP, { lumbar: dir(-20), thorax: dir(-14), head: dir(2), shrug: -4, ...straightDown })
    for (const s of S) {
      const outer = side(s) * tip > 0, a = tip * (outer ? 1 : 0.74) * rad, hip = j[`hip${s}`], flat = Math.abs(roll)
      const at: V = [0, ANKLE[1] - 0.025 * flat, side(s) * ANKLE[2]]; at[0] = hip[0] + Math.sqrt(REACH ** 2 - (at[1] - hip[1]) ** 2 - (at[2] - hip[2]) ** 2)
      const line = unit(sub(at, hip)), lay = (v: V): V => { const w = unit(sub(v, mul(line, dot(v, line)))), k = cross(line, w); return add(mul(w, Math.cos(a)), mul(k, Math.sin(a))) }
      const rise = lay([0, 1, 0]), along = L.thigh ** 2 / REACH, out = L.thigh * L.shin / REACH
      j[`knee${s}`] = add(hip, add(mul(line, along), mul(rise, out))); j[`ankle${s}`] = at
      // The foot keeps its angle to the shin and rolls onto its edge.
      j[`toe${s}`] = add(at, mul(unit(add(mul(line, 0.94), mul(rise, -0.33 + 0.1 * flat))), L.foot))
      arm(j, s, [-0.24, 0.035, side(s) * 0.29], [-0.6, 0, side(s) * 0.8], [-0.8, -0.6, side(s) * 0.3])
    }
    return j
  }
  const contacts = ['pelvis', 'handL', 'handR'], stop = (tip: number, says: number, hold: number, move = 1.2) => ({ move, hold, says, contacts, joints: pose(tip) }), by = (tip: number, says: number) => ({ move: 0.6, hold: 0, through: true, says, contacts, joints: pose(tip) })
  save('warmup-hip-rotation', {
    views: ['front', 'side'], look_down: 28, seen_from: [1, 0.5, 0.35], anchor: ['pelvis'], guided: ['ankleL', 'ankleR'], close_on: ['hipL', 'hipR', 'kneeL', 'kneeR', 'toeL', 'toeR'],
    props: [{ kind: 'floor', from: -0.7, to: 1 }],
    poses: [stop(0, 0, 0.4, 0.6), by(38, 1), stop(75, 1, 0.6, 0.6), by(38, 2), by(0, 2), by(-38, 2), stop(-75, 2, 0.6, 0.6), by(-38, 0)],
  })
}

// ---------- What to do when the equipment is taken: poses/<exercise-id>.substitute.json ----------
// ---------- Side plank with hip dips, lying on the left side, seen from the front ----------
{
  const lean = (deg: number): V => [0, Math.cos(deg * rad), -Math.sin(deg * rad)], rightOf = (deg: number): V => [0, Math.sin(deg * rad), Math.cos(deg * rad)]
  const ANKLE: V = [0, 0.055, 0.7], ELBOW: V = [0, 0.045, 0]
  /** `legs`: how far the line from the feet to the hips is from upright; the trunk is turned until the left shoulder stands on its elbow. */
  const place = (legs: number, trunk: number, elbow: V) => {
    const line = mul(lean(legs), -1), j = body([0, 0, 0], { lumbar: lean((legs + trunk) / 2), thorax: lean(trunk), head: lean(trunk + 2), right: rightOf(trunk), hipRight: rightOf(legs), shrug: -4, thigh: () => line, shin: () => line, foot: () => add([0.94, 0, 0], mul(line, 0.33)) })
    move(j, sub(ANKLE, j.ankleL))
    // The right foot lies on the left one.
    leg(j, 'R', add(ANKLE, add(mul(rightOf(legs), 0.085), mul(lean(legs), 0.012))), add([0.94, 0, 0], mul(line, 0.33)), [0.3, 0, 0])
    j.elbowL = elbow; j.wristL = add(elbow, [L.forearm, 0, 0]); j.handL = add(j.wristL, [L.palm, 0, 0])
    const along = mul(lean(trunk), -1); for (const [a, b, l, tilt] of [['shoulderR', 'elbowR', L.upperArm, 0.1], ['elbowR', 'wristR', L.forearm, 0.02], ['wristR', 'handR', L.palm, 0]] as const) j[b] = add(j[a], mul(unit(add(along, mul(rightOf(trunk), tilt))), l))
    return j
  }
  // One line from the feet to the head: the lean at which the left shoulder is an upper arm above its elbow.
  let steep = 60, flat = 89; for (let n = 0; n < 50; n++) { const mid = (steep + flat) / 2; if (place(mid, mid, ELBOW).shoulderL[1] > ELBOW[1] + L.upperArm - 0.0005) steep = mid; else flat = mid }
  const LINE = (steep + flat) / 2, at: V = [0, ELBOW[1], place(LINE, LINE, ELBOW).shoulderL[2]]
  const pose = (legs: number) => { let lo = 40, hi = 115; for (let n = 0; n < 50; n++) { const mid = (lo + hi) / 2; if (len(sub(place(legs, mid, at).shoulderL, at)) > L.upperArm) lo = mid; else hi = mid } const j = place(legs, (lo + hi) / 2, at); console.log('side plank: legs', legs, 'trunk', lo.toFixed(1), 'arm', len(sub(j.shoulderL, at)).toFixed(3), 'hip', j.hipL[1].toFixed(3)); return j }
  const contacts = ['elbowL', 'wristL', 'handL', 'ankleL', 'toeL'], palms = { L: [0, -1, 0], R: [0, -1, 0] }
  save('side-bend-45.substitute', {
    views: ['front'], drawn_side: 'left', look_down: 12, anchor: ['ankleL'], one_side: { obliques: 'L', glutes: 'L', 'side-delts': 'L' }, seen_from: [1, 0.12, -0.25],
    props: [{ kind: 'floor', from: -0.4, to: 0.6 }],
    poses: [{ move: 1.2, hold: 0.6, contacts, palms, joints: pose(LINE) }, { move: 1.8, hold: 0.3, contacts, palms, joints: pose(LINE + 10) }],
  })
}

// ---------- Push-up with an extra push at the top ----------
{
  const LONG = L.thorax + L.lumbar + L.thigh + L.shin, TOE = -1.18, WRIST: V = [-0.03, 0.035, 0.25]
  const pose = (slope: number, blades: number, elbow: V) => {
    const up = dir(90 - slope), down = mul(up, -1), foot = dir(270 - slope - 90 + 6), ankle = sub([TOE, BALL, 0], mul(foot, L.foot))
    const j = body([0, 0, 0], { lumbar: up, thorax: up, head: dir(84 - slope), shrug: -11, thigh: () => down, shin: () => down, foot: () => foot })
    move(j, sub(add(ankle, mul(up, LONG)), j.neck)); reachForward(j, blades)
    for (const s of S) arm(j, s, [WRIST[0] + L.palm, WRIST[1], side(s) * WRIST[2]], [1, 0, 0], [elbow[0], elbow[1], side(s) * elbow[2]])
    return j
  }
  /** The highest position in which the hands still reach the floor. */
  const tall = (blades: number) => { let lo = 5, hi = 40; for (let n = 0; n < 40; n++) { const mid = (lo + hi) / 2; try { pose(mid, blades, [-0.3, 0, 0.05]); lo = mid } catch { hi = mid } } return pose(lo - 0.12, blades, [-0.3, 0, 0.05]) }
  const contacts = ['handL', 'handR', 'wristL', 'wristR', 'toeL', 'toeR'], bent: V = [-0.75, 0.3, 0.65], half = pose(12, 0, bent), top = tall(-6)
  save('cable-punch.substitute', {
    views: ['side'], anchor: ['toeL', 'toeR'], toes_flat: ['L', 'R'], props: [{ kind: 'floor', from: -1.5, to: 0.65 }],
    poses: [
      { move: 0.7, hold: 0.3, contacts, joints: top }, { move: 0.9, hold: 0, through: true, says: 1, contacts, joints: half }, { move: 0.9, hold: 0.2, says: 1, contacts, joints: pose(4.5, -8, bent) },
      { move: 0.6, hold: 0, through: true, says: 2, contacts, joints: half }, { move: 0.7, hold: 0.2, says: 2, contacts, joints: top }, { move: 0.7, hold: 1, says: 3, contacts, joints: tall(16) },
    ],
  })
}

// ---------- One leg at a time on the leg press: the right leg works, the left foot stands on the floor ----------
{
  const HIP: V = [0, 0.42, 0], TRUNK = -72, HOLD = [-0.02, 0.33, 0.3] as const, way = dir(45), sole = dir(-45)
  const pose = (far: number) => {
    const j = body(HIP, { lumbar: dir(TRUNK), thorax: dir(TRUNK), head: dir(TRUNK + 14), shrug: -12, ...straightDown })
    leg(j, 'R', add(add(HIP, add(mul(way, far), mul(sole, 0.168))), [0, 0, 0.11]), add(dir(45 - 90 + FLAT), [0, 0, 0.08]), [-0.3, 0.6, 0.06])
    leg(j, 'L', [0.42, FLOOR_ANKLE, -0.2], unit([0.94, -0.33, -0.15]), [0.4, 0.4, -0.1])
    return holdOn(j, ...HOLD)
  }
  const mid = add(HIP, mul(dir(TRUNK), 0.3)), back = dir(TRUNK - 90), rail = (d: number, z: number): V => r3(add(add(HIP, mul(way, d)), add(mul(sole, -0.07), [0, 0, z]))), contacts = ['pelvis', 'handL', 'handR', 'ankleL', 'toeL']
  save('leg-press-45.substitute', {
    views: ['side'], drawn_side: 'right', one_side: { quads: 'R', glutes: 'R' }, seen_from: [-0.25, 0.35, 1], anchor: ['pelvis'], guided: ['ankleR'],
    props: [{ kind: 'floor', from: -0.95, to: 1.25 }, { kind: 'cushion', at: r3(add(mid, mul(back, 0.15))), size: [0.08, 0.8, 0.44], tilt: TRUNK }, { kind: 'cushion', at: [0.05, 0.27, 0], size: [0.24, 0.08, 0.44], tilt: -12 },
      ...[-0.36, 0.36].flatMap(z => [{ kind: 'beam', from: rail(0.3, z), to: rail(1.2, z), width: 0.05 }, { kind: 'beam', from: rail(1.2, z), to: [rail(1.2, z)[0], 0.02, z], width: 0.05 }]), { kind: 'beam', from: r3(add(mid, mul(back, 0.2))), to: [r3(mid)[0] - 0.05, 0.02, 0], width: 0.07 },
      { kind: 'rider', on: ['ankleR'], by: r3(add(add(mul(way, FLOOR_ANKLE + 0.02), mul(sole, 0.02)), [0, 0, -0.11])), size: [0.04, 0.52, 0.66], tilt: -45, hard: true }, ...handles(...HOLD)],
    poses: [{ move: 1.3, hold: 0.4, contacts, palms: INWARD, joints: pose(0.823) }, { move: 2.4, hold: 0.3, contacts, palms: INWARD, joints: pose(0.6) }],
  })
}

// ---------- Tibialis raise, seated, a plate on the toes ----------
{
  const HIP: V = [0, 0.5, 0], FOOT = 0.46
  const pose = (lift: number) => {
    const c = Math.cos(lift * rad), n = Math.sin(lift * rad), j = body(HIP, { lumbar: dir(2), thorax: dir(2), head: dir(8), shrug: -12, ...straightDown })
    // The foot turns about the back of the heel, as in the standing version.
    for (const s of S) { leg(j, s, [FOOT - 0.05 + 0.05 * c - 0.07 * n, FLOOR_ANKLE - 0.07 + 0.05 * n + 0.07 * c, side(s) * 0.095], footAt(-lift), [0.4, 0.3, 0]); arm(j, s, [0.24, 0.615, side(s) * 0.13], [0.9, -0.35, -side(s) * 0.1], [-0.6, -0.6, side(s) * 0.6]) }
    return j
  }
  save('tibialis-raise.substitute', {
    views: ['side'], anchor: ['pelvis'], guided: ANKLES,
    props: [{ kind: 'floor', from: -0.45, to: 0.95 }, { kind: 'cushion', at: [-0.02, 0.365, 0], size: [0.34, 0.08, 0.9] }, ...[-0.36, 0.36].map(z => ({ kind: 'beam', from: [-0.02, 0.02, z], to: [-0.02, 0.325, z], width: 0.05 })),
      { kind: 'rider', on: ['toeL', 'toeR'], by: [0.025, 0.047, 0], size: [0.16, 0.03, 0.3], hard: true, on_feet: true }],
    poses: [{ move: 2.5, hold: 0.3, contacts: ['pelvis'], palms: pair([0, -1, 0]), joints: pose(0) }, { move: 0.9, hold: 0.7, contacts: ['pelvis'], palms: pair([0, -1, 0]), joints: pose(24) }],
  })
}

// ---------- Lying with the chest on an incline bench: dumbbell row and Y-raise ----------
/** The chest on a bench that leans `lean` degrees from upright, the balls of the feet on the floor behind. */
const onBench = (lean: number) => {
  const j = body([0, 0, 0], { lumbar: dir(lean), thorax: dir(lean), head: dir(lean - 8), shrug: -12, thigh: s => add(dir(lean + 178), [0, 0, side(s) * 0.06]), shin: s => add(dir(lean + 184), [0, 0, side(s) * 0.06]), foot: () => footOn(lean + 184, 6) })
  return move(j, [0, BALL - j.toeL[1], 0])
}
const pads = (j: Joints, lean: number) => {
  const front = dir(lean + 90), at = (d: number, f: number): V => r3(add(add(j.pelvis, mul(dir(lean), d)), mul(front, f)))
  const low: V = at(-0.02, 0.2), high: V = at(0.4, 0.2), foot = r3([(low[0] + high[0]) / 2, 0.03, 0])
  return [{ kind: 'cushion', at: at(0.19, 0.15), size: [0.07, 0.56, 0.28], tilt: lean }, { kind: 'beam', from: low, to: high, width: 0.05 }, { kind: 'beam', from: high, to: r3([high[0] + 0.05, 0.03, 0]), width: 0.05 }, { kind: 'beam', from: low, to: r3([low[0], 0.03, 0]), width: 0.05 }, { kind: 'beam', from: r3([low[0] - 0.1, 0.03, 0]), to: r3([high[0] + 0.15, 0.03, 0]), width: 0.06 }, { kind: 'beam', from: [foot[0], 0.03, -0.25], to: [foot[0], 0.03, 0.25], width: 0.05 }]
}
{
  const LEAN = 52, pose = (blades: number, upper: V, fore: V) => { const j = reachForward(onBench(LEAN), blades); for (const s of S) armAlong(j, s, upper, fore); return j }
  const contacts = ['pelvis', 'toeL', 'toeR'], palms = INWARD, base = onBench(LEAN), wide = r3([base.toeL[0] - 0.25, 0, 0])[0]
  save('chest-supported-row.substitute', {
    views: ['side'], anchor: ['pelvis'], toes_flat: ['L', 'R'], props: [{ kind: 'floor', from: wide, to: 1.05 }, ...pads(base, LEAN), ...BELLS],
    poses: [{ move: 2, hold: 0.4, contacts, palms, joints: pose(12, [0.05, -1, 0.14], [0.02, -1, 0]) }, { move: 1, hold: 1, contacts, palms, joints: pose(-10, [-0.8, 0.1, 0.42], [0.02, -1, -0.02]) }],
  })
  const TILT = 56, flat = onBench(TILT), raise = (shrug: number, d: V) => { const j = onBench(TILT), up = dir(TILT); for (const s of S) { j[`shoulder${s}`] = add(j.neck, mul(add(mul([0, 0, side(s)], Math.cos(shrug * rad)), mul(up, Math.sin(shrug * rad))), L.shoulder)); armAlong(j, s, d, d) } return j }
  const low: V = [0.06, -1, 0.1], way: V = [0.8, -0.35, 0.5], high: V = add(mul(dir(TILT - 4), 0.86), [0, 0, 0.5]), half = { move: 0.7, hold: 0, through: true, contacts, palms: pair(facing(way, [0, 0, -1])), joints: raise(-8, way) }
  save('cable-y-raise.substitute', {
    views: ['front'], look_down: 28, seen_from: [-0.75, 0.75, 0.6], anchor: ['pelvis'], toes_flat: ['L', 'R'], props: [{ kind: 'floor', from: r3([flat.toeL[0] - 0.25, 0, 0])[0], to: 1.05 }, ...pads(flat, TILT), ...BELLS],
    poses: [{ move: 1.1, hold: 0.3, contacts, palms: pair(facing(low, [0, 0, -1])), joints: raise(-12, low) }, { ...half, says: 1 }, { move: 0.7, hold: 0.7, says: 1, contacts, palms: pair(facing(high, [0, 0, -1])), joints: raise(2, high) }, { ...half, move: 1.1, says: 2 }],
  })
}

// ---------- Lat pulldown at a machine ----------
{
  const HIP: V = [0, 0.52, 0], WIDE = 0.36, PULLEY: V = [0.24, 2.12, 0]
  const pose = (back: number, shrug: number, hand: V, d: V, elbow: V) => {
    const j = body(HIP, { lumbar: dir(-back), thorax: dir(-back), head: dir(-back + 3), shrug, thigh: s => [1, -0.03, side(s) * 0.2], shin: s => [0.02, -1, side(s) * 0.03], foot: s => [1, -0.36, side(s) * 0.15] })
    for (const s of S) arm(j, s, [hand[0], hand[1], side(s) * hand[2]], [d[0], d[1], side(s) * d[2]], [elbow[0], elbow[1], side(s) * elbow[2]])
    return j
  }
  const contacts = ['pelvis', ...FEET], palms = pair([1, 0, 0])
  save('one-arm-cable-pulldown.substitute', {
    views: ['side', 'front'], anchor: ['pelvis'], guided: ['handL', 'handR'],
    props: [{ kind: 'floor', from: -0.5, to: 0.95 }, { kind: 'cushion', at: [0.04, 0.385, 0], size: [0.36, 0.07, 0.34] }, { kind: 'beam', from: [0.04, 0.02, 0], to: [0.04, 0.35, 0], width: 0.08 }, column(0.78, 0, 2.2), { kind: 'beam', from: [0.78, 2.19, 0], to: [PULLEY[0], 2.19, 0], width: 0.06 },
      { kind: 'beam', from: [0.78, 0.67, 0], to: [0.32, 0.67, 0], width: 0.05 }, { kind: 'beam', from: [0.32, 0.67, -0.24], to: [0.32, 0.67, 0.24], width: 0.1, soft: true }, { kind: 'cable', from: PULLEY, to: 'both', grip: 'bar' }],
    poses: [{ move: 2, hold: 0.5, contacts, palms, joints: pose(4, 8, [0.14, 1.585, WIDE], [0.05, 1, 0.05], [0.1, 0.5, 1]) }, { move: 1.2, hold: 0.7, contacts, palms, joints: pose(12, -16, [0.125, 1.07, WIDE], [0.12, 1, 0], [-0.3, -1, 0.35]) }],
  })
}

// ---------- Band pull-apart ----------
{
  const pose = (deg: number, blades: number) => { const j = reachForward(stand({ hip: [0, 0.925, 0], lean: 1, feet: { L: [0, 0.13], R: [0, 0.13] } }), blades); for (const s of S) armAlong(j, s, level(deg, 5), level(deg, 4)); return j }
  save('face-pull.substitute', {
    views: ['front', 'side'], look_down: 14, level_arms: true, anchor: ANKLES, props: [{ kind: 'floor', from: -0.4, to: 0.9 }, { kind: 'stretch' }],
    poses: [{ move: 2, hold: 0.3, contacts: FEET, palms: pair([0, -1, 0]), joints: pose(1, 8) }, { move: 1, hold: 0.8, contacts: FEET, palms: pair([0, -1, 0]), joints: pose(72, -8) }],
  })
}

// ---------- Step-up, the right foot on the box ----------
{
  const BOX = 0.34, FOOT: V = [0.36, BOX + FLOOR_ANKLE, 0.1]
  const pose = (hip: V, lean: number, left: V, heel: number) => {
    const j = body(hip, { lumbar: dir(lean), thorax: dir(lean), head: dir(lean * 0.5), shrug: -13, ...straightDown })
    leg(j, 'R', FOOT, footAt(), [0.4, 0.1, 0]); leg(j, 'L', left, footAt(heel), [0.4, -0.2, 0]); for (const s of S) armAlong(j, s, [0, -1, 0.16], [0.03, -1, 0.05]); return j
  }
  const contacts = ['ankleR', 'toeR'], way = (says: number, move: number) => ({ move, hold: 0, through: true, says, contacts, palms: INWARD, joints: pose([0.25, 1.09, 0], 20, [0.0, 0.5, -0.1], 40) })
  save('split-squat.substitute', {
    views: ['side'], drawn_side: 'right', one_side: { quads: 'R', glutes: 'R' }, seen_from: [0.6, 0.15, 1], anchor: ['pelvis'], toes_flat: ['L'],
    props: [{ kind: 'floor', from: -0.6, to: 0.95 }, { kind: 'cushion', at: [0.42, BOX / 2, 0], size: [0.44, BOX, 0.56], hard: true }, ...BELLS, { kind: 'straps' }],
    poses: [{ move: 1.2, hold: 0.4, contacts, palms: INWARD, joints: pose([0.03, 0.9, 0], 16, above([-0.02, BALL, -0.1], footAt(12)), 12) }, way(1, 0.8), { move: 0.7, hold: 0.6, says: 1, contacts, palms: INWARD, joints: pose([0.355, BOX + 0.922, 0], 3, [0.36, BOX + FLOOR_ANKLE, -0.1], 0) }, way(2, 1.1)],
  })
}

// ---------- Lying leg curl ----------
{
  const HIP: V = [0, 0.72, 0], HOLD = [0.8, 0.47, 0.17] as const
  const pose = (bend: number) => holdOn(body(HIP, { lumbar: dir(90), thorax: dir(88), head: dir(78), shrug: -8, thigh: () => dir(269), shin: () => dir(269 + bend), foot: () => footOn(269 + bend, 12) }), ...HOLD)
  const contacts = ['pelvis', 'kneeL', 'kneeR', 'handL', 'handR'], start = pose(6), knee = r3([start.kneeR[0], start.kneeR[1], 0])
  save('back-extension-45.substitute', {
    views: ['side'], anchor: ['pelvis'], seen_from: [-0.35, 0.55, 1],
    props: [{ kind: 'floor', from: -1.15, to: 1.05 }, { kind: 'cushion', at: [0.13, 0.555, 0], size: [0.98, 0.08, 0.36] }, ...[-0.25, 0.5].map(x => ({ kind: 'beam', from: [x, 0.02, 0], to: [x, 0.515, 0], width: 0.07 })), { kind: 'beam', from: [-0.45, 0.03, 0], to: [0.75, 0.03, 0], width: 0.06 },
      ...handles(...HOLD), { kind: 'roller', bone: ['kneeR', 'ankleR'], share: 0.86, front: -0.08, side: -0.095, lies: 'across', length: 0.38, width: 0.1, pivot: knee }],
    poses: [{ move: 2.5, hold: 0.4, contacts, palms: INWARD, joints: start }, { move: 1.2, hold: 0.8, contacts, palms: INWARD, joints: pose(112) }],
  })
}

// ---------- Knee drive lying down, a band from the right foot to a post beyond the feet ----------
{
  const pose = (thigh: V, shin: V) => {
    const j = body([0, 0.115, 0], { lumbar: [-1, -0.02, 0], thorax: [-1, 0.02, 0], head: [-1, 0.1, 0], shrug: -10, thigh: s => s === 'R' ? thigh : [1, -0.035, -0.04], shin: s => s === 'R' ? shin : [1, -0.03, -0.02], foot: s => s === 'R' ? [0.3, 0.95, 0] : [0.35, 0.93, 0] })
    for (const s of S) armAlong(j, s, [1, -0.12, 0.3], [1, -0.08, 0.06]); return j
  }
  const contacts = ['pelvis', 'waist', 'neck', 'ankleL', 'toeL', 'handL', 'handR'], palms = pair([0, -1, 0])
  save('cable-knee-drive.substitute', {
    views: ['side'], drawn_side: 'right', one_side: { 'hip-flexors': 'R' }, seen_from: [0.35, 0.45, 1], anchor: ['pelvis'],
    props: [{ kind: 'floor', from: -1.05, to: 1.6 }, column(1.5, 0.095, 0.6), { kind: 'cable', from: [1.47, 0.16, 0.095], to: 'R', grip: 'ankle', elastic: true }],
    poses: [{ move: 2.2, hold: 0.3, contacts, palms, joints: pose([1, 0.1, 0], [1, 0.03, 0]) }, { move: 1.1, hold: 0.7, contacts, palms, joints: pose([-0.32, 1, 0.03], [1, 0.04, 0]) }],
  })
}

// ---------- Standing still, for the body map only ----------
{
  const j = body([0, 0.93, 0], { lumbar: dir(0), thorax: dir(0), head: dir(3), shrug: -12, thigh: s => [0, -1, side(s) * 0.07], shin: s => [0, -1, side(s) * 0.05], foot: s => [0.8, -0.35, side(s) * 0.25] })
  for (const s of S) arm(j, s, [0.04, 0.8, side(s) * 0.36], [0.05, -1, side(s) * 0.05], [-0.1, -1, side(s) * 0.5])
  const pose = { move: 0, hold: 1, contacts: [], joints: j }
  save('standing', { views: ['front'], anchor: ['pelvis'], props: [], poses: [pose, pose] })
}
