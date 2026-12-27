import { useEffect, useState } from 'react'
import * as phone from '../phone.ts'
import type { GymData } from '../data/schema.ts'
import { addDays, dayName, daysBetween, mondayOf, plannedFor, tooClose } from '../rules/plan.ts'
import { blockWeek, history } from '../store/workout.ts'
import type { Activity, LoggedSet, Settings, Workout } from '../store/types.ts'
import { Choice, Main, niceDate, today } from './parts.tsx'

export function Home({ data, settings, workouts, sets, activities, start, openSettings, openMovements, openActivity, save }: {
  openMovements: () => void
  data: GymData; settings: Settings; workouts: Workout[]; sets: LoggedSet[]; activities: Activity[]; openActivity: (a: Activity | null) => void; start: (id: string) => void; openSettings: () => void; save: (s: Settings) => void
}) {
  const [update, setUpdate] = useState(false)
  const [offline, setOffline] = useState(false)
  const [others, setOthers] = useState(false)
  useEffect(() => {
    const look = async () => { setUpdate(await phone.updateReady()); setOffline(await phone.offlineReady()) }
    void look(); const t = setInterval(look, 4000); return () => clearInterval(t)
  }, [])
  const { sessions, rules } = data.programme, length = rules.blocks.length_weeks, date = today(), monday = mondayOf(date)
  const week = blockWeek(settings, date), block = rules.blocks[settings.block]
  const silks = settings.silks[monday] ?? true
  const plan = plannedFor(data, date, silks), session = plan.sessionId ? sessions[plan.sessionId] : null
  const past = history(data, workouts, activities)
  const doneToday = past.filter(p => p.date === date)
  const warning = plan.sessionId && !doneToday.length ? tooClose(data, plan.sessionId, date, past) : null
  const [all, setAll] = useState(false)
  const log = [
    ...workouts.filter(w => w.state === 'done').map(w => ({ id: w.id, date: w.date, at: w.startedAt, name: w.plan.sessionName, detail: `${sets.filter(s => s.workoutId === w.id).length} sets logged`, activity: null })),
    ...activities.map(a => ({ id: a.id, date: a.date, at: a.at, name: a.title, detail: a.minutes ? `${a.minutes} min` : '', activity: a })),
  ].sort((a, b) => b.date.localeCompare(a.date) || b.at - a.at)
  const recent = all ? log : log.slice(0, 4)
  const free = Object.entries(sessions).filter(([id]) => id !== plan.sessionId)
  const paused = settings.pausedOn

  return <main className="page">
    <header className="top"><h1>Gym</h1><button className="quiet" onClick={openSettings}>Settings</button></header>
    <p className="lead">{week === null ? 'Set the block start date in Settings.' : week < 1 ? `Block ${settings.block} starts ${niceDate(settings.blockStart!)}.`
      : week > length ? `Block ${settings.block} is finished.` : `Block ${settings.block}, week ${week} of ${length}: ${block.name.toLowerCase()}`}</p>
    {paused && <div className="note"><p>The block is paused since {niceDate(paused)}. The week count is on hold.</p>
      <button onClick={() => save({ ...settings, pausedOn: null, blockStart: settings.blockStart && addDays(settings.blockStart, daysBetween(paused, date)) })}>Resume the block</button></div>}
    {week !== null && week > length && !paused && <div className="note"><p>Choose your next block and its start date.</p><button onClick={openSettings}>Choose the next block</button></div>}
    {update && <div className="note"><p>A new version is ready.</p><button onClick={() => void phone.applyUpdate()}>Use the new version</button></div>}
    {!phone.installed() && <div className="note"><p><b>Install before you log anything.</b> In Safari tap Share, then Add to Home Screen. The installed app keeps its own separate log.</p></div>}

    {plan.dependsOnSilks && <Choice label="Silks (or bouldering) this Sunday?" value={silks} options={[[true, 'Yes'], [false, 'No']]} onChange={v => save({ ...settings, silks: { [monday]: v } })} />}
    <section className="session" aria-label="Today">
      <p className="day">{dayName(date)}</p>
      {doneToday.length > 0 && <p><b>✓ Done today: {doneToday.map(p => p.name).join(', ')}</b></p>}
      {session ? <><h2>{session.name}</h2><p>{session.summary}</p>
        <p className="muted">Full about {session.minutes.full} min, Core about {session.minutes.core} min</p>
        {warning && <p className="warn">⚠ {warning}</p>}
        <Main onClick={() => start(plan.sessionId!)}>Start {session.name}</Main></>
        : <><h2>No gym planned</h2>{plan.note && <p>{plan.note}</p>}</>}
    </section>
    <button className="big" aria-expanded={others} onClick={() => setOthers(!others)}>{others ? 'Hide the other workouts' : session ? 'Do a different workout' : 'Do a workout anyway'}</button>
    {others && <ul className="others">{free.map(([id, s]) => {
      const close = tooClose(data, id, date, past)
      return <li key={id}><button onClick={() => start(id)}><b>{s.name}</b><span>{s.day ? `Usually ${s.day[0].toUpperCase() + s.day.slice(1)}` : 'Any day'}, {s.minutes.core === s.minutes.full ? s.minutes.full : `${s.minutes.core}–${s.minutes.full}`} min</span>
        {close && <span className="warn">⚠ {close}</span>}</button></li>
    })}</ul>}

    <button className="big" onClick={() => openActivity(null)}>Log something else</button>
    <button className="big" onClick={openMovements}>Look at the movements</button>

    {recent.length > 0 && <section><h2 className="small">Recent sessions</h2><ul className="plain">
      {recent.map(r => <li key={r.id}>{r.activity
        ? <button className="entry" onClick={() => openActivity(r.activity)}><span>{niceDate(r.date)}</span> <b>{r.name}</b> <span className="muted">{r.detail}</span>{r.activity.text && <span className="muted text">{r.activity.text}</span>}</button>
        : <><span>{niceDate(r.date)}</span><span>{r.name}</span><span className="muted">{r.detail}</span></>}</li>)}
    </ul>{log.length > 4 && <button className="quiet" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${log.length}`}</button>}</section>}
    <p className="muted foot">{offline ? 'Saved on this phone. Works without signal.' : 'Not yet saved for use without signal.'}</p>
  </main>
}
