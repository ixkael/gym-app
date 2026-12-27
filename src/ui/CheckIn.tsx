import { useState } from 'react'
import type { GymData } from '../data/schema.ts'
import { dailyStatus } from '../rules/status.ts'
import { buildPlan, suggestSession, weekOfBlock } from '../rules/plan.ts'
import { buildSteps } from '../rules/steps.ts'
import type { Settings, Workout } from '../store/types.ts'
import { Choice, Main, Stepper, today } from './parts.tsx'

export function CheckInScreen({ data, settings, workouts, sessionId, start, cancel, openSettings }: {
  data: GymData; settings: Settings; workouts: Workout[]; sessionId: string
  start: (w: Workout) => void; cancel: () => void; openSettings: () => void
}) {
  const { programme } = data, rules = programme.rules, session = programme.sessions[sessionId]
  const [checked, setChecked] = useState(settings.baseline !== null)
  const [lastNight, setLastNight] = useState(settings.baseline ?? 55)
  const [nightBefore, setNightBefore] = useState<number | null>(null)
  const [soreness, setSoreness] = useState<number | null>(null)
  const [wrists, setWrists] = useState<boolean | null>(null)
  const [still, setStill] = useState<boolean | null>(null)
  const [yoga, setYoga] = useState<boolean | null>(null)
  const [verdict, setVerdict] = useState(false)

  const input = { baseline: settings.baseline, lastNight: checked ? lastNight : null, soreness: soreness ?? 0 }
  const askBefore = dailyStatus(rules.daily_status, { ...input, nightBefore: null }).askNightBefore
  const check = dailyStatus(rules.daily_status, { ...input, nightBefore: askBefore ? nightBefore : null })
  const flags = { wristsStillSore: !!wrists && !!still, yoga: !!yoga }
  const suggestion = suggestSession(data, sessionId, check.status, flags)
  const complete = soreness !== null && wrists !== null && (!wrists || still !== null) && yoga !== null
  const week = Math.min(rules.blocks.length_weeks, Math.max(1, settings.blockStart ? weekOfBlock(settings.blockStart, today()) : 1))
  const replacement = rules.daily_status.effects.yellow.replace_session[sessionId]
  const muscles = [...new Set(session.items.flatMap(i => data.exercises[i.exercise].muscles.primary))].slice(0, 6).map(m => m.replaceAll('-', ' '))

  const go = (id: string, length: 'core' | 'full') => {
    const plan = buildPlan(data, { sessionId: id, block: settings.block, week, status: check.status, length, stages: settings.stages, day: session.day })
    const suggested = suggestion.sessionId ?? 'no-gym'
    start({
      id: crypto.randomUUID(), date: today(), startedAt: Date.now(), finishedAt: null, state: 'active',
      check: { ...input, nightBefore: askBefore ? nightBefore : null, wristsSore: !!wrists, ...flags, status: check.status, reason: check.reason },
      suggested: suggestion.sessionId, override: suggested === id ? null : { suggested, chosen: id },
      plan, steps: buildSteps(plan, programme.warmups[programme.sessions[id].warmup]), step: 0,
      phase: { name: 'warmup', done: [], timer: null }, substitutes: [], standards: {},
    })
  }

  if (verdict) {
    const word = { green: 'Green', yellow: 'Yellow', red: 'Red' }[check.status]
    const mark = { green: '●', yellow: '▲', red: '■' }[check.status]
    const wl = replacement ? programme.sessions[replacement] : undefined
    const useReplacement = replacement && suggestion.sessionId === replacement
    const limited = check.status !== 'green'
    return <main className="page">
      <header className="top"><button className="quiet" onClick={() => setVerdict(false)}>Back</button></header>
      <div className={`verdict ${check.status}`}><h1><span aria-hidden>{mark}</span> {word}</h1><p>{check.reason}</p></div>
      {suggestion.reason && <p className="lead">{suggestion.reason}</p>}
      {wrists && !still && check.status === 'green' && <p className="lead">Do the handstands on parallettes today.</p>}
      {check.status === 'red' ? <>
        <p>Rest, or take an easy walk.</p>
        <Main onClick={cancel}>No gym today</Main>
        <h2 className="small">Train anyway</h2>
        <p className="muted">This will be recorded as your choice. The Yellow limits apply: 3 reps in reserve and no skills.</p>
        {replacement && <button onClick={() => go(replacement, 'full')}>{wl!.name}</button>}
        <button onClick={() => go(sessionId, 'core')}>{session.name}, Core</button>
      </> : useReplacement ? <>
        <Main onClick={() => go(replacement, 'full')}>{wl!.name}</Main>
        <p className="muted">About {wl!.minutes.full} min</p>
        <h2 className="small">Do {session.name} anyway</h2>
        <p className="muted">This will be recorded as your choice.{limited && ' Core only, 3 reps in reserve and no skills.'}</p>
        <button onClick={() => go(sessionId, 'core')}>{session.name}, Core</button>
        {!limited && <button onClick={() => go(sessionId, 'full')}>{session.name}, Full</button>}
      </> : <>
        <Main onClick={() => go(sessionId, 'full')}>Full, about {session.minutes.full} min</Main>
        <button className="big" onClick={() => go(sessionId, 'core')}>Core, about {session.minutes.core} min</button>
        {replacement && <button className="quiet" onClick={() => go(replacement, 'full')}>{wl!.name} instead</button>}
      </>}
      {session.limits && <p className="muted">{session.limits}</p>}
    </main>
  }
  return <main className="page">
    <header className="top"><button className="quiet" onClick={cancel}>Back</button></header>
    <h1>Before you start</h1>
    {settings.baseline === null
      ? <div className="note"><p>Add your usual sleeping heart rate in Settings to use the heart rate check.</p><button onClick={openSettings}>Open Settings</button></div>
      : <>
        {checked && <Stepper label="Last night's sleeping heart rate" unit="bpm" value={lastNight} step={1} min={30} max={120} onChange={setLastNight} />}
        <button className="quiet" onClick={() => setChecked(!checked)}>{checked ? 'I have no reading' : 'Add a reading'}</button>
        {askBefore && (nightBefore === null
          ? <div className="note"><p>That is a Yellow night. What was the night before? Two in a row make today Red.</p>
            <button onClick={() => setNightBefore(settings.baseline)}>Add the night before</button></div>
          : <Stepper label="The night before" unit="bpm" value={nightBefore} step={1} min={30} max={120} onChange={setNightBefore} />)}
      </>}
    <Choice label={`Soreness, 0 to 10, in today's muscles (${muscles.join(', ')})`} value={soreness} options={Array.from({ length: 11 }, (_, n) => [n, String(n)] as [number, string])} onChange={setSoreness} />
    <Choice label="Are your wrists sore?" value={wrists} options={[[false, 'No'], [true, 'Yes']]} onChange={v => { setWrists(v); setStill(null) }} />
    {wrists && <Choice label="Try a few seconds on the parallettes. Still sore?" value={still} options={[[false, 'No, fine'], [true, 'Still sore']]} onChange={setStill} />}
    <Choice label="Is yoga today?" value={yoga} options={[[false, 'No'], [true, 'Yes']]} onChange={setYoga} />
    {complete ? <Main onClick={() => setVerdict(true)}>See today's plan</Main> : <p className="muted">Answer each question to see today's plan.</p>}
  </main>
}
