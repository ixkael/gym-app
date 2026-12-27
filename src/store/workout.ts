// How a workout moves forward. Pure functions: each returns the next state.
import { weekOfBlock } from '../rules/plan.ts'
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
    weight: ['plate', 'stack', 'belt', 'dumbbell'].includes(item.load) ? today.at(-1)?.weight ?? same?.weight ?? 0 : null,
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
export function logSet(w: Workout, draft: Draft, doneAt: number, id: string, substitute: string | null): { workout: Workout; set: LoggedSet } {
  const { step, item } = current(w)!
  const set: LoggedSet = {
    id, workoutId: w.id, date: w.date, at: doneAt, exerciseId: item.exerciseId, exerciseName: item.name,
    target: { sets: item.sets, reps: item.reps, hold: item.hold, practiceSeconds: item.practiceSeconds, rir: item.rir },
    set: step.set, side: step.side, ...draft, weight: substitute ? null : draft.weight, substitute,
    stage: item.stage, programmeVersion: w.plan.programmeVersion,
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
