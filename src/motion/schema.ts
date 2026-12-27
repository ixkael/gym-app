// Shape of a poses/<id>.json file, checked at build time.
import { z } from 'zod'
import { JOINTS, type Joint, type Joints } from './skeleton.ts'

const point = z.tuple([z.number().min(-4).max(4), z.number().min(-4).max(4), z.number().min(-4).max(4)])
const joint = z.enum(JOINTS as [Joint, ...Joint[]])
const prop = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('floor'), from: z.number(), to: z.number() }),
  z.strictObject({ kind: z.literal('wall'), x: z.number(), height: z.number().positive() }),
  /** Two rings in the hands, on straps. */
  z.strictObject({ kind: z.literal('rings'), strap: z.number().positive() }),
  /** A weight plate held against the chest. */
  z.strictObject({ kind: z.literal('plate') }),
  z.strictObject({ kind: z.literal('beam'), from: point, to: point, width: z.number().positive(), soft: z.boolean().optional() }),
])
export const poseSchema = z.strictObject({
  views: z.array(z.enum(['side', 'front', 'hand-close-up'])).min(1),
  /** Shows the rings from above in a corner. */
  inset: z.literal('rings-from-above').optional(),
  /** Joints that carry the body; the figure is placed by them. */
  anchor: z.array(joint).min(1),
  /** Hands that move with the chest, as when hugging a plate. */
  held: z.array(joint).optional(),
  /** Marks a muscle on one side only, where only that side works. */
  one_side: z.record(z.string(), z.enum(['L', 'R'])).optional(),
  props: z.array(prop),
  poses: z.array(z.strictObject({
    /** Seconds to arrive from the pose before, then seconds to stay. */
    move: z.number().min(0).max(20), hold: z.number().min(0).max(20),
    contacts: z.array(joint),
    turn_out: z.number().min(0).max(120).default(0),
    joints: z.strictObject(Object.fromEntries(JOINTS.map(k => [k, point])) as Record<Joint, typeof point>),
  })).min(2).max(5),
})
export type PoseFile = Omit<z.infer<typeof poseSchema>, 'poses'> & { poses: (Omit<z.infer<typeof poseSchema>['poses'][number], 'joints'> & { joints: Joints })[] }
export type View = PoseFile['views'][number]
