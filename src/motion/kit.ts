// Where equipment that hangs on the body goes; shared by the 3D body and the drawing.
import { add, cross, dot, lerp, mul, sub, unit, type Joints, type V } from './skeleton.ts'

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
