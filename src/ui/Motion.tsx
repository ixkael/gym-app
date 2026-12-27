// Shows a movement: the small picture on the exercise screen, the large view, and the list of all of them.
import { useEffect, useId, useMemo, useState } from 'react'
import type { Exercise, GymData } from '../data/schema.ts'
import { camera, draw, frame, type Marks, type Shape, type Tone } from '../motion/draw.ts'
import { drawHand, handFrame } from '../motion/hand.ts'
import type { HandFile, PoseFile, View } from '../motion/schema.ts'
import { duration, figureAt, momentAt, timeOf } from '../motion/skeleton.ts'
import standing from '../motion/standing.json'
import { words } from './parts.tsx'

export type Side = 'left' | 'right'
export interface Movement { id: string; name: string; detail?: string; file: PoseFile | HandFile; marks: Marks; texts: string[] }
const drawnSide = (m: Movement): Side | undefined => 'hand' in m.file ? undefined : m.file.drawn_side

export function exerciseMovement(data: GymData, ex?: Exercise, stage?: string | number | null): Movement | null {
  if (!ex) return null
  const s = stage ? ex.stages?.[String(stage)] : null, motion = s?.motion ?? ex.motion
  // An exercise that shares another's movement may still have a picture of its own, with its own equipment.
  const own = s ? `${ex.id}.${stage}` : ex.id, shared = motion?.reuse_poses_from
  const picture = (id?: string) => id ? data.poses[id] ?? data.hands[id] : undefined
  const file = picture(own) ?? picture(shared), id = picture(own) || !shared ? own : shared
  if (!file || !motion) return null
  return { id, name: ex.name, detail: s ? `Stage ${stage}: ${s.name}` : undefined, file, texts: (shared && data.exercises[shared]?.motion?.poses) || motion.poses,
    marks: { main: ex.muscles.primary, helping: ex.muscles.secondary, tendons: ex.tendons } }
}
export function warmupMovement(data: GymData, step: { id: string; text: string; loads_wrists?: boolean }): Movement | null {
  const file = data.poses[step.id]
  return file ? { id: step.id, name: 'Warm-up', detail: step.text, file, texts: [], marks: { main: [], helping: [], tendons: step.loads_wrists ? ['wrist'] : [] } } : null
}
export function allMovements(data: GymData): Movement[] {
  const steps = new Map(Object.values(data.programme.warmups).flatMap(w => w.steps).map(s => [s.id, s]))
  return [
    ...Object.values(data.exercises).flatMap(x => x.stages ? Object.keys(x.stages).map(s => exerciseMovement(data, x, s)) : x.motion?.reuse_poses_from && !data.poses[x.id] ? [] : [exerciseMovement(data, x)]),
    ...[...steps.values()].map(s => warmupMovement(data, s)),
  ].filter(m => m !== null)
}

const FILL: Record<Tone, string> = { near: '#d8d5cb', head: '#d8d5cb', far: '#878d8d', main: '#e4572e', helping: '', pad: '#8a6844', steel: '#6f787e', plate: '#414950', floor: '#2f353a', wall: '#3a4147', strap: '#8d979d', ring: '#f0b23c' }
const EDGE = '#16181a', OUTLINED: Tone[] = ['near', 'far', 'head', 'plate']
const DIAMOND = 'l3.6 3.6l-3.6 3.6l-3.6 -3.6z'

const Hatch = ({ id }: { id: string }) => <defs><pattern id={id} width="2.8" height="2.8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="1.25" height="2.8" fill={FILL.main} /></pattern></defs>
function Shapes({ shapes, hatch }: { shapes: Shape[]; hatch: string }) {
  return <>{shapes.map((s, i) => s.line
    ? <g key={i} fill="none" strokeLinecap="round" strokeLinejoin="round"><path d={s.d} stroke={EDGE} strokeWidth={s.line * 100 + 1.4} /><path d={s.d} stroke={FILL[s.tone]} strokeWidth={s.line * 100} /></g>
    : <g key={i}>{OUTLINED.includes(s.tone) && <path d={s.d} fill={EDGE} stroke={EDGE} strokeWidth="1.6" strokeLinejoin="round" />}
      <path d={s.d} fill={s.tone === 'helping' ? `url(#${hatch})` : FILL[s.tone]} stroke={s.tone === 'main' ? FILL.main : undefined} strokeWidth=".25" /></g>)}</>
}

