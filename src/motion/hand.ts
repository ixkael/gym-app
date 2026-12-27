// The close-up of a right hand with a band round its fingertips.
// Axes in metres from the wrist: x towards the fingers, y out of the back of the hand, z towards the little finger.
import { depthOf, flat, middle, outline, patch, path, tube, type Camera, type Drawing, type Marks, type P2, type Shape } from './draw.ts'
import { FINGERS, type Finger, type HandFile } from './schema.ts'
import { across, add, duration, len, lerp, momentAt, mul, slerp, sub, unit, type V } from './skeleton.ts'

export type Hand = Record<Finger, V[]>
const ZOOM = 5, LOOK = 42 * Math.PI / 180
/** Seen from the thumb side and above, fingers to the left. Drawn five times larger than a whole figure. */
const CAM: Camera = {
  right: [-ZOOM, 0, 0], up: [0, ZOOM * Math.cos(LOOK), ZOOM * Math.sin(LOOK)], look: [0, -Math.sin(LOOK), Math.cos(LOOK)],
}
const WIDTH: Record<Finger, number[]> = {
  thumb: [0.014, 0.012, 0.011, 0.0085], index: [0.0105, 0.0095, 0.0085, 0.007], middle: [0.0105, 0.0095, 0.0085, 0.007],
  ring: [0.01, 0.009, 0.008, 0.0068], little: [0.009, 0.008, 0.007, 0.006],
}

/** The fingers at time `t`: directions are blended, so no finger bone changes length. */
export function handAt(f: HandFile, t: number): Hand {
  const { from, to, share } = momentAt(f, t), A = f.poses[from].fingers, B = f.poses[to].fingers, first = f.poses[0].fingers
  return Object.fromEntries(FINGERS.map(k => {
    const points: V[] = [lerp(A[k][0], B[k][0], share)]
    for (let i = 1; i < 4; i++) points.push(add(points[i - 1], mul(slerp(unit(sub(A[k][i], A[k][i - 1])), unit(sub(B[k][i], B[k][i - 1])), share), len(sub(first[k][i], first[k][i - 1])))))
    return [k, points]
  })) as Hand
}

/** Where the band touches each finger: on the outside, half-way along the last bone. */
export function bandPoints(h: Hand): V[] {
  const pads = FINGERS.map(k => lerp(h[k][2], h[k][3], 0.5)), centre = mul(pads.reduce(add), 1 / 5)
  return pads.map((p, i) => {
    const k = FINGERS[i], outward = add(sub(p, centre), k === 'thumb' ? [0, 0, 0] : [0, 0.03, 0])
    return add(p, mul(across(outward, unit(sub(h[k][3], h[k][2]))), WIDTH[k][2] + 0.002))
  })
}

const PALM = [[0, 0, 0], [0.03, 0.002, 0], [0.065, 0.002, 0.001], [0.088, 0, 0.001]] as V[]
export function drawHand(f: HandFile, t: number, marks: Marks): Omit<Drawing, 'box'> {
  const h = handAt(f, t), shapes: Shape[] = [], back: V = [0, 1, 0]
  const put = (part: ReturnType<typeof tube>, lift = 0) => { const depth = depthOf(CAM, middle(part)) - lift; shapes.push({ tone: 'near', depth, d: outline(CAM, part), name: part.name }); return depth }
  // The forearm rests on a pad.
  shapes.push({ tone: 'pad', depth: 10, line: 0.04 * ZOOM, d: path([[-0.2, -0.055, 0], [-0.035, -0.055, 0]].map(q => flat(CAM, q as V)), false) })
  const arm = tube('forearm', [[-0.2, 0, 0], [-0.13, 0, 0], [-0.07, 0, 0], [0.004, 0, 0]], [0.043, 0.038, 0.031, 0.027], [0.038, 0.032, 0.024, 0.019], back)
  const armDepth = put(arm)
  // Along the back of the forearm, the side turned to the viewer.
  for (const [list, tone] of [[marks.helping, 'helping'], [marks.main, 'main']] as const)
    if (list.includes('finger-extensors')) shapes.push({ tone, depth: armDepth - 1e-4, d: patch(CAM, arm, [0, 0.8], [-62, 48]), name: 'finger-extensors' })
  put(tube('palm', PALM, [0.027, 0.034, 0.041, 0.039], [0.018, 0.017, 0.015, 0.012], back), 0.002)
  // The thumb is on the viewer's side of the palm.
  const depths = FINGERS.map(k => put(tube(k, h[k], WIDTH[k], WIDTH[k], back), k === 'thumb' ? 0.05 : 0))
  const band = bandPoints(h).map(p => flat(CAM, p)), ring = (points: P2[], depth: number) => shapes.push({ tone: 'ring', line: 0.0045 * ZOOM, depth, d: path(points, false), name: 'band' })
  ring([band[4], band[0]], 5) // passes on the palm side
  for (let i = 0; i < 4; i++) ring([band[i], band[i + 1]], Math.min(depths[i], depths[i + 1]) - 0.001)
  shapes.sort((a, b) => b.depth - a.depth)
  return { shapes, tendons: [] }
}

/** One frame that holds the whole movement, in the same units as the figure's. */
export function handFrame(f: HandFile): [number, number, number, number] {
  const pts: P2[] = [[-0.19, 0.05, 0], [-0.19, -0.07, 0]].map(q => flat(CAM, q as V)), r = 0.018 * ZOOM
  for (let i = 0; i < 24; i++) for (const p of Object.values(handAt(f, duration(f) * i / 24)).flat()) { const [x, y] = flat(CAM, p); pts.push([x - r, y - r], [x + r, y + r]) }
  const x = pts.map(p => p[0]), y = pts.map(p => p[1]), x0 = Math.min(...x), y0 = Math.min(...y)
  return [x0 * 100, y0 * 100, (Math.max(...x) - x0) * 100, (Math.max(...y) - y0) * 100]
}
