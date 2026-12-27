import type { BlockName, Exercise, GymData, Item, Status } from '../data/schema.ts'

export type Range = [number, number]
export interface PlannedItem {
  slot: string; exerciseId: string; name: string; measure: Exercise['measure']; load: Exercise['load']
  role: string | null; pair: string | null; tier: 'core' | 'bonus'
  sets: number; reps: Range | null; hold: Range | null; practiceSeconds: number | null
  perSide: boolean; rest: Range | null; rir: Range | null; stage: number | null
}
export interface Plan {
  sessionId: string; sessionName: string; programmeVersion: string
  block: BlockName; week: number; deload: boolean; length: 'core' | 'full'; items: PlannedItem[]
}
export interface PlanInput {
  sessionId: string; block: BlockName; week: number; status: Status; length: 'core' | 'full'
  stages: Record<string, number>
  /** Day whose session is being done or replaced. */
  day: string | null
}

/** Whole weeks since the block started, counted from 1. */
export function weekOfBlock(start: string, today: string): number {
  const days = Math.round((Date.parse(today + 'T12:00Z') - Date.parse(start + 'T12:00Z')) / 86400000)
  return Math.floor(days / 7) + 1
}

/** Of two RIR overrides keep the easier: higher minimum, then higher maximum. */
export function easierRir(a: Range | null, b: Range | null): Range | null {
  if (!a || !b) return a ?? b
  return a[0] !== b[0] ? (a[0] > b[0] ? a : b) : (a[1] >= b[1] ? a : b)
}

export function suggestSession(data: GymData, sessionId: string, status: Status, flags: { wristsStillSore: boolean; yoga: boolean }):
  { sessionId: string | null; reason: string | null } {
  const { daily_status, offer_wrist_light_when: when } = data.programme.rules
  const replacement = daily_status.effects.yellow.replace_session[sessionId]
  if (status === 'red') return { sessionId: null, reason: 'No gym today.' }
  if (!replacement) return { sessionId, reason: null }
  if (status === 'yellow') return { sessionId: replacement, reason: 'A Yellow day uses the lighter session.' }
  if (flags.wristsStillSore && when.includes('wrists-still-sore')) return { sessionId: replacement, reason: 'Your wrists are still sore.' }
  if (flags.yoga && when.includes('yoga-same-day')) return { sessionId: replacement, reason: 'Yoga is on the same day.' }
  return { sessionId, reason: null }
}

export function buildPlan(data: GymData, input: PlanInput): Plan {
  const { programme, exercises } = data
  const session = programme.sessions[input.sessionId]
  const rules = programme.rules
  // Overriding a Red day still gets the Yellow limits.
  const limited = input.status !== 'green'
  const yellow = rules.daily_status.effects.yellow
  const week = rules.weeks[String(input.week)] ?? {}
  const block = rules.blocks.applies_to_sessions.includes(input.sessionId) ? rules.blocks[input.block] : {}
  const rirOverride = easierRir((week.rir_override as Range) ?? null, limited ? yellow.rir_override as Range : null)

  const wanted = (it: Item) =>
    !(it.only_when?.day && it.only_when.day !== input.day) &&
    !(it.only_when?.status_not === 'yellow' && limited) &&
    !(it.only_when?.status_not && it.only_when.status_not === input.status) &&
    !(limited && it.role === 'skill')

  const plan = (it: Item): PlannedItem => {
    const ex = exercises[it.exercise]
    let sets = block.set_sets?.[ex.id] ?? it.sets ?? 1
    sets += block.add_sets?.[ex.id] ?? 0
    if (week.sets_multiplier && it.sets) sets = Math.ceil(sets * week.sets_multiplier)
    return {
      slot: it.slot, exerciseId: ex.id, name: ex.name, measure: ex.measure, load: ex.load,
      role: it.role ?? null, pair: it.pair ?? null, tier: it.tier, sets,
      reps: it.reps ?? null, hold: it.hold ?? null,
      practiceSeconds: it.practice_minutes ? it.practice_minutes * 60 : null,
      perSide: !!it.per_side,
      rest: it.rest === null ? null : typeof it.rest === 'number' ? [it.rest, it.rest] : it.rest,
      rir: it.rir && (rirOverride ?? it.rir),
      stage: ex.stages ? input.stages[ex.id] ?? 1 : null,
    }
  }
  const length = limited ? 'core' : input.length
  let items = session.items.filter(wanted).map(plan)
  if (length === 'core') items = items.filter(i => i.tier === 'core')
  else items = fitToLimit(items, session.items, session.minutes.full, rules.max_session_minutes, Object.keys(block.add_sets ?? {}))
  return { sessionId: input.sessionId, sessionName: session.name, programmeVersion: programme.programme_version,
    block: input.block, week: input.week, deload: !!week.sets_multiplier, length, items }
}

/** Drops bonus exercises outside the block's focus, last first, while extra sets push the session past the limit. */
export function fitToLimit(items: PlannedItem[], original: Item[], printedMinutes: number, limit: number, focus: string[]) {
  const cost = (i: PlannedItem, sets: number) => sets * ((i.perSide ? 2 : 1) * 45 + (i.rest?.[1] ?? 0)) / 60
  let minutes = printedMinutes
  for (const i of items) minutes += cost(i, i.sets - (original.find(o => o.slot === i.slot)?.sets ?? 1))
  let kept = items
  while (minutes > limit) {
    const last = [...kept].reverse().find(i => i.tier === 'bonus' &&
      !kept.some(o => focus.includes(o.exerciseId) && (o === i || (i.pair && o.pair === i.pair))))
    if (!last) break
    const drop = kept.filter(i => i === last || (last.pair && i.pair === last.pair))
    minutes -= drop.reduce((s, i) => s + cost(i, i.sets), 0)
    kept = kept.filter(i => !drop.includes(i))
  }
  return kept
}