function Figure({ m, t, view, side }: { m: Movement; t: number; view: View; side?: Side | null }) {
  const { file } = m, hatch = useId(), box = useMemo(() => 'hand' in file ? handFrame(file) : frame(file, view), [file, view])
  const { shapes, tendons } = 'hand' in file ? drawHand(file, t, m.marks) : draw(file, t, view, m.marks)
  // The other side of the body is the same picture in a mirror.
  const drawn = drawnSide(m), mirrored = !!side && !!drawn && side !== drawn
  return <svg className="figure" viewBox={box.join(' ')} role="img" aria-label={`${m.detail ?? m.name}, ${view === 'hand-close-up' ? 'close-up of the hand' : `from the ${view}`}${drawn ? `, ${side ?? drawn} side` : ''}`}>
    <Hatch id={hatch} />
    <g transform={mirrored ? `translate(${2 * box[0] + box[2]} 0) scale(-1 1)` : undefined}>
      <Shapes shapes={shapes} hatch={hatch} />
      {tendons.map((o, i) => <path key={i} d={`M${o.at[0]} ${o.at[1] - 3.6}${DIAMOND}`} fill="#6fd0c5" stroke={EDGE} strokeWidth="1" />)}
    </g>
  </svg>
}

/** The rings and hands seen from above, the person facing the top of the picture. */
function FromAbove({ file, t }: { file: PoseFile; t: number }) {
  const { turnOut } = figureAt(file, t)
  return <figure className="above"><svg viewBox="-42 -26 84 44" role="img" aria-label={`Rings from above, turned out ${Math.round(turnOut)} degrees`}>
    <ellipse rx="21" ry="9" fill={FILL.far} stroke={EDGE} /><ellipse cy="-1" rx="7.5" ry="9.5" fill={FILL.near} stroke={EDGE} /><path d="M-2.4 -10L0 -14L2.4 -10Z" fill={FILL.near} />
    {[-1, 1].map(k => <g key={k} transform={`translate(${k * 29} 0) rotate(${k * turnOut})`}>
      <path d="M0 -11V11" stroke={EDGE} strokeWidth="5" strokeLinecap="round" /><path d="M0 -11V11" stroke={FILL.ring} strokeWidth="3.4" strokeLinecap="round" />
      <rect x="-4" y="-5" width="8" height="10" rx="3.5" fill={FILL.near} stroke={EDGE} /></g>)}
  </svg><figcaption>Rings from above</figcaption></figure>
}

function useReducedMotion() {
  const [q] = useState(() => matchMedia('(prefers-reduced-motion: reduce)'))
  const [on, set] = useState(q.matches)
  useEffect(() => { const f = () => set(q.matches); q.addEventListener('change', f); return () => q.removeEventListener('change', f) }, [q])
  return on
}
/** Seconds of the movement, moving on while `playing`. */
function usePlayhead(playing: boolean, speed: number, length: number): [number, (t: number) => void] {
  const [t, set] = useState(0)
  useEffect(() => {
    if (!playing) return
    let id = 0, last = performance.now()
    const tick = (now: number) => {
      // 30 pictures a second is smooth enough and easier on the battery.
      if (now - last > 30) { const dt = Math.min(0.1, (now - last) / 1000); last = now; set(x => (x + dt * speed) % length) }
      id = requestAnimationFrame(tick)
    }
    id = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(id)
  }, [playing, speed, length])
  return [t, set]
}

/** The picture on the exercise screen. Tapping it opens the large view. */
export function SmallPicture({ m, side }: { m: Movement; side?: Side | null }) {
  const views: View[] = m.file.views, inset = 'hand' in m.file || !m.file.inset ? null : m.file
  const still = useReducedMotion(), [open, setOpen] = useState(false)
  const [t] = usePlayhead(!still && !open, 1, duration(m.file))
  const stills = m.file.poses.map((_, i) => timeOf(m.file, i))
  return <>
    <button className="picture moving" onClick={() => setOpen(true)} aria-label={`Enlarge the picture of ${m.name}`}>
      {still ? stills.map((s, i) => <Figure key={i} m={m} t={s} view={views[0]} side={side} />)
        : views.map(v => <Figure key={v} m={m} t={t} view={v} side={side} />)}
      {!still && inset && <FromAbove file={inset} t={t} />}
      <span className="enlarge" aria-hidden="true">⤢</span>
    </button>
    {open && <Viewer m={m} side={side} close={() => setOpen(false)} />}
  </>
}

