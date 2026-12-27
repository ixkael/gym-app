import { useEffect, useState } from 'react'
import type { Activity } from '../store/types.ts'
import { Choice, Confirm, Main, Stepper, today } from './parts.tsx'

const KEY = 'activityDraft'
const blank = (): Activity => ({ id: crypto.randomUUID(), date: today(), at: Date.now(), title: '', text: '', minutes: null, pattern: null })
/** Unsaved text survives closing the app. */
const unsaved = (): Activity | null => { try { return JSON.parse(localStorage.getItem(KEY) ?? 'null') } catch { return null } }

/** A workout outside the programme, described in the person's own words. */
export function ActivityScreen({ existing, save, remove, close }: {
  existing: Activity | null; save: (a: Activity) => void; remove: (id: string) => void; close: () => void
}) {
  const [a, setA] = useState<Activity>(() => existing ?? unsaved() ?? blank())
  const change = (part: Partial<Activity>) => setA({ ...a, ...part })
  useEffect(() => { if (!existing) localStorage.setItem(KEY, JSON.stringify(a)) }, [a, existing])
  const leave = () => { if (!existing) localStorage.removeItem(KEY); close() }
  const ready = !!(a.title.trim() || a.text.trim()) && !!a.date
  return <main className="page">
    <header className="top"><h1>{existing ? 'Edit entry' : 'Log something else'}</h1><button className="quiet" onClick={leave}>Cancel</button></header>
    <label className="field">What was it?<input value={a.title} maxLength={80} placeholder="Bouldering" onChange={e => change({ title: e.target.value })} /></label>
    <label className="field">What did you do?<textarea rows={6} value={a.text} placeholder="Exercises, sets, weights, how it felt" onChange={e => change({ text: e.target.value })} /></label>
    <label className="field">Date<input type="date" value={a.date} max={today()} onChange={e => change({ date: e.target.value })} /></label>
    {a.minutes === null ? <button onClick={() => change({ minutes: 45 })}>Add how long it took</button>
      : <><Stepper label="Duration" unit="min" value={a.minutes} step={5} min={5} max={600} onChange={minutes => change({ minutes })} /><button className="quiet" onClick={() => change({ minutes: null })}>Leave out the duration</button></>}
    <Choice label="Did it mainly work one of these?" value={a.pattern ?? 'none'} options={[['none', 'No'], ['push', 'Push'], ['pull', 'Pull'], ['legs', 'Legs']]}
      onChange={v => change({ pattern: v === 'none' ? null : v as Activity['pattern'] })} />
    <p className="muted">If so, the app warns you when a similar workout comes too soon after it.</p>
    {ready ? <Main onClick={() => { save({ ...a, title: a.title.trim() || 'Workout', text: a.text.trim() }); leave() }}>Save</Main> : <p className="muted">Write a title or a description to save it.</p>}
    {existing && <Confirm sure="This deletes this entry." onYes={() => { remove(a.id); close() }}>Delete this entry</Confirm>}
  </main>
}
