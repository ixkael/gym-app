import { useEffect, useState } from 'react'
import * as phone from '../phone.ts'
import type { Exercise, GymData, Tips } from '../data/schema.ts'
import type { PlannedItem } from '../rules/plan.ts'
import { extraAdvice, isExtra } from '../rules/progress.ts'
import type { Draft, LoggedSet, Settings, Workout } from '../store/types.ts'
import { advance, current, doNext, lastTime, LEAD_IN, leaveOutExtra, logSet, place, prefill, remaining,secondsLeft, secondsSince, skipExercise, undoLast } from '../store/workout.ts'
import { Confirm, Main, mmss, niceDate, range, resultLine, Stepper, useNow, useSignal, WhyThis, words } from './parts.tsx'
import { exerciseMovement, SmallPicture, substituteMovement, Viewer, warmupMovement, type Movement } from './Motion.tsx'
import { Summary } from './Summary.tsx'

export type Update = (w: Workout, change?: { add?: LoggedSet; remove?: string }) => Promise<void>
interface Props {
  data: GymData; workout: Workout; workouts: Workout[]; sets: LoggedSet[]; settings: Settings
  update: Update; storeSettings: (s: Settings) => Promise<void>; discard: () => void
}

export function WorkoutScreen(p: Props) {
  const { workout: w } = p
  const [awake, setAwake] = useState(true)
  const [menu, setMenu] = useState(false)
  useEffect(() => phone.keepAwake(setAwake), [])
  const warn = !awake && <p className="banner">The screen may switch off. To stop that: Settings, Display &amp; Brightness, Auto-Lock.</p>
  if (menu) return <Menu {...p} close={() => setMenu(false)} />
  const open = () => setMenu(true)
  if (w.phase.name === 'warmup') return <>{warn}<Warmup {...p} openMenu={open} /></>
  if (w.phase.name === 'summary') return <Summary {...p} />
  if (w.phase.name === 'resting') return <Rest key={w.step} {...p} openMenu={open} />
  return <>{warn}<ExerciseScreen key={w.step} {...p} openMenu={open} /></>
}

function Menu({ workout: w, sets, update, discard, close }: Props & { close: () => void }) {
  const cur = current(w), undo = undoLast(w, sets), others = remaining(w).slice(1)
  const act = (next: Workout, change?: { remove?: string }) => { void update(next, change); close() }
  return <main className="page"><header className="top"><h1>Session</h1><button className="quiet" onClick={close}>Close</button></header>
    {undo && <button onClick={() => act(undo.workout, { remove: undo.remove })}>Correct the last set</button>}
    {cur && w.phase.name !== 'warmup' && <>
      <button onClick={() => act(advance(w, null))}>Skip this set</button>
      <button onClick={() => act(skipExercise(w))}>Skip {cur.item.name}</button></>}
    {cur && w.phase.name === 'logging' && <p className="muted">Save this set first if you want to change the order.</p>}
    {cur && w.phase.name !== 'logging' && others.length > 0 && <section className="reorder"><h2>Do another exercise next</h2>
      <p className="muted">What you leave comes back afterwards. The programme puts skills and heavy work first, while you are fresh.</p>
      {others.map(g => <button key={g[0]} onClick={() => act(doNext(w, g))}>{g.map(i => w.plan.items[i].name).join(' + ')}</button>)}</section>}
    <button onClick={() => act({ ...w, phase: { name: 'summary' } })}>Finish now</button>
    <Confirm sure="This deletes this session and every set logged in it." onYes={discard}>Discard this session</Confirm>
  </main>
}

