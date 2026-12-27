import type { BlockName, Exercise, GymData, Item, Status } from '../data/schema.ts'

export type Range = [number, number]
export interface PlannedItem {
  slot: string; exerciseId: string; name: string; measure: Exercise['measure']; load: Exercise['load']
  role: string | null; pair: string | null; tier: 'core' | 'bonus'
  sets: number; reps: Range | null; hold: Range | null; practiceSeconds: number | null
  perSide: boolean; rest: Range | null; rir: Range | null; stage: number | null
  cue: string | null; easySets: string | null
  /** How many of the sets, the last ones, were added for the block's focus. Missing in plans saved before this existed. */
  extra?: number
}
export interface Plan {
  sessionId: string; sessionName: string; programmeVersion: string
  block: BlockName; week: number; deload: boolean; length: 'core' | 'full'; items: PlannedItem[]
  /** Left out to keep the session under the time limit. */
  dropped: string[]; note: string | null
}
export interface PlanInput {
  sessionId: string; block: BlockName; week: number; status: Status; length: 'core' | 'full'
  stages: Record<string, number>
  /** Day whose session is being done or replaced. */
  day: string | null
  secondExtraSet: boolean
  yogaLastNight: boolean
  /** The person chose the whole session on a Yellow or Red day: nothing is reduced. */
  asPlanned?: boolean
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

/** Calendar days between two dates. */
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b + 'T12:00Z') - Date.parse(a + 'T12:00Z')) / 86400000)
export const addDays = (d: string, n: number) => new Date(Date.parse(d + 'T12:00Z') + n * 86400000).toISOString().slice(0, 10)
export const dayName = (d: string) => new Date(d + 'T12:00Z').toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' }).toLowerCase() as Weekday
export const mondayOf = (d: string) => addDays(d, -((new Date(d + 'T12:00Z').getUTCDay() + 6) % 7))
type Weekday = keyof GymData['programme']['week']

/** The session planned for a date, or null on a day without gym. */
export function plannedFor(data: GymData, date: string, silksWeek: boolean) {
  const d = data.programme.week[dayName(date)]
  return { sessionId: silksWeek ? d.silks : d.session, note: d.note ?? null, dependsOnSilks: d.silks !== d.session }
}
export interface Past { date: string; name: string; pattern: string | null }
/** A warning when a session of the same kind (push, pull, legs) was too recent. */
export function tooClose(data: GymData, sessionId: string, today: string, past: Past[]): string | null {
  const { sessions, rules } = data.programme, pattern = sessions[sessionId].pattern, min = rules.spacing.same_pattern_days
  const last = past.filter(p => p.pattern === pattern && daysBetween(p.date, today) >= 0).sort((a, b) => a.date.localeCompare(b.date)).at(-1)
  if (!last) return null
  const days = daysBetween(last.date, today)
  if (days >= min) return null
  const when = days === 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`
  return `You did ${last.name} ${when}. The plan leaves ${min} days between ${pattern} sessions.`
}

export function suggestSession(data: GymData, sessionId: string, status: Status, flags: { wristsStillSore: boolean; yoga: boolean }):
  { sessionId: string | null; reason: string | null } {
  const { daily_status, wrist_light: light } = data.programme.rules
  if (status === 'red') return { sessionId: null, reason: 'No gym today.' }
  const yellow = daily_status.effects.yellow.replace_session[sessionId]
  if (status === 'yellow' && yellow) return { sessionId: yellow, reason: 'A Yellow day uses the lighter session.' }
  if (light.replaces.includes(sessionId)) {
    if (flags.wristsStillSore && light.when.includes('wrists-still-sore')) return { sessionId: light.session, reason: 'Your wrists are still sore.' }
    if (flags.yoga && light.when.includes('yoga-same-day')) return { sessionId: light.session, reason: 'Yoga is on the same day.' }
  }
  return { sessionId, reason: status === 'yellow' ? 'Suggested: Core, with 3 reps in reserve and no skills.' : null }
}

/** Does this session have an exercise in the block's focus? Used to ask about the second extra set. */
export const hasFocus = (data: GymData, sessionId: string, block: BlockName) =>
  !data.programme.rules.blocks.not_in_sessions.includes(sessionId) &&
  data.programme.rules.blocks[block].focus.some(f => (!f.sessions || f.sessions.includes(sessionId)) && data.programme.sessions[sessionId].items.some(i => i.exercise === f.exercise))

export function buildPlan(data: GymData, input: PlanInput): Plan {
  const { programme, exercises } = data
  const session = programme.sessions[input.sessionId]
  const rules = programme.rules
  // A Red day gets the Yellow limits, unless the person asked for the whole session.
  const limited = input.status !== 'green' && !input.asPlanned
  const week = rules.weeks[String(input.week)] ?? {}
  const block = rules.blocks.not_in_sessions.includes(input.sessionId) ? null : rules.blocks[input.block]
  const rirOverride = easierRir((week.rir_override as Range) ?? null, limited ? rules.daily_status.effects.yellow.rir_override as Range : null)
  const focus = (block?.focus ?? []).filter(f => !f.sessions || f.sessions.includes(input.sessionId)).map(f => f.exercise)
  const extra = Math.min(week.focus_extra_sets ?? 0, week.second_set_is_conditional && !input.secondExtraSet ? 1 : Infinity)

  // The block's changes come first: swap, resize or leave out exercises.
  const items = session.items.flatMap((it): Item[] => {
    const c = block?.changes.find(c => c.exercise === it.exercise && c.sessions.includes(input.sessionId))
    if (!c) return [it]
    if (c.skip) return []
    const swapped = c.set!.exercise ? { ...it, reps: undefined, hold: undefined, cue: undefined } : it
    return [{ ...swapped, ...c.set } as Item]
  })
  const wanted = (it: Item) =>
    !(it.only_when?.day && it.only_when.day !== input.day) &&
    !(limited && (it.only_when?.status_not === 'yellow' || it.only_when?.status_not === input.status)) &&
    !(it.skip_if === 'yoga-last-night' && input.yogaLastNight) &&
    !(limited && it.role === 'skill')

  const plan = (it: Item): PlannedItem => {
    const ex = exercises[it.exercise]
    const inFocus = focus.includes(ex.id) || (!!it.pair && items.some(o => o.pair === it.pair && focus.includes(o.exercise)))
    let sets = (it.sets ?? 1) + (inFocus ? extra : 0)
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
      cue: it.cue ?? null, easySets: it.easy_sets ?? null,
      // Only what is really on top of the usual number, so that nothing is flagged in the easy week.
      extra: Math.max(0, sets - (it.sets ?? 1)),
    }
  }
  const length = limited ? 'core' : input.length
  let planned = items.filter(wanted).map(plan), dropped: string[] = []
  if (length === 'core') planned = planned.filter(i => i.tier === 'core')
  else {
    const kept = fitToLimit(planned, items, session.minutes.full, rules.max_session_minutes, focus)
    dropped = planned.filter(i => !kept.includes(i)).map(i => i.name); planned = kept
  }
  return { sessionId: input.sessionId, sessionName: session.name, programmeVersion: programme.programme_version,
    block: input.block, week: input.week, deload: !!week.sets_multiplier, length, items: planned, dropped, note: week.note ?? null }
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
