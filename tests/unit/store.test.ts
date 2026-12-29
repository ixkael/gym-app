import 'fake-indexeddb/auto'
import { beforeEach, expect, it } from 'vitest'
import { loadFromDisk } from '../../src/data/load-node.ts'
import { buildPlan } from '../../src/rules/plan.ts'
import { buildSteps } from '../../src/rules/steps.ts'
import * as db from '../../src/store/db.ts'
import { addSet, advance, averageReading, blockWeek, current, doNext, history, lastTime, leaveOutExtra, logSet, moveTo, place, prefill, remaining, removeSet, secondsLeft, skipExercise, undoLast } from '../../src/store/workout.ts'
import type { LoggedSet, Settings, Workout } from '../../src/store/types.ts'

const { data } = loadFromDisk(process.cwd())
const settings: Settings = { block: 'A', blockStart: '2026-12-28', baseline: 52, stages: { 'handstand-practice': 1, 'ring-support-hold': 2 }, weightSteps: { plate: 1.25, stack: 2.5 }, soundOnSilent: false, lastBackup: null, silks: {}, pausedOn: null, raiseLimits: false }
const workout = (id: string): Workout => {
  const plan = buildPlan(data, { sessionId: 'ring-push', block: 'A', week: 3, status: 'green', length: 'full', stages: settings.stages, day: 'wednesday', secondExtraSet: false, yogaLastNight: false })
  return { id, date: '2027-01-13', startedAt: 1, finishedAt: null, state: 'active', check: {} as any, suggested: 'ring-push', override: null,
    plan, steps: buildSteps(plan, data.programme.warmups['push-day']), step: 0, phase: { name: 'ready' }, substitutes: [], standards: {} }
}
const at = (w: Workout, slot: string) => ({ ...w, step: w.steps.findIndex(s => s.kind === 'set' && w.plan.items[s.item].slot === slot) })
const draft = (weight: number | null, reps: number) => ({ weight, reps, seconds: null, harder: false })
beforeEach(db.deleteEverything)