function Warmup({ data, workout: w, update, openMenu }: Props & { openMenu: () => void }) {
  const now = useNow()
  const phase = w.phase as Extract<Workout['phase'], { name: 'warmup' }>
  const wu = data.programme.warmups[data.programme.sessions[w.plan.sessionId]?.warmup ?? Object.keys(data.programme.warmups)[0]]
  const set = (part: Partial<typeof phase>) => void update({ ...w, phase: { ...phase, ...part } })
  const t = phase.timer, left = t ? secondsLeft(t.startedAt, wu.steps[t.step].seconds!, now) : null
  useSignal(left === 0, () => phone.signal('loud'))
  const tick = (n: number) => phase.done.includes(n) ? phase.done.filter(x => x !== n) : [...phase.done, n]
  const sore = w.check.wristsSore
  const [shown, setShown] = useState<Movement | null>(null)
  return <main className="page">{shown && <Viewer m={shown} close={() => setShown(null)} />}<header className="top"><h1>Warm-up</h1><button className="quiet" onClick={openMenu}>Menu</button></header>
    <p className="lead">About {wu.minutes} minutes, then {w.plan.sessionName}</p>
    {w.plan.note && <p className="note">{w.plan.note}</p>}
    {w.plan.dropped?.length > 0 && <p className="note">Left out to stay under {data.programme.rules.max_session_minutes} minutes: {w.plan.dropped.join(', ')}.</p>}
    {w.plan.items.some(i => i.extra) && <p className="note">Extra sets for Block {w.plan.block}: {w.plan.items.filter(i => i.extra).map(i => `${i.name} +${i.extra}`).join(', ')}. When you get there, the app says whether to do them.</p>}
    <ol className="checks">{wu.steps.map((s, n) => {
      const running = t?.step === n, done = phase.done.includes(n), picture = warmupMovement(data, s)
      return <li key={n} className={running && left === 0 ? 'ring' : ''}>
        <button className="tick" role="checkbox" aria-checked={done} aria-label={s.text} onClick={() => set({ done: tick(n), timer: running ? null : t })}>{done ? '✓' : ''}</button>
        <span>{s.text}{s.loads_wrists && sore && <em> Skip if sore.</em>}</span>
        {picture && <button className="time" aria-label={`Show how: ${s.text}`} onClick={() => setShown(picture)}>Show</button>}
        {s.seconds && !done && <button className="time" aria-label={running ? 'Stop timer' : `Start ${mmss(s.seconds)} timer`} onClick={() => { phone.unlockSound(localStorage.soundOnSilent === '1'); set({ timer: running ? null : { step: n, startedAt: Date.now() } }) }}>
          {running ? (left ? mmss(left) : 'Done') : `▶ ${mmss(s.seconds)}`}</button>}
      </li>
    })}</ol>
    <Main onClick={() => void update({ ...w, phase: w.steps.length ? { name: 'ready' } : { name: 'summary' } })}>{phase.done.length === wu.steps.length ? 'Start training' : 'Skip the rest, start training'}</Main>
  </main>
}

function target(item: PlannedItem) {
  if (item.practiceSeconds) return { big: String(item.practiceSeconds / 60), small: 'minutes of practice' }
  if (item.hold) return { big: range(item.hold), small: 'second hold' }
  return { big: range(item.reps!), small: item.perSide ? 'reps each side' : 'reps' }
}
const rirText = (r: PlannedItem['rir']) => r ? `Stop with ${range(r)} ${r[1] === 1 ? 'rep' : 'reps'} in reserve` : null

const TIPS = [['form', 'Form'], ['feel', 'Feel it'], ['full_set', 'Full set']] as const
/** The tips for what is really being done: the stage, or the replacement when the equipment is taken. */
const tipsFor = (ex: Exercise | undefined, item: PlannedItem, swapped: boolean): Tips | undefined =>
  swapped ? ex?.substitute?.tips : (item.stage ? ex?.stages?.[item.stage]?.tips : undefined) ?? ex?.tips

