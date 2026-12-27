// How a workout moves forward. Pure functions: each returns the next state.
import { daysBetween, weekOfBlock, type PlannedItem } from '../rules/plan.ts'
import { restOf, type Step } from '../rules/steps.ts'
import type { GymData } from '../data/schema.ts'
import type { Past } from '../rules/plan.ts'
import type { Activity, Draft, LoggedSet, Settings, Workout } from './types.ts'

export const LEAD_IN = 5000 // ms to get into position before a hold counts

export const current = (w: Workout) => {
  const step = w.steps[w.step]
  return step ? { step, item: w.plan.items[step.item] } : null
}
export const secondsSince = (start: number, now: number) => Math.max(0, Math.floor((now - start) / 1000))
/** Seconds left, always worked out from the saved start time. */
export const secondsLeft = (start: number, total: number, now: number) => Math.max(0, Math.ceil(total - (now - start) / 1000))

/** Result line and starting values: today's last weight wins, then last time's same set. */
export function prefill(w: Workout, sets: LoggedSet[]): Draft {
  const { step, item } = current(w)!
  const today = sets.filter(s => s.workoutId === w.id && s.exerciseId === item.exerciseId && !s.substitute)
  const before = lastTime(sets, item.exerciseId, w.id)
  const same = before.find(s => s.set === step.set && s.side === step.side) ?? before.filter(s => s.side === step.side).at(-1)
  return {
    weight: weighted(item) ? today.at(-1)?.weight ?? same?.weight ?? 0 : null,
    reps: item.reps ? same?.reps ?? item.reps[0] : null, seconds: null, harder: false,
  }
}
export function lastTime(sets: LoggedSet[], exerciseId: string, exceptWorkout: string): LoggedSet[] {
  const old = sets.filter(s => s.exerciseId === exerciseId && s.workoutId !== exceptWorkout && !s.substitute)
  return old.filter(s => s.workoutId === old.at(-1)!.workoutId)
}

export function advance(w: Workout, restStart: number | null): Workout {
  const rest = w.steps[w.step].rest
  const step = w.step + 1
  if (step >= w.steps.length) return { ...w, step, phase: { name: 'summary' } }
  return { ...w, step, phase: rest && restStart !== null ? { name: 'resting', startedAt: restStart, rest, extra: 0 } : { name: 'ready' } }
}
/** What a logged set keeps of its exercise, so that later programme edits never change it. */
const about = (w: Workout, item: PlannedItem) => ({
  workoutId: w.id, date: w.date, exerciseId: item.exerciseId, exerciseName: item.name,
  target: { sets: item.sets, reps: item.reps, hold: item.hold, practiceSeconds: item.practiceSeconds, rir: item.rir },
  stage: item.stage, programmeVersion: w.plan.programmeVersion,
})
const weighted = (item: PlannedItem) => ['plate', 'stack', 'belt', 'dumbbell'].includes(item.load)
export function logSet(w: Workout, draft: Draft, doneAt: number, id: string, substitute: string | null): { workout: Workout; set: LoggedSet } {
  const { step, item } = current(w)!
  const set: LoggedSet = {
    ...about(w, item), id, at: doneAt, set: step.set, side: step.side, ...draft, weight: substitute ? null : draft.weight, substitute,
  }
  return { workout: advance(w, doneAt), set }
}
/** Goes back to the set just saved so it can be corrected. */
export function undoLast(w: Workout, sets: LoggedSet[]): { workout: Workout; remove: string } | null {
  const last = sets.filter(s => s.workoutId === w.id).at(-1)
  if (!last) return null
  const step = w.steps.findIndex(s => s.kind === 'set' && s.set === last.set && s.side === last.side && w.plan.items[s.item].exerciseId === last.exerciseId)
  const { weight, reps, seconds, harder } = last
  return { remove: last.id, workout: { ...w, step, phase: { name: 'logging', doneAt: last.at, draft: { weight, reps, seconds, harder } } } }
}
/** Moves past every remaining set of the current exercise. In a pair the partner continues. */
export function skipExercise(w: Workout): Workout {
  const item = w.steps[w.step].item
  const steps = w.steps.filter((s, n) => n < w.step || s.item !== item)
  if (steps.length) steps[steps.length - 1] = { ...steps[steps.length - 1], rest: null }
  return { ...w, steps, phase: w.step >= steps.length ? { name: 'summary' } : { name: 'ready' } }
}
/** Leaves out the extra sets from the current one on, for both halves of a pair. The plan shrinks with them, so the exercise still counts as complete.
 *  `lastDone`: when the last set ended; the rest runs from there if the first half of a pair has just been done. */