it('logs every set of a full session, then reaches the summary', () => {
  let w = workout('a'); const sets: LoggedSet[] = []
  while (current(w)) {
    if (current(w)!.step.kind === 'easy') { w = advance(w, null); continue }
    const r = logSet(w, draft(10, 12), 1000 + w.step, 's' + w.step, null); sets.push(r.set); w = r.workout
  }
  expect(w.phase.name).toBe('summary'); expect(sets).toHaveLength(1 + 3 + 1 + 3 + 8 + 12 + 2)
  expect(sets[1]).toMatchObject({ exerciseName: 'Rings-turned-out support hold', stage: 2, programmeVersion: data.programme.programme_version, target: { hold: [20, 30] } })
})
it('rest runs from the moment the set ended, whatever the phone did since', () => {
  const r = logSet(at(workout('a'), '3'), draft(null, 10), 50_000, 'x', null)
  expect(r.workout.phase).toMatchObject({ name: 'resting', startedAt: 50_000, rest: [150, 150] })
  expect(secondsLeft(50_000, 150, 95_000)).toBe(105); expect(secondsLeft(50_000, 150, 900_000)).toBe(0)
})
it('prefills from last time, then from today', () => {
  const old = logSet(at(workout('old'), '5b'), draft(20, 14), 5, 'o', null).set, w = at(workout('new'), '5b')
  expect(prefill(w, [old])).toMatchObject({ weight: 20, reps: 14 })
  const now = { ...old, id: 'n', workoutId: 'new', weight: 22.5, at: 9 }
  expect(prefill(w, [old, now]).weight).toBe(22.5)
  expect(lastTime([old, now], 'db-lateral-raise', 'new')).toEqual([old])
  expect(lastTime([{ ...old, substitute: 'Other' }], 'db-lateral-raise', 'new')).toEqual([])
})
it('undo returns to the same set with its values', () => {
  const start = at(workout('a'), '4'), r = logSet(start, draft(10, 12), 5, 'x', null), u = undoLast(r.workout, [r.set])!
  expect(u.remove).toBe('x'); expect(u.workout.step).toBe(start.step); expect(u.workout.phase).toMatchObject({ name: 'logging', draft: { weight: 10, reps: 12 } })
})
it('skipping half a pair keeps the other half', () => {
  const w = skipExercise(at(workout('a'), '5a'))
  expect(w.steps.slice(w.step).map(s => w.plan.items[s.item].slot)).toEqual(['5b', '5b', '5b', '5b', '6', '6'])
})
const slots = (w: Workout) => w.steps.slice(w.step).filter(s => s.kind === 'set').map(s => w.plan.items[s.item].slot)
it('another exercise can come first; nothing is lost and rests stay right', () => {
  const w = workout('a'), sort = (x: Workout) => slots(x).sort(), last = remaining(w).at(-1)!
  const moved = doNext(w, last)
  expect(slots(moved).slice(0, 3)).toEqual(['6', '6', '1']); expect(sort(moved)).toEqual(sort(w)); expect(place(moved)).toBe(1)
  expect(moved.steps[1].rest).toEqual([45, 45]); expect(moved.steps.at(-1)!.rest).toBeNull()
})
it('changing the order mid-exercise keeps what is done and brings the rest back', () => {
  const r = logSet(at(workout('a'), '3'), draft(null, 10), 5, 'x', null).workout, pair = remaining(r).find(g => g.length === 2)!
  const w = doNext(r, pair)
  expect(w.phase).toEqual(r.phase); expect(w.steps.slice(0, r.step)).toEqual(r.steps.slice(0, r.step))
  expect(slots(w).slice(0, 4)).toEqual(['5a', '5a', '5b', '5a']); expect(slots(w).filter(s => s === '3')).toHaveLength(2)
})
const reach = (w: Workout, slot: string, set: number) => ({ ...w, step: w.steps.findIndex(s => s.kind === 'set' && w.plan.items[s.item].slot === slot && s.set === set) })
it('leaving out the extra set drops both sides and nothing else', () => {
  const w = reach(workout('a'), '4', 4), left = leaveOutExtra(w), bend = left.plan.items.find(i => i.slot === '4')!
  expect(bend).toMatchObject({ sets: 3, extra: 0 }); expect(slots(left)).toEqual(slots(w).filter(s => s !== '4'))
  expect(left.steps.filter(s => s.kind === 'set' && left.plan.items[s.item].slot === '4').every(s => s.of === 3)).toBe(true); expect(left.phase.name).toBe('ready')
  // While resting, the clock goes on.
  const phase = { name: 'resting', startedAt: 7, rest: [90, 90] } as Workout['phase']
  expect(leaveOutExtra({ ...w, phase }).phase).toEqual(phase)
})
it('leaving out one half of a pair leaves out the other, and the end of the session is the end', () => {
  const plan = buildPlan(data, { sessionId: 'ring-push', block: 'B', week: 3, status: 'green', length: 'full', stages: settings.stages, day: 'wednesday', secondExtraSet: false, yogaLastNight: false })
  const w = { ...workout('b'), plan, steps: buildSteps(plan, data.programme.warmups['push-day']) }, left = leaveOutExtra(reach(w, '5a', 5))
  expect(left.plan.items.filter(i => i.pair).map(i => [i.sets, i.extra])).toEqual([[4, 0], [4, 0]]); expect(slots(left).every(s => s === '6')).toBe(true)
  // The first half is done, the second left out: the rest of the pair still runs, from the end of that set.
  const half = leaveOutExtra(reach(w, '5b', 5), 99); expect(half.phase).toMatchObject({ name: 'resting', startedAt: 99 }); expect(half.plan.items.filter(i => i.pair).map(i => i.sets)).toEqual([5, 4])
  // The extra set is the very last one: leaving it out ends the session.
  const end = (x: Workout) => { const last = x.steps.findLastIndex(s => x.plan.items[s.item].slot === '4'); return { ...x, steps: x.steps.slice(0, last + 1) } }
  const done = leaveOutExtra(reach(end(workout('c')), '4', 4)); expect(done.phase.name).toBe('summary'); expect(done.steps.at(-1)!.rest).toBeNull()
})
it('the easy sets move with their exercise', () => {
  const w = workout('a'), n = w.steps.find(s => s.kind === 'easy')!.item, m = doNext(w, [n])
  expect(m.steps.slice(0, 3).map(s => [s.kind, s.item])).toEqual([['easy', n], ['easy', n], ['set', n]])
})
it('backup, delete, restore brings everything back', async () => {
  const r = logSet(at(workout('a'), '3'), draft(null, 10), 5, 'x', null)
  await db.saveSettings(settings); await db.saveWorkout(r.workout, { add: r.set })
  const text = JSON.stringify(await db.makeBackup(settings))
  await db.deleteEverything(); expect(await db.allSets()).toEqual([]); expect(await db.loadSettings()).toBeUndefined()
  await db.restore(db.readBackup(text))
  expect(await db.allSets()).toEqual([r.set]); expect(await db.allWorkouts()).toEqual([r.workout]); expect(await db.loadSettings()).toEqual(settings)
})
it('refuses a wrong file and discards only the chosen workout', async () => {
  expect(() => db.readBackup('hello')).toThrow(/not a gym backup/); expect(() => db.readBackup('{"app":"x"}')).toThrow(/Nothing was changed/)
  const a = logSet(at(workout('a'), '3'), draft(null, 10), 5, 'x', null), b = logSet(at(workout('b'), '3'), draft(null, 9), 6, 'y', null)
  await db.saveWorkout(a.workout, { add: a.set }); await db.saveWorkout(b.workout, { add: b.set })
  await db.discardWorkout('a'); expect(await db.allSets()).toEqual([b.set])
})
it('a paused block holds its week; the average needs 7 readings', () => {
  expect(blockWeek(settings, '2027-01-13')).toBe(3); expect(blockWeek({ ...settings, pausedOn: '2027-01-06' }, '2027-02-20')).toBe(2)
  const w = (n: number) => ({ ...workout('r' + n), check: { lastNight: 50 + n } as any })
  expect(averageReading([1, 2, 3].map(w))).toBeNull(); expect(averageReading([1, 2, 3, 4, 5, 6, 7].map(w))).toEqual({ bpm: 54, nights: 7 })
})
it('other entries are backed up and restored; older backups still work', async () => {
  const a = { id: 'x', date: '2027-01-12', at: 1, title: 'Bouldering', text: 'Easy routes', minutes: 60, pattern: 'pull' as const }
  await db.saveActivity(a); const b = await db.makeBackup(settings)
  await db.deleteEverything(); expect(await db.allActivities()).toEqual([])
  await db.restore(db.readBackup(JSON.stringify(b))); expect(await db.allActivities()).toEqual([a])
  const { activities: _, ...old } = b
  await db.restore(db.readBackup(JSON.stringify(old))); expect(await db.allActivities()).toEqual([])
  expect(history(data, [{ ...workout('w'), state: 'done' }], [a]).map(p => p.pattern)).toEqual(['push', 'pull'])
})

