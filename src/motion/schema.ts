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
  /** A cable from a pulley to one hand (handle), one wrist (cuff), one ankle or both hands (rope, bar). */
  z.strictObject({ kind: z.literal('cable'), from: point, to: z.enum(['L', 'R', 'both']), grip: z.enum(['handle', 'cuff', 'rope', 'bar', 'ankle']),
    /** An elastic band tied to a post, instead of a cable from a pulley. */ elastic: z.boolean().optional(),
    /** Length of each half of the rope, from the knot to the hand; a short rope when left out. */
    rope: z.number().positive().optional(), /** The other hand holds the same handle. */ shared: z.boolean().optional() }),
  /** The arm of a machine: turns about an upright axis at `pivot` and hangs down to a handle. */
  z.strictObject({ kind: z.literal('lever'), pivot: point, to: z.enum(['L', 'R']) }),
  /** The arm of a rowing machine: one straight rod from `pivot` to a handle in the hand. */
  z.strictObject({ kind: z.literal('arm'), pivot: point, to: z.enum(['L', 'R']) }),
  /** A pull-up bar. The hands hang from it. */
  z.strictObject({ kind: z.literal('bar'), from: point, to: point }),
  z.strictObject({ kind: z.literal('dumbbell'), to: z.enum(['L', 'R']) }),
  /** A flat or tilted cushion: its middle, its size in metres along x, y and z, and how far its top leans forward, in degrees. */
  z.strictObject({ kind: z.literal('cushion'), at: point, size: point, tilt: z.number().default(0), /** A step or block instead of a cushion. */ hard: z.boolean().optional() }),
  /** A machine pad or sled that travels with the body: a box at `by` from the middle of the joints in `on`. `pivot`: where its arm turns. */
  z.strictObject({ kind: z.literal('rider'), on: z.array(joint).min(1), by: point, size: point, tilt: z.number().default(0), hard: z.boolean().optional(), pivot: point.optional(),
    /** Lies on the feet and turns with them as the toes rise. */ on_feet: z.literal(true).optional() }),
  /** A round pad against a limb, `share` of the way from the first joint to the second, `front` and `side` (to the person's right) metres off the bone, lying across the limb or along it. */
  z.strictObject({ kind: z.literal('roller'), bone: z.tuple([joint, joint]), share: z.number(), front: z.number(), side: z.number().default(0), lies: z.enum(['across', 'along']), length: z.number().positive(), width: z.number().positive(),
    /** Where the machine's arm turns; with `fork` it has two arms, one to each end. */
    pivot: point.optional(), fork: z.boolean().optional() }),
  /** A belt round the hips with a weight plate on a chain. */
  z.strictObject({ kind: z.literal('belt') }),
  /** The crank of a bike: its middle; the pedals are under the balls of the feet. */
  z.strictObject({ kind: z.literal('crank'), at: point }),
  /** Lifting straps round both wrists. */
  z.strictObject({ kind: z.literal('straps') }),
  /** An elastic band from ring to ring, passing under the thighs. */
  z.strictObject({ kind: z.literal('band') }),
  /** An elastic band held from hand to hand. */
  z.strictObject({ kind: z.literal('stretch') }),
])
export const poseSchema = z.strictObject({
  views: z.array(z.enum(['side', 'front', 'back', 'hand-close-up'])).min(1),
  /** Shows the rings from above in a corner. */
  inset: z.literal('rings-from-above').optional(),
  /** Joints that carry the body; the figure is placed by them. */
  anchor: z.array(joint).min(1),
  /** Hands that move with the chest, as when hugging a plate. */
  held: z.array(joint).optional(),
  /** Hands that travel in a straight line from one key pose to the next. */
  guided: z.array(joint).optional(),
  /** What the close-up shows when no muscle is marked. */
  close_on: z.array(joint).optional(),
  /** Goes on at an even speed instead of slowing down at each stop, as when pedalling. */
  steady: z.boolean().optional(),
  /** Marks a muscle on one side only, where only that side works. */
  one_side: z.record(z.string(), z.enum(['L', 'R'])).optional(),
  /** The side the app calls this one; the picture is mirrored for the other. Leave out when both sides are shown. */
  drawn_side: z.enum(['left', 'right']).optional(),
  /** Arms swing round level, about an upright axis, as on a pec deck. */
  level_arms: z.boolean().optional(),
  /** How far from above the front view is seen, in degrees (7 when left out). */
  look_down: z.number().min(0).max(60).optional(),
  /** The chest stays square to the hips while a shoulder blade slides forward. */
  square_chest: z.boolean().optional(),
  /** The rings lie on the heel of the hand, so the wrists stay put instead of the hands. */
  false_grip: z.boolean().optional(),
  /** Feet whose toes stay flat on the ground while the heel rises or drops. */
  toes_flat: z.array(z.enum(['L', 'R'])).optional(),
  /** From where the close-up is seen, when the usual side is hidden: x, y, z of the way from the body to the viewer. */
  seen_from: point.optional(),
  props: z.array(prop),
  poses: z.array(z.strictObject({
    /** Seconds to arrive from the pose before, then seconds to stay. */
    move: z.number().min(0).max(20), hold: z.number().min(0).max(20),
    contacts: z.array(joint),
    turn_out: z.number().min(0).max(120).default(0),
    /** The way each palm faces. When left out, it follows from what the hand holds. */
    palms: z.strictObject({ L: point, R: point }).optional(),
    /** An in-between position that the movement passes without stopping; the buttons skip it. */
    through: z.literal(true).optional(),
    /** Which text of `motion.poses` belongs here, counted from 0, when it is not the one in the same place. */
    says: z.number().int().min(0).max(4).optional(),
    joints: z.strictObject(Object.fromEntries(JOINTS.map(k => [k, point])) as Record<Joint, typeof point>),
  })).min(2).max(40),
})
export type PoseFile = Omit<z.infer<typeof poseSchema>, 'poses'> & { poses: (Omit<z.infer<typeof poseSchema>['poses'][number], 'joints'> & { joints: Joints })[] }
export type View = PoseFile['views'][number]

/** A close-up of one hand. Each finger is a chain of four points from knuckle to tip. */
export const FINGERS = ['thumb', 'index', 'middle', 'ring', 'little'] as const
export type Finger = (typeof FINGERS)[number]
const chain = z.tuple([point, point, point, point])
export const handSchema = z.strictObject({
  views: z.tuple([z.literal('hand-close-up')]),
  hand: z.literal('right'),
  poses: z.array(z.strictObject({
    move: z.number().min(0).max(20), hold: z.number().min(0).max(20), says: z.number().int().min(0).max(4).optional(),
    fingers: z.strictObject(Object.fromEntries(FINGERS.map(k => [k, chain])) as Record<Finger, typeof chain>),
  })).min(2).max(5),
})
export type HandFile = z.infer<typeof handSchema>
