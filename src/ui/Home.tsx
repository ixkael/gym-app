import { useEffect, useState } from 'react'
import * as phone from '../phone.ts'
import type { GymData } from '../data/schema.ts'
import { weekOfBlock } from '../rules/plan.ts'
import type { LoggedSet, Settings, Workout } from '../store/types.ts'
import { Main, niceDate, today } from './parts.tsx'

export function Home({ data, settings, workouts, sets, start, openSettings }: {
  data: GymData; settings: Settings; workouts: Workout[]; sets: LoggedSet[]; start: (id: string) => void; openSettings: () => void
}) {
  const [update, setUpdate] = useState(false)
  const [offline, setOffline] = useState(false)
  useEffect(() => {
    const look = async () => { setUpdate(await phone.updateReady()); setOffline(await phone.offlineReady()) }
    void look(); const t = setInterval(look, 4000); return () => clearInterval(t)
  }, [])
  const length = data.programme.rules.blocks.length_weeks
  const week = settings.blockStart ? weekOfBlock(settings.blockStart, today()) : null
  const sessions = Object.entries(data.programme.sessions).filter(([, s]) => s.day)
  const done = workouts.filter(w => w.state === 'done').reverse().slice(0, 4)
  return <main className="page">
    <header className="top"><h1>Gym</h1><button className="quiet" onClick={openSettings}>Settings</button></header>
    <p className="lead">{week === null ? 'Set the block start date in Settings.' : week < 1 ? `Block ${settings.block} starts ${niceDate(settings.blockStart!)}.`
      : week > length ? `Block ${settings.block} is finished.` : `Block ${settings.block}, week ${week} of ${length}`}</p>
    {week !== null && week > length && <div className="note"><p>Choose your next block and its start date.</p><button onClick={openSettings}>Choose the next block</button></div>}
    {update && <div className="note"><p>A new version is ready.</p><button onClick={() => void phone.applyUpdate()}>Use the new version</button></div>}
    {!phone.installed() && <div className="note"><p><b>Install before you log anything.</b> In Safari tap Share, then Add to Home Screen. The installed app keeps its own separate log.</p></div>}
    {sessions.map(([id, s]) => <section className="session" key={id}>
      <p className="day">{s.day} {s.time}</p><h2>{s.name}</h2><p>{s.summary}</p>
      <p className="muted">Full about {s.minutes.full} min{s.minutes.core && `, Core about ${s.minutes.core} min`}</p>
      <Main onClick={() => start(id)}>Start {s.name}</Main>
    </section>)}
    {done.length > 0 && <section><h2 className="small">Recent sessions</h2><ul className="plain">
      {done.map(w => <li key={w.id}><span>{niceDate(w.date)}</span><span>{w.plan.sessionName}</span><span className="muted">{sets.filter(s => s.workoutId === w.id).length} sets logged</span></li>)}
    </ul></section>}
    <p className="muted foot">{offline ? 'Saved on this phone. Works without signal.' : 'Not yet saved for use without signal.'}</p>
  </main>
}
