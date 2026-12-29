// The 3D body: joints land where the pose files put them, the shoulder blade stays on the ribs, the file is whole.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Matrix4, Quaternion, Vector3 } from 'three'
import { describe, expect, test } from 'vitest'
import { loadFromDisk } from '../../src/data/load-node.ts'
import { mirrored } from '../../src/motion/mirror.ts'
import { cuffAt, riderAt, rollerAt, ropeDepth } from '../../src/motion/kit.ts'
import { gripAxis, gripPoint, palm, segments, toesDown, type Body, type Limb } from '../../src/motion/rig.ts'
import type { PoseFile } from '../../src/motion/schema.ts'
import { duration, figureAt, momentAt, timeOf, type Joint, type V } from '../../src/motion/skeleton.ts'

const root = join(import.meta.dirname, '../..'), { data } = loadFromDisk(root), poses = Object.entries(data.poses) as [string, PoseFile][]
const body = JSON.parse(readFileSync(join(root, 'src/motion/body.json'), 'utf8')) as Body, bin = readFileSync(join(root, 'src/motion/body.bin'))
const rig = (f: PoseFile, t: number, s: Limb) => { const g = figureAt(f, t); return { g, M: segments(body, g.joints, s, palm(f, g, s), f.square_chest, toesDown(f, g.joints, s)) } }
const at = (M: ReturnType<typeof rig>['M'], seg: string, p: V, s: Limb): V => { const v = new Vector3(...p).applyMatrix4(M[body.segments.indexOf(seg)]); return [v.x, v.y, s === 'R' ? v.z : -v.z] }
const apart = (a: V, b: V) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
const moments = (f: PoseFile) => Array.from({ length: 25 }, (_, i) => duration(f) * i / 25)
/** Fastest turn of any part, in degrees per sixtieth of a second. */
const spin = (f: PoseFile, place: (g: ReturnType<typeof figureAt>, s: Limb) => Matrix4[], which = (k: string) => !k.startsWith('sling')) => {
  let worst = 0
  for (const s of ['L', 'R'] as Limb[]) { let last: Quaternion[] | null = null
    for (let t = 0; t <= duration(f); t += 1 / 60) {
      const now = place(figureAt(f, t), s).map(M => new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(M)).normalize())
      if (last) now.forEach((q, i) => { if (which(body.segments[i])) worst = Math.max(worst, q.angleTo(last![i]) * 180 / Math.PI) }); last = now
    } }
  return worst
}
/** Position, segments and weights of each point of the long head of the triceps. */
const LONG_HEAD = (() => {
  const part = body.parts.find(p => p.id === 'triceps, long head')!, n = body.vertices, q = body.indices * 4, w = q + n * 6 + (4 - (q + n * 6) % 4) % 4 + n * 4
  return Array.from({ length: part.verts }, (_, i) => part.first + i).map(i => [[0, 1, 2].map(a => body.lo[a] + bin.readUInt16LE(q + i * 6 + a * 2) / 65535 * (body.hi[a] - body.lo[a])) as V, [0, 1, 2, 3].map(a => bin[w + n * 4 + i * 4 + a]), [0, 1, 2, 3].map(a => bin[w + i * 4 + a])] as const)
})()
const LANDS: [seg: string, rest: string, joint: string][] = [['humerus', 'shoulder', 'shoulder'], ['humerus', 'elbow', 'elbow'], ['fore0', 'elbow', 'elbow'], ['fore3', 'wrist', 'wrist'], ['hand', 'hand', 'hand'], ['thigh', 'hip', 'hip'], ['thigh', 'knee', 'knee'], ['shin', 'ankle', 'ankle'], ['foot', 'toe', 'toe'], ['toes', 'toe', 'toe']]

