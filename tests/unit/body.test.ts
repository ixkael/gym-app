// The 3D body: joints land where the pose files put them, the shoulder blade stays on the ribs, the file is whole.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Matrix4, Quaternion, Vector3 } from 'three'
import { describe, expect, test } from 'vitest'
import { loadFromDisk } from '../../src/data/load-node.ts'
import { mirrored } from '../../src/motion/mirror.ts'
import { gripAxis, gripPoint, palm, segments, type Body, type Limb } from '../../src/motion/rig.ts'
import type { PoseFile } from '../../src/motion/schema.ts'
import { duration, figureAt, momentAt, timeOf, type Joint, type V } from '../../src/motion/skeleton.ts'

const root = join(import.meta.dirname, '../..'), { data } = loadFromDisk(root), poses = Object.entries(data.poses) as [string, PoseFile][]
const body = JSON.parse(readFileSync(join(root, 'src/motion/body.json'), 'utf8')) as Body, bin = readFileSync(join(root, 'src/motion/body.bin'))
const rig = (f: PoseFile, t: number, s: Limb) => { const g = figureAt(f, t); return { g, M: segments(body, g.joints, s, palm(f, g, s), f.square_chest) } }
const at = (M: ReturnType<typeof rig>['M'], seg: string, p: V, s: Limb): V => { const v = new Vector3(...p).applyMatrix4(M[body.segments.indexOf(seg)]); return [v.x, v.y, s === 'R' ? v.z : -v.z] }
const apart = (a: V, b: V) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
const moments = (f: PoseFile) => Array.from({ length: 25 }, (_, i) => duration(f) * i / 25)
/** Fastest turn of any part, in degrees per sixtieth of a second. */
const spin = (f: PoseFile, place: (g: ReturnType<typeof figureAt>, s: Limb) => Matrix4[]) => {
  let worst = 0
  for (const s of ['L', 'R'] as Limb[]) { let last: Quaternion[] | null = null
    for (let t = 0; t <= duration(f); t += 1 / 60) {
      const now = place(figureAt(f, t), s).map(M => new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(M)).normalize())
      if (last) now.forEach((q, i) => { worst = Math.max(worst, q.angleTo(last![i]) * 180 / Math.PI) }); last = now
    } }
  return worst
}
const LANDS: [seg: string, rest: string, joint: string][] = [['humerus', 'shoulder', 'shoulder'], ['humerus', 'elbow', 'elbow'], ['fore0', 'elbow', 'elbow'], ['fore3', 'wrist', 'wrist'], ['hand', 'hand', 'hand'], ['thigh', 'hip', 'hip'], ['thigh', 'knee', 'knee'], ['shin', 'ankle', 'ankle'], ['foot', 'toe', 'toe']]

