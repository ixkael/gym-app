import type { Exercise } from '../data/schema.ts'
import type { PlannedItem } from './plan.ts'

export interface Result { weight: number | null; reps: number | null; seconds: number | null; harder: boolean }
export interface Advice { top: boolean; text: string }

/** What to change next time for one exercise. Null for timed practice. */
export function progression(item: PlannedItem, results: Result[], opts: { deload: boolean; loads: string[]; step: number }): Advice | null {
  if (item.measure === 'practice-time' || !results.length) return null
  const top = item.reps?.[1] ?? item.hold![1]
  const all = results.length >= item.sets * (item.perSide ? 2 : 1)
  const reached = all && results.every(r => (r.reps ?? r.seconds ?? 0) >= top)
  const canLoad = opts.loads.includes(item.load)
  if (opts.deload) return { top: reached, text: 'Easy week: go back to your usual weight and sets next time.' }
  if (reached && results.some(r => r.harder)) return { top: true, text: 'Top of the range, but harder than planned. Stay here until it feels right.' }
  if (reached) return { top: true, text: canLoad ? `Add ${opts.step} kg next time.` : 'Top of the range reached.' }
  return { top: false, text: canLoad ? 'Stay at this weight and add reps.' : 'Keep working up the range.' }
}

export interface StandardAnswer { date: string; stage: number; met: boolean }
/** Suggests a stage change. `answers` is oldest first and includes today. The person decides. */
export function stageSuggestion(ex: Exercise, stage: number, answers: StandardAnswer[]): 'up' | 'back' | null {
  const here: StandardAnswer[] = []
  for (const a of [...answers].reverse()) { if (a.stage !== stage) break; here.push(a) }
  if (here.length < 2) return null
  if (here[0].met && here[1].met) return ex.stages?.[stage + 1] ? 'up' : null
  const misses = here.findIndex(a => a.met) === -1 ? here : here.slice(0, here.findIndex(a => a.met))
  if (misses.length < 2 || stage <= 1) return null
  // Two weekly sessions a week apart cover two training weeks.
  const days = (Date.parse(misses[0].date) - Date.parse(misses[misses.length - 1].date)) / 86400000
  return days >= 7 ? 'back' : null
}

/** The standard can only be judged when enough sets were planned. */
export const canAskStandard = (ex: Exercise, item: PlannedItem) =>
  !!item.stage && item.sets >= (ex.stages?.[item.stage]?.standard_sets ?? 1)
