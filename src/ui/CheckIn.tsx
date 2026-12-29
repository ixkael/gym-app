import { useState } from 'react'
import type { GymData } from '../data/schema.ts'
import { dailyStatus } from '../rules/status.ts'
import { buildPlan, dayName, hasFocus, suggestSession, tooClose } from '../rules/plan.ts'
import { buildSteps } from '../rules/steps.ts'
import { blockWeek, history } from '../store/workout.ts'
import type { Activity, Settings, Workout } from '../store/types.ts'
import { Choice, Main, Stepper, today } from './parts.tsx'

export function CheckInScreen({ data, settings, workouts, activities, sessionId, start, cancel }: {
  data: GymData; settings: Settings; workouts: Workout[]; activities: Activity[]; sessionId: string
  start: (w: Workout) => void; cancel: () => void
}) {
  const { programme } = data, rules = programme.rules, session = programme.sessions[sessionId]
  const [checked, setChecked] = useState(settings.baseline !== null)
  const [lastNight, setLastNight] = useState(settings.baseline ?? workouts.map(w => w.check.lastNight).filter(n => n !== null).at(-1) ?? 55)
  const [nightBefore, setNightBefore] = useState<number | null>(null)
  const [soreness, setSoreness] = useState<number | null>(null)
  const [wrists, setWrists] = useState<boolean | null>(null)
  const [still, setStill] = useState<boolean | null>(null)
  const [yoga, setYoga] = useState<boolean | null>(null)
  const [yogaBefore, setYogaBefore] = useState<boolean | null>(null)
  const [second, setSecond] = useState<boolean | null>(null)
  const [verdict, setVerdict] = useState(false)

  const input = { baseline: settings.baseline, lastNight: checked ? lastNight : null, soreness: soreness ?? 0, raise: settings.raiseLimits ? rules.daily_status.raise_limits_by : 0 }
  const askBefore = dailyStatus(rules.daily_status, { ...input, nightBefore: null }).askNightBefore
  const check = dailyStatus(rules.daily_status, { ...input, nightBefore: askBefore ? nightBefore : null })
  const flags = { wristsStillSore: !!wrists && !!still, yoga: !!yoga }
  const suggestion = suggestSession(data, sessionId, check.status, flags)
  const week = Math.min(rules.blocks.length_weeks, Math.max(1, blockWeek(settings, today()) ?? 1))
  // Only ask what can change this session.
  const askWrists = rules.wrist_light.replaces.includes(sessionId) || session.items.some(i => data.exercises[i.exercise].gear.includes('parallettes'))
  const askStill = rules.wrist_light.replaces.includes(sessionId), askYoga = askStill
  const askYogaBefore = session.items.some(i => i.skip_if === 'yoga-last-night')
  const askSecond = !!rules.weeks[week]?.second_set_is_conditional && hasFocus(data, sessionId, settings.block)
  const complete = soreness !== null && (!askWrists || wrists !== null) && (!wrists || !askStill || still !== null) && (!askYoga || yoga !== null)
    && (!askYogaBefore || yogaBefore !== null) && (!askSecond || second !== null)
  const close = tooClose(data, sessionId, today(), history(data, workouts, activities))
  const replacement = rules.daily_status.effects.yellow.replace_session[sessionId] ?? (askStill ? rules.wrist_light.session : undefined)
  const muscles = [...new Set(session.items.flatMap(i => data.exercises[i.exercise].muscles.primary))].slice(0, 6).map(m => m.replaceAll('-', ' '))

  const go = (id: string, length: 'core' | 'full') => {
    // Full on a Yellow or Red day is the whole session, unreduced, and is recorded as the person's choice.
    const asPlanned = check.status !== 'green' && id === sessionId && length === 'full'
    const plan = buildPlan(data, { sessionId: id, block: settings.block, week, status: check.status, length, stages: settings.stages,
      day: session.day ?? dayName(today()), secondExtraSet: !!second, yogaLastNight: !!yogaBefore, asPlanned })
    const suggested = suggestion.sessionId ?? 'no-gym'
    start({
      id: crypto.randomUUID(), date: today(), startedAt: Date.now(), finishedAt: null, state: 'active',
      check: { ...input, nightBefore: askBefore ? nightBefore : null, wristsSore: !!wrists, ...flags, yogaLastNight: !!yogaBefore, secondExtraSet: !!second, status: check.status, reason: check.reason },
      suggested: suggestion.sessionId, override: suggested === id && !asPlanned ? null : { suggested, chosen: asPlanned ? `${id}, full as planned` : id },
      plan, steps: buildSteps(plan, programme.warmups[programme.sessions[id].warmup]), step: 0,
      phase: { name: 'warmup', done: [], timer: null }, substitutes: [], standards: {},
    })
  }

  const full = <><button className="big" onClick={() => go(sessionId, 'full')}>{session.name}, Full</button>
    <p className="muted">{check.status !== 'green' ? 'Full is the whole session as planned, with skills and the usual effort. It is recorded as your choice.' : 'This is recorded as your choice.'}</p></>

  if (verdict) {
    const word = { green: 'Green', yellow: 'Yellow', red: 'Red' }[check.status]
    const mark = { green: '●', yellow: '▲', red: '■' }[check.status]
    const wl = replacement ? programme.sessions[replacement] : undefined
    const useReplacement = replacement && suggestion.sessionId === replacement
    const limited = check.status !== 'green'
    return <main className="page">
      <header className="top"><button className="quiet" onClick={() => setVerdict(false)}>Back</button></header>
      <div className={`verdict ${check.status}`}><h1><span aria-hidden>{mark}</span> {word}</h1><p>{check.reason} {programme.explanations.status[check.status]}</p></div>
      {suggestion.reason && <p className="lead">{suggestion.reason}</p>}
      {wrists && !still && check.status === 'green' && <p className="lead">Do the handstands on parallettes today.</p>}
      {check.status === 'red' ? <>
        <p>Rest, or take an easy walk.</p>
        <Main onClick={cancel}>No gym today</Main>
        <h2 className="small">Train anyway</h2>
        {replacement && <button onClick={() => go(replacement, 'full')}>{wl!.name}</button>}
        <button className="big" onClick={() => go(sessionId, 'core')}>{session.name}, Core</button>
        <p className="muted">Core is lighter: 3 reps in reserve and no skills.</p>
        {full}
      </> : useReplacement ? <>
        <Main onClick={() => go(replacement, 'full')}>{wl!.name}</Main>
        <p className="muted">About {wl!.minutes.full} min</p>
        <h2 className="small">Do {session.name} anyway</h2>
        <button className="big" onClick={() => go(sessionId, 'core')}>{session.name}, Core</button>
        {limited && <p className="muted">Core is lighter: 3 reps in reserve and no skills.</p>}
        {full}
      </> : limited ? <>
        <Main onClick={() => go(sessionId, 'core')}>Core, about {session.minutes.core} min</Main>
        {full}
        {replacement && <button className="quiet" onClick={() => go(replacement, 'full')}>{wl!.name} instead</button>}
      </> : session.minutes.core === session.minutes.full ? <Main onClick={() => go(sessionId, 'full')}>Start, about {session.minutes.full} min</Main> : <>
        <Main onClick={() => go(sessionId, 'full')}>Full, about {session.minutes.full} min</Main>
        <button className="big" onClick={() => go(sessionId, 'core')}>Core, about {session.minutes.core} min</button>
        {replacement && <button className="quiet" onClick={() => go(replacement, 'full')}>{wl!.name} instead</button>}
      </>}
      {session.limits && <p className="muted">{session.limits}</p>}
      <details className="chapter"><summary>Why {session.name} is built this way</summary><ul>{session.why.map(w => <li key={w}>{w}</li>)}</ul></details>
    </main>
  }
  return <main className="page">
    <header className="top"><button className="quiet" onClick={cancel}>Back</button></header>
    <h1>{session.name}</h1>
    {close && <p className="note warn">⚠ {close}</p>}
    {settings.baseline === null && <p className="muted">For the first two weeks, just record your sleeping heart rate. Soreness decides the day until you add your usual value in Settings.</p>}
    <>
        {checked && <Stepper label="Last night's sleeping heart rate" unit="bpm" value={lastNight} step={1} min={30} max={120} onChange={setLastNight} />}
        <button className="quiet" onClick={() => setChecked(!checked)}>{checked ? 'I have no reading' : 'Add a reading'}</button>
        {askBefore && (nightBefore === null
          ? <div className="note"><p>That is a Yellow night. What was the night before? Two in a row make today Red.</p>
            <button onClick={() => setNightBefore(settings.baseline)}>Add the night before</button></div>
          : <Stepper label="The night before" unit="bpm" value={nightBefore} step={1} min={30} max={120} onChange={setNightBefore} />)}
    </>
    <Choice label={`Soreness, 0 to 10, in today's muscles (${muscles.join(', ')})`} value={soreness} options={Array.from({ length: 11 }, (_, n) => [n, String(n)] as [number, string])} onChange={setSoreness} />
    <Scale data={data} value={soreness} />
    {askWrists && <Choice label="Are your wrists sore?" value={wrists} options={[[false, 'No'], [true, 'Yes']]} onChange={v => { setWrists(v); setStill(null) }} />}
    {wrists && askStill && <Choice label="Try a few seconds on the parallettes. Still sore?" value={still} options={[[false, 'No, fine'], [true, 'Still sore']]} onChange={setStill} />}
    {askYoga && <Choice label="Is yoga today?" value={yoga} options={[[false, 'No'], [true, 'Yes']]} onChange={setYoga} />}
    {askYogaBefore && <Choice label="Did you do yoga last night? If so, handstands are left out." value={yogaBefore} options={[[false, 'No'], [true, 'Yes']]} onChange={setYogaBefore} />}
    {askSecond && <Choice label="Second extra set for this block: have most nights been Green, with nothing hurting?" value={second} options={[[true, 'Yes, add it'], [false, 'No, just one']]} onChange={setSecond} />}
    {complete ? <Main onClick={() => setVerdict(true)}>See today's plan</Main> : <p className="muted">Answer each question to see today's plan.</p>}
  </main>
}

/** What the chosen soreness score means, with the whole scale one tap away. */
function Scale({ data, value }: { data: GymData; value: number | null }) {
  const { soreness: levels, soreness_note } = data.programme.explanations
  const at = value === null ? -1 : levels.findLastIndex(l => value >= l.from)
  const span = (i: number) => { const to = (levels[i + 1]?.from ?? 11) - 1; return to === levels[i].from ? `${to}` : `${levels[i].from}–${to}` }
  return <div className="scale">
    {at >= 0 && <p aria-live="polite"><b>{value}:</b> {levels[at].text}</p>}
    <details open={value === null}><summary>What the numbers mean</summary>
      <dl>{levels.map((l, i) => <div key={l.from}><dt>{span(i)}</dt><dd>{l.text}</dd></div>)}</dl><p className="muted">{soreness_note}</p></details>
  </div>
}
