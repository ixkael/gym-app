// What was done before: the list of all workouts, and one gym session opened for reading, correcting or deleting.
import { useState } from 'react'
import type { GymData } from '../data/schema.ts'
import type { PlannedItem } from '../rules/plan.ts'
import type { Activity, LoggedSet, Settings, Workout } from '../store/types.ts'
import { addSet, moveTo, removeSet } from '../store/workout.ts'
import { Choice, Confirm, Main, niceDate, resultLine, Stepper, today } from './parts.tsx'

export interface Entry { id: string; date: string; at: number; name: string; detail: string; activity: Activity | null; workout: Workout | null }
/** Gym sessions and other entries together, newest first. */
export const entries = (workouts: Workout[], sets: LoggedSet[], activities: Activity[]): Entry[] => [
  ...workouts.filter(w => w.state === 'done').map(w => { const n = sets.filter(s => s.workoutId === w.id).length; return { id: w.id, date: w.date, at: w.startedAt, name: w.plan.sessionName, detail: `${n} ${n === 1 ? 'set' : 'sets'} logged`, activity: null, workout: w } }),
  ...activities.map(a => ({ id: a.id, date: a.date, at: a.at, name: a.title, detail: a.minutes ? `${a.minutes} min` : '', activity: a, workout: null })),
].sort((a, b) => b.date.localeCompare(a.date) || b.at - a.at)

export const EntryList = ({ list, open }: { list: Entry[]; open: (e: Entry) => void }) => <ul className="plain">{list.map(r => <li key={r.id}>
  <button className="entry" onClick={() => open(r)}><span>{niceDate(r.date)}</span> <b>{r.name}</b> <span className="muted">{r.detail}</span>{r.activity?.text && <span className="muted text">{r.activity.text}</span>}</button></li>)}</ul>

const month = (d: string) => new Date(d + 'T12:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
export function HistoryScreen({ list, open, close }: { list: Entry[]; open: (e: Entry) => void; close: () => void }) {
  const months = [...new Set(list.map(e => month(e.date)))]
  return <main className="page"><header className="top"><h1>History</h1><button className="quiet" onClick={close}>Close</button></header>
    <p className="muted">{list.length ? 'Tap a workout to look at it, correct it or delete it.' : 'Nothing logged yet.'}</p>
    {months.map(m => <section key={m}><h2 className="small">{m}</h2><EntryList list={list.filter(e => month(e.date) === m)} open={open} /></section>)}
  </main>
}

/** One finished gym session. Changes are kept here until they are saved. */
export function PastWorkout({ data, workout, sets: logged, settings, save, remove, close }: {
  data: GymData; workout: Workout; sets: LoggedSet[]; settings: Settings; save: (w: Workout, sets: LoggedSet[]) => void; remove: () => void; close: () => void
}) {
  const [w, setW] = useState(workout), [sets, setSets] = useState(() => logged.filter(s => s.workoutId === workout.id)), [date, setDate] = useState(workout.date)
  const [changed, setChanged] = useState(false)
  const touch = (next: LoggedSet[]) => { setSets(next); setChanged(true) }
  const edit = (id: string, part: Partial<LoggedSet>) => touch(sets.map(s => s.id === id ? { ...s, ...part } : s))
  const { plan, check } = w, dirty = changed || date !== workout.date
  return <main className="page">
    <header className="top"><h1>{plan.sessionName}</h1><button className="quiet" onClick={close}>{dirty ? 'Cancel' : 'Close'}</button></header>
    <p className="muted">Block {plan.block}, {check.status[0].toUpperCase() + check.status.slice(1)} day, {sets.length} {sets.length === 1 ? 'set' : 'sets'} logged</p>
    <label className="field">Date<input type="date" value={date} max={today()} onChange={e => setDate(e.target.value)} /></label>
    {plan.items.map(item => <PastExercise key={item.slot} item={item} sets={sets.filter(s => s.exerciseId === item.exerciseId)} step={settings.weightSteps[item.load] ?? 1}
      edit={edit} add={() => touch(addSet(w, sets, item))} drop={n => touch(removeSet(sets, item.exerciseId, n))} />)}
    {Object.entries(w.standards).map(([id, a]) => <Choice key={id} label={`${data.exercises[id]?.name ?? id}, stage ${a.stage}. Did you meet the standard?`} value={a.met} options={[[true, 'Yes'], [false, 'No']]}
      onChange={met => { setW({ ...w, standards: { ...w.standards, [id]: { ...a, met } } }); setChanged(true) }} />)}
    {dirty && (date ? <Main onClick={() => { const m = moveTo(w, sets, date); save(m.workout, m.sets); close() }}>Save changes</Main> : <p className="muted">Choose a date to save it.</p>)}
    <Confirm sure="This deletes the workout and all its sets. It cannot be undone." onYes={() => { remove(); close() }}>Delete this workout</Confirm>
  </main>
}

function PastExercise({ item, sets, step, edit, add, drop }: { item: PlannedItem; sets: LoggedSet[]; step: number; edit: (id: string, part: Partial<LoggedSet>) => void; add: () => void; drop: (set: number) => void }) {
  const numbers = [...new Set(sets.map(s => s.set))].sort((a, b) => a - b), name = sets.find(s => s.substitute)?.substitute ?? item.name
  return <details className="past"><summary><span><b>{name}</b><span className="muted">{sets.length ? resultLine(sets) : 'Not done'}</span></span></summary>
    {numbers.map(n => <section key={n} aria-label={`${name}, set ${n}`}>
      <div className="bar"><b>Set {n}</b><button className="quiet danger-text" onClick={() => drop(n)}>Remove set {n}</button></div>
      {sets.filter(s => s.set === n).map(s => { const side = s.side ? `, ${s.side}` : ''; return <div key={s.id} className="pastset">
        {s.weight !== null && <Stepper label={`Weight${side}`} unit="kg" value={s.weight} step={step} onChange={weight => edit(s.id, { weight })} />}
        {s.reps !== null && <Stepper label={`Reps${side}`} value={s.reps} step={1} max={200} onChange={reps => edit(s.id, { reps })} />}
        {s.seconds !== null && <Stepper label={`Seconds${side}`} value={s.seconds} step={item.measure === 'practice-time' ? 30 : 1} max={3600} onChange={seconds => edit(s.id, { seconds })} />}
        {item.rir && <button className="toggle" aria-pressed={s.harder} onClick={() => edit(s.id, { harder: !s.harder })}>{s.harder ? '✓ ' : ''}Harder than planned{side}</button>}
      </div> })}
    </section>)}
    <button onClick={add}>Add a set</button>
  </details>
}
