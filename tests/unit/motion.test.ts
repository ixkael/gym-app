import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { loadFromDisk } from '../../src/data/load-node.ts'
import { validate } from '../../src/data/validate.ts'
import { draw, MUSCLES, TENDON_NAMES } from '../../src/motion/draw.ts'
import type { PoseFile } from '../../src/motion/schema.ts'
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

it('the four test movements are there', () => expect(Object.keys(data.poses).sort()).toEqual(['handstand-practice.2', 'ring-dip', 'side-bend-45', 'warmup-palm-rock']))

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