const MAP: [string, number][] = [['Front', 90], ['Back', -90]]
function BodyMap({ marks }: { marks: Marks }) {
  const hatch = useId(), file = standing as unknown as PoseFile
  return <div className="bodymap">{MAP.map(([name, yaw]) => {
    const cam = camera(yaw, 0), box = frame(file, 'front', cam), g = draw(file, 0, 'front', marks, cam)
    return <figure key={name}><svg viewBox={box.join(' ')} role="img" aria-label={`Muscles, ${name.toLowerCase()} of the body`}><Hatch id={hatch + name} /><Shapes shapes={g.shapes} hatch={hatch + name} />
      {g.tendons.map((o, i) => <path key={i} d={`M${o.at[0]} ${o.at[1] - 3.6}${DIAMOND}`} fill="#6fd0c5" stroke={EDGE} />)}</svg><figcaption>{name}</figcaption></figure>
  })}</div>
}
function Legend({ marks }: { marks: Marks }) {
  const hatch = useId()
  const row = (label: string, list: string[], swatch: React.ReactNode) => list.length > 0 && <li><svg viewBox="0 0 10 10" aria-hidden="true">{swatch}</svg><span><b>{label}:</b> {list.map(words).join(', ')}</span></li>
  return <ul className="legend">
    {row('Main', marks.main, <rect width="10" height="10" rx="2" fill={FILL.main} />)}
    {row('Helping', marks.helping, <><Hatch id={hatch} /><rect width="10" height="10" rx="2" fill={FILL.near} /><rect width="10" height="10" rx="2" fill={`url(#${hatch})`} /></>)}
    {row('Tendons loaded', marks.tendons, <path d={`M5 1.4${DIAMOND}`} fill="#6fd0c5" />)}
  </ul>
}

/** The large view: pause, half speed, a second view, and one key position at a time. */
export function Viewer({ m, side: asked, close }: { m: Movement; side?: Side | null; close: () => void }) {
  const views: View[] = m.file.views, inset = 'hand' in m.file || !m.file.inset ? null : m.file
  const still = useReducedMotion(), [playing, setPlaying] = useState(!still), [half, setHalf] = useState(false), [view, setView] = useState(views[0])
  const [side, setSide] = useState<Side | undefined>(drawnSide(m) && (asked ?? 'left')), other = side === 'left' ? 'right' : 'left'
  const [t, seek] = usePlayhead(playing, half ? 0.5 : 1, duration(m.file))
  useEffect(() => { if (still) setPlaying(false) }, [still])
  const now = momentAt(m.file, t), n = m.file.poses.length
  // Returning to the first position carries the last text: "press back up", "return to straight".
  const text = now.wrapped ? m.texts.at(-1) : m.texts[m.file.poses[now.to].says ?? now.to]
  const step = (by: number) => {
    const at = now.share > 0 ? (by > 0 ? now.to : now.from) : (now.from + by + n) % n
    setPlaying(false); seek(timeOf(m.file, at))
  }
  return <div className="sheet viewer" role="dialog" aria-label={`Movement: ${m.name}`}>
    <div className="sheet-body">
      <header><h1>{m.name}</h1>{m.detail && <p className="muted">{m.detail}</p>}</header>
      <div className="stage"><Figure m={m} t={t} view={view} side={side} />{inset && <FromAbove file={inset} t={t} />}</div>
      {m.texts.length > 0 && <p className="saying">{text}</p>}
      <div className="controls">
        <button onClick={() => setPlaying(!playing)}>{playing ? 'Pause' : 'Play'}</button>
        <button aria-pressed={half} onClick={() => setHalf(!half)}>Half speed</button>
        {views.length > 1 && <button onClick={() => setView(views[(views.indexOf(view) + 1) % views.length])}>See from the {views[(views.indexOf(view) + 1) % views.length]}</button>}
        {side && <button onClick={() => setSide(other)}>Show the {other} side</button>}
      </div>
      <div className="controls">
        <button aria-label="Previous position" onClick={() => step(-1)}>◀ Position</button>
        <button aria-label="Next position" onClick={() => step(1)}>Position ▶</button>
      </div>
      <Legend marks={m.marks} />
      {m.marks.main.length > 0 && <BodyMap marks={m.marks} />}
    </div>
    <button className="big" onClick={close}>Close</button>
  </div>
}

/** Every movement that has a picture, so they can be looked at without starting a session. */
export function MovementsScreen({ data, close }: { data: GymData; close: () => void }) {
  const [open, setOpen] = useState<Movement | null>(null), list = allMovements(data)
  return <main className="page"><header className="top"><h1>Movements</h1><button className="quiet" onClick={close}>Close</button></header>
    <p>{list.length} moving pictures so far. The others still show a text.</p>
    <ul className="others">{list.map(m => <li key={m.id}><button onClick={() => setOpen(m)}><b>{m.name}</b>{m.detail && <span>{m.detail}</span>}</button></li>)}</ul>
    {open && <Viewer m={open} close={() => setOpen(null)} />}
  </main>
}
