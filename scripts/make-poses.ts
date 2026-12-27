// Writes the numeric key poses in poses/ from body angles. Edit the angles here, then run `npm run make-poses`.
// Angles are in degrees. Axes: x forward, y up, z to the person's right when they stand facing x.
import { writeFileSync } from 'node:fs'
import { add, centreOfMass, mul, reach, sub, unit, type Joint, type Joints, type V } from '../src/motion/skeleton.ts'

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
    views: ['front'], anchor: ['ankleL', 'ankleR'], held: ['handL', 'handR'], one_side: { obliques: 'R', glutes: 'R' },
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

// ---------- Standing still, for the body map only ----------
{
  const j = body([0, 0.93, 0], { lumbar: dir(0), thorax: dir(0), head: dir(3), shrug: -12, thigh: s => [0, -1, side(s) * 0.07], shin: s => [0, -1, side(s) * 0.05], foot: s => [0.8, -0.35, side(s) * 0.25] })
  for (const s of S) arm(j, s, [0.04, 0.8, side(s) * 0.36], [0.05, -1, side(s) * 0.05], [-0.1, -1, side(s) * 0.5])
  const pose = { move: 0, hold: 1, contacts: [], joints: j }
  save('standing', { views: ['front'], anchor: ['pelvis'], props: [], poses: [pose, pose] })
}