/** Says that the coming set is an extra one, and whether to do it. */
function ExtraSet({ workout: w, sets, update }: Pick<Props, 'workout' | 'sets' | 'update'>) {
  const { step, item } = current(w)!
  // The two halves of a pair are added or left out together, so a bad set in either counts for both.
  const halves = [item, ...w.plan.items.filter(i => item.pair && i.pair === item.pair && i !== item)]
  const each = step.kind === 'set' && step.side !== 'right' ? halves.map(i => extraAdvice(i, step.set, sets.filter(s => s.workoutId === w.id && s.exerciseId === i.exerciseId && s.set < step.set), w.check.status)) : []
  const advice = each.find(a => a && !a.go) ?? each[0]
  return advice && <div className={`extra ${advice.go ? '' : 'no'}`}><p><b>{advice.go ? '＋ Extra set' : '− Extra set'} for Block {w.plan.block}.</b> {advice.text}</p>
    <button onClick={() => void update(leaveOutExtra(w, sets.filter(s => s.workoutId === w.id).at(-1)?.at))}>Leave out</button></div>
}

function ExerciseScreen({ data, workout: w, sets, settings, update, openMenu }: Props & { openMenu: () => void }) {
  const { step, item } = current(w)!
  const ex = data.exercises[item.exerciseId]
  const [sheet, setSheet] = useState(false)
  const now = useNow(), ph = w.phase
  const sub = ex && w.substitutes.includes(ex.id) ? ex.substitute : null
  const stage = item.stage ? ex?.stages?.[item.stage] : null
  const last = lastTime(sets, item.exerciseId, w.id)
  const hold = item.measure === 'hold-seconds', practice = item.measure === 'practice-time'
  const elapsed = ph.name === 'running' ? secondsSince(ph.startedAt, now) : 0
  const lead = ph.name === 'running' ? Math.ceil((ph.startedAt - now) / 1000) : 0
  const left = practice && ph.name === 'running' ? secondsLeft(ph.startedAt, item.practiceSeconds!, now) : null
  const running = ph.name === 'running'
  useSignal(running && hold && lead <= 0, () => phone.signal('soft'))
  useSignal(running && hold && elapsed >= item.hold![0], () => phone.signal('soft'))
  useSignal(running && hold && elapsed >= item.hold![1], () => phone.signal('loud'))
  useSignal(left === 0, () => phone.signal('loud'))

  const set = (phase: Workout['phase']) => void update({ ...w, phase })
  const finish = (draft: Draft, doneAt: number) => {
    const r = logSet(w, draft, doneAt, crypto.randomUUID(), sub?.name ?? null)
    void update(r.workout, { add: r.set })
  }
  const base = () => prefill(w, sets)
  const t = target(item), cue = stage?.cue_override ?? item.cue ?? ex?.programme_cue
  const side = step.side && <strong className="side">{step.side === 'left' ? '◀ Left side' : 'Right side ▶'}</strong>
  const parallettes = w.check.wristsSore && ex?.gear.includes('parallettes')
  const mate = item.pair ? w.plan.items.find(i => i.pair === item.pair && i !== item) : null
  // One tip per set, in turn: form first, then where to feel it, then how to finish.
  const tips = tipsFor(ex, item, !!sub), [key, label] = TIPS[(step.set - 1) % TIPS.length]
  const extra = !running && <ExtraSet workout={w} sets={sets} update={update} />, flagged = !running && step.side !== 'right' && isExtra(item, step.set)

  if (step.kind === 'easy') return <main className="exercise">
    <Head w={w} item={item} openMenu={openMenu} openSheet={() => setSheet(true)} />
    <div className="easy"><p className="lead">Easy set {step.of > 1 && `${step.set} of ${step.of}`}</p><p>{item.easySets ?? 'A lighter, easier version to get ready. Stop well before it feels hard.'}</p></div>
    <Main onClick={() => void update(advance(w, null))}>Easy set done</Main>
    {sheet && ex && <Sheet data={data} ex={ex} item={item} w={w} update={update} close={() => setSheet(false)} />}
  </main>

  return <main className="exercise">
    <Head w={w} item={item} name={sub?.name} openMenu={openMenu} openSheet={() => setSheet(true)} />
    {ph.name === 'logging' ? <div className="log">
      <p className="lead">Set {step.set} of {step.of} {side}</p>
      {ph.draft.weight !== null && !sub && <Stepper label={item.load === 'belt' ? 'Added weight' : item.load === 'dumbbell' ? 'Each dumbbell' : 'Weight'} unit="kg" value={ph.draft.weight} step={settings.weightSteps[item.load] ?? 1} onChange={weight => set({ ...ph, draft: { ...ph.draft, weight } })} />}
      {ph.draft.reps !== null && <Stepper label="Reps" value={ph.draft.reps} step={1} max={200} onChange={reps => set({ ...ph, draft: { ...ph.draft, reps } })} />}
      {ph.draft.seconds !== null && <Stepper label="Seconds" value={ph.draft.seconds} step={practice ? 30 : 1} max={3600} onChange={seconds => set({ ...ph, draft: { ...ph.draft, seconds } })} />}
      {item.rir && <button className="toggle" aria-pressed={ph.draft.harder} onClick={() => set({ ...ph, draft: { ...ph.draft, harder: !ph.draft.harder } })}>{ph.draft.harder ? '✓ ' : ''}Harder than planned</button>}
      {step.rest && <p className="muted">Rest is already running: {mmss(secondsSince(ph.doneAt, now))}</p>}
    </div> : <>
      <Picture data={data} ex={ex} swapped={!!sub} item={item} side={step.side} now={running} covered={sheet} />
      <div className="facts">
        {running && hold ? <HoldBar hold={item.hold!} elapsed={elapsed} lead={lead} />
          : running && left !== null ? <p className={`clock ${left === 0 ? 'ring' : ''}`} role="timer">{mmss(left)}</p>
          : <div className="target"><div><b>{sub?.prescription ?? t.big}</b><span>{sub?.prescription ? '' : t.small}</span></div>
            <div className="setno">{!practice && <span>Set <b>{step.set}</b> of {step.of}</span>}{side}</div></div>}
        {rirText(item.rir) && <p className="rir">{rirText(item.rir)}</p>}
        {cue && !sub && <p className="cue">{cue}</p>}
        {flagged ? extra : tips && <p className="tip"><b>{label}:</b> {tips[key]}</p>}
        {stage && <p className="cue"><b>Stage {item.stage}: {stage.name}.</b> {practice && stage.work}</p>}
        {parallettes && <p className="cue"><b>Use the parallettes today.</b></p>}
        {mate && <p className="muted">Pair with {mate.name}: {item.slot.endsWith('a') ? 'go straight to it after this set' : 'then rest'}</p>}
        <p className="last">{last.length ? <>Last time: <b>{resultLine(last)}</b> <span className="muted">{niceDate(last[0].date)}</span></> : 'First time: nothing logged yet'}</p>
      </div>
    </>}
    {ph.name === 'logging' ? <Main key="save" onClick={() => finish(ph.draft, ph.doneAt)}>Save set</Main>
      : practice ? (running
        ? <Main key="stop" onClick={() => finish({ weight: null, reps: null, seconds: Math.min(elapsed, item.practiceSeconds!), harder: false }, Date.now())}>{left === 0 ? "Time's up, carry on" : 'Quality dropped, stop here'}</Main>
        : <Main key="go" onClick={() => set({ name: 'running', startedAt: Date.now() })}>Start practice</Main>)
      : hold ? (running
        ? <Main key="stop" onClick={() => set({ name: 'logging', doneAt: Date.now(), draft: { ...base(), seconds: elapsed } })}>End hold</Main>
        : <Main key="go" onClick={() => set({ name: 'running', startedAt: Date.now() + LEAD_IN })}>Start hold</Main>)
      : <Main key="done" onClick={() => set({ name: 'logging', doneAt: Date.now(), draft: base() })}>Set done</Main>}
    {sheet && ex && <Sheet data={data} ex={ex} item={item} w={w} update={update} close={() => setSheet(false)} />}
  </main>
}

