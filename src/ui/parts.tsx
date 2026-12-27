import { useEffect, useRef, useState, type ReactNode } from 'react'
import { unlockSound } from '../phone.ts'
import type { Choice as Reasons } from '../data/schema.ts'
import type { Range } from '../rules/plan.ts'
import type { LoggedSet } from '../store/types.ts'

export const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
export const range = (r: Range) => r[0] === r[1] ? `${r[0]}` : `${r[0]}–${r[1]}`
export const words = (s: string) => s.replaceAll('-', ' ')
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
export const niceDate = (d: string) => new Date(d + 'T12:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })

export function useNow(ms = 200) {
  const [now, set] = useState(Date.now)
  useEffect(() => {
    const tick = () => set(Date.now()), t = setInterval(tick, ms)
    document.addEventListener('visibilitychange', tick)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', tick) }
  }, [ms])
  return now
}
/** Runs once each time `when` turns true while the screen is showing. */
export function useSignal(when: boolean, run: () => void) {
  const was = useRef(when)
  useEffect(() => { if (when && !was.current) run(); was.current = when })
}

/** Why this exercise and not a similar one. */
export const WhyThis = ({ of }: { of: Reasons }) => <details className="whythis"><summary>Why this exercise, and not a similar one?</summary>
  <p>{of.here}</p><dl>{of.others.map(o => <div key={o.name}><dt>{o.name}</dt><dd>{o.why}</dd></div>)}</dl></details>

/** The large button. Ignores taps for a moment after it appears, so a double tap cannot skip a step. */
export function Main({ children, onClick, tone = '' }: { children: ReactNode; onClick: () => void; tone?: string }) {
  const [live, setLive] = useState(false)
  useEffect(() => { const t = setTimeout(() => setLive(true), 400); return () => clearTimeout(t) }, [])
  return <button className={`main ${tone}`} aria-disabled={!live} disabled={!live} onClick={() => { unlockSound(localStorage.soundOnSilent === '1'); onClick() }}>{children}</button>
}

export function Stepper({ label, value, step, min = 0, max = 999, unit = '', onChange }:
  { label: string; value: number; step: number; min?: number; max?: number; unit?: string; onChange: (v: number) => void }) {
  const to = (v: number) => onChange(Math.min(max, Math.max(min, Math.round(v * 100) / 100)))
  return <div className="stepper" role="group" aria-label={label}>
    <button aria-label={`${label} down`} onClick={() => to(value - step)}>−</button>
    <label><span>{label}</span><span className="value"><input inputMode="decimal" aria-label={label} key={value} defaultValue={value}
      onFocus={e => e.target.select()} onBlur={e => { const v = parseFloat(e.target.value.replace(',', '.')); if (Number.isFinite(v)) to(v); else e.target.value = String(value) }} />{unit && <i>{unit}</i>}</span></label>
    <button aria-label={`${label} up`} onClick={() => to(value + step)}>+</button>
  </div>
}

export function Choice<T extends string | number | boolean>({ label, value, options, onChange }:
  { label: string; value: T | null; options: [T, string][]; onChange: (v: T) => void }) {
  return <fieldset className="choice"><legend>{label}</legend><div>
    {options.map(([v, t]) => <button type="button" key={String(v)} aria-pressed={v === value} onClick={() => onChange(v)}>{t}</button>)}
  </div></fieldset>
}

/** Asks for a second tap before doing something that cannot be undone. */
export function Confirm({ children, sure, onYes }: { children: ReactNode; sure: string; onYes: () => void }) {
  const [armed, arm] = useState(false)
  return armed
    ? <div className="confirm"><p>{sure}</p><div className="row"><button className="danger" onClick={() => { arm(false); onYes() }}>Yes, do it</button><button onClick={() => arm(false)}>Keep it</button></div></div>
    : <button className="quiet danger-text" onClick={() => arm(true)}>{children}</button>
}

export function resultLine(sets: LoggedSet[]): string {
  if (!sets.length) return ''
  const amount = (s: LoggedSet) => s.reps !== null ? `${s.reps}` : mmssShort(s.seconds ?? 0)
  const groups: { weight: number | null; parts: string[] }[] = []
  for (const s of sets) {
    let g = groups.at(-1)
    if (!g || g.weight !== s.weight) groups.push(g = { weight: s.weight, parts: [] })
    if (s.side === 'right' && g.parts.length) g.parts[g.parts.length - 1] += `/${amount(s)}`
    else g.parts.push(amount(s))
  }
  return groups.map(g => (g.weight !== null ? `${g.weight} kg × ` : '') + g.parts.join(', ')).join('; ')
}
const mmssShort = (s: number) => s >= 60 ? `${mmss(s)} min` : `${s} s`