/** Three rounds of the side bend, both sides, and two ring dips. */
const finished = (id: string) => {
  let w = at(workout(id), '3'); const sets: LoggedSet[] = []
  for (let n = 0; n < 9; n++) { const r = logSet(w, draft(current(w)!.item.slot === '4' ? 10 : null, 8 + n), 1000 * (n + 1), `${id}${n}`, null); sets.push(r.set); w = r.workout }
  return { w: { ...w, state: 'done', finishedAt: 20_000, standards: { x: { date: w.date, stage: 1, met: true } } } as Workout, sets }
}
it('removing a set takes both sides and moves the later ones up', () => {
  const { sets } = finished('a'), left = removeSet(sets, 'side-bend-45', 1), bend = left.filter(s => s.exerciseId === 'side-bend-45')
  expect(bend.map(s => [s.set, s.side])).toEqual([[1, 'left'], [1, 'right'], [2, 'left'], [2, 'right']]); expect(bend.map(s => s.id)).toEqual(['a5', 'a6', 'a7', 'a8'])
  expect(left.filter(s => s.exerciseId === 'ring-dip')).toEqual(sets.filter(s => s.exerciseId === 'ring-dip'))
})
it('an added set starts from the last one; an exercise not done starts from its target', () => {
  const { w, sets } = finished('a'), item = (slot: string) => w.plan.items.find(i => i.slot === slot)!
  const more = addSet(w, sets, item('4')).filter(s => s.exerciseId === 'side-bend-45').slice(-2)
  expect(more.map(s => [s.set, s.side, s.weight, s.reps])).toEqual([[4, 'left', 10, 15], [4, 'right', 10, 16]])
  expect(addSet(w, sets, item('5b')).at(-1)).toMatchObject({ set: 1, side: null, weight: 0, reps: 12, seconds: null, workoutId: 'a' })
  expect(addSet(w, [], item('2')).at(-1)).toMatchObject({ weight: null, reps: null, seconds: 20, stage: 2 })
})
it('a workout moved to an earlier day is no longer "last time"', () => {
  const a = finished('a'), b = finished('b'), later = b.sets.map(s => ({ ...s, at: s.at + 5000_000 })), m = moveTo(b.w, later, '2027-01-06')
  expect(lastTime([...a.sets, ...later], 'ring-dip', 'z')[0].workoutId).toBe('b')
  expect(lastTime([...a.sets, ...m.sets].sort((x, y) => x.at - y.at), 'ring-dip', 'z')[0].workoutId).toBe('a')
  expect(m.workout).toMatchObject({ date: '2027-01-06', standards: { x: { date: '2027-01-06' } } }); expect(m.sets.every(s => s.date === '2027-01-06')).toBe(true)
})
it('saving a corrected workout replaces its sets and no others', async () => {
  const a = finished('a'), b = finished('b'); for (const x of [a, b]) { await db.saveWorkout(x.w); for (const s of x.sets) await db.saveWorkout(x.w, { add: s }) }
  await db.replaceWorkout(a.w, removeSet(a.sets, 'ring-dip', 1)); const all = await db.allSets()
  expect(all.filter(s => s.workoutId === 'a')).toHaveLength(8); expect(all.filter(s => s.workoutId === 'b')).toHaveLength(9)
})