function Head({ w, item, name, openMenu, openSheet }: { w: Workout; item: PlannedItem; name?: string; openMenu: () => void; openSheet: () => void }) {
  return <header className="exhead">
    <div className="bar"><span>{place(w)} of {w.plan.items.length}</span><button className="quiet" onClick={openSheet}>How to</button><button className="quiet" onClick={openMenu}>Menu</button></div>
    <h1>{name ?? item.name}</h1>
  </header>
}

/** The moving picture, or a text until its pose file exists. */
function Picture({ data, ex, swapped, item, side, now, covered }: { data: GymData; ex?: Exercise; swapped: boolean; item: PlannedItem; side: 'left' | 'right' | null; now: boolean; covered: boolean }) {
  const movement = swapped ? substituteMovement(data, ex) : exerciseMovement(data, ex, item.stage)
  if (movement) return <SmallPicture m={movement} side={side} covered={covered} />
  const m = swapped ? ex?.substitute?.motion : item.stage ? ex?.stages?.[item.stage]?.motion : ex?.motion
  return <figure className={`picture ${now ? 'small' : ''}`}><figcaption><b>Picture to come</b>{m?.poses[0]}</figcaption></figure>
}

function HoldBar({ hold, elapsed, lead }: { hold: [number, number]; elapsed: number; lead: number }) {
  const max = Math.max(hold[1] * 1.25, elapsed), pc = (n: number) => `${n / max * 100}%`
  const state = lead > 0 ? 'Get into position' : elapsed >= hold[1] ? 'Top reached' : elapsed >= hold[0] ? 'In range' : 'Hold'
  return <div className="hold"><p className={`clock ${elapsed >= hold[1] ? 'ring' : ''}`} role="timer">{lead > 0 ? `−${lead}` : elapsed}<small> s</small></p><p className="lead">{state}</p>
    <div className="track"><i style={{ width: pc(elapsed) }} />{[...new Set(hold)].map(h => <b key={h} style={{ left: pc(h) }}><span>{h}</span></b>)}</div></div>
}

