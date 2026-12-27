import type { PoseFile } from './schema.ts'
import type { Joints, V } from './skeleton.ts'

/** The same movement for the other side of the body. */
export function mirrored(f: PoseFile): PoseFile {
  const z = (v: V): V => [v[0], v[1], -v[2]], other = <T extends string>(k: T) => k.replace(/[LR]$/, c => c === 'L' ? 'R' : 'L') as T
  const flip = <T extends PoseFile['props'][number]>(p: T): T => ({ ...p, ...('to' in p && typeof p.to === 'string' && p.to !== 'both' ? { to: p.to === 'L' ? 'R' : 'L' } : {}),
    ...('from' in p && Array.isArray(p.from) ? { from: z(p.from as V) } : {}), ...('to' in p && Array.isArray(p.to) ? { to: z(p.to as V) } : {}), ...('pivot' in p && p.pivot ? { pivot: z(p.pivot as V) } : {}), ...('at' in p ? { at: z(p.at as V) } : {}) })
  const own = (p: PoseFile['props'][number]): PoseFile['props'][number] => p.kind === 'rider' ? { ...p, on: p.on.map(other), by: z(p.by) } : p.kind === 'roller' ? { ...p, bone: [other(p.bone[0]), other(p.bone[1])], side: -p.side || 0 } : p
  return { ...f, anchor: f.anchor.map(other), held: f.held?.map(other), close_on: f.close_on?.map(other), guided: f.guided?.map(other), props: f.props.map(p => own(flip(p))), toes_flat: f.toes_flat?.map(other), seen_from: f.seen_from && z(f.seen_from),
    one_side: f.one_side && Object.fromEntries(Object.entries(f.one_side).map(([k, s]) => [k, s === 'L' ? 'R' : 'L'])),
    drawn_side: f.drawn_side && (f.drawn_side === 'left' ? 'right' : 'left'),
    poses: f.poses.map(p => ({ ...p, ...(p.palms ? { palms: { L: z(p.palms.R), R: z(p.palms.L) } } : {}), contacts: p.contacts.map(other), joints: Object.fromEntries(Object.entries(p.joints).map(([k, v]) => [other(k), z(v)])) as Joints })) }
}
