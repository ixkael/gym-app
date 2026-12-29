import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { loadFromDisk } from '../../src/data/load-node.ts'
import { validate } from '../../src/data/validate.ts'
import { draw, MUSCLES, TENDON_NAMES } from '../../src/motion/draw.ts'
import type { PoseFile } from '../../src/motion/schema.ts'
import { crankAt } from '../../src/motion/kit.ts'
import { bandPoints, handAt } from '../../src/motion/hand.ts'
import { allMovements, exerciseMovement, substituteMovement } from '../../src/ui/Motion.tsx'
import { armFront, BONES, centreOfMass, chestFrame, dot, duration, figureAt, JOINTS, len, lerp, momentAt, sub, timeOf, unit, type Joints, type V } from '../../src/motion/skeleton.ts'

const { data } = loadFromDisk(process.cwd())
const files = Object.entries(data.poses)
const copy = (f: PoseFile): PoseFile => structuredClone(f)
const times = (f: PoseFile) => Array.from({ length: 400 }, (_, i) => duration(f) * i / 400)

// Each check returns its worst error, so it can also be shown to fail on a broken pose.
/** Largest change of any bone length, as a share of its length: in the key poses and over the loop. */
function stretch(f: PoseFile) {
  const first = f.poses[0].joints, all = [...f.poses.map(p => p.joints), ...times(f).map(t => figureAt(f, t).joints)]
  return Math.max(...all.flatMap(j => BONES.map(([a, b]) => Math.abs(len(sub(j[a], j[b])) / len(sub(first[a], first[b])) - 1))))
}
/** Furthest any fixed hand, knee or foot strays from where it stands, in metres. */
function slip(f: PoseFile) {
  let worst = 0
  for (const t of times(f)) {
    const { from, to } = momentAt(f, t), j = figureAt(f, t).joints
    for (const k of f.poses[from].contacts) if (f.poses[to].contacts.includes(k)) worst = Math.max(worst, len(sub(j[k], f.poses[from].joints[k])))
  }
  return worst
}
/** Largest step of any joint in one sixtieth of a second, in metres. */
function jump(f: PoseFile) {
  let worst = 0
  for (let t = 0; t < duration(f); t += 1 / 60) { const a = figureAt(f, t).joints, b = figureAt(f, t + 1 / 60).joints; for (const k of JOINTS) worst = Math.max(worst, len(sub(a[k], b[k]))) }
  return worst
}
const inChest = (j: Joints, p: V) => { const c = chestFrame(j), o = sub(p, j.neck); return [dot(o, c.up), dot(o, c.right), dot(o, c.forward)] as V }

it('every exercise of the week has a picture', () => {
  for (const s of Object.keys(data.programme.sessions)) for (const i of data.programme.sessions[s].items) {
    const stage = data.programme.settings_defaults.skill_stages[i.exercise], m = exerciseMovement(data, data.exercises[i.exercise], stage)
    expect(m, i.exercise).not.toBeNull()
    // Each key position has its own words.
    m!.file.poses.forEach((p, n) => expect(m!.texts[p.says ?? n], `${i.exercise} position ${n + 1}`).toBeTruthy())
  }
})

it('every exercise, stage and replacement has a picture and tips', () => {
  expect(loadFromDisk(process.cwd()).warnings).toEqual([])
  let replaced = 0
  for (const x of Object.values(data.exercises)) {
    for (const stage of x.stages ? Object.keys(x.stages) : [null]) { expect(exerciseMovement(data, x, stage), x.id).not.toBeNull(); expect(x.tips ?? x.stages?.[stage!]?.tips, x.id).toBeTruthy() }
    if (!x.substitute) continue
    const m = substituteMovement(data, x)!; replaced++; expect(m, x.id).not.toBeNull()
    m.file.poses.forEach((p, n) => expect(m.texts[p.says ?? n], `${m.id} position ${n + 1}`).toBeTruthy())
  }
  expect(replaced).toBe(13); expect(new Set(allMovements(data).map(m => m.id)).size).toBe(allMovements(data).length)
})

/** How far the leg joints are bent, in degrees: hip and knee forward and back from straight, ankle up (+) or down (-) from a right angle. */
function legAngles(j: Joints, s: 'L' | 'R') {
  const u = (a: V, b: V) => { const d = sub(b, a), l = len(d); return [d[0] / l, d[1] / l, d[2] / l] as V }, right = u(j.hipL, j.hipR), deg = 180 / Math.PI
  const thigh = u(j[`hip${s}`], j[`knee${s}`]), shin = u(j[`knee${s}`], j[`ankle${s}`]), foot = u(j[`ankle${s}`], j[`toe${s}`]), down = u(j.waist, j.pelvis)
  /** The angle from a to b, positive when b is turned forwards (about the line through the hips). */
  const turn = (a: V, b: V) => Math.sign(dot([a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], right) || 1) * Math.acos(Math.min(1, Math.max(-1, dot(a, b)))) * deg
  // The line from the ankle to the ball of the foot slopes 19 degrees when the sole is level.
  return { hip: turn(down, thigh), knee: -turn(thigh, shin), ankle: turn(shin, foot) - (90 - 19.3) }
}
/** Furthest any leg joint goes beyond what a real one can do, in degrees. A foot pointed 70 degrees is one pressed down when kneeling. */
function beyond(f: PoseFile) {
  const over = (v: number, lo: number, hi: number) => Math.max(0, lo - v, v - hi)
  return Math.max(...times(f).flatMap(t => (['L', 'R'] as const).map(s => { const a = legAngles(figureAt(f, t).joints, s); return Math.max(over(a.hip, -30, 125), over(a.knee, -5, 145), over(a.ankle, -70, 30)) })))
}

describe.each(files)('%s', (_, f) => {
  it('hips, knees and ankles stay within human range', () => expect(beyond(f)).toBeLessThan(1))
  it('no limb changes length by 1%', () => expect(stretch(f)).toBeLessThan(0.01))
  it('fixed hands and feet stay within 1 cm', () => expect(slip(f)).toBeLessThan(0.01))
  it('moves without jumps, also where the loop closes', () => expect(jump(f)).toBeLessThan(0.05))
  it('key positions are drawn as written', () => f.poses.forEach((p, i) => { const j = figureAt(f, timeOf(f, i)).joints; for (const k of JOINTS) expect(len(sub(j[k], p.joints[k]))).toBeLessThan(0.01) }))
  it('nothing goes through the floor or the wall', () => {
    const wall = f.props.find(p => p.kind === 'wall')
    if (!f.props.some(p => p.kind === 'floor')) return
    for (const t of times(f)) for (const v of Object.values(figureAt(f, t).joints)) { expect(v[1]).toBeGreaterThan(0); if (wall) expect(v[0]).toBeGreaterThan(wall.x) }
  })
})

describe('the checks fail on a broken pose', () => {
  const f = data.poses['ring-dip']
  it('a stretched shin', () => { const b = copy(f); b.poses[1].joints.ankleL[1] -= 0.03; expect(stretch(b)).toBeGreaterThan(0.01) })
  it('a hand that slides 4 cm', () => { const b = copy(f); for (const k of ['handL', 'handR'] as const) b.poses[1].joints[k][0] += 0.04; expect(slip(b)).toBeGreaterThan(0.01) })
  it('a hand out of reach', () => { const b = copy(f); for (const k of JOINTS) if (!/hand/.test(k)) b.poses[1].joints[k][1] += 0.5; expect(Math.max(slip(b), stretch(b))).toBeGreaterThan(0.01) })
  it('a knee bent the wrong way', () => { const b = copy(f), j = b.poses[1].joints; j.ankleR = [j.kneeR[0] + 0.3, j.kneeR[1] - 0.29, j.kneeR[2]]; expect(beyond(b)).toBeGreaterThan(5) })
  it('a position reached too fast', () => { const b = copy(f); b.poses[1].move = 0.02; expect(jump(b)).toBeGreaterThan(0.05) })
})