function Sheet({ data, ex, item, w, update, close }: { data: GymData; ex: Exercise; item: PlannedItem; w: Workout; update: Update; close: () => void }) {
  const stage = item.stage ? ex.stages?.[item.stage] : null, motion = stage?.motion ?? ex.motion
  const cue = stage?.cue_override ?? item.cue ?? ex.programme_cue
  const pain = data.programme.rules.pain, sub = w.substitutes.includes(ex.id), tips = tipsFor(ex, item, false), swap = ex.substitute
  const Tips = ({ of }: { of: Tips }) => <dl className="tips">{[...TIPS, ['why', 'Why'] as const].map(([k, label]) => <div key={k}><dt>{label}</dt><dd>{of[k]}</dd></div>)}</dl>
  const replacement = swap && <><h2>{sub ? `Today: ${swap.name}` : 'If the equipment is taken'}</h2>{!sub && <p>{swap.name}{swap.prescription && `, ${swap.prescription}`}</p>}
    {sub && <><Tips of={swap.tips} /><ol>{swap.motion.poses.map(x => <li key={x}>{x}</li>)}</ol></>}
    <button onClick={() => { void update({ ...w, substitutes: sub ? w.substitutes.filter(x => x !== ex.id) : [...w.substitutes, ex.id] }); close() }}>{sub ? `Go back to ${ex.name}` : 'Use this today'}</button></>
  return <div className="sheet" role="dialog" aria-label={`How to: ${ex.name}`}>
    <div className="sheet-body">
      {sub && replacement}
      <header className="top"><h1>{ex.name}</h1></header>
      {tips && <><h2>Tips</h2><Tips of={tips} /></>}
      <WhyThis of={ex.choice} />
      {(cue || ex.how_to) && <><h2>From your programme</h2>{cue && <p>{cue}</p>}{ex.how_to && <p>{ex.how_to}</p>}</>}
      {stage && <p><b>Move on when:</b> {stage.standard}</p>}
      {item.rir && <><h2>Reps in reserve: {range(item.rir)}</h2><p>{data.programme.explanations.rir}</p></>}
      <h2>Setup</h2><ul>{ex.setup.map(x => <li key={x}>{x}</li>)}</ul>
      <h2>Cues</h2><ul>{ex.cues.map(x => <li key={x}>{x}</li>)}</ul>
      {motion && <><h2>The movement</h2><ol>{motion.poses.map(x => <li key={x}>{x}</li>)}</ol></>}
      <h2>Common mistakes</h2><dl>{ex.mistakes.map(m => <div key={m.see}><dt>{m.see}</dt><dd>{m.fix}</dd></div>)}</dl>
      <h2>Muscles</h2><p><b>Main:</b> {ex.muscles.primary.map(words).join(', ')}</p>
      {ex.muscles.secondary.length > 0 && <p><b>Helping:</b> {ex.muscles.secondary.map(words).join(', ')}</p>}
      {ex.tendons.length > 0 && <p><b>Tendons loaded:</b> {ex.tendons.map(words).join(', ')}</p>}
      {!sub && replacement}
      <h2>Pain?</h2><p>{pain.signs} {pain.action} {pain.escalate}</p>
      <p className="muted">Tips, comparisons, setup, cues, mistakes and muscles were added for the app. They are not from your programme.</p>
    </div>
    <button className="big" onClick={close}>Back to the set</button>
  </div>
}

