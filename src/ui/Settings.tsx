import { useEffect, useRef, useState } from 'react'
import * as phone from '../phone.ts'
import * as db from '../store/db.ts'
import type { BlockName, GymData } from '../data/schema.ts'
import { averageReading } from '../store/workout.ts'
import type { Activity, Backup, Settings, Workout } from '../store/types.ts'
import { Choice, Confirm, Main, niceDate, Stepper, today } from './parts.tsx'

export function SettingsScreen({ data, settings, first, workouts, activities, save, done, reload }: {
  data: GymData; settings: Settings; first: boolean; workouts: Workout[]; activities: Activity[]
  save: (s: Settings) => Promise<void>; done: () => void; reload: () => Promise<void>
}) {
  const [s, setS] = useState(settings)
  const [backup, setBackup] = useState<Backup | null>(null)
  const [incoming, setIncoming] = useState<Backup | null>(null)
  const [message, setMessage] = useState('')
  const [persistent, setPersistent] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const change = (part: Partial<Settings>) => { const next = { ...s, ...part }; setS(next); if (!first) void save(next) }
  // Prepared in advance: the share sheet must open directly from the tap.
  useEffect(() => { void db.makeBackup(s).then(setBackup) }, [s, workouts, activities])
  useEffect(() => { void phone.isPersistent().then(setPersistent) }, [])
  const requires = data.programme.rules.blocks[s.block].start_requires
  const average = averageReading(workouts), block = data.programme.rules.blocks[s.block]
  const skills = Object.values(data.exercises).filter(x => x.stages)

  return <main className="page">
    <header className="top"><h1>{first ? 'Set up' : 'Settings'}</h1>{!first && <button className="quiet" onClick={done}>Done</button>}</header>
    {first && !phone.installed() && <div className="note"><p><b>Install first.</b> In Safari tap Share, then Add to Home Screen, and set up there. The installed app keeps its own separate log.</p></div>}
    <Choice<BlockName> label="Training block" value={s.block} options={[['A', 'A'], ['B', 'B'], ['C', 'C']]} onChange={block => change({ block })} />
    <p className="muted">{block.name}. Extra sets for: {block.focus.map(f => data.exercises[f.exercise].name.toLowerCase()).join(', ')}.</p>
    {requires && <p className="note">{requires}</p>}
    <label className="field">Block start date<input type="date" value={s.blockStart ?? ''} onChange={e => change({ blockStart: e.target.value || null })} /></label>
    <p className="muted">Weeks count from this date. A Monday keeps them tidy.</p>
    {!first && s.blockStart && !s.pausedOn && <><button onClick={() => change({ pausedOn: today() })}>Pause the block</button><p className="muted">For holidays or illness. The week count waits until you resume, and you can still train.</p></>}
    {s.baseline === null
      ? <button onClick={() => change({ baseline: 55 })}>Add usual sleeping heart rate</button>
      : <Stepper label="Usual sleeping heart rate" unit="bpm" value={s.baseline} step={1} min={30} max={100} onChange={baseline => change({ baseline })} />}
    <p className="muted">Your average over the last 14 normal nights. Leave it empty until you know it.</p>
    {average && average.bpm !== s.baseline && <button onClick={() => change({ baseline: average.bpm })}>Use {average.bpm}, the average of your last {average.nights} readings</button>}
    {!first && <><Choice label="Raise the Yellow and Red limits by 2 bpm" value={s.raiseLimits} options={[[false, 'No'], [true, 'Yes']]} onChange={raiseLimits => change({ raiseLimits })} />
    <p className="muted">Only after week 6, if you get more than one Yellow or Red night a week while feeling fine.</p></>}
    {skills.map(x => <div key={x.id}>
      <Choice label={`${x.name}: stage`} value={s.stages[x.id]} options={Object.keys(x.stages!).map(n => [Number(n), n] as [number, string])} onChange={n => change({ stages: { ...s.stages, [x.id]: n } })} />
      <p className="muted">{x.stages![s.stages[x.id]].work}</p></div>)}
    <h2 className="small">Weight steps</h2>
    {Object.entries(s.weightSteps).map(([load, v]) => <Stepper key={load} label={({ plate: 'Plates', stack: 'Cables and machines', dumbbell: 'Dumbbells', belt: 'Added weight' } as Record<string, string>)[load] ?? load} unit="kg" value={v} step={0.25} min={0.25} max={20}
      onChange={n => change({ weightSteps: { ...s.weightSteps, [load]: n } })} />)}
    <Choice label="Timer sound when the phone is on silent" value={s.soundOnSilent} options={[[false, 'Off'], [true, 'On']]} onChange={soundOnSilent => change({ soundOnSilent })} />
    <p className="muted">On may pause your music.</p>
    {first ? <Main onClick={() => { const next = { ...s, blockStart: s.blockStart ?? today() }; void save(next); done() }}>Save and continue</Main> : null}

    <h2 className="small">Backup</h2>
    {!first && <><p>{s.lastBackup ? `Last backup: ${niceDate(s.lastBackup)}.` : 'No backup yet.'} {persistent ? 'The phone has agreed to keep this data.' : 'The phone may clear this data if space runs out, so keep a backup.'}</p>
      <button disabled={!backup} onClick={async () => {
        if (await phone.giveFile(`gym-backup-${today()}.json`, JSON.stringify(backup))) { change({ lastBackup: today() }); setMessage('Backup made.') }
      }}>Save a backup</button></>}
    <button onClick={() => file.current!.click()}>Restore from a backup</button>
    <input ref={file} type="file" accept="application/json,.json" hidden aria-label="Backup file" onChange={async e => {
      const f = e.target.files?.[0]; e.target.value = ''
      if (!f) return
      try { setIncoming(db.readBackup(await f.text())); setMessage('') } catch (x) { setMessage((x as Error).message) }
    }} />
    {incoming && <div className="confirm"><p>Backup from {niceDate(incoming.exportedAt.slice(0, 10))} with {incoming.workouts.length} sessions and {incoming.sets.length} sets{incoming.activities?.length ? `, and ${incoming.activities.length} other entries` : ''}. It replaces everything now in the app.</p>
      <div className="row"><button onClick={async () => {
        try { await db.restore(incoming); setIncoming(null); setS({ ...settings, ...incoming.settings }); await reload(); setMessage('Restored.') } catch { setMessage('The restore failed. Nothing was changed.') }
      }}>Restore</button><button onClick={() => setIncoming(null)}>Cancel</button></div></div>}
    {message && <p role="status" className="note">{message}</p>}
    {!first && <Confirm sure="This deletes every logged set, every other entry and all settings from this phone. Save a backup first." onYes={async () => { await db.deleteEverything(); await reload() }}>Delete all data</Confirm>}
  </main>
}