describe.each(poses)('%s in 3D', (_, f) => {
  test('every joint is where the pose file puts it', () => {
    for (const t of moments(f)) for (const s of ['L', 'R'] as Limb[]) { const { g, M } = rig(f, t, s); for (const [seg, rest, j] of LANDS) expect(apart(at(M, seg, body.joints[rest], s), g.joints[(j + s) as Joint])).toBeLessThan(0.001) }
  })
  test('no part spins from one picture to the next', () => {
    expect(spin(f, (g, s) => segments(body, g.joints, s, palm(f, g, s), f.square_chest))).toBeLessThan(20)
  })
  test('nothing is turned inside out', () => { for (const t of moments(f)) for (const s of ['L', 'R'] as Limb[]) for (const m of rig(f, t, s).M) expect(m.determinant()).toBeGreaterThan(0.5) })
  test('the inner edge of the shoulder blade stays within 15 mm of its place on the ribs', () => {
    const [cx, deep, broad] = body.joints.cage, lift = (v: Vector3) => Math.hypot((v.x - cx) / deep, v.z / broad), rest = lift(new Vector3(...body.joints.edge))
    for (const t of moments(f)) for (const s of ['L', 'R'] as Limb[]) {
      const { M } = rig(f, t, s), v = new Vector3(...body.joints.edge).applyMatrix4(M[body.segments.indexOf('scapula')]).applyMatrix4(M[body.segments.indexOf('thorax')].clone().invert())
      expect(Math.abs(lift(v) - rest) * Math.min(deep, broad)).toBeLessThan(0.015)
    }
  })
  test('the other side is the exact mirror image', () => {
    const m = mirrored(f); expect(mirrored(m)).toEqual(JSON.parse(JSON.stringify(f)))
    for (const t of moments(f)) { const a = at(rig(f, t, 'R').M, 'hand', [0.1, 0.7, 0.2], 'R'), b = at(rig(m, t, 'L').M, 'hand', [0.1, 0.7, 0.2], 'L'); expect(apart(a, [b[0], b[1], -b[2]])).toBeLessThan(1e-6) }
  })
  test('stepping from one position to the next reaches them all', () => { for (let i = 0; i < f.poses.length; i++) if (!f.poses[i].through) expect(momentAt(f, timeOf(f, i))).toMatchObject({ from: i, share: 0 }) })
})
test('pull-up: the bar runs through both closed hands', () => {
  const f = data.poses['weighted-pull-up'] as PoseFile, bar = f.props.find(p => p.kind === 'bar')!, HAND = body.segments.indexOf('hand')
  for (const t of moments(f)) for (const s of ['L', 'R'] as Limb[]) {
    const M = rig(f, t, s).M[HAND], g = gripPoint(body, M, s); if (bar.kind !== 'bar') throw new Error('no bar')
    expect(Math.hypot(g[0] - bar.from[0], g[1] - bar.from[1])).toBeLessThan(0.02); expect(Math.abs(gripAxis(body, M, s)[2])).toBeGreaterThan(0.95)
  }
})
test('wrist curl: the forearm rolls from palm up to palm down, thumb side up on the way', () => {
  const f = data.poses['wrist-curl-pair'] as PoseFile, at = (t: number) => palm(f, figureAt(f, t), 'R'), up = at(0), down = at(timeOf(f, 4)), mid = at(timeOf(f, 3))
  expect(up[1]).toBeGreaterThan(0.5); expect(down[1]).toBeLessThan(-0.5); expect(mid[2]).toBeLessThan(-0.9)
})
test('the check on spinning fails when the forearm is put on back to front for one picture', () => {
  const f = data.poses['ring-dip'] as PoseFile; let n = 0
  expect(spin(f, (g, s) => { const M = segments(body, g.joints, s, palm(f, g, s)); if (++n === 50) M[body.segments.indexOf('fore0')] = M[body.segments.indexOf('fore0')].clone().multiply(new Matrix4().makeRotationY(Math.PI)); return M })).toBeGreaterThan(90)
})
test('the anatomy file is complete', () => {
  const pad = (n: number) => n + (4 - n % 4) % 4, n = body.vertices, strands = body.parts.filter(p => p.fibres).reduce((s, p) => s + p.verts, 0)
  expect(strands).toBeGreaterThan(0)
  expect(bin.length).toBe(body.indices * 4 + pad(n * 6) + n * 4 * 3 + strands * 12)
  const index = new Uint32Array(bin.buffer.slice(bin.byteOffset, bin.byteOffset + body.indices * 4))
  for (const p of body.parts) for (let i = p.start; i < p.start + p.count; i++) if (index[i] < p.first || index[i] >= p.first + p.verts) throw new Error(`${p.id}: triangle outside the part`)
})
test('every muscle named in the exercises exists in 3D', () => {
  const have = new Set(body.parts.map(p => p.group)), want = new Set(Object.values(data.exercises).flatMap(x => [...x.muscles.primary, ...x.muscles.secondary]))
  expect([...want].filter(g => !have.has(g))).toEqual([])
})