describe.each(poses)('%s in 3D', (_, f) => {
  test('every joint is where the pose file puts it', () => {
    for (const t of moments(f)) for (const s of ['L', 'R'] as Limb[]) { const { g, M } = rig(f, t, s); for (const [seg, rest, j] of LANDS) expect(apart(at(M, seg, body.joints[rest], s), g.joints[(j + s) as Joint])).toBeLessThan(0.001) }
  })
  test('no part spins from one picture to the next', () => {
    expect(spin(f, (g, s) => segments(body, g.joints, s, palm(f, g, s), f.square_chest, toesDown(f, g.joints, s)))).toBeLessThan(20)
  })
  // 4 cm of muscle, 1 cm thick, between shoulder blade and arm: it takes up in one place what the arm turns, so it may roll faster.
  test('the upper end of the triceps does not snap round', () => { expect(spin(f, (g, s) => segments(body, g.joints, s, palm(f, g, s), f.square_chest, toesDown(f, g.joints, s)), k => k.startsWith('sling'))).toBeLessThan(35) })
  test('the triceps keeps clear of the middle of the shoulder joint, by 35 mm, and is joined up', () => {
    const R = body.joints
    for (const t of moments(f)) for (const s of ['L', 'R'] as Limb[]) { const { g, M } = rig(f, t, s), w = at(M, 'sling1', R.triSide, s)
      expect(apart(w, g.joints[`shoulder${s}`])).toBeGreaterThan(0.035); expect(apart(w, at(M, 'sling2', R.triSide, s))).toBeLessThan(0.001)
      expect(apart(at(M, 'sling1', R.triTop, s), at(M, 'scapula', R.triTop, s))).toBeLessThan(0.001); expect(apart(at(M, 'sling2', R.triArm, s), at(M, 'humerus', R.triArm, s))).toBeLessThan(0.001) }
  })
  test('the surface of the triceps stays out of the head of the arm bone', () => {
    let near = 1
    for (const t of moments(f)) for (const s of ['L', 'R'] as Limb[]) { const { g, M } = rig(f, t, s); for (const [p, k, w] of LONG_HEAD) {
      const v = [0, 0, 0] as V; k.forEach((n, i) => { if (w[i]) new Vector3(...p).applyMatrix4(M[n]).toArray().forEach((x, a) => { v[a] += x * w[i] / 255 }) })
      near = Math.min(near, apart([v[0], v[1], s === 'R' ? v[2] : -v[2]], g.joints[`shoulder${s}`])) } }
    expect(near).toBeGreaterThan(0.016) // 23 mm at rest
  })
  test('nothing is turned inside out', () => { for (const t of moments(f)) for (const s of ['L', 'R'] as Limb[]) rig(f, t, s).M.forEach((m, i) => expect(m.determinant()).toBeGreaterThan(/cord|belly|sling/.test(body.segments[i]) ? 0.3 : 0.5)) }) // the Achilles tendon shortens with the foot pointed, the rectus in the crunch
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
test('the other side: every travelling pad, cuff, leg and camera is the mirror image', () => {
  const back = (v: V): V => [v[0], v[1], -v[2]]
  for (const [, f] of poses) { const m = mirrored(f); if (f.seen_from) expect(m.seen_from).toEqual(back(f.seen_from))
    for (const t of moments(f)) { const a = figureAt(f, t).joints, b = figureAt(m, t).joints
      expect(apart(at(rig(f, t, 'R').M, 'foot', body.joints.toe, 'R'), back(at(rig(m, t, 'L').M, 'foot', body.joints.toe, 'L')))).toBeLessThan(1e-6)
      f.props.forEach((p, i) => { const q = m.props[i]
        if (p.kind === 'roller' && q.kind === 'roller') expect(apart(rollerAt(a, p).middle, back(rollerAt(b, q).middle))).toBeLessThan(1e-6)
        if (p.kind === 'rider' && q.kind === 'rider') expect(apart(riderAt(a, p), back(riderAt(b, q)))).toBeLessThan(1e-6)
        if (p.kind === 'cable' && p.grip === 'ankle' && q.kind === 'cable') expect(apart(cuffAt(a, p.to as Limb)[0], back(cuffAt(b, q.to as Limb)[0]))).toBeLessThan(1e-6) }) } }
})
test.each(['adductor-machine', 'leg-press-45', 'seated-leg-curl', 'leg-extension', 'cable-knee-drive', 'weighted-dip'])('%s: the handles lie in the closed hands', id => {
  const f = data.poses[id] as PoseFile, bars = f.props.filter(p => p.kind === 'bar')
  for (const t of moments(f)) for (const s of bars.length === 1 ? ['L'] as const : ['L', 'R'] as const) { const g = gripPoint(body, rig(f, t, s).M[body.segments.indexOf('hand')], s)
    expect(Math.min(...bars.map(p => { const d = new Vector3(...p.to).sub(new Vector3(...p.from)).normalize(); return new Vector3(...g).sub(new Vector3(...p.from)).cross(d).length() }))).toBeLessThan(0.02) }
})
test('the kneecap stays within 6 mm of the thigh bone at every bend, and the check fails when it does not sink in', () => {
  const buf = bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.length), q = new Uint16Array(buf as ArrayBuffer, body.indices * 4, body.vertices * 3), part = (id: string) => { const p = body.parts.find(p => p.id === id)!; return Array.from({ length: p.verts }, (_, i) => new Vector3(...([0, 1, 2].map(a => body.lo[a] + q[3 * (p.first + i) + a] / 65535 * (body.hi[a] - body.lo[a])) as V))) }
  const cap = part('patella'), bone = part('femur'), f = data.poses['leg-extension'] as PoseFile, T = body.segments.indexOf('thigh'), K = body.segments.indexOf('kneecap')
  const gap = (t: number, off = 0) => { const { M } = rig(f, t, 'R'), m = M[T].clone().invert().multiply(M[K]); return Math.min(...cap.map(v => { const p = v.clone().add(new Vector3(off, 0, 0)).applyMatrix4(m); return Math.min(...bone.map(b => b.distanceTo(p))) })) }
  for (const t of moments(f).filter((_, i) => i % 4 === 0)) expect(gap(t)).toBeLessThan(0.006)
  expect(gap(0, 0.012)).toBeGreaterThan(0.01)
})
test('crunch: both halves of the rope pass beside the head', () => {
  const f = data.poses['cable-crunch'] as PoseFile, c = f.props.find(p => p.kind === 'cable')!, H = body.segments.indexOf('hand'); if (c.kind !== 'cable') throw new Error('no cable')
  for (let t = 0; t < duration(f); t += 0.05) { const j = figureAt(f, t).joints, [l, r] = (['L', 'R'] as const).map(s => new Vector3(...gripPoint(body, rig(f, t, s).M[H], s))), mid = l.clone().lerp(r, 0.5), knot = mid.clone().addScaledVector(new Vector3(...c.from).sub(mid).normalize(), ropeDepth(c.rope, l.toArray() as V, r.toArray() as V))
    const up = new Vector3(...j.head).sub(new Vector3(...j.neck)).normalize(), front = new Vector3(up.y, -up.x, 0), head = new Vector3(...j.head)
    // The skull as an egg: 8 cm to each side, 10 cm to front and back, 12.5 cm up and down.
    for (const end of [l, r]) for (let i = 0; i <= 20; i++) { const d = end.clone().lerp(knot, i / 20).sub(head); expect(Math.hypot(d.z / 0.08, d.dot(front) / 0.1, d.dot(up) / 0.125), `at ${t.toFixed(2)} s`).toBeGreaterThan(1) } }
})
test('crunch: the rectus joins the pubic bone and the ribs', () => { const f = data.poses['cable-crunch'] as PoseFile, R = body.joints; for (const t of moments(f)) for (const s of ['L', 'R'] as Limb[]) { const { M } = rig(f, t, s); expect(apart(at(M, 'belly', R.pubis, s), at(M, 'pelvis', R.pubis, s))).toBeLessThan(0.001); expect(apart(at(M, 'belly', R.ribEdge, s), at(M, 'thorax', R.ribEdge, s))).toBeLessThan(0.001) } })
test.each(['cable-chop', 'pallof-press'])('%s: both hands close on the same handle', id => { const f = data.poses[id] as PoseFile, H = body.segments.indexOf('hand'); for (const t of moments(f)) { const [a, b] = (['L', 'R'] as const).map(s => gripPoint(body, rig(f, t, s).M[H], s)); expect(Math.hypot(a[0] - b[0], a[2] - b[2])).toBeLessThan(0.03) } })
test('machine arms on travelling pads keep their length within 2 cm', () => { for (const [id, f] of poses) for (const p of f.props) if (p.kind === 'roller' && p.pivot) { const d = Array.from({ length: 60 }, (_, i) => { const [a, b] = rollerAt(figureAt(f, duration(f) * i / 60).joints, p).arms[0]; return apart(a, b) }); expect(Math.max(...d) - Math.min(...d), id).toBeLessThan(0.02) } })
test('wrist curl: the forearm rolls from palm up to palm down, thumb side up on the way', () => {
  const f = data.poses['wrist-curl-pair'] as PoseFile, at = (t: number) => palm(f, figureAt(f, t), 'R'), up = at(0), down = at(timeOf(f, 4)), mid = at(timeOf(f, 3))
  expect(up[1]).toBeGreaterThan(0.5); expect(down[1]).toBeLessThan(-0.5); expect(mid[2]).toBeLessThan(-0.9)
})
test.each(poses.filter(([, f]) => f.toes_flat))('%s: the toes stay flat while the heel moves', (_, f) => {
  const { toe, ankle } = body.joints, ahead = Math.hypot(toe[0] - ankle[0], toe[2] - ankle[2]), tip: V = [toe[0] + 0.05 * (toe[0] - ankle[0]) / ahead, toe[1], toe[2] + 0.05 * (toe[2] - ankle[2]) / ahead]
  for (const t of moments(f)) for (const s of f.toes_flat!) { const { g, M } = rig(f, t, s), end = at(M, 'toes', tip, s), ball = g.joints[`toe${s}`], ahead = Math.sign(g.joints.hipR[2] - g.joints.hipL[2]); if (toesDown(f, g.joints, s) < 1) continue; expect(Math.abs(end[1] - ball[1])).toBeLessThan(0.001); expect(ahead * (end[0] - ball[0])).toBeGreaterThan(0.045) }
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
