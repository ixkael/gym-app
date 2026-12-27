import type { GymData } from '../data/schema.ts'
import { canAskStandard, progression, stageSuggestion } from '../rules/progress.ts'
import type { LoggedSet, Settings, Workout } from '../store/types.ts'
import { Choice, Main, mmss, resultLine } from './parts.tsx'
import type { Update } from './Workout.tsx'

export function Summary({ data, workout: w, workouts, sets, settings, update, storeSettings }: {
  data: GymData; workout: Workout; workouts: Workout[]; sets: LoggedSet[]; settings: Settings; update: Update; storeSettings: (s: Settings) => Promise<void>
}) {
  const mine = sets.filter(s => s.workoutId === w.id), rules = data.programme.rules
  const minutes = Math.round((Math.max(w.startedAt, ...mine.map(s => s.at)) - w.startedAt) / 60000)
  const rows = w.plan.items.map(item => {
    const done = mine.filter(s => s.exerciseId === item.exerciseId), swapped = done.find(s => s.substitute)?.substitute
    return { item, done, swapped, advice: swapped ? null : progression(item, done, { deload: w.plan.deload, loads: rules.progression.applies_to_load, step: settings.weightSteps[item.load] ?? 1 }) }
  })
  const top = rows.filter(r => r.advice?.top)
  const skills = rows.filter(r => r.done.length && data.exercises[r.item.exerciseId]?.stages && canAskStandard(data.exercises[r.item.exerciseId], r.item))
  return <main className="page"><h1>Session finished</h1>
    <p className="lead">{mine.length} sets in {minutes < 60 ? `${minutes} min` : mmss(minutes) + ' h'}{top.length > 0 && `. ${top.length} reached the top of the range.`}</p>
    {w.override && <p className="muted">You chose this session instead of the suggestion.</p>}
    <ul className="results">{rows.map(({ item, done, swapped, advice }) => <li key={item.slot} className={advice?.top ? 'top' : ''}>
      <h2>{advice?.top && <span aria-hidden>▲ </span>}{swapped ?? item.name}</h2>
      <p>{done.length ? resultLine(done) : 'Not done'}</p>{advice && <p className="muted">{advice.text}</p>}</li>)}</ul>
    {skills.map(({ item }) => {
      const ex = data.exercises[item.exerciseId], stage = item.stage!, answer = w.standards[ex.id]
      const history = workouts.filter(o => o.state === 'done' && o.id !== w.id).flatMap(o => o.standards[ex.id] ?? [])
      const hint = answer && stageSuggestion(ex, stage, [...history, answer]), to = hint === 'up' ? stage + 1 : stage - 1
      return <section className="note" key={ex.id}>
        <Choice label={`${ex.name}, stage ${stage}. Did you meet the standard? ${ex.stages![stage].standard}`} value={answer?.met ?? null} options={[[true, 'Yes'], [false, 'No']]}
          onChange={met => void update({ ...w, standards: { ...w.standards, [ex.id]: { date: w.date, stage, met } } })} />
        {hint && (settings.stages[ex.id] === to ? <p><b>Next time: stage {to}.</b></p> : <>
          <p>{hint === 'up' ? `Two sessions in a row. Consider stage ${to} if you have no elbow, wrist or shoulder pain tomorrow.` : `Missed for two weeks. Consider going back to stage ${to}.`}</p>
          <button onClick={() => void storeSettings({ ...settings, stages: { ...settings.stages, [ex.id]: to } })}>{hint === 'up' ? 'Move up' : 'Move back'} to stage {to}</button></>)}
      </section>
    })}
    <Main onClick={() => void update({ ...w, state: 'done', finishedAt: Date.now() })}>Finish</Main>
  </main>
}
