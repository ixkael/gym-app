// Where equipment that hangs on the body goes; shared by the 3D body and the drawing.
import type { PoseFile } from './schema.ts'
import { across, add, cross, dot, lerp, mul, sub, unit, type Joints, type V } from './skeleton.ts'

/** How far the knot of a rope is ahead of the point between the hands, for a rope of fixed length. */
export const ropeDepth = (rope: number | undefined, L: V, R: V) => rope ? Math.sqrt(Math.max(0.0009, rope ** 2 - Math.hypot(...sub(R, L)) ** 2 / 4)) : 0.17

/** The band from ring to ring under the thighs. */
export function bandWay(j: Joints, L: V, R: V): V[] {
  const under = (s: 'L' | 'R'): V => {
    const along = unit(sub(j[`knee${s}`], j[`hip${s}`])), right = unit(sub(j.hipR, j.hipL)), back = unit(cross(along, right)), down = dot(back, [0, 1, 0]) < 0 ? back : mul(back, -1)
    return add(add(lerp(j[`hip${s}`], j[`knee${s}`], 0.3), mul(down, 0.085)), mul(right, s === 'R' ? 0.06 : -0.06))
  }
  return [L, under('L'), under('R'), R]
}
/** The dip belt: a loop round the hips and a plate hanging straight down in front. */
export function beltAt(j: Joints) {
  const up = unit(sub(j.waist, j.pelvis)), across = unit(sub(j.hipR, j.hipL)), forward = unit(cross(up, across)), right = cross(forward, up)
  const middle = lerp(j.pelvis, j.waist, 0.3), front = add(middle, mul(forward, 0.12)), top: V = add(front, [0.075, -0.2, 0])
  return { up, forward, right, middle, sides: [-0.09, 0.09].map(z => add(front, add(mul(right, z), mul(forward, -0.02)))), top, plate: add(top, [0, -0.12, 0]) as V }
}

type Prop<K> = Extract<PoseFile['props'][number], { kind: K }>
/** How far the toes have risen, in degrees: the line from the ankle to the ball of a flat foot slopes 19.3 degrees. */
const toesUp = (j: Joints) => { const d = sub(j.toeR, j.ankleR); return 19.3 + Math.atan2(d[1], d[0]) * 180 / Math.PI }
/** How far a travelling pad leans forward, in degrees. */
export const riderTilt = (j: Joints, p: Prop<'rider'>) => p.on_feet ? p.tilt - toesUp(j) : p.tilt
/** The middle of a machine pad that travels with the body. */
export const riderAt = (j: Joints, p: Prop<'rider'>): V => {
  const a = p.on_feet ? toesUp(j) * Math.PI / 180 : 0, [x, y, z] = p.by
  return add(mul(p.on.reduce<V>((s, k) => add(s, j[k]), [0, 0, 0]), 1 / p.on.length), [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a), z])
}
/** A round pad against a limb: its middle and its two ends. */
export function rollerAt(j: Joints, p: Prop<'roller'>) {
  const [a, b] = p.bone.map(k => j[k]), along = unit(sub(b, a)), right = across(sub(j.hipR, j.hipL), along)
  const middle = add(lerp(a, b, p.share), add(mul(cross(right, along), p.front), mul(right, p.side))), half = mul(p.lies === 'along' ? along : right, p.length / 2)
  const ends: [V, V] = [sub(middle, half), add(middle, half)], q = p.pivot
  return { middle, ends, arms: !q ? [] : p.fork ? ends.map(e => [[q[0], q[1], e[2]], e] as [V, V]) : [[q, middle] as [V, V]] }
}
/** The pedals under the balls of the feet, and the ends of the crank beside them. */
export function crankAt(j: Joints, p: Prop<'crank'>) {
  return (['L', 'R'] as const).map(s => {
    const k = s === 'R' ? 1 : -1, foot = unit(sub(j[`toe${s}`], j[`ankle${s}`])), right = unit(sub(j.hipR, j.hipL)), sole = unit(cross(foot, right))
    // The line from the ankle to the ball of the foot slopes 19 degrees to the sole, which is 3 cm below the ball.
    const tilt = 19.3 * Math.PI / 180, down = add(mul(sole, Math.cos(tilt)), mul(foot, -Math.sin(tilt))), pedal = add(j[`toe${s}`], mul(down, 0.042)), ahead = cross(right, down), hub: V = [p.at[0], p.at[1], k * 0.045]
    return { hub, end: [pedal[0], pedal[1], hub[2]] as V, pedal, ahead }
  })
}
/** An ankle cuff: its lower and upper edge. */
export function cuffAt(j: Joints, s: 'L' | 'R'): [V, V] { const up = unit(sub(j[`knee${s}`], j[`ankle${s}`])); return [0.05, 0.1].map(d => add(j[`ankle${s}`], mul(up, d))) as [V, V] }
