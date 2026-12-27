import type { Programme, Status } from '../data/schema.ts'

export interface Check {
  baseline: number | null
  lastNight: number | null
  /** Asked only when last night alone was Yellow. */
  nightBefore: number | null
  soreness: number
  /** Extra bpm on the Yellow and Red limits, if the person has raised them. */
  raise?: number
}
type DailyRules = Programme['rules']['daily_status']

/** Status from one night's sleeping heart rate alone. */
export function heartRateStatus(r: DailyRules, baseline: number, bpm: number, raise = 0): Status {
  const above = Math.round(bpm - baseline) - raise
  if (above >= r.red.min_above_baseline || bpm > r.red.or_absolute_above) return 'red'
  return above >= r.yellow.min_above_baseline ? 'yellow' : 'green'
}

export function dailyStatus(r: DailyRules, c: Check): { status: Status; reason: string; askNightBefore: boolean } {
  const sore = c.soreness >= r.soreness_yellow_at
  if (c.baseline === null || c.lastNight === null) {
    const why = c.lastNight === null ? 'Heart rate was not checked.' : 'Heart rate is recorded, but there is no usual value to compare it with yet.'
    return { status: sore ? 'yellow' : 'green', askNightBefore: false,
      reason: sore ? `Soreness is ${c.soreness} out of 10. ${why}` : `Soreness is low. ${why}` }
  }
  const above = Math.round(c.lastNight - c.baseline)
  const hr = heartRateStatus(r, c.baseline, c.lastNight, c.raise)
  const diff = above > 0 ? `${above} above your baseline` : above < 0 ? `${-above} below your baseline` : 'at your baseline'
  if (hr === 'red') {
    const reason = above - (c.raise ?? 0) >= r.red.min_above_baseline ? `Heart rate is ${diff}.` : `Heart rate is over ${r.red.or_absolute_above}.`
    return { status: 'red', reason, askNightBefore: false }
  }
  if (hr === 'yellow') {
    const ask = r.two_yellow_nights_make_next_day_red
    if (ask && c.nightBefore !== null && heartRateStatus(r, c.baseline, c.nightBefore, c.raise) === 'yellow')
      return { status: 'red', reason: 'Heart rate was Yellow two nights in a row.', askNightBefore: true }
    return { status: 'yellow', reason: `Heart rate is ${diff}.`, askNightBefore: ask }
  }
  if (sore) return { status: 'yellow', reason: `Soreness is ${c.soreness} out of 10.`, askNightBefore: false }
  return { status: 'green', reason: `Heart rate is ${diff} and soreness is low.`, askNightBefore: false }
}
