import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { loadFromDisk } from '../../src/data/load-node.ts'
import { validate } from '../../src/data/validate.ts'
import { draw, MUSCLES, TENDON_NAMES } from '../../src/motion/draw.ts'
import type { PoseFile } from '../../src/motion/schema.ts'
import { bandPoints, handAt } from '../../src/motion/hand.ts'
import { exerciseMovement } from '../../src/ui/Motion.tsx'
import { BONES, centreOfMass, chestFrame, dot, duration, figureAt, JOINTS, len, momentAt, sub, timeOf, type Joints, type V } from '../../src/motion/skeleton.ts'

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

it('every exercise of Wednesday and of the wrist-light session has a picture', () => {
  for (const s of ['ring-push', 'wrist-light']) for (const i of data.programme.sessions[s].items) {
    const stage = data.programme.settings_defaults.skill_stages[i.exercise], m = exerciseMovement(data, data.exercises[i.exercise], stage)
    expect(m, i.exercise).not.toBeNull()
    // Each key position has its own words.
    m!.file.poses.forEach((p, n) => expect(m!.texts[p.says ?? n], `${i.exercise} position ${n + 1}`).toBeTruthy())
  }
})

describe.each(files)('%s', (_, f) => {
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
  it('the listed tempos are kept', () => {
    const keys: Record<string, string[]> = { 'cuff-lateral-raise': ['down', 'bottom', 'up', 'top'], 'cable-pushdown': ['up', 'top', 'down', 'bottom'], 'pec-deck': ['open', 'stretch', 'close', 'squeeze'], 'rear-delt-cable-flye': ['close', '', 'open', 'hold'] }
    for (const [id, k] of Object.entries(keys)) { const T = data.exercises[id].motion!.tempo_seconds!, [a, b] = data.poses[id].poses; expect([a.move, a.hold, b.move, b.hold], id).toEqual(k.map(x => x ? T[x] : 0)) }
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