export function leaveOutExtra(w: Workout, lastDone?: number): Workout {
  const { step, item } = current(w)!, items = w.plan.items
  const steps = w.steps.filter((s, n) => n < w.step || s.kind !== 'set' || s.set < step.set || !(s.item === step.item || (item.pair && items[s.item].pair === item.pair)))
  const planned = items.map((it, i) => {
    if (i !== step.item && !(item.pair && it.pair === item.pair)) return it
    const sets = Math.max(...steps.filter(s => s.kind === 'set' && s.item === i).map(s => s.set), step.set - 1)
    return { ...it, sets, extra: Math.max(0, (it.extra ?? 0) - (it.sets - sets)) }
  })
  const fixed = steps.map((s, n): Step => ({ ...s, of: s.kind === 'set' ? planned[s.item].sets : s.of, rest: n === steps.length - 1 ? null : s.rest }))
  const before = w.steps[w.step - 1], owed = item.pair && before?.kind === 'set' && before.set === step.set && before.item !== step.item && items[before.item].pair === item.pair ? w.steps.find(s => s.item === step.item && s.set === step.set && s.rest)?.rest : null
  const phase: Workout['phase'] = w.step >= fixed.length ? { name: 'summary' } : w.phase.name === 'resting' ? w.phase : owed && lastDone ? { name: 'resting', startedAt: lastDone, rest: owed, extra: 0 } : { name: 'ready' }
  return { ...w, plan: { ...w.plan, items: planned }, steps: fixed, phase }
}
/** The exercises still to do, in order: item numbers, with the two halves of a pair together. */
export function remaining(w: Workout): number[][] {
  const groups: number[][] = []
  for (const { item } of w.steps.slice(w.step)) {
    const pair = w.plan.items[item].pair, group = groups.find(g => g.includes(item) || (pair && w.plan.items[g[0]].pair === pair))
    if (!group) groups.push([item]); else if (!group.includes(item)) group.push(item)
  }
  return groups
}
/** Does these exercises next; everything else that is left keeps its order and comes after. */
export function doNext(w: Workout, items: number[]): Workout {
  const left = w.steps.slice(w.step), first = left.filter(s => items.includes(s.item)), rest = left.filter(s => !items.includes(s.item))
  if (!first.length) return w
  const steps = [...w.steps.slice(0, w.step), ...first, ...rest]
  // The very last step has no rest after it. A step that is no longer last gets its own rest back.
  const fixed = steps.map((s, n): Step => {
    const item = w.plan.items[s.item]
    if (n === steps.length - 1) return { ...s, rest: null }
    return n >= w.step && s.kind === 'set' && s.side !== 'left' ? { ...s, rest: restOf(item) } : s
  })
  return { ...w, steps: fixed, phase: w.phase.name === 'warmup' || w.phase.name === 'resting' ? w.phase : { name: 'ready' } }
}
/** Which exercise of the session this is, counting skipped ones as passed. */
export function place(w: Workout): number {
  const order = [...new Set(w.steps.map(s => s.item))]
  return order.indexOf(w.steps[w.step].item) + 1 + w.plan.items.length - order.length
}
/** Week of the block. While the block is paused it stays where it was. */
export const blockWeek = (s: Settings, today: string) =>
  s.blockStart === null ? null : weekOfBlock(s.blockStart, s.pausedOn && s.pausedOn < today ? s.pausedOn : today)
/** Usual sleeping heart rate from the last 14 readings, once there are at least 7. */
export function averageReading(workouts: Workout[]): { bpm: number; nights: number } | null {
  const r = workouts.map(w => w.check.lastNight).filter((n): n is number => typeof n === 'number').slice(-14)
  return r.length < 7 ? null : { bpm: Math.round(r.reduce((a, b) => a + b, 0) / r.length), nights: r.length }
}
/** Everything finished so far, programme or not, for the too-close warning. */
export const history = (data: GymData, workouts: Workout[], activities: Activity[]): Past[] => [
  ...workouts.filter(w => w.state === 'done').map(w => ({ date: w.date, name: w.plan.sessionName, pattern: data.programme.sessions[w.plan.sessionId]?.pattern ?? null })),
  ...activities.map(a => ({ date: a.date, name: a.title, pattern: a.pattern })),
]

// ---------- Correcting a finished workout ----------
/** One more set of an exercise, starting from the values of its last one. Both sides where it has two. */
export function addSet(w: Workout, sets: LoggedSet[], item: PlannedItem): LoggedSet[] {
  const mine = sets.filter(s => s.exerciseId === item.exerciseId), from = mine.at(-1) ?? sets.at(-1), n = Math.max(0, ...mine.map(s => s.set)) + 1
  const extra = (item.perSide ? ['left', 'right'] as const : [null]).map((side, i): LoggedSet => {
    const last = mine.filter(s => s.side === side).at(-1) ?? mine.at(-1)
    return { ...about(w, item), id: crypto.randomUUID(), at: (from?.at ?? w.startedAt) + 1 + i, set: n, side, harder: false, substitute: last?.substitute ?? null,
      weight: last ? last.weight : weighted(item) ? 0 : null, reps: last ? last.reps : item.reps?.[0] ?? null,
      seconds: last ? last.seconds : item.reps ? null : item.hold?.[0] ?? item.practiceSeconds }
  })
  return [...sets, ...extra].sort((a, b) => a.at - b.at)
}
/** Takes a set out, both sides of it; the later ones move up. */
export const removeSet = (sets: LoggedSet[], exerciseId: string, set: number): LoggedSet[] =>
  sets.flatMap(s => s.exerciseId !== exerciseId || s.set < set ? [s] : s.set === set ? [] : [{ ...s, set: s.set - 1 }])
/** Puts a workout on another day. Its times move too, because "last time" goes by them. */
export function moveTo(w: Workout, sets: LoggedSet[], date: string): { workout: Workout; sets: LoggedSet[] } {
  const by = daysBetween(w.date, date) * 86400000
  if (!by) return { workout: w, sets }
  return { workout: { ...w, date, startedAt: w.startedAt + by, finishedAt: w.finishedAt && w.finishedAt + by, standards: Object.fromEntries(Object.entries(w.standards).map(([k, a]) => [k, { ...a, date }])) },
    sets: sets.map(s => ({ ...s, date, at: s.at + by })) }
}
