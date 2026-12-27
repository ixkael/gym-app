import type { Plan, PlannedItem, Range } from './plan.ts'
import type { Programme } from '../data/schema.ts'

/** One thing to do, followed by a rest (or null: go straight on). */
export interface Step {
  kind: 'set' | 'easy'
  item: number
  set: number
  of: number
  side: 'left' | 'right' | null
  rest: Range | null
}

export const restOf =(i: PlannedItem): Range | null => i.rest && i.rest[1] > 0 ? i.rest : null

export function buildSteps(plan: Plan, warmup: Programme['warmups'][string]): Step[] {
  const steps: Step[] = []
  const main = plan.items.findIndex(i => i.role === 'main'), rampAt = Math.max(0, main)
  const add = (n: number, set: number) => {
    const it = plan.items[n]
    const base = { kind: 'set' as const, item: n, set, of: it.sets }
    if (it.perSide) steps.push({ ...base, side: 'left', rest: null }, { ...base, side: 'right', rest: restOf(it) })
    else steps.push({ ...base, side: null, rest: restOf(it) })
  }
  for (let n = 0; n < plan.items.length; n++) {
    const it = plan.items[n]
    if (warmup.ramp_up && n === rampAt)
      for (let s = 1; s <= warmup.ramp_up.sets; s++)
        steps.push({ kind: 'easy', item: n, set: s, of: warmup.ramp_up.sets, side: null, rest: null })
    const mate = plan.items[n + 1]
    if (it.pair && mate?.pair === it.pair) {
      for (let s = 1; s <= Math.max(it.sets, mate.sets); s++) {
        if (s <= it.sets) add(n, s)
        if (s <= mate.sets) add(n + 1, s)
      }
      n++
    } else for (let s = 1; s <= it.sets; s++) add(n, s)
  }
  if (steps.length) steps[steps.length - 1].rest = null
  return steps
}