function Rest({ data, workout: w, sets, update, openMenu }: Props & { openMenu: () => void }) {
  const now = useNow(), ph = w.phase as Extract<Workout['phase'], { name: 'resting' }>
  const { step, item } = current(w)!, undo = undoLast(w, sets)
  const total = ph.rest[1] + ph.extra, left = secondsLeft(ph.startedAt, total, now)
  const passed = secondsSince(ph.startedAt, now), early = ph.rest[0] < ph.rest[1] && passed >= ph.rest[0] && left > 0
  useSignal(early, () => phone.signal('soft')); useSignal(left === 0, () => phone.signal('loud'))
  const last = sets.filter(s => s.workoutId === w.id).at(-1)
  const next = target(item), ex = data.exercises[item.exerciseId], sub = w.substitutes.includes(item.exerciseId) ? ex?.substitute : null
  const tips = tipsFor(ex, item, !!sub), flagged = step.kind === 'set' && step.side !== 'right' && isExtra(item, step.set)
  return <main className={`rest ${left === 0 ? 'over' : ''}`}>
    <header className="exhead"><div className="bar"><span>Rest</span><button className="quiet" onClick={openMenu}>Menu</button></div></header>
    <div className="restmid"><p className="clock" role="timer" aria-label="Rest left">{left === 0 ? 'Go' : mmss(left)}</p>
      <p className="lead">{left === 0 ? `Rested ${mmss(passed)}` : early ? 'Go when you feel ready' : `of ${mmss(total)}`}</p>
      {left > 0 && <button onClick={() => void update({ ...w, phase: { ...ph, extra: ph.extra + 30 } })}>Add 30 s</button>}</div>
    <div className="nextup"><p className="muted">Next</p><h2>{sub?.name ?? item.name}</h2><p>{step.kind === 'easy' ? 'Easy set' : `Set ${step.set} of ${step.of}, ${sub?.prescription ? `${sub.prescription.replace(/^\d+ × /, '')} reps` : `${next.big} ${next.small}`}`}{step.side && `, ${step.side} first`}</p>
      {flagged ? <ExtraSet workout={w} sets={sets} update={update} /> : tips && <ul className="tips">{TIPS.map(([k, label]) => <li key={k}><b>{label}:</b> {tips[k]}</li>)}</ul>}
      {last && undo && <p className="saved">Saved: {resultLine([last])} <button className="quiet" onClick={() => void update(undo.workout, { remove: undo.remove })}>Correct it</button></p>}</div>
    <Main onClick={() => void update({ ...w, phase: { name: 'ready' } })}>{left === 0 ? 'Start next set' : 'Skip rest'}</Main>
  </main>
}