describe('balance', () => {
  it('ring dip: the centre of mass hangs within 4 cm of the rings', () => { const f = data.poses['ring-dip']; for (const t of times(f)) { const j = figureAt(f, t).joints; expect(Math.abs(centreOfMass(j)[0] - j.handL[0])).toBeLessThan(0.04) } })
  it('handstand: away from the wall it is over the hands, between wrist and fingertips', () => {
    const f = data.poses['handstand-practice.2'], free = f.poses.findIndex(p => !p.contacts.includes('ankleL') && !p.contacts.includes('ankleR')), x = centreOfMass(f.poses[free].joints)[0]
    expect(free).toBe(2); expect(x).toBeLessThan(0); expect(x).toBeGreaterThan(-0.18)
  })
})
describe('the new movements do what their texts say', () => {
  const over = (id: string) => times(data.poses[id]).map(t => figureAt(data.poses[id], t).joints)
  const spreadOf = (v: number[]) => Math.max(...v) - Math.min(...v)
  const balance = (f: PoseFile) => Math.max(...times(f).map(t => { const j = figureAt(f, t).joints; return Math.abs(centreOfMass(j)[0] - (j.handL[0] + j.handR[0]) / 2) }))
  it.each(['ring-support-hold.2', 'l-sit-hold'])('%s: hangs within 4 cm of the rings', id => expect(balance(data.poses[id])).toBeLessThan(0.04))
  it('the balance check fails when the body leans back 10 cm', () => {
    const b = copy(data.poses['l-sit-hold']); for (const p of b.poses) for (const k of JOINTS) if (!k.startsWith('hand')) p.joints[k][0] -= 0.1
    expect(Math.max(...b.poses.map(p => Math.abs(centreOfMass(p.joints)[0])))).toBeGreaterThan(0.04)
  })
  it('L-sit: heels at hip height', () => { const j = data.poses['l-sit-hold'].poses[1].joints; expect(Math.abs(j.ankleR[1] - j.hipR[1])).toBeLessThan(0.03) })
  it('ring support: the rings turn from parallel to 45 degrees', () => expect(data.poses['ring-support-hold.2'].poses.map(p => p.turn_out)).toEqual([0, 45]))
  it('punch: only the working shoulder moves, 5 to 10 cm, and does not rise', () => {
    const all = over('cable-punch'), [, a, b] = data.poses['cable-punch'].poses
    expect(spreadOf(all.map(j => j.shoulderL[0]))).toBeLessThan(0.001); expect(spreadOf(all.map(j => j.shoulderR[1]))).toBeLessThan(0.01)
    const reach = b.joints.handR[0] - a.joints.handR[0]; expect(reach).toBeGreaterThan(0.05); expect(reach).toBeLessThan(0.1)
  })
  it('punch: the hand travels straight, without dipping', () => { const y = over('cable-punch').map(j => j.handR[1]), ends = data.poses['cable-punch'].poses.map(p => p.joints.handR[1]); expect(Math.min(...y)).toBeGreaterThan(Math.min(...ends) - 0.005) })
  it('rear-delt flye: the main muscle can be seen', () => expect(draw(data.poses['rear-delt-cable-flye'], timeOf(data.poses['rear-delt-cable-flye'], 1), 'back', { main: ['rear-delts'], helping: [], tendons: [] }).shapes.filter(s => s.tone === 'main').length).toBeGreaterThan(0))
  it.each(['cable-pushdown', 'rope-pushdown'])('%s: the upper arms stay still', id => { for (const k of ['elbowL', 'elbowR'] as const) for (const i of [0, 1, 2]) expect(spreadOf(over(id).map(j => j[k][i]))).toBeLessThan(0.005) })
  it('lateral raise: ends within 10 cm of shoulder height, slightly in front', () => { const j = data.poses['cuff-lateral-raise'].poses[1].joints; expect(Math.abs(j.wristR[1] - j.shoulderR[1])).toBeLessThan(0.1); expect(j.wristR[0] - j.shoulderR[0]).toBeGreaterThan(0.1) })
  it.each(['pec-deck', 'rear-delt-cable-flye'])('%s: the hands sweep level, with a fixed elbow', id => {
    const all = over(id); expect(spreadOf(all.map(j => j.handR[1]))).toBeLessThan(0.02); expect(spreadOf(all.map(j => len(sub(j.wristR, j.shoulderR))))).toBeLessThan(0.01)
  })
  it('pec deck: the machine arm keeps its length', () => {
    const f = data.poses['pec-deck'], p = f.props.find(p => p.kind === 'lever' && p.to === 'R')!
    expect(spreadOf(over('pec-deck').map(j => p.kind === 'lever' ? Math.hypot(j.handR[0] - p.pivot[0], j.handR[2] - p.pivot[2]) : 9))).toBeLessThan(0.02)
  })
  it('dead bug: the opposite arm and leg reach, low but off the floor', () => {
    const [, a, , b] = data.poses['dead-bug'].poses.map(p => p.joints)
    for (const v of [a.handR, a.ankleL, b.handL, b.ankleR]) { expect(v[1]).toBeGreaterThan(0.05); expect(v[1]).toBeLessThan(0.25) }
    for (const v of [a.handL, a.kneeR, b.handR, b.kneeL]) expect(v[1]).toBeGreaterThan(0.4)
  })
  const angle = (a: V, b: V, c: V) => Math.acos(Math.max(-1, dot(sub(a, b), sub(c, b)) / len(sub(a, b)) / len(sub(c, b)))) * 180 / Math.PI
  const elbow = (j: Joints, s: 'L' | 'R' = 'R') => angle(j[`shoulder${s}`], j[`elbow${s}`], j[`wrist${s}`]), key = (id: string, i: number) => data.poses[id].poses[i].joints
  const sessions = ['weighted-pull-up', 'muscle-up-transition.2', 'chest-supported-row', 'cross-body-hammer-curl', 'one-arm-cable-pulldown', 'wrist-curl-pair', 'face-pull']
  it.each(sessions)('%s: no elbow folds further than a real one can (about 35 degrees between the bones)', id => expect(Math.min(...over(id).flatMap(j => [elbow(j, 'L'), elbow(j, 'R')]))).toBeGreaterThan(34))
  it('pull-up: the bar passes in front of the throat', () => { for (const j of over('weighted-pull-up')) if (j.head[1] > j.handR[1]) expect(j.handR[0] + 0.032 - j.neck[0]).toBeGreaterThan(0.14) })
  it('pull-up: from straight arms to the chin over the bar, hanging under it without swinging, 2 s down', () => {
    const f = data.poses['weighted-pull-up'], [low, high] = f.poses.map(p => p.joints)
    expect(elbow(low)).toBeGreaterThan(160); expect(high.head[1] - high.handR[1]).toBeGreaterThan(0.08); expect(high.elbowR[1]).toBeLessThan(high.shoulderR[1] - 0.2)
    expect(balance(f)).toBeLessThan(0.08); expect(f.poses[0].move).toBe(2)
  })
  it('muscle-up: rings to the lower chest, then the shoulders over the rings, without swinging', () => {
    const f = data.poses['muscle-up-transition.2'], [hang, , chest, dip] = f.poses.map(p => p.joints), up = inChest(chest, chest.wristR)
    expect(elbow(hang)).toBeGreaterThan(145); expect(up[0]).toBeLessThan(-0.12); expect(up[0]).toBeGreaterThan(-0.3); expect(up[2]).toBeLessThan(0.22)
    expect(dip.shoulderR[1]).toBeGreaterThan(dip.wristR[1] + 0.15); expect(dip.shoulderR[0]).toBeGreaterThan(dip.wristR[0]); expect(dip.elbowR[0]).toBeLessThan(dip.wristR[0])
    for (const j of over('muscle-up-transition.2')) expect(Math.abs(centreOfMass(j)[0] - j.wristR[0])).toBeLessThan(0.08)
  })
  it('muscle-up: the in-between positions are passed without a pause', () => {
    const f = data.poses['muscle-up-transition.2'], t = timeOf(f, 1), v = (a: number) => len(sub(figureAt(f, a + 0.02).joints.neck, figureAt(f, a).joints.neck)) / 0.02
    expect(f.poses[1].through).toBe(true); expect(Math.min(v(t - 0.03), v(t + 0.01))).toBeGreaterThan(0.2)
  })
  it('row: the chest stays on the pad, the arms go from long to elbows behind the body, hands level', () => {
    const all = over('chest-supported-row'), [a, b] = [0, 1].map(i => key('chest-supported-row', i)); for (const i of [0, 1, 2]) expect(spreadOf(all.map(j => j.neck[i]))).toBeLessThan(0.001)
    expect(elbow(a)).toBeGreaterThan(155); expect(b.elbowR[0]).toBeLessThan(b.shoulderR[0] - 0.11); expect(spreadOf(all.map(j => j.handR[1]))).toBeLessThan(0.02); expect(data.poses['chest-supported-row'].poses[1].hold).toBe(1)
  })
  it('hammer curl: the hand crosses the middle, the elbow hardly moves, 2 s down', () => {
    const all = over('cross-body-hammer-curl'), top = key('cross-body-hammer-curl', 1); expect(top.handR[2]).toBeLessThan(-0.05); expect(top.handR[1]).toBeGreaterThan(top.shoulderR[1] - 0.15)
    for (const i of [0, 1, 2]) expect(spreadOf(all.map(j => j.elbowR[i]))).toBeLessThan(0.1); expect(data.poses['cross-body-hammer-curl'].poses[0].move).toBe(2)
  })
  it('pulldown: the trunk stays still, only the working shoulder rises, the elbow ends beside the hip', () => {
    const all = over('one-arm-cable-pulldown'), [a, b] = [0, 1].map(i => key('one-arm-cable-pulldown', i)); expect(spreadOf(all.map(j => j.neck[0]))).toBeLessThan(0.001); expect(spreadOf(all.map(j => j.shoulderL[1]))).toBeLessThan(0.001)
    expect(a.shoulderR[1] - b.shoulderR[1]).toBeGreaterThan(0.08); expect(elbow(a)).toBeGreaterThan(165); expect(b.elbowR[0]).toBeLessThan(b.shoulderR[0]); expect(b.elbowR[1] - b.hipR[1]).toBeLessThan(0.25)
  })
  it('wrist curl: only the hands move, 3 s down', () => {
    const f = data.poses['wrist-curl-pair'], all = over('wrist-curl-pair'); for (const k of ['wristR', 'elbowR', 'shoulderR'] as const) for (const i of [0, 1, 2]) expect(spreadOf(all.map(j => j[k][i]))).toBeLessThan(0.001)
    expect(spreadOf(all.map(j => j.handR[1]))).toBeGreaterThan(0.1); expect([f.poses[2].move, f.poses[6].move]).toEqual([3, 3])
  })
  it('face pull: elbows wide at shoulder height, hands beside the forehead, then forearms up', () => {
    const [a, b, c] = [0, 1, 2].map(i => key('face-pull', i)); expect(elbow(a)).toBeGreaterThan(155)
    for (const j of [b, c]) { expect(Math.abs(j.elbowR[1] - j.shoulderR[1])).toBeLessThan(0.1); expect(j.elbowR[2]).toBeGreaterThan(j.shoulderR[2] + 0.2) }
    expect(Math.abs(b.handR[1] - b.head[1])).toBeLessThan(0.08); expect(c.handR[1] - c.elbowR[1]).toBeGreaterThan(0.3); expect(Math.abs(c.handR[0] - c.elbowR[0])).toBeLessThan(0.05)
  })
  const bend = (id: string, i: number, s: 'L' | 'R' = 'R') => legAngles(key(id, i), s)
  it('split squat: back knee just above the floor, front knee over the toes, front foot still on the step, trunk hardly leaning', () => {
    const j = key('split-squat', 1), all = over('split-squat'); expect(j.kneeL[1]).toBeGreaterThan(0.05); expect(j.kneeL[1]).toBeLessThan(0.14); expect(j.kneeR[0] - j.ankleR[0]).toBeGreaterThan(0.08)
    for (const k of ['ankleR', 'toeR'] as const) expect(spreadOf(all.map(p => p[k][1]))).toBeLessThan(0.005); expect(Math.min(...all.map(p => p.kneeL[1]))).toBeGreaterThan(0.05)
  })
  it('back extension: from straight to a fold at the hips, with a flat back', () => {
    expect(Math.abs(bend('back-extension-45', 0).hip)).toBeLessThan(3); expect(bend('back-extension-45', 1).hip).toBeGreaterThan(70)
    for (const j of over('back-extension-45')) expect(angle(j.pelvis, j.waist, j.neck)).toBeGreaterThan(170)
  })
  it('chop: the chest turns about 80 degrees, the hips a little, the arms stay long, 3 s back', () => {
    const way = (a: V, b: V) => Math.atan2(b[0] - a[0], b[2] - a[2]) * 180 / Math.PI, all = over('cable-chop')
    expect(spreadOf(all.map(j => way(j.shoulderL, j.shoulderR)))).toBeGreaterThan(70); const hips = spreadOf(all.map(j => way(j.hipL, j.hipR))); expect(hips).toBeGreaterThan(15); expect(hips).toBeLessThan(35)
    for (const j of all) expect(Math.min(elbow(j, 'L'), elbow(j, 'R'))).toBeGreaterThan(125); expect(data.poses['cable-chop'].poses[0].move).toBe(3)
  })
  it.each([['standing-calf-raise', -10, 10], ['seated-calf-raise', 60, 110]] as const)('%s: the heel goes from below to well above the ball of the foot, 2 s pause low', (id, lo, hi) => {
    const [a, b] = [key(id, 0), key(id, 1)]; expect(a.ankleR[1] - a.toeR[1]).toBeLessThan(0.03); expect(b.ankleR[1] - a.ankleR[1]).toBeGreaterThan(0.09); expect(data.poses[id].poses[0].hold).toBe(2)
    for (const i of [0, 1]) { const k = bend(id, i).knee; expect(k).toBeGreaterThan(lo); expect(k).toBeLessThan(hi) }
  })
  it('tibialis raise: the back stays on the wall, the heel on the floor, the toes rise', () => {
    const all = over('tibialis-raise'); for (const k of ['neck', 'pelvis'] as const) expect(spreadOf(all.map(j => j[k][0]))).toBeLessThan(0.001); expect(spreadOf(all.map(j => j.toeR[1]))).toBeGreaterThan(0.07)
    // The heel: 5 cm behind and 7 cm below the ankle when the foot is flat.
    const heel = all.map(j => { const d = sub(j.toeR, j.ankleR), a = Math.atan2(d[1], d[0]) + 19.3 * Math.PI / 180; return [j.ankleR[0] - 0.05 * Math.cos(a) + 0.07 * Math.sin(a), j.ankleR[1] - 0.05 * Math.sin(a) - 0.07 * Math.cos(a)] })
    for (const i of [0, 1]) expect(spreadOf(heel.map(h => h[i]))).toBeLessThan(0.01)
  })
  it('hip thrust: hips level with the knees and shins upright at the top, the back turning over the edge of the pad', () => {
    const j = key('hip-thrust', 1); expect(Math.abs(j.hipR[1] - j.kneeR[1])).toBeLessThan(0.05); expect(Math.abs(j.kneeR[0] - j.ankleR[0])).toBeLessThan(0.05); expect(key('hip-thrust', 0).hipR[1]).toBeLessThan(j.hipR[1] - 0.18)
    const edge = over('hip-thrust').map(p => lerp(p.neck, p.waist, 0.1 / 0.29)); for (const i of [0, 1]) expect(spreadOf(edge.map(e => e[i]))).toBeLessThan(0.01)
  })
  it('adductors: the knees go from wide to together', () => { const w = (i: number) => key('adductor-machine', i).kneeR[2] - key('adductor-machine', i).kneeL[2]; expect(w(0)).toBeGreaterThan(0.65); expect(w(1)).toBeLessThan(0.3) })
  it('knee drive: from behind the body to above the hip, standing tall', () => { const [a, b] = [0, 1].map(i => key('cable-knee-drive', i)); expect(a.kneeR[0]).toBeLessThan(a.hipR[0] - 0.05); expect(b.kneeR[1]).toBeGreaterThan(b.hipR[1] + 0.05); expect(spreadOf(over('cable-knee-drive').map(j => j.neck[0]))).toBeLessThan(0.001) })
  it('leg press: the feet travel along the 45 degree rails, the hips stay on the pad', () => {
    const all = over('leg-press-45'), f = all.map(j => j.ankleR); expect(spreadOf(f.map(p => p[0] - p[1]))).toBeLessThan(0.005); expect(spreadOf(f.map(p => p[0]))).toBeGreaterThan(0.14); expect(spreadOf(all.map(j => j.pelvis[1]))).toBeLessThan(0.001)
    expect(bend('leg-press-45', 0).knee).toBeGreaterThan(5); expect(bend('leg-press-45', 1).knee).toBeGreaterThan(80)
  })
  it.each([['seated-leg-curl', 0, 1], ['leg-extension', 1, 0]] as const)('%s: only the knees move, between straight and well bent', (id, straight, bent) => {
    expect(bend(id, straight).knee).toBeLessThan(8); expect(bend(id, bent).knee).toBeGreaterThan(90); expect(spreadOf(over(id).map(j => j.kneeR[1]))).toBeLessThan(0.001)
  })
  it('leg extension: 3 s down; leg curl: 1 s squeeze', () => { expect(data.poses['leg-extension'].poses[0].move).toBe(3); expect(data.poses['seated-leg-curl'].poses[1].hold).toBe(1) })
  /** Where the upper arm points, seen from the chest, in degrees: how far behind the chest and how far across it. */
  const armOut = (j: Joints, s: 'L' | 'R') => { const c = chestFrame(j), d = sub(j[`elbow${s}`], j[`shoulder${s}`]), l = len(d), deg = 180 / Math.PI; return { behind: -Math.asin(dot(d, c.forward) / l) * deg, across: -Math.asin(dot(d, c.right) / l * (s === 'R' ? 1 : -1)) * deg, up: dot(d, c.up) / l } }
  const newest = ['db-lateral-raise', 'seated-db-lateral-raise', 'pallof-press', 'weighted-dip', 'seated-shoulder-press', 'incline-press', 'overhead-triceps-extension', 'cable-crunch', 'cable-external-rotation', 'ring-row', 'incline-zottman-curl', 'cable-y-raise']
  /** Furthest any arm joint goes beyond what a real one can do, in degrees. An arm raised to the side goes back less far than one at the side. */
  const armBeyond = (all: Joints[]) => Math.max(...all.flatMap(j => (['L', 'R'] as const).map(s => { const a = armOut(j, s); return Math.max(34 - elbow(j, s), a.behind - (a.up > -0.5 ? 40 : 65), a.behind - (a.up > 0.3 ? 25 : 90), a.across - 40) })))
  it.each(newest)('%s: shoulders and elbows stay within human range', id => expect(armBeyond(over(id))).toBeLessThan(0))
  it('that check fails on an arm pulled far behind the back', () => { const j = structuredClone(key('cable-y-raise', 2)), c = chestFrame(j); j.elbowR = [0, 1, 2].map(i => j.shoulderR[i] - 0.29 * c.forward[i]) as V; expect(armBeyond([j])).toBeGreaterThan(10) })
  it('weighted dip: from straight arms to about 90 degrees, leaning slightly, hanging over the hands', () => {
    const [a, b] = [0, 1].map(i => key('weighted-dip', i)); expect(elbow(a)).toBeGreaterThan(160); expect(elbow(b)).toBeGreaterThan(80); expect(elbow(b)).toBeLessThan(100); expect(b.neck[0]).toBeGreaterThan(b.waist[0] + 0.05); expect(balance(data.poses['weighted-dip'])).toBeLessThan(0.04)
  })
  it('shoulder press: dumbbells from beside the ears to straight overhead, a little closer together', () => {
    const [a, b] = [0, 1].map(i => key('seated-shoulder-press', i)); expect(Math.abs(a.handR[1] - a.head[1])).toBeLessThan(0.12); expect(elbow(b)).toBeGreaterThan(155); expect(b.handR[1]).toBeGreaterThan(b.head[1] + 0.3); expect(b.handR[2]).toBeLessThan(a.handR[2]); expect(a.elbowR[0]).toBeGreaterThan(a.shoulderR[0] + 0.1)
  })
  it('incline press: the back at 30 degrees, the elbows about 45 degrees from the ribs, 2 s down', () => {
    const f = data.poses['incline-press'], [a, b] = f.poses.map(p => p.joints), up = sub(b.neck, b.pelvis), side = dot(sub(b.elbowR, b.shoulderR), chestFrame(b).right), down = -dot(sub(b.elbowR, b.shoulderR), chestFrame(b).up)
    expect(Math.atan2(up[1], -up[0]) * 180 / Math.PI).toBeCloseTo(30, 0); expect(Math.abs(Math.atan2(side, down) * 180 / Math.PI - 45)).toBeLessThan(6); expect(elbow(a)).toBeGreaterThan(160); expect(f.poses[1].move).toBe(2)
  })
  it('overhead extension: the upper arms stay still, the hands go from behind the head to straight', () => {
    const all = over('overhead-triceps-extension'), [a, b] = [0, 1].map(i => key('overhead-triceps-extension', i)); for (const i of [0, 1, 2]) expect(spreadOf(all.map(j => j.elbowR[i]))).toBeLessThan(0.005)
    expect(a.handR[0]).toBeLessThan(a.head[0] - 0.1); expect(elbow(b)).toBeGreaterThan(165)
  })
  it('crunch: the hips and thighs stay still, the ribs come to the pelvis, the hands stay by the head', () => {
    const all = over('cable-crunch'), [a, b] = [0, 1].map(i => key('cable-crunch', i)); for (const k of ['pelvis', 'kneeR'] as const) for (const i of [0, 1]) expect(spreadOf(all.map(j => j[k][i]))).toBeLessThan(0.002)
    expect(angle(a.pelvis, a.waist, a.neck) - angle(b.pelvis, b.waist, b.neck)).toBeGreaterThan(30); for (const j of all) expect(len(sub(j.handR, j.head))).toBeLessThan(0.2)
  })
  it.each(['db-lateral-raise', 'seated-db-lateral-raise'])('%s: from the sides to shoulder height, slightly in front, the trunk still', id => {
    const [a, b] = [0, 1].map(i => key(id, i)); expect(a.handR[1]).toBeLessThan(a.shoulderR[1] - 0.55); expect(Math.abs(b.wristR[1] - b.shoulderR[1])).toBeLessThan(0.1); expect(b.wristR[0] - b.shoulderR[0]).toBeGreaterThan(0.1)
    expect(spreadOf(over(id).map(j => j.neck[0]))).toBeLessThan(0.001); expect(data.poses[id].props.filter(p => p.kind === 'dumbbell')).toHaveLength(2)
  })
  it('reverse crunch: the chest and hands stay, the pelvis curls off the bench, the knees keep their bend', () => {
    const all = over('reverse-crunch'), [a, b] = [0, 1].map(i => key('reverse-crunch', i)); for (const k of ['neck', 'waist', 'handR'] as const) for (const i of [0, 1]) expect(spreadOf(all.map(j => j[k][i])), k).toBeLessThan(0.002)
    expect(angle(a.pelvis, a.waist, a.neck) - angle(b.pelvis, b.waist, b.neck)).toBeGreaterThan(30); expect(spreadOf(all.map(j => angle(j.hipR, j.kneeR, j.ankleR)))).toBeLessThan(12)
    expect(b.pelvis[1]).toBeGreaterThan(a.pelvis[1] + 0.08); for (const j of all) expect(elbow(j)).toBeGreaterThan(34)
  })
  it('Pallof press: only the arms move, straight out and level, in front of the breastbone, 2 s hold', () => {
    const all = over('pallof-press'), f = data.poses['pallof-press']; for (const k of ['neck', 'shoulderR', 'hipR'] as const) for (const i of [0, 1, 2]) expect(spreadOf(all.map(j => j[k][i]))).toBeLessThan(0.001)
    expect(spreadOf(all.map(j => j.handR[0]))).toBeGreaterThan(0.2); for (const i of [1, 2]) expect(spreadOf(all.map(j => j.handR[i]))).toBeLessThan(0.01); expect(elbow(key('pallof-press', 1))).toBeGreaterThan(140); expect(f.poses[1].hold).toBe(2)
  })
  it('external rotation: only the forearm turns, level, about 100 degrees', () => {
    const all = over('cable-external-rotation'); for (const i of [0, 1, 2]) expect(spreadOf(all.map(j => j.elbowR[i]))).toBeLessThan(0.001); expect(spreadOf(all.map(j => j.handR[1]))).toBeLessThan(0.01)
    const way = all.map(j => Math.atan2(j.wristR[2] - j.elbowR[2], j.wristR[0] - j.elbowR[0]) * 180 / Math.PI); expect(spreadOf(way)).toBeGreaterThan(85); expect(spreadOf(way)).toBeLessThan(115); for (const j of all) expect(Math.abs(elbow(j) - 90)).toBeLessThan(10)
  })
  it('ring row: the body stays one line, the heels on the bench, the arms from long to the rings at the ribs', () => {
    const bench = data.poses['ring-row'].props.find(p => p.kind === 'cushion')!; if (bench.kind !== 'cushion') throw new Error('no bench'); const top = bench.at[1] + bench.size[1] / 2
    for (const j of over('ring-row')) for (const k of ['ankleL', 'ankleR'] as const) { expect(Math.abs(j[k][1] - top - 0.07)).toBeLessThan(0.01); expect(Math.abs(j[k][0] - bench.at[0])).toBeLessThan(bench.size[0] / 2) }
    const all = over('ring-row'), [a, b] = [0, 1].map(i => key('ring-row', i)); for (const j of all) { expect(angle(j.neck, j.pelvis, lerp(j.kneeL, j.kneeR, 0.5))).toBeGreaterThan(178); expect(angle(j.hipR, j.kneeR, j.ankleR)).toBeGreaterThan(178) }
    expect(elbow(a)).toBeGreaterThan(155); const at = inChest(b, b.handR); expect(at[0]).toBeLessThan(-0.12); expect(at[0]).toBeGreaterThan(-0.32); expect(armOut(b, 'R').behind).toBeGreaterThan(5)
  })
  it('Zottman curl: the upper arms hang still, palms up going up and down coming down, 3 s', () => {
    const f = data.poses['incline-zottman-curl'], all = over('incline-zottman-curl'); for (const i of [0, 1, 2]) expect(spreadOf(all.map(j => j.elbowR[i]))).toBeLessThan(0.005)
    expect(f.poses[0].palms!.R[0]).toBeGreaterThan(0.9); expect(f.poses[3].palms!.R[0]).toBeLessThan(-0.9); expect(f.poses[3].move).toBe(3); expect(key('incline-zottman-curl', 1).handR[1]).toBeGreaterThan(key('incline-zottman-curl', 1).shoulderR[1] - 0.12)
  })
  it('Y-raise: the hands pass each other with room to spare, 9 cm or more', () => expect(Math.min(...over('cable-y-raise').map(j => len(sub(lerp(j.wristL, j.handL, 0.8), lerp(j.wristR, j.handR, 0.8)))))).toBeGreaterThan(0.09))
  it.each([1, -1] as const)('the front of a straight arm turns smoothly as it is raised, forwards to sideways and a little behind (side %i)', side => {
    let worst = 0; const at = (h: number, a: number) => { const k = Math.sqrt(1 - h * h), d: V = [k * Math.cos(a), h, side * k * Math.sin(a)], f = armFront([0, 1, 0], [1, 0, 0], [0, 0, 1], d, side), l = len(f); return [f[0] / l, f[1] / l, f[2] / l] as V }
    for (let a = -30; a <= 110; a += 5) for (let h = 0.3; h < 0.95; h += 0.005) worst = Math.max(worst, Math.acos(Math.min(1, dot(at(h, a * Math.PI / 180), at(h + 0.005, a * Math.PI / 180)))) * 180 / Math.PI)
    for (let h = 0.3; h < 0.95; h += 0.05) for (let a = -30; a <= 110; a += 1) worst = Math.max(worst, Math.acos(Math.min(1, dot(at(h, a * Math.PI / 180), at(h, (a + 1) * Math.PI / 180)))) * 180 / Math.PI)
    expect(worst).toBeLessThan(8)
  })
  it('Y-raise: from crossed hands to a Y, with long arms all the way and no shrug', () => {
    const [a, , b] = data.poses['cable-y-raise'].poses.map(p => p.joints); expect(a.handR[2]).toBeLessThan(a.handL[2]); expect(b.handR[1]).toBeGreaterThan(b.head[1] + 0.1); expect(b.handR[2]).toBeGreaterThan(b.shoulderR[2] + 0.2)
    for (const j of over('cable-y-raise')) expect(Math.min(elbow(j, 'L'), elbow(j, 'R'))).toBeGreaterThan(140); expect(b.shoulderR[1] - b.neck[1]).toBeLessThan(0.03)
  })
  it('the listed tempos are kept', () => {
    const keys: Record<string, string[]> = { 'cuff-lateral-raise': ['down', 'bottom', 'up', 'top'], 'db-lateral-raise': ['down', 'bottom', 'up', 'top'], 'seated-db-lateral-raise': ['down', 'bottom', 'up', 'top'], 'pallof-press': ['back', 'chest', 'press', 'hold'], 'cable-pushdown': ['up', 'top', 'down', 'bottom'], 'pec-deck': ['open', 'stretch', 'close', 'squeeze'], 'rear-delt-cable-flye': ['close', '', 'open', 'hold'] }
    for (const [id, k] of Object.entries(keys)) { const T = data.exercises[id].motion!.tempo_seconds!, [a, b] = data.poses[id].poses; expect([a.move, a.hold, b.move, b.hold], id).toEqual(k.map(x => x ? T[x] : 0)) }
  })
})
describe('later blocks and the other stages', () => {
  const all = (id: string) => times(data.poses[id]).map(t => figureAt(data.poses[id], t).joints), key = (id: string, i: number) => data.poses[id].poses[i].joints
  const bend = (j: Joints, a: keyof Joints, b: keyof Joints, c: keyof Joints) => { const u = sub(j[a], j[b]), v = sub(j[c], j[b]); return Math.acos(Math.max(-1, Math.min(1, dot(u, v) / len(u) / len(v)))) * 180 / Math.PI }
  const elbow = (j: Joints) => Math.min(bend(j, 'shoulderR', 'elbowR', 'wristR'), bend(j, 'shoulderL', 'elbowL', 'wristL'))
  const mid = (j: Joints, k: 'hand' | 'wrist') => (j[`${k}L`][0] + j[`${k}R`][0]) / 2
  it('every stage of the three skills has a picture', () => { for (const id of ['handstand-practice', 'ring-support-hold', 'muscle-up-transition']) for (const s of [1, 2, 3]) { const m = exerciseMovement(data, data.exercises[id], s)!; expect(m.id).toBe(`${id}.${s}`); m.file.poses.forEach((p, n) => expect(m.texts[p.says ?? n]).toBeTruthy()) } })
  it('every exercise in the file has a picture with words for each position', () => { for (const x of Object.values(data.exercises)) if (!x.stages) { const m = exerciseMovement(data, x)!; expect(m, x.id).not.toBeNull(); m.file.poses.forEach((p, n) => expect(m.texts[p.says ?? n], x.id).toBeTruthy()) } })
  it('front lever: straight arms, back level, knees to the chest, hanging under the rings', () => {
    const j = key('tuck-front-lever', 2); expect(Math.abs(j.neck[1] - j.pelvis[1])).toBeLessThan(0.02); expect(len(sub(j.kneeR, j.neck))).toBeLessThan(0.5)
    expect(Math.abs(centreOfMass(j)[0] - mid(j, 'hand'))).toBeLessThan(0.01); for (const p of all('tuck-front-lever')) { expect(elbow(p)).toBeGreaterThan(165); expect(Math.abs(centreOfMass(p)[0] - mid(p, 'hand'))).toBeLessThan(0.05) } // on the way: 4 cm
  })
  it('pistol squat: balanced over the standing foot, the free heel off the floor, the seat just on the box, slowly down', () => {
    const f = data.poses['pistol-squat-box'], box = f.props.find(p => p.kind === 'cushion')!; if (box.kind !== 'cushion') throw new Error('no box'); const top = box.at[1] + box.size[1] / 2
    for (const j of all('pistol-squat-box')) { const x = centreOfMass(j)[0]; expect(x).toBeGreaterThan(j.ankleR[0] - 0.05); expect(x).toBeLessThan(j.toeR[0]); expect(j.ankleL[1]).toBeGreaterThan(0.12); expect(j.hipR[1]).toBeGreaterThan(top + 0.09) }
    expect(key('pistol-squat-box', 1).hipR[1] - top).toBeLessThan(0.1); expect(f.poses[1].move).toBeGreaterThanOrEqual(2)
  })
  it('ring push-up: one line from head to heels, elbows about 45 degrees out, turned out only at the top, listed tempo', () => {
    const f = data.poses['ring-push-up'], T = data.exercises['ring-push-up'].motion!.tempo_seconds!, [top, a, low, b] = f.poses
    for (const j of all('ring-push-up')) { expect(bend(j, 'neck', 'pelvis', 'waist')).toBeLessThan(1); expect(bend(j, 'waist', 'pelvis', 'neck')).toBeLessThan(1); expect(bend(j, 'hipR', 'kneeR', 'ankleR')).toBeGreaterThan(178) }
    const c = chestFrame(low.joints), d = sub(low.joints.elbowR, low.joints.shoulderR), out = Math.atan2(dot(d, c.right), -dot(d, c.up)) * 180 / Math.PI
    expect(out).toBeGreaterThan(30); expect(out).toBeLessThan(55); expect(elbow(top.joints)).toBeGreaterThan(165); expect(elbow(low.joints)).toBeLessThan(100); expect([top.turn_out, low.turn_out]).toEqual([45, 0])
    expect(Math.abs(top.joints.shoulderR[0] - top.joints.handR[0])).toBeLessThan(0.06); expect(Math.abs(low.joints.elbowR[0] - low.joints.wristR[0])).toBeLessThan(0.08)
    expect([a.move + low.move, low.hold, b.move + top.move, top.hold]).toEqual([T.down, T.bottom, T.up, T.top])
  })
  it('no foot is flicked round: it never turns sharply while it moves fast', () => {
    for (const [id, f] of Object.entries(data.poses)) for (const k of ['toeL', 'toeR', 'ankleL', 'ankleR'] as const) {
      const p = Array.from({ length: Math.ceil(duration(f) * 60) + 2 }, (_, n) => figureAt(f, n / 60).joints[k]), v = p.slice(1).map((x, n) => len(sub(x, p[n])) * 60 > 1.5 ? unit(sub(x, p[n])) : null)
      v.slice(1).forEach((x, n) => { const y = v[n]; if (x && y) expect(Math.acos(Math.min(1, dot(x, y))) * 180 / Math.PI, `${id} ${k} at ${(n / 60).toFixed(2)} s`).toBeLessThan(40) })
    }
  })
  it('chest to wall: the toes leave the wall by 2-3 cm, and then the body balances over the hands', () => {
    const f = data.poses['handstand-practice.1'], wall = f.props.find(p => p.kind === 'wall')!, tip = (j: Joints) => j.toeR[0] + 0.098 / 0.17 * (j.toeR[0] - j.ankleR[0]); if (wall.kind !== 'wall') throw new Error('no wall')
    const [on, off] = f.poses.map(p => p.joints); expect(Math.abs(tip(on) - wall.x)).toBeLessThan(0.005); expect(tip(off) - wall.x).toBeGreaterThan(0.02); expect(tip(off) - wall.x).toBeLessThan(0.03)
    const x = centreOfMass(off)[0]; expect(x).toBeGreaterThan(off.wristR[0]); expect(x).toBeLessThan(off.handR[0] + 0.09); expect(chestFrame(on).forward[0]).toBeLessThan(-0.9)
  })
  it('free handstand: from a lunge to balance over the hands, straight arms all the way', () => {
    const f = data.poses['handstand-practice.3'], j = f.poses[3].joints, x = centreOfMass(j)[0]; expect(x).toBeLessThan(j.wristR[0]); expect(x).toBeGreaterThan(j.handR[0] - 0.09); expect(f.poses[3].hold).toBeGreaterThan(2)
    // A foot stays down until the other leg is higher than the hips.
    for (const p of all('handstand-practice.3')) if (Math.min(p.toeL[1], p.toeR[1]) > 0.04) expect(Math.max(p.ankleL[1], p.ankleR[1])).toBeGreaterThan(p.pelvis[1] + 0.3)
    for (const p of all('handstand-practice.3')) expect(elbow(p)).toBeGreaterThan(165)
  })
  it.each(['ring-support-hold.1', 'ring-support-hold.3'])('%s: over the rings, elbows locked', id => { for (const j of all(id)) { expect(Math.abs(centreOfMass(j)[0] - mid(j, 'hand'))).toBeLessThan(0.04); expect(elbow(j)).toBeGreaterThan(165) } })
  it('ring support: parallel in stage 1, turned out in stage 3, where the shoulders go 4-10 cm ahead of the rings', () => {
    expect(data.poses['ring-support-hold.1'].poses.map(p => p.turn_out)).toEqual([0, 0]); expect(data.poses['ring-support-hold.3'].poses.map(p => p.turn_out)).toEqual([45, 45, 45])
    const ahead = (i: number) => key('ring-support-hold.3', i).shoulderR[0] - key('ring-support-hold.3', i).handR[0]; expect(ahead(1) - ahead(0)).toBeGreaterThan(0.03); expect(ahead(1)).toBeGreaterThan(0.03); expect(ahead(1)).toBeLessThan(0.1)
  })
  it('muscle-up: feet on the floor in stage 1, lowering in 3-5 s; from hang to straight-arm support in stage 3', () => {
    const f = data.poses['muscle-up-transition.1']; for (const j of all('muscle-up-transition.1')) for (const k of ['ankleL', 'ankleR'] as const) expect(Math.abs(j[k][1] - 0.085)).toBeLessThan(0.005)
    const down = f.poses[3].move + f.poses[0].move; expect(down).toBeGreaterThanOrEqual(3); expect(down).toBeLessThanOrEqual(5)
    const [hang, , , , top] = data.poses['muscle-up-transition.3'].poses.map(p => p.joints); expect(elbow(hang)).toBeGreaterThan(145); expect(elbow(top)).toBeGreaterThan(160); expect(top.shoulderR[1]).toBeGreaterThan(top.wristR[1] + 0.5)
    for (const j of all('muscle-up-transition.3')) expect(Math.abs(centreOfMass(j)[0] - mid(j, 'wrist'))).toBeLessThan(0.08)
  })
  it.each(['tuck-front-lever', 'ring-push-up', 'muscle-up-transition.1', 'muscle-up-transition.3'])('%s: no elbow folds further than a real one can', id => expect(Math.min(...all(id).map(elbow))).toBeGreaterThan(34))
})
describe('warm-ups', () => {
  const all = (id: string) => times(data.poses[id]).map(t => figureAt(data.poses[id], t).joints), key = (id: string, i: number) => data.poses[id].poses[i].joints, spread = (v: number[]) => Math.max(...v) - Math.min(...v)
  const bend = (j: Joints, a: keyof Joints, b: keyof Joints, c: keyof Joints) => { const u = sub(j[a], j[b]), v = sub(j[c], j[b]); return Math.acos(Math.max(-1, Math.min(1, dot(u, v) / len(u) / len(v)))) * 180 / Math.PI }
  it('every warm-up step has a picture', () => { for (const w of Object.values(data.programme.warmups)) for (const s of w.steps) expect(data.poses[s.id], s.id).toBeDefined() })
  it('bike: both pedals turn round the crank, opposite each other, at an even speed', () => {
    const f = data.poses['warmup-bike'], c = f.props.find(p => p.kind === 'crank')!; if (c.kind !== 'crank') throw new Error('no crank')
    let last = NaN; for (let i = 0; i <= 200; i++) { const [l, r] = crankAt(figureAt(f, duration(f) * i / 200).joints, c).map(a => sub(a.end, c.at)); expect(Math.abs(Math.hypot(l[0], l[1]) - 0.17)).toBeLessThan(0.01); expect(Math.hypot(l[0] + r[0], l[1] + r[1])).toBeLessThan(0.02)
      const a = Math.atan2(r[0], r[1]) * 180 / Math.PI; if (!Number.isNaN(last)) { const step = (a - last + 540) % 360 - 180; expect(step).toBeGreaterThan(1.2); expect(step).toBeLessThan(2.4) } last = a }
  })
  it('circles: the head and the straight arms go all the way round, the knee goes in front, out and behind, balanced on the left foot', () => {
    const js = all('warmup-circles'), head = js.map(j => sub(j.head, j.neck)); expect(spread(head.map(h => h[0]))).toBeGreaterThan(0.17); expect(spread(head.map(h => h[2]))).toBeGreaterThan(0.17)
    expect(spread(js.map(j => j.handR[1]))).toBeGreaterThan(1.1); for (const j of js) expect(bend(j, 'shoulderR', 'elbowR', 'wristR')).toBeGreaterThan(160)
    const knee = js.map(j => sub(j.kneeR, j.hipR)); expect(Math.max(...knee.map(k => k[0]))).toBeGreaterThan(0.35); expect(Math.min(...knee.map(k => k[0]))).toBeLessThan(-0.03); expect(Math.max(...knee.map(k => k[2]))).toBeGreaterThan(0.25)
    for (const j of js) if (j.toeR[1] > 0.08) expect(Math.abs(centreOfMass(j)[2] - j.ankleL[2])).toBeLessThan(0.05)
  })
  it('circles: the arms keep clear of the lifted leg, and the toes never dip below where they stand', () => {
    const f = data.poses['warmup-circles'], rest = f.poses[0].joints.toeR[1]
    for (let t = 0; t < duration(f); t += 1 / 30) { const j = figureAt(f, t).joints; expect(j.toeR[1], `at ${t.toFixed(2)} s`).toBeGreaterThan(rest - 0.005)
      for (let i = 0; i <= 10; i++) for (let k = 0; k <= 10; k++) expect(len(sub(lerp(j.elbowR, j.handR, i / 10), lerp(j.hipR, j.kneeR, 0.2 + 0.08 * k))), `at ${t.toFixed(2)} s`).toBeGreaterThan(0.12) }
  })
  it('two-position warm-ups: each caption stays with its own position on the way back', () => { for (const id of ['warmup-palm-rock-reversed', 'warmup-band-rotation', 'warmup-wrist-curl', 'warmup-wrist-tilt']) expect(data.poses[id].poses[0].says, id).toBe(0) })
  it('reversed palms: the fingers point to the knees and the elbows stay straight', () => { for (const j of all('warmup-palm-rock-reversed')) { expect(j.handR[0]).toBeLessThan(j.wristR[0] - 0.08); expect(bend(j, 'shoulderR', 'elbowR', 'wristR')).toBeGreaterThan(173) } })
  it('reversed palms: the loaded wrist is never bent back past 100 degrees, yet the body visibly moves', () => {
    const js = all('warmup-palm-rock-reversed'); for (const j of js) expect(180 - bend(j, 'elbowR', 'wristR', 'handR')).toBeLessThan(100); expect(spread(js.map(j => j.shoulderR[0]))).toBeGreaterThan(0.1)
  })
  it('band: the elbow stays at shoulder height while the forearm turns from level to upright', () => {
    const js = all('warmup-band-rotation'); for (const j of js) expect(Math.abs(j.elbowR[1] - j.shoulderR[1])).toBeLessThan(0.02); for (const i of [0, 1, 2]) expect(spread(js.map(j => j.elbowR[i]))).toBeLessThan(0.001)
    expect(Math.abs(key('warmup-band-rotation', 0).wristR[1] - js[0].elbowR[1])).toBeLessThan(0.04); expect(key('warmup-band-rotation', 1).wristR[1] - js[0].elbowR[1]).toBeGreaterThan(0.25)
  })
  it('chest sink: the shoulders go from above to below the elbows, the head stays clear of the bench', () => {
    const f = data.poses['warmup-chest-sink'], b = f.props.find(p => p.kind === 'cushion')!; if (b.kind !== 'cushion') throw new Error('no bench')
    expect(key('warmup-chest-sink', 0).shoulderR[1]).toBeGreaterThan(key('warmup-chest-sink', 0).elbowR[1] + 0.08); expect(key('warmup-chest-sink', 2).shoulderR[1]).toBeLessThan(key('warmup-chest-sink', 2).elbowR[1] - 0.02)
    // The nearest point of the bench to the middle of the head; the skull is about 10 cm from middle to front or back.
    for (const j of all('warmup-chest-sink')) { const dx = Math.max(0, b.at[0] - b.size[0] / 2 - j.head[0]), dy = Math.max(0, j.head[1] - b.at[1] - b.size[1] / 2, b.at[1] - b.size[1] / 2 - j.head[1]); expect(Math.hypot(dx, dy)).toBeGreaterThan(0.1) }
  })
  it.each(['warmup-wrist-curl', 'warmup-wrist-tilt'])('%s: only the right hand moves', id => { const js = all(id); for (const k of ['wristR', 'elbowR', 'handL'] as const) for (const i of [0, 1, 2]) expect(spread(js.map(j => j[k][i]))).toBeLessThan(0.001); expect(spread(js.map(j => j.handR[1]))).toBeGreaterThan(0.06) })
  it('hip rotation: knees at 90 degrees, dropping to one side and then the other, the feet staying put', () => {
    const js = all('warmup-hip-rotation'); for (const j of js) for (const s of ['L', 'R'] as const) expect(Math.abs(bend(j, `hip${s}`, `knee${s}`, `ankle${s}`) - 90)).toBeLessThan(3)
    for (const i of [0, 1, 2]) expect(spread(js.map(j => j.ankleR[i]))).toBeLessThan(0.05); expect(spread(js.map(j => j.kneeR[2]))).toBeGreaterThan(0.45); expect(Math.min(...js.map(j => j.kneeR[1]))).toBeLessThan(0.2)
  })
})
describe('finger band', () => {
  const f = data.hands['finger-extensor-band'], ts = Array.from({ length: 200 }, (_, i) => duration(f) * i / 200)
  const bones = (h: ReturnType<typeof handAt>) => Object.values(h).flatMap(p => [1, 2, 3].map(i => len(sub(p[i], p[i - 1]))))
  const stretched = (g: typeof f) => { const first = bones(g.poses[0].fingers); return Math.max(...[...g.poses.map(p => bones(p.fingers)), ...ts.map(t => bones(handAt(g, t)))].flatMap(b => b.map((v, i) => Math.abs(v / first[i] - 1)))) }
  const around = (t: number) => { const p = bandPoints(handAt(f, t)); return p.reduce((s, v, i) => s + len(sub(v, p[(i + 1) % 5])), 0) }
  it('no finger bone changes length by 1%', () => expect(stretched(f)).toBeLessThan(0.01))
  it('that check fails on a stretched finger', () => { const b = structuredClone(f); b.poses[1].fingers.index[3][0] += 0.005; expect(stretched(b)).toBeGreaterThan(0.01) })
  it('the band is stretched when the fingers open', () => expect(around(timeOf(f, 1))).toBeGreaterThan(2 * around(0)))
  it('opens and closes at the listed tempo', () => { const T = data.exercises['finger-extensor-band'].motion!.tempo_seconds!; expect([f.poses[1].move, f.poses[1].hold, f.poses[0].move]).toEqual([T.open, T.hold, T.close]) })
})
it('side bend: the plate and arms move with the chest, at the tempo of the programme', () => {
  const f = data.poses['side-bend-45'], tempo = data.exercises['side-bend-45'].motion!.tempo_seconds!, [top, bottom] = f.poses
  for (const t of times(f)) { const j = figureAt(f, t).joints; expect(len(sub(inChest(j, j.handL), inChest(top.joints, top.joints.handL)))).toBeLessThan(0.01) }
  expect({ down: bottom.move, bottom: bottom.hold, up: top.move, top: top.hold }).toEqual(tempo)
})
it('the rings turn out only near the top', () => {
  const f = data.poses['ring-dip'], at = (i: number) => figureAt(f, timeOf(f, i)).turnOut
  expect([at(0), at(1), at(2)]).toEqual([45, 0, 0])
})
it('every muscle and tendon has a place on the body', () => {
  const E = readFileSync('exercises.yaml', 'utf8'), list = (k: string) => E.split(`  ${k}:\n`)[1].split(/\n(?! {4}- )/)[0].match(/- [\w-]+/g)!.map(s => s.slice(2))
  expect(Object.keys(MUSCLES).sort()).toEqual(list('muscles').sort()); expect([...TENDON_NAMES].sort()).toEqual(list('tendons').sort())
})
it('main and helping muscles are both drawn', () => {
  const tones = draw(data.poses['ring-dip'], 0, 'side', { main: ['chest'], helping: ['triceps'], tendons: ['triceps-tendon'] })
  expect(tones.shapes.map(s => s.tone)).toEqual(expect.arrayContaining(['main', 'helping'])); expect(tones.tendons.length).toBe(1)
})
describe('faulty pose files stop the build', () => {
  const E = readFileSync('exercises.yaml', 'utf8'), P = readFileSync('programme.yaml', 'utf8'), good = readFileSync('poses/ring-dip.json', 'utf8')
  const bad = (name: string, text: string, m: RegExp) => expect(() => validate(E, P, { [name]: text })).toThrow(m)
  it('unknown name', () => bad('ring-dop.json', good, /ring-dop.json: no exercise, stage or warm-up step/))
  it('missing joint', () => bad('ring-dip.json', good.replace('"kneeL"', '"kneeX"'), /poses\/ring-dip.json/))
  it('other views than the exercise', () => bad('ring-dip.json', good.replace('"front"', '"hand-close-up"'), /views are/))
  it('broken file', () => bad('ring-dip.json', good.slice(0, 50), /poses\/ring-dip.json/))
})
